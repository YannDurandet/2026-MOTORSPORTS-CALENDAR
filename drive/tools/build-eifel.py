#!/usr/bin/env python3
"""Builds drive/public/data/eifel.json: the Nürburgring Nordschleife as a DORD Drive track, "Eifel".

The lap is OpenStreetMap's relation 38566 (Nürburgring Nordschleife), 53 `highway=raceway` ways
stitched in driving order and kept in drive/tracks/eifel.geojson — the real 20.8 km loop, run
clockwise on a north-up map as the `oneway=yes` ways have it. Every segment's real `width` tag
sets the road's width there. The heights are the Terrain Tiles at zoom 15 (about 3 m a pixel),
so the real climbs, drops and crests are in the road; the cross-slope of the same tiles gives the
banking, which is what makes the Karussell a bowl. No geometry is invented.

The look is the forest the Ring runs through: `natural=wood` / `landuse=forest` polygons from
OpenStreetMap become the trees and the darker lawn, grass verges run from the white line to the
barrier, and the barriers stand close to the road (`lowBarriers` in the data makes world.js draw
the low parapet and rail instead of the tall catch fence). Graffiti is sprayed on the tarmac of a
few straights by js/eifel.js. No buildings, no grandstands; the sponsors are the usual three.

Run from the repository root:

    python drive/tools/build-eifel.py

Options: --dem DIR for the Terrain Tiles (terrain_15_<x>_<y>.png, downloaded if missing),
--osm FILE the merged OSM dump (nodes/ways/rels) for the woods, --tree-tiles DIR the OSM tiles
scanned for `natural=tree` nodes, --out FILE.

Sources: OpenStreetMap for the raceway, the widths, the corner names and the forest,
(c) OpenStreetMap contributors (ODbL); Terrain Tiles for the heights, AWS Open Data.
"""
import argparse
import importlib.util
import json
import math
import sys
import tempfile
from pathlib import Path

import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen2', Path(__file__).with_name('build-rouen2.py'))
r2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(r2)
br, ba = r2.br, r2.ba  # build-rouen.py and build-auckland.py, which this moves to the Eifel

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/eifel.geojson'

# the frame: x = metres east, z = metres south of the lap's middle
LON0, LAT0 = 6.96145, 50.3537
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 111210.0
ba.GRID = br.GRID = 10.0
ba.AROUND = br.AROUND = 140.0
ba.WATER, ba.SEABED = -60.0, -60.0   # no water anywhere near: the land runs on under it all
br.ZOOM = 15                          # ~3 m a pixel: enough to read the Karussell's bowl
ba.RUNOFFS = []                       # the barriers stand close to the road all round

VERGE = 6.0          # m of grass run-off from the white line to the barrier
STEEPEST = 0.205     # no ramp steeper than this (the real road stays under it)
SMOOTH = 10.0        # heights are smoothed over this many points (20 m): DEM noise goes, crests stay
BANK_MAX = 0.13      # rad, about 7.5°: the Karussell bowl's cross-slope, capped
BANKS = ('Karussell', 'Mini-Karussell')  # the banked bowls: banking comes from the DEM there only
TREES_WITHIN = 320.0  # m from the road the forest is drawn
TREE_GRID = 15.0     # m between sampled trees in the woods
TREE_CAP = 9000
CREDIT = '© OpenStreetMap contributors · Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers'


def xz(lon, lat):
    return np.array(ba.to_xz(lon, lat), float)


def lap_from_design():
    """The stitched Nordschleife from the geojson, as [(lon, lat), ...], and each segment's
    name, width and start metre, in driving order."""
    geo = json.loads(DESIGN.read_text(encoding='utf-8'))
    loop, segs = [], []
    for f in geo['features']:
        if f['properties'].get('kind') != 'segment':
            continue
        p = f['properties']
        coords = [tuple(c) for c in f['geometry']['coordinates']]
        if loop and loop[-1] == coords[0]:
            coords = coords[1:]
        segs.append({'name': p.get('name'), 'width': p.get('width'), 'at': p.get('at', 0.0), 'n': len(coords)})
        loop += coords
    return loop, segs


class DemTerrain:
    """The bare ground: straight from the Terrain Tiles, land everywhere."""

    def __init__(self, dem):
        self.dem = dem

    def on_land(self, x, z):
        return np.ones(np.shape(np.asarray(x, float)), bool)

    def __call__(self, x, z):
        return self.dem(x, z)


def smooth_heights(height, step):
    """Caps the steepest pitches at STEEPEST, then takes the DEM's pixel steps out of the road."""
    h = height.copy()
    for i in range(2000):
        rise = np.roll(h, -1) - h
        over = np.clip(np.abs(rise) - STEEPEST * step, 0, None) * np.sign(rise)
        if np.abs(over).max() < 1e-4:
            break
        h += 0.25 * over - 0.25 * np.roll(over, 1)
        if i % 50 == 0:
            h = gaussian_filter1d(h, 1.0, mode='wrap', truncate=3)
    return gaussian_filter1d(h, SMOOTH, mode='wrap', truncate=4)


def smooth_widths(width):
    """Eases the width changes, so the road never pinches by more than a metre over 40 m."""
    w = gaussian_filter1d(width, 10, mode='wrap', truncate=4)
    for _ in range(4):  # a ramp, not a step, wherever one stretch is narrower than the next
        w = np.minimum(w, np.roll(w, -20) + 0.9)
    return gaussian_filter1d(w, 3, mode='wrap', truncate=4)


def cross_banks(points, half, dem, segs, seg_at, s_of, total):
    """The banking, from the DEM's cross-slope across the tarmac, only over the banked bowls
    (the Karussell and the Mini-Karussell): elsewhere the road is level, and the trees on the
    hillsides would read as banking if we measured them."""
    n = len(points)
    t, right = ba.frame(points)
    off = half + 1.5
    hR = dem(*(points + right * off[:, None]).T)
    hL = dem(*(points - right * off[:, None]).T)
    raw = np.arctan2(hR - hL, 2 * off)
    bank = np.zeros(n)
    for k, s in enumerate(segs):
        if s['name'] not in BANKS:
            continue
        start = seg_at[k] - 40  # ease in over 40 m before the bowl
        end = (seg_at[k + 1] if k + 1 < len(segs) else total) + 40
        w = np.minimum(np.clip(np.mod(s_of - start, total) / 40, 0, 1),
                       np.clip(np.mod(end - s_of, total) / 40, 0, 1))
        bank += raw * w
    return np.clip(gaussian_filter1d(bank, 6, mode='wrap', truncate=4), -BANK_MAX, BANK_MAX)


def woods(osm, points, width, height_at):
    """[x, y, z, height, crown] for the forest: OpenStreetMap's wood polygons sampled on a grid
    beside the road, plus the mapped individual trees."""
    nodes = {int(k): tuple(v) for k, v in osm['nodes'].items()}
    rings = []
    for refs, tags in osm['ways'].values():
        if tags.get('natural') == 'wood' or tags.get('landuse') == 'forest':
            if len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
                rings.append(Polygon([ba.to_xz(*nodes[r]) for r in refs]).buffer(0))
    forest = unary_union(rings) if rings else None
    if forest is not None:
        shapely.prepare(forest)
    near = cKDTree(points)
    rnd = np.random.default_rng(11)
    out = []

    def plant(x, z, tall, crown):
        d, i = near.query((x, z))
        if d < width[i] + 3.0 or d > TREES_WITHIN:
            return
        out.append([ba.number(x), ba.number(height_at(x, z) - 0.2), ba.number(z), ba.number(tall), ba.number(crown)])

    if forest is not None:
        lo, hi = points.min(0) - TREES_WITHIN, points.max(0) + TREES_WITHIN
        gx, gz = np.meshgrid(np.arange(lo[0], hi[0], TREE_GRID), np.arange(lo[1], hi[1], TREE_GRID))
        px = gx.ravel() + rnd.uniform(-0.4, 0.4, gx.size) * TREE_GRID
        pz = gz.ravel() + rnd.uniform(-0.4, 0.4, gz.size) * TREE_GRID
        inside = shapely.contains_xy(forest, px, pz)
        for x, z in zip(px[inside], pz[inside]):
            size = rnd.uniform(0, 1)
            plant(float(x), float(z), 9 + 8 * size, 2.2 + 1.6 * size)
    if len(out) > TREE_CAP:  # keep the frame rate: a seeded thinning of the same forest
        keep = rnd.choice(len(out), TREE_CAP, replace=False)
        out = [out[i] for i in sorted(keep)]
    return out, forest


def tree_nodes(tree_tiles, points, width, height_at):
    """[lon, lat, tags] of the mapped trees, planted where they stand."""
    near = cKDTree(points)
    out = []
    seen = set()
    for path in sorted(Path(tree_tiles).glob('osm_*.json')):
        for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
            if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree' and e['id'] not in seen:
                seen.add(e['id'])
                x, z = ba.to_xz(e['lon'], e['lat'])
                d, i = near.query((x, z))
                if d < width[i] + 2.5 or d > 150:
                    continue
                tall = br.metres(e['tags'].get('height'), float(8 + (e['id'] % 7)))
                out.append([ba.number(x), ba.number(height_at(x, z) - 0.2), ba.number(z),
                            ba.number(min(max(tall, 4), 20)), ba.number(2.2 + (e['id'] % 5) * 0.4)])
    return out


def greens(forest, grid):
    """The wood polygons as runs of ground vertices, so the forest floor is lawn-dark."""
    if forest is None:
        return []
    x0, z0, cols, rows, _ = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    mask = shapely.contains_xy(forest, gx, gz).ravel()
    edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
    return [int(v) for a, b in zip(edges[::2], edges[1::2]) for v in (a, b - a)]


def graffiti_stretches(points, width, height, rnd, count=10):
    """Runs of road points for js/eifel.js to spray tags on: long, straight, seeded picks."""
    r = ba.radius(points)
    n = len(points)
    straight = r > 500
    # stretches of at least 120 m of straight
    runs, i = [], 0
    while i < n:
        if straight[i]:
            j = i
            while j < n and straight[j % n]:
                j += 1
            if (j - i) * ba.STEP >= 120:
                runs.append((i, min(j, i + n)))
            i = j
        else:
            i += 1
    picks = sorted(rnd.choice(len(runs), min(count, len(runs)), replace=False)) if runs else []
    out = []
    t, right = ba.frame(points)
    for k in picks:
        a, b = runs[k]
        length = min(150, (b - a) * ba.STEP - 20)
        a = a + int(10 / ba.STEP)
        b = min(b, a + int(length / ba.STEP))
        road = []
        for i in range(a, b, 2):  # every 4 m
            road += [ba.number(points[i][0], 2), ba.number(height[i], 3), ba.number(points[i][1], 2),
                     ba.number(width[i], 2), ba.number(right[i][0], 3), ba.number(right[i][1], 3)]
        out.append({'kind': 'graffiti', 'x': 0, 'y': 0, 'z': 0, 'road': road})
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--dem', type=Path, default=Path(tempfile.gettempdir()) / 'dord-eifel-dem')
    parser.add_argument('--osm', type=Path, default=Path(tempfile.gettempdir()) / 'dord-eifel-osm.json')
    parser.add_argument('--tree-tiles', type=Path, default=Path(tempfile.gettempdir()) / 'dord-eifel-t')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/eifel.json')
    args = parser.parse_args()
    args.dem.mkdir(parents=True, exist_ok=True)

    loop, segs = lap_from_design()
    raw = np.array([ba.to_xz(*p) for p in loop])  # x east, z south
    points = ba.resample(raw, ba.STEP)
    n = len(points)

    # each point's segment: its width (the real `width` tag) and name
    seg_at = np.array([s['at'] for s in segs])
    seg_w = np.maximum([float(s['width'] or 8.5) for s in segs], 11.0)  # the road is at least 11 m wide, whatever the tag says
    seg_name = [s['name'] for s in segs]
    total = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    s_of = np.arange(n) * total / n
    seg_i = np.searchsorted(seg_at, s_of, side='right') - 1
    seg_i = np.clip(seg_i, 0, len(segs) - 1)
    half = seg_w[seg_i] / 2

    dem = br.Dem(args.dem)
    terrain = DemTerrain(dem)
    height = smooth_heights(dem(*points.T), ba.STEP)
    width = smooth_widths(half + VERGE)
    bank = cross_banks(points, half, dem, segs, seg_at, s_of, total)

    runs = ba.run_offs(points)
    grid = ba.ground_grid(points, width, height, terrain, [], runs)
    x0, z0, cols, rows, y = grid

    def height_at(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c]) / 10

    osm = json.loads(args.osm.read_text(encoding='utf-8'))
    trees, forest = woods(osm, points, width, height_at)
    trees += tree_nodes(args.tree_tiles, points, width, height_at)

    rnd = np.random.default_rng(5)
    landmarks = graffiti_stretches(points, width, height, rnd)

    places = [['Start/Finish', 0]]
    for k, name in enumerate(seg_name):
        if name and (not places or places[-1][0] != name):
            places.append([name, int(round(seg_at[k] / total * n)) % n])
    places.sort(key=lambda p: p[1])

    data = {
        'id': 'eifel',
        'name': 'Eifel',
        'credit': CREDIT,
        'country': True,
        'verge': 'grass',
        'margin': VERGE,
        'kerbRadius': 70,  # corners up to 70 m radius get kerbs
        'water': ba.WATER,
        'lowBarriers': True,
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2), ba.number(b, 4)]
                             for (x, z), h, w, b in zip(points, height, width, bank)]},
        'places': places,
        'runoffs': runs,
        'bridges': [],
        'under': [],
        'tunnels': [],
        'buildings': [],
        'timber': [],
        'trees': trees,
        'landmarks': landmarks,
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'green': greens(forest, grid)},
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    grade = np.gradient(height) / ba.STEP
    step2 = np.abs(np.roll(height, 1) - 2 * height + np.roll(height, -1))
    pinch = (width - np.roll(width, -20)).max()
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {total:.0f} m, {n} points, road {height.min():.1f} to {height.max():.1f} m '
          f'({height.max() - height.min():.0f} m of climbing), steepest {np.abs(grade).max() * 100:.1f}%, '
          f'biggest step {step2.max():.4f}, biggest pinch over 40 m {pinch:.2f} m')
    print(f'bank {np.degrees(bank.min()):.1f} to {np.degrees(bank.max()):.1f} deg, '
          f'half-width {half.min():.1f} to {half.max():.1f} m (road {2 * half.min():.1f} to {2 * half.max():.1f} m)')
    print(f'ground {cols} x {rows}, {len(trees)} trees, {len(landmarks)} graffiti stretches, {len(places)} places')
    print('places:', ', '.join(f'{name} {i * total / n:.0f}' for name, i in places))
    for nm in BANKS:
        kar = [k for k, name in enumerate(seg_name) if name == nm][0]
        i0 = int(seg_at[kar] / total * n)
        print(f'{nm} bank {np.degrees(bank[i0:i0 + 100]).min():.1f} to {np.degrees(bank[i0:i0 + 100]).max():.1f} deg')


if __name__ == '__main__':
    main()
