#!/usr/bin/env python3
"""Builds drive/public/data/wellington.json, the Wellington street circuit of DORD Drive.

Along Oriental Bay, past the Embassy Theatre, up Majoribanks and Palliser over Mount Victoria, past
the lookout and down again by Hataitai Road and Grafton Road. drive/tracks/wellington.geojson holds
the lap as a line down the middle of the streets (open it in geojson.io, move a point and run this
again), with the start line and the widths as points beside it.

Run from the repository root:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-wellington.py

Options: --cache DIR for the downloads (about 180 MB, default: dord-wellington in the temp
folder), --out FILE.

Sources: OpenStreetMap for the streets, buildings, parks, trees, piers and the coastline,
(c) OpenStreetMap contributors (ODbL); LINZ's 1 m LiDAR heights of Wellington (2025, CC BY 4.0),
from nz-elevation on AWS Open Data, and Terrain Tiles for the hills far off.
"""
import argparse
import importlib.util
import json
import math
import sys
import tempfile
from pathlib import Path

import numpy as np
import rasterio
import shapely
from pyproj import Transformer
from scipy.ndimage import gaussian_filter, gaussian_filter1d, maximum_filter1d, minimum_filter, minimum_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen2', Path(__file__).with_name('build-rouen2.py'))
r2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(r2)  # its layout of straights and corners, moved below to Wellington
br, ba = r2.br, r2.ba

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/wellington.geojson'
LINZ = 'https://nz-elevation.s3-ap-southeast-2.amazonaws.com/wellington/wellington-city_2025/dem_1m/2193/{}.tiff'
SHEETS = ('BQ31_10000_0204', 'BQ31_10000_0304')  # the two under the lap

ba.LON0, ba.LAT0, ba.M_PER_LON, ba.M_PER_LAT = 174.782, -41.290, 83655.0, 111030.0
ba.GRID = br.GRID = 5.0
ba.AROUND = br.AROUND = 300.0
ba.WATER, ba.SEABED = 0.0, -3.0
ba.RUNOFFS = []
br.ZOOM = 14
QUAY = 2.0                  # the lowest the shore stands above the harbour: the sea wall
HILLS, HILL_STEP = 2800.0, 60.0
NARROWEST = 5.0             # centre line to barrier
CREDIT = '© OpenStreetMap contributors · Elevation: LINZ, CC BY 4.0'
STEEPEST = 0.21             # the real streets reach as much
SHARPEST = 0.007            # most change of slope per metre, on the summits and in the dips
# the roads read for the streets' names
ROADS = ba.ROADS


def xz(lon, lat):
    return np.array(ba.to_xz(lon, lat), float)


def piers(nodes, ways, water):
    """The mapped piers that stand out over the water, as rings."""
    out = []
    for refs, t in ways.values():
        if t.get('man_made') == 'pier' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            over = Polygon(br.ring_xz(refs, nodes)).buffer(0).intersection(water)
            out += [np.array(g.simplify(1).exterior.coords)[:-1] for g in getattr(over, 'geoms', [over])
                    if g.geom_type == 'Polygon' and g.area > 60]
    return out


def gentle(height, step):
    """Takes the steepest pitches down to STEEPEST and rounds off the sharpest crests and dips,
    keeping the hills."""
    h = height.copy()
    for _ in range(4000):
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


def greens(nodes, ways, rels, grid):
    """Mapped parks and grass, as runs of ground vertices for city.js."""
    x0, z0, cols, rows, _ = grid

    def park(tags):
        return tags.get('leisure') in ('park', 'garden', 'common') \
            or tags.get('landuse') in ('grass', 'meadow', 'forest', 'recreation_ground') \
            or tags.get('natural') in ('wood', 'grassland', 'scrub')

    areas = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, tags in ways.values()
             if park(tags) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    for members, tags in rels.values():
        if park(tags) and tags.get('type') == 'multipolygon':
            lines = [LineString(np.c_[br.to_xz(*np.array([nodes[r] for r in ways[m['ref']][0]]).T)])
                     for m in members if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner'
                     and all(r in nodes for r in ways[m['ref']][0])]
            areas += list(polygonize(unary_union(lines))) if lines else []
    if not areas:
        return []
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    green = unary_union(areas)
    shapely.prepare(green)
    mask = shapely.contains_xy(green, gx, gz).ravel()
    edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
    return [int(v) for a, b in zip(edges[::2], edges[1::2]) for v in (a, b - a)]


class Survey:
    """Heights: LINZ's bare-earth LiDAR near the lap, Terrain Tiles beyond it (and on the sea)."""

    def __init__(self, cache):
        self.sheets = []
        for name in SHEETS:
            with rasterio.open(ba.fetch(LINZ.format(name), cache / f'{name}.tiff')) as ds:
                self.sheets.append((ds.read(1), ~ds.transform))
        self.to_nztm = Transformer.from_crs(4326, 2193, always_xy=True)
        self.far = br.Dem(cache)

    def __call__(self, x, z):
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        east, north = (np.asarray(v) for v in self.to_nztm.transform(*ba.to_lonlat(x, z)))
        out = np.full(x.shape, np.nan)
        for a, inverse in self.sheets:
            col, row = inverse * (east, north)
            col, row = col - 0.5, row - 0.5
            inside = (col >= 0) & (row >= 0) & (col < a.shape[1] - 1) & (row < a.shape[0] - 1) & np.isnan(out)
            c, r = np.floor(np.where(inside, col, 0)).astype(int), np.floor(np.where(inside, row, 0)).astype(int)
            fc, fr = col - c, row - r
            corners = [a[r, c], a[r, c + 1], a[r + 1, c], a[r + 1, c + 1]]
            good = inside & np.all([v > -100 for v in corners], axis=0)  # -9999 where there is no ground
            h = (corners[0] * (1 - fc) * (1 - fr) + corners[1] * fc * (1 - fr)
                 + corners[2] * (1 - fc) * fr + corners[3] * fc * fr)
            out = np.where(good, h, out)
        missing = np.isnan(out)
        if missing.any():
            out = np.where(missing, 0, out)
            out[missing] = np.maximum(self.far(x[missing], z[missing]), -3)
        return out


class Terrain(br.Terrain):
    """The ground: the LiDAR is bare earth, so it is only smoothed; the shore stands a quay high."""

    def __init__(self, dem, water, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + ba.GRID, ba.GRID), np.arange(z0, z1 + ba.GRID, ba.GRID))
        h = dem(gx, gz)
        land = ~shapely.contains_xy(water, gx, gz)
        weight = gaussian_filter(land.astype(float), 1.2)
        smooth = gaussian_filter(np.where(land, h, 0), 1.2) / np.maximum(weight, 1e-6)
        self.h = np.maximum(smooth, QUAY)


def harbour(nodes, ways, lo, hi):
    """The sea: the pieces the mapped coast cuts the frame into that lie on its right-hand side,
    which is how OpenStreetMap draws a coast, and the ponds."""
    lines = [np.c_[br.to_xz(*np.array([nodes[r] for r in refs]).T)]
             for refs, t in ways.values() if t.get('natural') == 'coastline' and all(r in nodes for r in refs)]
    frame = box(lo[0], lo[1], hi[0], hi[1])
    pieces = list(polygonize(unary_union([frame.boundary, *(LineString(l) for l in lines)])))
    tree = STRtree(pieces)
    votes = np.zeros(len(pieces))
    for line in lines:
        for a, b in zip(line, line[1:]):
            d = b - a
            length = np.linalg.norm(d)
            if length < 2:
                continue
            right = np.array([-d[1], d[0]]) / length  # x east, z south: right of travel
            for side, say in ((1, 1), (-1, -1)):
                p = Point((a + b) / 2 + right * side * 1.0)
                for k in tree.query(p, predicate='within'):
                    votes[k] += say * min(length, 30)
    sea = [p for p, v in zip(pieces, votes) if v > 0]
    ponds = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, t in ways.values()
             if t.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    return shapely.make_valid(unary_union([*sea, *ponds]))


def street_names(points, nodes, ways):
    """The named street each track point is on: the nearest one running the same way."""
    spots, names, ways_of = [], [], []
    for refs, t in ways.values():
        if t.get('highway') not in ROADS or not t.get('name'):
            continue
        line = [xz(*nodes[r]) for r in refs if r in nodes]
        for a, b in zip(line, line[1:]):
            k = max(1, int(np.linalg.norm(b - a) / 2))
            d = (b - a) / max(np.linalg.norm(b - a), 1e-9)
            for j in range(k):
                spots.append(a + (b - a) * j / k)
                names.append(t['name'])
                ways_of.append(d)
    tree = cKDTree(spots)
    heading = np.roll(points, -3, 0) - np.roll(points, 3, 0)
    heading /= np.linalg.norm(heading, axis=1)[:, None]
    out = []
    for p, h in zip(points, heading):
        near = tree.query_ball_point(p, 22)
        aligned = [i for i in near if abs(ways_of[i] @ h) > 0.8] or near
        out.append(names[min(aligned, key=lambda i: np.linalg.norm(spots[i] - p))] if aligned else None)
    return out


def widths(points, keys):
    """The design's widths, eased, narrower where bends are tight or two parts of the lap pass close."""
    w = r2.along(points, keys)
    w = np.minimum(w, np.maximum(ba.radius(points) - 2, NARROWEST))
    tree = cKDTree(points)
    n = len(points)
    for i, near in enumerate(tree.query_ball_point(points, 22)):
        arc = [min(abs(j - i), n - abs(j - i)) * ba.STEP for j in near]
        other = [np.linalg.norm(points[j] - points[i]) for j, far in zip(near, arc) if far > 60]
        if other:
            w[i] = min(w[i], max(min(other) / 2 - 0.8, NARROWEST))
    return gaussian_filter1d(minimum_filter1d(w, 11, mode='wrap'), 4, mode='wrap')


def woods(nodes, ways, rels, everything, water, points, width, height_at, most=2600, seed=11):
    """Trees of the Town Belt and the parks: scattered through the mapped woods beside the road."""
    def wooded(t):
        return t.get('natural') in ('wood', 'scrub') or t.get('landuse') == 'forest'

    areas = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, t in ways.values()
             if wooded(t) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    for members, t in rels.values():
        if wooded(t) and t.get('type') == 'multipolygon':
            lines = [LineString(np.c_[br.to_xz(*np.array([nodes[r] for r in ways[m['ref']][0]]).T)])
                     for m in members if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner'
                     and all(r in nodes for r in ways[m['ref']][0])]
            areas += list(polygonize(unary_union(lines))) if lines else []
    if not areas:
        return []
    belt = unary_union(areas)
    shapely.prepare(belt)
    rnd = np.random.default_rng(seed)
    near = cKDTree(points)
    lo, hi = points.min(0) - 90, points.max(0) + 90
    gx, gz = np.meshgrid(np.arange(lo[0], hi[0], 7.5), np.arange(lo[1], hi[1], 7.5))
    at = np.c_[gx.ravel(), gz.ravel()] + rnd.uniform(-2.5, 2.5, (gx.size, 2))
    at = at[shapely.contains_xy(belt, at[:, 0], at[:, 1])]
    dist, i = near.query(at)
    keep = (dist > width[i] + 4.5) & (dist < 80) & ~shapely.contains_xy(water, at[:, 0], at[:, 1])
    at, dist = at[keep], dist[keep]
    # the near ones first: what you drive past matters more than what is far off
    order = np.argsort(dist + rnd.uniform(0, 25, len(dist)))
    out = []
    for k in order:
        if len(out) >= most:
            break
        x, z = at[k]
        if len(everything.tree.query(Point(x, z).buffer(2.5), predicate='intersects')):
            continue
        out.append([ba.number(x), ba.number(height_at(x, z) - 0.3), ba.number(z),
                    ba.number(rnd.uniform(7, 12)), ba.number(rnd.uniform(2.4, 3.8))])
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-wellington')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/wellington.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    features = json.loads(DESIGN.read_text(encoding='utf-8'))['features']
    lap = next(f for f in features if f['geometry']['type'] == 'LineString')['geometry']['coordinates']
    if lap[0] == lap[-1]:
        lap = lap[:-1]
    drawn = np.array([xz(*c) for c in lap])
    spots = {}
    for f in features:
        if f['geometry']['type'] == 'Point':
            spots.setdefault(f['properties']['kind'], []).append({**f['properties'], 'at': xz(*f['geometry']['coordinates'])})

    nodes, ways, rels = br.load_osm(np.array(lap), args.cache)
    lo, hi = drawn.min(0) - ba.AROUND - 150, drawn.max(0) + ba.AROUND + 150
    water = harbour(nodes, ways, lo, hi)
    dem = Survey(args.cache)
    terrain = Terrain(dem, water, *lo, *hi)

    prints = br.footprints(nodes, ways, rels)
    near_lap = LineString(np.vstack([drawn, drawn[0]]))
    walls = br.Footprints([(3.0, 0.0, rings, False) for _, tags, rings in prints
                           if tags.get('building') != 'roof' and near_lap.distance(Polygon(rings[0])) < 30
                           and br.metres(tags.get('layer'), 0) >= 0])
    # the line down the streets, rounded off, clear of the walls
    points = ba.elastic_band(ba.resample(drawn, 1.0), walls, min_radius=12.5, clear=7.0)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)

    names = street_names(points, nodes, ways)
    streets = [{'name': name} for name in names]
    height = gentle(ba.road_heights(points, terrain, streets), ba.STEP)
    width = widths(points, [(w['at'], w['half']) for w in spots['width']])

    outline = LineString(np.vstack([points, points[0]]))
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    items = []
    for key, tags, rings in prints:
        if key in stood_in or tags.get('building') == 'roof' or tags.get('location') == 'underground' \
                or br.metres(tags.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        h = br.height_of(tags, key)
        if tags.get('building') in ('yes', 'house', 'residential', None) and h > 9 and 'height' not in tags \
                and 'building:levels' not in tags and poly.area < 260:
            h = 5.5 + 3 * ((key * 2654435761) % 1000) / 1000  # a small unmapped one is a house
        far = outline.distance(poly)
        if poly.area < 12 or (far > 230 and not (h >= 40 and far < 900)):
            continue
        items.append((max(h, 2.5), br.metres(tags.get('min_height'), 0.0), rings,
                      tags.get('building') in ('house', 'detached')))
    everything = br.Footprints(items)

    grid = ba.ground_grid(points, width, height, terrain, [], [])
    x0, z0, cols, rows, y = grid
    ground = terrain(*points.T)
    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)

    def height_at(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    # Mount Victoria's wooden houses, each its own colour
    centre_line = cKDTree(points)
    painted = []
    for k, source in enumerate(chosen):
        h, _, rings, _ = everything.items[source]
        middle = rings[0].mean(0)
        if h <= 11 and Polygon(rings[0]).area < 300 and centre_line.query(middle)[0] < 100 \
                and (height_at(*middle) > 9 or middle[0] > 150):
            painted.append(k)

    trees = r2.trees(r2.tree_nodes(args.cache), everything, water, points, width, [], height_at, [])
    trees += woods(nodes, ways, rels, everything, water, points, width, height_at)

    def flat(ring, closed=True):
        ring = np.round(np.asarray(ring, float), 1)
        return [ba.number(v) for p in (ring[:-1] if closed else ring) for v in p]

    def placed(kind, lon, lat, **more):
        x, z = xz(lon, lat)
        return {'kind': kind, 'x': ba.number(x), 'y': ba.number(max(height_at(x, z), 0)), 'z': ba.number(z), **more}

    def pines(spacing=16.0):
        """Norfolk pines along Oriental Parade, just behind the barriers on both sides."""
        out = []
        tangent = np.roll(points, -1, 0) - np.roll(points, 1, 0)
        tangent /= np.linalg.norm(tangent, axis=1)[:, None]
        right = np.c_[-tangent[:, 1], tangent[:, 0]]
        for i in range(0, len(points), int(spacing / ba.STEP)):
            if names[i] != 'Oriental Parade':
                continue
            for side in (-1, 1):
                p = points[i] + side * (width[i] + 3.0) * right[i]
                here = Point(*p)
                if centre_line.query(p)[0] < width[i] + 2.5 or water.contains(here) \
                        or len(everything.tree.query(here.buffer(2.0), predicate='intersects')):
                    continue
                out += [ba.number(p[0]), ba.number(height_at(*p)), ba.number(p[1]), ba.number(11 + (i * 7 % 5) * 0.8)]
        return out

    def boats(count=46, seed=5):
        """Yachts riding at their moorings off the boat sheds and Oriental Bay."""
        rnd = np.random.default_rng(seed)
        out = []
        for lon, lat, spread, share in ((174.7853, -41.2908, 45, 0.6), (174.7905, -41.2892, 120, 0.4)):
            cx, cz = xz(lon, lat)
            tries = 0
            made = 0
            while made < count * share and tries < 2000:
                tries += 1
                x, z = cx + rnd.uniform(-spread, spread), cz + rnd.uniform(-spread, spread)
                here = Point(x, z)
                if not water.contains(here) or water.boundary.distance(here) < 7 \
                        or any(math.hypot(x - a, z - b) < 8 for a, b in zip(out[::3], out[1::3])):
                    continue
                out += [ba.number(x), ba.number(z), ba.number(float(rnd.uniform(0, 3.14)), 2)]
                made += 1
        return out

    landmarks = [
        {'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [ba.number(v) for q in p['r'] for v in q], 'y0': ba.number(p['y0']), 'y1': ba.number(p['y1']),
             **({'h': ba.number(p['h'])} if 'h' in p else {}),
             **({'g': [ba.number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]},
        {'kind': 'piers', 'x': 0, 'y': 0, 'z': 0, 'rings': [flat(r, closed=False) for r in piers(nodes, ways, water)]},
        {'kind': 'carter', 'x': ba.number(xz(174.79437, -41.2898)[0]), 'y': 0, 'z': ba.number(xz(174.79437, -41.2898)[1])},
        placed('lookout', 174.79432, -41.29604),
        placed('byrd', 174.79366, -41.29702),
        placed('embassy', 174.784119, -41.29412),   # the theatre's corner, at the street
        {'kind': 'pines', 'x': 0, 'y': 0, 'z': 0, 'at': pines()},
        {'kind': 'yachts', 'x': 0, 'y': 0, 'z': 0, 'at': boats()},
    ]

    # distant ground, and the harbour's outline out to the edge of it
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    wide = harbour(nodes, ways, (-HILLS, -HILLS), (HILLS, HILLS))
    far = np.where(shapely.contains_xy(wide, mx, mz), 0, np.maximum(br.Dem(args.cache)(mx, mz), 0))
    far = gaussian_filter(minimum_filter(far, 3), 1)
    shown = wide.intersection(box(-HILLS, -HILLS, HILLS, HILLS)).simplify(1.5)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    places = []
    for name, i in ba.places(streets):
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'wellington',
        'name': 'Wellington',
        'credit': CREDIT,
        'water': ba.number(ba.WATER),
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': [],
        'under': [],
        'runoffs': [],
        'tunnels': [],
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]] for v in buildings],
        'victorian': painted,
        'trees': trees,
        'landmarks': landmarks,
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [], 'green': greens(nodes, ways, rels, grid)},
        'river': [[flat(p.exterior.coords)] + [flat(h.coords) for h in p.interiors] for p in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap_length = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    grade = (np.roll(height, -1) - height) / ba.STEP
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap_length:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, steepest {np.abs(grade).max() * 100:.1f}%, '
          f'half-width {width.min():.1f} to {width.max():.1f} m')
    worst = int(np.argmax(np.abs(height - ground)))
    print(f'road above the ground by at most {(height - ground).max():.1f} m, below it by {(ground - height).max():.1f} m '
          f'(worst at {worst * ba.STEP:.0f} m, {names[worst]})')
    print(f'{len(buildings)} buildings ({len(painted)} painted), {len(parts)} landmark parts, {len(trees)} trees, '
          f'ground {cols} x {rows}, {len(pieces)} water pieces, footprints dropped {len(dropped)}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))


if __name__ == '__main__':
    main()
