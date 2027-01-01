#!/usr/bin/env python3
"""Builds drive/public/data/sanfrancisco.json, the San Francisco lap of DORD Drive: north over the
Golden Gate, a squiggle on the Marin headlands, back south over it and a squiggle in the Presidio.

drive/tracks/sanfrancisco.geojson holds the lap as straights that meet at corners, each with a
radius, with the widths, the start line and the two ends of the bridge as points beside it. Open it
in geojson.io, move a point and run this again.

Run from the repository root:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-sanfrancisco.py

Options: --cache DIR for the downloads (default: dord-sanfrancisco in the temp folder), --out FILE.

Sources: OpenStreetMap for buildings, parks, woods and trees, (c) OpenStreetMap contributors
(ODbL); Terrain Tiles for the heights and the shore, which in the United States are the
Geological Survey's 3DEP. The road itself is made up: it is not the streets that are there.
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
from rasterio import features as raster
from rasterio.transform import Affine
from scipy.ndimage import gaussian_filter, gaussian_filter1d, maximum_filter1d, minimum_filter
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, shape
from shapely.ops import polygonize, unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen2', Path(__file__).with_name('build-rouen2.py'))
r2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(r2)
br, ba = r2.br, r2.ba  # build-rouen.py and build-auckland.py, which this moves to San Francisco

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/sanfrancisco.geojson'

ba.LON0, ba.LAT0, ba.M_PER_LON, ba.M_PER_LAT = -122.4785, 37.820, 87940.0, 110990.0
ba.GRID = br.GRID = 8.0
ba.AROUND = br.AROUND = 320.0
ba.WATER, ba.SEABED = 0.0, -3.0
ba.SMOOTH = 25
br.ZOOM = 14
ba.RUNOFFS = []
QUAY = 3.0                  # the lowest the shore stands above the water
STEEPEST = 0.09             # no steeper: the headlands are cut into, the dips filled
SHARPEST = 0.0025           # most change of slope per metre, on the summits and in the dips
BANK = 110.0                # metres over which the ground eases from the road to the hillside
FLOOR = 57.0                # the road on land stays up here, level with the deck, and the ground is filled to it
HILLS, HILL_STEP = 4200.0, 70.0
# the deck's height, metres along the bridge from its south end
DECK = ((-105.0, 62.0), (400.0, 69.0), (1200.0, 74.0), (2000.0, 69.0), (2330.0, 65.0))
CREDIT = '© OpenStreetMap contributors · Elevation: U.S. Geological Survey 3DEP'


class Terrain(br.Terrain):
    """The ground: the survey here is bare earth, so it is only smoothed, never cut down."""

    def __init__(self, dem, water, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + ba.GRID, ba.GRID), np.arange(z0, z1 + ba.GRID, ba.GRID))
        h = dem(gx, gz)
        land = ~shapely.contains_xy(water, gx, gz)
        weight = gaussian_filter(land.astype(float), 1.4)
        smooth = gaussian_filter(np.where(land, h, 0), 1.4) / np.maximum(weight, 1e-6)
        self.h = np.maximum(smooth, QUAY)


def sea(dem, reach, step=10.0):
    """The Golden Gate and the ocean: wherever the heights are at sea level, as polygons."""
    axis = np.arange(-reach, reach + step, step)
    gx, gz = np.meshgrid(axis, axis)
    wet = (gaussian_filter(dem(gx, gz), 0.8) < 0.5).astype(np.uint8)
    place = Affine(step, 0, -reach - step / 2, 0, step, -reach - step / 2)
    parts = [shape(g) for g, v in raster.shapes(wet, mask=wet > 0, transform=place) if v]
    return shapely.make_valid(unary_union([p.simplify(step * 0.8) for p in parts if p.area > 4000]))


def gentle(height, step):
    """Takes the steepest pitches down to STEEPEST and rounds off the sharpest crests and dips."""
    h = height.copy()
    for _ in range(6000):
        rise = np.roll(h, -1) - h
        over = np.clip(np.abs(rise) - STEEPEST * step, 0, None) * np.sign(rise)
        bend = np.roll(h, -1) - 2 * h + np.roll(h, 1)
        sharp = np.abs(bend) > SHARPEST * step ** 2
        if not sharp.any() and np.abs(over).max() < 1e-3:
            break
        h += 0.25 * over - 0.25 * np.roll(over, 1)
        near = maximum_filter1d(sharp.astype(float), 9, mode='wrap') > 0
        h = np.where(near, gaussian_filter1d(h, 2, mode='wrap'), h)
    return h


def banks(grid, points, height, on_deck, terrain):
    """Eases the ground from the road out to the hillside, so that no cliff stands by the barrier."""
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    ashore = np.flatnonzero(~on_deck)
    dist, i = cKDTree(points[ashore]).query(np.c_[gx.ravel(), gz.ravel()])
    dist, road = dist.reshape(gx.shape), height[ashore][i].reshape(gx.shape) - 0.3
    t = np.clip((dist - 20) / BANK, 0, 1)
    eased = road + (y - road) * t * t * (3 - 2 * t)
    y = np.where(terrain.on_land(gx, gz) & (dist > 18), eased, y)
    return x0, z0, cols, rows, y


def areas(nodes, ways, rels, wanted):
    """The mapped areas whose tags pass `wanted`, as one shape."""
    out = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, tags in ways.values()
           if wanted(tags) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    for members, tags in rels.values():
        if wanted(tags) and tags.get('type') == 'multipolygon':
            lines = [LineString(np.c_[br.to_xz(*np.array([nodes[r] for r in ways[m['ref']][0]]).T)])
                     for m in members if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner'
                     and all(r in nodes for r in ways[m['ref']][0])]
            out += list(polygonize(unary_union(lines))) if lines else []
    return shapely.make_valid(unary_union(out)) if out else Polygon()


def greens(green, grid):
    """Mapped parks, woods and scrub, as runs of ground vertices for city.js."""
    x0, z0, cols, rows, _ = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    shapely.prepare(green)
    mask = shapely.contains_xy(green, gx, gz).ravel()
    edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
    return [int(v) for a, b in zip(edges[::2], edges[1::2]) for v in (a, b - a)]


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-sanfrancisco')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/sanfrancisco.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, _ = r2.layout(corners, radius, street, {})
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]

    drawn = np.c_[ba.to_lonlat(*points[::10].T)]
    nodes, ways, rels = br.load_osm(drawn, args.cache)
    dem = br.Dem(args.cache)
    water = sea(dem, HILLS)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = Terrain(dem, water, *lo, *hi)

    # the bridge: where each point is along it (a) and beside it (b)
    south, north = spots['bridge-south'][0]['at'], spots['bridge-north'][0]['at']
    long = float(np.linalg.norm(north - south))
    u = (north - south) / long
    a = (points - south) @ u + DECK[0][0]
    b = (points - south) @ np.array([-u[1], u[0]])
    bridge = (np.abs(b) < 30) & (a > DECK[0][0]) & (a < DECK[-1][0])

    land = ba.road_heights(points, terrain, [{}] * len(points))
    height = np.where(bridge, np.interp(a, *zip(*DECK)), np.maximum(land, FLOOR))
    height = gentle(height, ba.STEP)
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')

    deck = ba.decks(points, height, terrain, bridge)
    on_deck = np.zeros(len(points), bool)
    for i, j in deck:
        on_deck[np.arange(i, j + 1 + (len(points) if j < i else 0)) % len(points)] = True
    runs = []
    grid = banks(ba.ground_grid(points, width, height, terrain, deck, runs), points, height, on_deck, terrain)
    x0, z0, cols, rows, y = grid

    def height_at(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    outline = LineString(np.vstack([points, points[0]]))
    items = []
    for key, tags, rings in br.footprints(nodes, ways, rels):
        if tags.get('building') == 'roof' or tags.get('location') == 'underground' or br.metres(tags.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 12 or outline.distance(poly) > 260:
            continue
        items.append((max(br.height_of(tags, key), 2.5), br.metres(tags.get('min_height'), 0.0), rings,
                      tags.get('building') in ('house', 'detached')))
    everything = br.Footprints(items)
    buildings, dropped, _ = ba.building_list(everything, terrain, grid, points, width)

    # the mapped trees, and one here and there in every wood beside the road
    woods = areas(nodes, ways, rels, lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest')
    rnd = np.random.default_rng(11)
    shapely.prepare(woods)
    spread = []
    t, n = ba.frame(points)
    for i in range(0, len(points), 5):
        for side in (-1, 1):
            p = points[i] + side * (width[i] + 4 + rnd.random() * 34) * n[i] + (rnd.random(2) - 0.5) * 8
            if woods.contains(shapely.Point(*p)):
                lon, lat = ba.to_lonlat(*p)
                spread.append((float(lon), float(lat), {'natural': 'tree'}))
    trees = r2.trees(r2.tree_nodes(args.cache) + spread, everything, water, points, width, runs, height_at, [])

    def flat(ring, closed=True):
        ring = np.round(np.asarray(ring, float), 1)
        return [ba.number(v) for p in (ring[:-1] if closed else ring) for v in p]

    # the bridge's own steelwork, by hand in js/sanfrancisco.js: centred between the towers
    middle = south + u * (long / 2 + 10)
    bearing = math.degrees(math.atan2(u[0], -u[1]))
    # the steelwork follows the road as it came out, not as it was asked for
    way = np.flatnonzero(bridge & (b > 0))
    way = way[np.argsort(a[way])]
    profile = [[ba.number(s - (long / 2 + 10 + DECK[0][0])), ba.number(np.interp(s, a[way], height[way]))]
               for s in np.linspace(DECK[0][0], DECK[-1][0], 17)]
    alcatraz = np.array(ba.to_xz(-122.42297, 37.82670), float)
    landmarks = [
        {'kind': 'goldengate', 'x': ba.number(middle[0]), 'y': 0, 'z': ba.number(middle[1]), 'bearing': round(bearing, 1),
         'deck': profile, 'noPiers': ba.number(long)},
        {'kind': 'alcatraz', 'x': ba.number(alcatraz[0]), 'y': 0, 'z': ba.number(alcatraz[1])},
    ]

    # distant ground, and the water's outline out to the edge of it
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.where(shapely.contains_xy(water, mx, mz), 0, np.maximum(dem(mx, mz), 0))
    far = gaussian_filter(minimum_filter(far, 3), 1)
    shown = water.intersection(shapely.box(-HILLS, -HILLS, HILLS, HILLS)).simplify(6)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 2000]

    places = []
    for name, i in ba.places([{'name': name} for name in names]):
        if not places or places[-1][0] != name:
            places.append([name, i])

    def park(tags):
        return tags.get('leisure') in ('park', 'garden', 'common') \
            or tags.get('landuse') in ('grass', 'meadow', 'forest', 'recreation_ground') \
            or tags.get('natural') in ('wood', 'grassland', 'scrub')

    data = {
        'id': 'sanfrancisco',
        'name': 'San Francisco',
        'credit': CREDIT,
        'water': ba.number(ba.WATER),
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]] for v in buildings],
        'victorian': [],
        'trees': trees,
        'landmarks': landmarks,
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [],
                   'green': greens(areas(nodes, ways, rels, park), grid)},
        'river': [[flat(p.exterior.coords)] + [flat(h.coords) for h in p.interiors] for p in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    grade = (np.roll(height, -1) - height) / ba.STEP
    ground = terrain(*points.T)
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, steepest {np.abs(grade).max() * 100:.1f}%, '
          f'half-width {width.min():.1f} to {width.max():.1f} m')
    ashore = ~on_deck
    print(f'on land the road is at most {(height - ground)[ashore].max():.1f} m above the ground '
          f'and {(ground - height)[ashore].max():.1f} m below it')
    # two stretches that run into each other
    tree = cKDTree(points)
    close = [(i, j) for i, j in tree.query_pairs(float(2 * width.max() + 1))
             if min((i - j) % len(points), (j - i) % len(points)) * ba.STEP > 60
             and np.linalg.norm(points[i] - points[j]) < width[i] + width[j]]
    print(f'{len(close)} pairs of points closer than their barriers', sorted({(int(i * ba.STEP), int(j * ba.STEP)) for i, j in close})[:6])
    print(f'decks {[[int(v * ba.STEP) for v in d] for d in deck]}; {len(buildings)} buildings, {len(trees)} trees, '
          f'ground {cols} x {rows}, {len(pieces)} water pieces')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the road cuts them:', len(dropped))


if __name__ == '__main__':
    main()
