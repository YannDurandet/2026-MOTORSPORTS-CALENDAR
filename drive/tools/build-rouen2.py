#!/usr/bin/env python3
"""Builds drive/public/data/rouen2.json, the second Rouen street circuit of DORD Drive.

build-rouen.py snaps a hand-drawn line to the streets. This one is laid out instead:
drive/tracks/rouen2.geojson holds the lap as straights that meet at corners, each corner a
radius or a roundabout, with the widths, the start line and the run-offs as points beside it.
Open it in geojson.io, move a point and run this again.

Run from the repository root, with build-rouen.py's setup (whose downloads and scenery it
borrows):

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-rouen2.py

Options: --cache DIR for the downloads (default: dord-rouen in the temp folder), --out FILE.

Sources are build-rouen.py's: OpenStreetMap, (c) OpenStreetMap contributors (ODbL), and
Terrain Tiles (EU-DEM here). The trees are the ones mapped in OpenStreetMap.

The design file:
  one LineString       the lap in driving order, closed. Its corners are the vertices; `radius`
                       holds one per vertex (metres) and `street` one name per straight
  roundabout           a point: `corner` (vertex number), `radius` of the lap round it, `enter`
                       and `leave` radii of the turns in and out, `name`, `monument`
  width                a point: `half`, centre line to barrier there; it changes evenly between
  start, runoff        points; a run-off has `extra`, the metres the barrier stands back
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
from scipy.ndimage import gaussian_filter, gaussian_filter1d, minimum_filter
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen', Path(__file__).with_name('build-rouen.py'))
br = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(br)
ba = br.ba  # build-auckland.py, set up for Rouen's frame

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/rouen2.geojson'
BRIDGES = ('Pont Corneille', 'Pont Guillaume-le-Conquérant')
BRIDGE_NEAR = 16.0  # metres from the bridge as OpenStreetMap maps it
TREES_WITHIN = 55.0  # trees further than this from the road are not worth drawing


def xz(lonlat):
    return np.array(br.to_xz(lonlat[0], lonlat[1]), float)


# ---------------------------------------------------------------- the design

def read_design(path):
    features = json.loads(path.read_text(encoding='utf-8'))['features']
    lap = next(f for f in features if f['geometry']['type'] == 'LineString')
    ring = lap['geometry']['coordinates']
    if ring[0] == ring[-1]:
        ring = ring[:-1]
    corners = np.array([xz(c) for c in ring])
    points = {}
    for f in features:
        if f['geometry']['type'] == 'Point':
            props = f['properties']
            points.setdefault(props['kind'], []).append({**props, 'at': xz(f['geometry']['coordinates'])})
    if not (len(lap['properties']['radius']) == len(lap['properties']['street']) == len(corners)):
        raise SystemExit('the lap needs one radius and one street name per corner')
    return corners, lap['properties']['radius'], lap['properties']['street'], points


# The geometry below is done with north up (u = x, v = -z), where a left turn is positive.

def cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def unit(v):
    return v / np.linalg.norm(v)


def right_of(d):
    return np.array([d[1], -d[0]])


def arc(centre, start, end, left, step=1.0):
    """Points from start to end round centre, turning left (anticlockwise on a map) or right."""
    a0, a1 = (math.atan2(*(p - centre)[::-1]) for p in (start, end))
    sweep = (a1 - a0) % (2 * math.pi) if left else -((a0 - a1) % (2 * math.pi))
    radius = np.linalg.norm(start - centre)
    a = a0 + np.linspace(0, 1, max(2, int(abs(sweep) * radius / step) + 1)) * sweep
    return centre + radius * np.c_[np.cos(a), np.sin(a)]


def fillet(corner, before, after, radius):
    """A turn of `radius` in place of the corner: (where it starts, its points, where it ends)."""
    d1, d2 = unit(corner - before), unit(after - corner)
    turn = math.atan2(cross(d1, d2), d1 @ d2)
    if abs(turn) < 1e-4:
        return corner, np.array([corner, corner]), corner
    reach = radius * math.tan(abs(turn) / 2)
    start, end = corner - reach * d1, corner + reach * d2
    centre = start - math.copysign(radius, turn) * right_of(d1)
    return start, arc(centre, start, end, turn > 0), end


def touching(p, d, radius, centre, around, first):
    """A turn of `radius` to the right of the line (p, d) that meets the roundabout from outside."""
    o = p + radius * right_of(d) - centre
    b = o @ d
    disc = b * b - (o @ o - (around + radius) ** 2)
    if disc < 0:
        raise SystemExit('a street passes too far from its roundabout')
    t = -b - math.sqrt(disc) if first else -b + math.sqrt(disc)
    middle = p + radius * right_of(d) + t * d
    return middle, p + t * d, centre + around * unit(middle - centre)


def roundabout(corner, before, after, spot):
    """In by a right turn, round to the left the way French traffic goes, out by a right turn."""
    d1, d2 = unit(corner - before), unit(after - corner)
    centre = spot['at'] * [1, -1]
    c1, start, on = touching(corner, d1, spot['enter'], centre, spot['radius'], True)
    c2, end, off = touching(corner, d2, spot['leave'], centre, spot['radius'], False)
    pieces = [arc(c1, start, on, False), arc(centre, on, off, True)[1:], arc(c2, off, end, False)[1:]]
    a0, a1 = (math.atan2(*(p - centre)[::-1]) for p in (on, off))
    return start, np.vstack(pieces), end, math.degrees((a1 - a0) % (2 * math.pi))


def layout(corners, radius, street, points):
    """The centre line about a metre apart, the street under each point, and the roundabouts."""
    uv = corners * [1, -1]
    n = len(uv)
    spots = {s['corner']: s for s in points.get('roundabout', [])}
    turns, sweeps = [], {}
    for i in range(n):
        if i in spots:
            start, arcs, end, sweeps[spots[i]['name']] = roundabout(uv[i], uv[i - 1], uv[(i + 1) % n], spots[i])
        else:
            start, arcs, end = fillet(uv[i], uv[i - 1], uv[(i + 1) % n], radius[i])
        turns.append((start, arcs, end))
    line, names = [], []
    for i in range(n):
        _, arcs, end = turns[i]
        here = spots[i]['name'] if i in spots else street[i]
        line += list(arcs[:-1])
        names += [here] * (len(arcs) - 1)
        start = turns[(i + 1) % n][0]  # the straight to the next turn
        length = (start - end) @ unit(uv[(i + 1) % n] - uv[i])
        if length < -0.5:
            raise SystemExit(f'the turns either end of {street[i]} overlap by {-length:.0f} m')
        k = max(1, int(length))
        line += [end + (start - end) * j / k for j in range(k)]
        names += [street[i]] * k
    return np.array(line) * [1, -1], names, sweeps


# ---------------------------------------------------------------- on the map

def along(points, keys):
    """A value at each track point, from [(point, value)] placed beside the lap."""
    tree = cKDTree(points)
    at = sorted((int(tree.query(p)[1]), v) for p, v in keys)
    s = np.array([i for i, _ in at])
    v = np.array([v for _, v in at], float)
    return np.interp(np.arange(len(points)), s, v, period=len(points))


def on_bridges(points, nodes, ways):
    """For each point, the river bridge it is on, or ''."""
    out = np.full(len(points), '', dtype=object)
    for name in BRIDGES:
        lines = [LineString(np.c_[ba.to_xz(*np.array([nodes[r] for r in refs]).T)])
                 for refs, t in ways.values() if t.get('name') == name and t.get('bridge') and t.get('highway')]
        if not lines:
            raise SystemExit(f'OpenStreetMap has no bridge called {name}')
        deck = shapely.union_all(lines)
        out[shapely.distance(deck, shapely.points(points)) < BRIDGE_NEAR] = name
    return out


def trees(nodes_tags, everything, water, points, width, runs, grid_height, spots, seed=7):
    """[x, y, z, height, crown radius] for the mapped trees beside the road, and a ring of them
    on each roundabout."""
    rnd = np.random.default_rng(seed)
    out = []
    n = len(points)
    reach = width.copy()
    for a, b, _, extra in runs:
        reach[np.arange(a - 15, b + 16 + (n if b < a else 0)) % n] += extra
    near = cKDTree(points)
    taken = []

    def plant(x, z, tall, crown):
        dist, i = near.query((x, z))
        if dist < reach[i] + 0.8 + min(crown, 2.5) or dist > TREES_WITHIN:
            return
        here = shapely.Point(x, z)
        if water.contains(here) or len(everything.tree.query(here.buffer(1.5), predicate='intersects')):
            return
        if any(math.hypot(x - px, z - pz) < 3 for px, pz in taken[-400:]):
            return
        taken.append((x, z))
        out.append([ba.number(x), ba.number(grid_height(x, z)), ba.number(z), ba.number(tall), ba.number(crown)])

    for lon, lat, tags in sorted(nodes_tags, key=lambda t: (round(t[0], 5), round(t[1], 5))):
        x, z = ba.to_xz(lon, lat)
        tall = br.metres(tags.get('height'), float(rnd.uniform(7, 11)))
        crown = br.metres(tags.get('diameter_crown'), float(rnd.uniform(4.5, 7))) / 2
        plant(float(x), float(z), min(max(tall, 4), 20), min(max(crown, 1.5), 5))
    for spot in spots:
        ring = spot['radius'] - width[near.query(spot['at'])[1]] - 4.5
        for k in range(int(2 * math.pi * ring / 7.5)):
            a = 2 * math.pi * k / int(2 * math.pi * ring / 7.5)
            plant(spot['at'][0] + ring * math.cos(a), spot['at'][1] + ring * math.sin(a), 5.5, 2.0)
    return out


def tree_nodes(cache):
    """[lon, lat, tags] of every mapped tree in the tiles already downloaded."""
    out = {}
    for path in sorted(cache.glob('osm_*.json')):
        for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
            if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree':
                out[e['id']] = (e['lon'], e['lat'], e['tags'])
    return list(out.values())


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-rouen')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/rouen2.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = read_design(DESIGN)
    fine, fine_names, sweeps = layout(corners, radius, street, spots)
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels = br.load_osm(drawn, args.cache)
    water = br.river(nodes, ways, args.cache)
    lo, hi = points.min(0) - br.AROUND - 60, points.max(0) + br.AROUND + 60
    dem = br.Dem(args.cache)
    terrain = br.Terrain(dem, water, *lo, *hi)

    # heights: the ground smoothed, and up over the two bridges
    deck_name = on_bridges(points, nodes, ways)
    bridge = deck_name != ''
    streets = [{'name': deck_name[i] or names[i], **({'bridge': 'yes'} if bridge[i] else {})} for i in range(len(points))]
    height = br.bridges(ba.road_heights(points, terrain, streets), bridge)

    width = along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')

    outline = LineString(np.vstack([points, points[0]]))
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    items = []
    for key, t, rings in br.footprints(nodes, ways, rels):
        if key in stood_in or t.get('building') == 'roof' or t.get('location') == 'underground' or br.metres(t.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 12 or outline.distance(poly) > 260:
            continue
        h = br.height_of(t, key)
        items.append((max(h, 2.5), br.metres(t.get('min_height'), 0.0), rings, t.get('building') in ('house', 'detached')))
    everything = br.Footprints(items)

    ba.RUNOFFS = [(r['at'][0], r['at'][1], r['extra']) for r in spots.get('runoff', [])]
    runs = ba.run_offs(points)
    deck = ba.decks(points, height, terrain, bridge)
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    # the ground never comes up through the road where that is level with the street
    level = height - terrain(*points.T) < 1.2
    dist, i = cKDTree(points[level]).query(np.c_[gx.ravel(), gz.ravel()])
    under = (height[level][i] - 0.3).reshape(gx.shape)
    y = np.where((dist < width[level][i] + ba.GRID * 1.42).reshape(gx.shape), np.minimum(y, under), y)
    grid = (x0, z0, cols, rows, y)

    def grid_height(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)

    planted = trees(tree_nodes(args.cache), everything, water, points, width, runs, grid_height, spots.get('roundabout', []))
    monuments = [{'kind': 'cenotaph', 'x': ba.number(s['at'][0]), 'y': ba.number(grid_height(*s['at'])), 'z': ba.number(s['at'][1])}
                 for s in spots.get('roundabout', []) if s.get('monument')]

    # timber frames in the old town, as on the first Rouen lap
    old = Polygon(np.c_[br.to_xz(*np.array([(1.0835, 49.4405), (1.0875, 49.4375), (1.1010, 49.4380),
                                              (1.1020, 49.4450), (1.0860, 49.4460)]).T)])
    timber = []
    for k, (building, source) in enumerate(zip(buildings, chosen)):
        rings = everything.items[source][2]
        if building[1] <= 19 and old.contains(shapely.points(rings[0].mean(0))) and (source * 7919) % 100 < 60:
            timber.append(k)

    # distant ground: the hills round the town
    hx = np.arange(-br.HILLS, br.HILLS + br.HILL_STEP, br.HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz) - br.SEA_LEVEL, 0)
    far = gaussian_filter(minimum_filter(far, 3), 1)
    box = shapely.box(-br.HILLS, -br.HILLS, br.HILLS, br.HILLS)
    shown = water.intersection(box).simplify(2)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    def flat(coords):
        return [ba.number(v) for p in coords[:-1] for v in p]

    places = []
    for name, i in ba.places(streets):
        name = name.removesuffix(' flyover')  # places() calls a ridden bridge a flyover
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'rouen2',
        'name': 'Rouen',
        'credit': '© OpenStreetMap contributors · Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
        'water': ba.number(ba.WATER),
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': ba.under_decks(points, deck, nodes, ways),
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]] for v in buildings],
        'timber': timber,
        'trees': planted,
        'landmarks': [{'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [ba.number(v) for q in p['r'] for v in q], 'y0': ba.number(p['y0']), 'y1': ba.number(p['y1']),
             **({'h': ba.number(p['h'])} if 'h' in p else {}),
             **({'g': [ba.number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]}] + monuments,
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': []},
        'river': [[flat(np.array(p.exterior.coords))] + [flat(np.array(h.coords)) for h in p.interiors] for p in pieces],
        'hills': {'x0': -br.HILLS, 'z0': -br.HILLS, 'step': br.HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    d = everything.distance(points)[0]
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'round each roundabout: {", ".join(f"{k} {v:.0f} degrees" for k, v in sweeps.items())}')
    print(f'{len(buildings)} buildings ({len(timber)} timber), {len(parts)} landmark parts, {len(planted)} trees, ground {cols} x {rows}')
    print(f'decks {[[int(v * ba.STEP) for v in d] for d in deck]}, run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:8])
    print(f'nearest building to the centre line: {d.min():.1f} m, barrier closer than 0.2 m to one at',
          sorted({int(i * ba.STEP // 50 * 50) for i in np.nonzero(d < width + 0.2)[0]}))


if __name__ == '__main__':
    main()
