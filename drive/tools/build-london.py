#!/usr/bin/env python3
"""Builds drive/public/data/london.json, the London street circuit of DORD Drive.

The Mall to the palace, round the Victoria Memorial, Birdcage Walk, round Parliament Square
under the Elizabeth Tower, over Westminster Bridge, York Road, round the IMAX, back over
Waterloo Bridge and down the Strand through Admiralty Arch. drive/tracks/london.geojson holds the
lap as straights that meet at corners (as build-rouen2.py reads it), with the widths, the road
heights (metres above the river), the start line and the run-offs as points beside it.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-london.py

Options: --cache DIR for the downloads (about 70 MB, default: dord-london in the temp folder),
--out FILE.

Sources are build-rouen.py's: OpenStreetMap, (c) OpenStreetMap contributors (ODbL), and
Terrain Tiles for the ground far off. The Palace of Westminster, the Abbey and the towers are
OpenStreetMap's own 3D shapes; the other landmarks stand where it has them and are drawn by
hand in js/london.js.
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
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_paris', Path(__file__).with_name('build-paris.py'))
paris = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(paris)
r2, br, ba = paris.r2, paris.br, paris.ba  # set up for this frame below

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/london.geojson'

# the frame: x = metres east, z = metres south of 0.127 W 51.507 N
LON0, LAT0 = -0.127, 51.507
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 111210.0
ba.GRID, ba.AROUND = 6.0, 300.0
br.GRID = ba.GRID
ba.WATER, ba.SEABED = 0.0, -3.0
paris.SEA_LEVEL = 0.0      # the design's heights are already metres above the river
paris.SEINE = 28934        # the tidal Thames, a multipolygon relation
HILLS, HILL_STEP = 3400.0, 80.0
BUILDINGS_WITHIN = 210.0   # metres from the lap
PARTS_WITHIN = 260.0       # of the 3D shapes, and further for the tall ones
r2.TREES_WITHIN = 70.0     # the parks are the point of the west end of the lap

# drawn by hand in js/london.js, so not as plain blocks (OpenStreetMap ways, and relations)
EYE, IMAX, COLUMN, MEMORIAL = 204068874, 123444154, 150920358, 374945234
ELIZABETH, PALACE, ARCH = 123557148, 5208404, 17074208
LAKE = "St James's Park Lake"


def xz(lon, lat):
    return np.array(br.to_xz(lon, lat), float)


def load_osm(drawn, cache):
    """Every node, way and relation in small tiles along the drawn lap: central London has too
    much in it for build-paris.py's size of tile."""
    tx, ty = 0.004, 0.0025
    tiles = set()
    loop = np.vstack([drawn, drawn[0]])
    for a, b in zip(loop, loop[1:]):
        for t in np.linspace(0, 1, int(np.abs(b - a).max() / 0.0004) + 2):
            x, y = a + (b - a) * t
            for dx in (-0.003, 0, 0.003):
                for dy in (-0.0019, 0, 0.0019):
                    tiles.add((math.floor((x + dx) / tx), math.floor((y + dy) / ty)))
    nodes, ways, rels, tags = {}, {}, {}, {}
    for i, j in sorted(tiles):
        bbox = f'{i * tx:.3f},{j * ty:.4f},{(i + 1) * tx:.3f},{(j + 1) * ty:.4f}'
        path = ba.fetch(f'{br.OSM}/map.json?bbox={bbox}', cache / f'osm_{i}_{j}.json')
        for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
            if e['type'] == 'node':
                nodes[e['id']] = (e['lon'], e['lat'])
                if e.get('tags'):
                    tags[e['id']] = e['tags']
            elif e['type'] == 'way':
                ways[e['id']] = (e['nodes'], e.get('tags', {}))
            else:
                rels[e['id']] = (e['members'], e.get('tags', {}))
    return nodes, ways, rels, tags


def relation(key, cache):
    """A relation with everything it is made of, whatever lies outside the tiles."""
    path = ba.fetch(f'{br.OSM}/relation/{key}/full.json', cache / f'relation_{key}.json')
    nodes, ways, rels = {}, {}, {}
    for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
        if e['type'] == 'node':
            nodes[e['id']] = (e['lon'], e['lat'])
        elif e['type'] == 'way':
            ways[e['id']] = (e['nodes'], e.get('tags', {}))
        elif e['id'] == key:
            rels[e['id']] = (e['members'], e.get('tags', {}))
    return nodes, ways, rels


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-london')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/london.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, sweeps = r2.layout(corners, radius, street, spots)
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels, node_tags = load_osm(drawn, args.cache)
    for key in (PALACE, ARCH):  # their outlines reach past the tiles
        n, w, r = relation(key, args.cache)
        nodes.update(n), ways.update(w), rels.update(r)
    # (without its islands: here they are the piers of the bridges, and the road goes over those)
    river = paris.seine(args.cache)
    water = unary_union([Polygon(p.exterior) for p in getattr(river, 'geoms', [river]) if p.geom_type == 'Polygon'])
    height = paris.heights_along(points, spots['height'])
    dem = br.Dem(args.cache)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = paris.Terrain(water, points, height, dem, *lo, *hi)

    bridge = shapely.contains_xy(water.buffer(3), *points.T)
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')

    outline = LineString(np.vstack([points, points[0]]))
    all_prints = br.footprints(nodes, ways, rels)

    def rings_of(key):
        return paris.footprint_of(key, all_prints)

    hand = [rings_of(k) for k in (EYE, IMAX, COLUMN, MEMORIAL, PALACE, ARCH)]
    special = unary_union([Polygon(r[0]).buffer(1.5) for found in hand for r in found])
    shapely.prepare(special)
    eye, imax, column, memorial, palace, arch = hand
    elizabeth = Polygon(rings_of(ELIZABETH)[0][0]).representative_point()

    # OpenStreetMap's 3D shapes: the Palace of Westminster is all there, clock tower and all
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    near = []
    for p in parts:
        shape = Polygon(p['r'])
        ground = float(np.min(terrain(*np.asarray(p['r']).T)))
        if special.intersects(shape) or (outline.distance(shape) > PARTS_WITHIN and p['y1'] - ground < 45):
            continue
        near.append(p)
    parts = near

    items = []
    glazed_keys = set()
    for key, t, rings in all_prints:
        if key in stood_in or t.get('building') == 'roof' or t.get('location') == 'underground' \
                or br.metres(t.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 25 or outline.distance(poly) > BUILDINGS_WITHIN or special.intersects(poly):
            continue
        h = paris.height_of(t, key)
        kept = []
        for r in rings:
            s = np.array(Polygon(r).simplify(0.6).exterior.coords)[:-1] if len(r) > 6 else r
            kept.append(s if len(s) >= 3 else r)
        items.append((max(h, 2.5), br.metres(t.get('min_height'), 0.0), kept, t.get('building') in ('house', 'detached')))
        # the towers of glass and the concrete of the South Bank are not stone terraces
        if h > 34 or t.get('building:material') in ('glass', 'metal', 'concrete'):
            glazed_keys.add(len(items) - 1)
    ba.RUNOFFS = [(r['at'][0], r['at'][1], r['extra']) for r in spots.get('runoff', [])]
    runs = ba.run_offs(points)
    items, glazed_keys = trim(items, glazed_keys, points, width, runs)
    everything = br.Footprints(items)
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
    glazed = [k for k, source in enumerate(chosen) if source in glazed_keys]

    mapped = [(lon, lat, t) for i, t in node_tags.items() if t.get('natural') == 'tree'
              for lon, lat in [nodes[i]]]
    planted = r2.trees(mapped, everything, water, points, width, runs, grid_height, [])

    # ---- the landmarks, drawn by js/london.js: where each stands and how it faces
    def at(x, z, **extra):
        return {'x': paris.number(x), 'y': paris.number(grid_height(x, z)), 'z': paris.number(z), **extra}

    def heading(a, b):  # the game's: 0 faces +z and grows turning left
        return math.atan2(b[0] - a[0], b[1] - a[1])

    def ring_of(found, simplify=0.8):
        big = max(found, key=lambda r: Polygon(r[0]).area)
        return paris.flat(np.array(Polygon(big[0]).simplify(simplify).exterior.coords)[:-1])

    def middle(found):
        big = max(found, key=lambda r: Polygon(r[0]).area)
        c = Polygon(big[0]).centroid
        return np.array([c.x, c.y])

    # the wheel stands in the plane of its long side, its legs on the bank
    ring = np.asarray(eye[0][0])
    spread = ring - ring.mean(0)
    axis = np.linalg.svd(spread, full_matrices=False)[2][0]
    wheel = middle(eye)
    bank = np.array([-axis[1], axis[0]])
    if bank[0] < 0:  # the river is to the west of it
        bank = -bank

    # the Mall crosses the arch square on: face it along the road
    arch_at = middle(arch)
    k = int(cKDTree(points).query(arch_at)[1])
    along_road = points[(k + 3) % len(points)] - points[k - 3]
    arch_yaw = math.atan2(along_road[0], along_road[1])

    # the clock's faces go on the stage of the tower that holds them, about 55 m up
    big_ben = (elizabeth.x, elizabeth.y)
    base = float(terrain(*big_ben))
    stage = max((Polygon(p['r']) for p in parts if Polygon(p['r']).centroid.distance(elizabeth) < 4
                 and p['y0'] < base + 55 < p['y1']), key=lambda s: s.area)
    square = np.array(stage.minimum_rotated_rectangle.exterior.coords)[:4]
    sides = square[1] - square[0], square[2] - square[1]
    at_memorial = middle(memorial)
    marks = [
        {'kind': 'clock', **at(stage.centroid.x, stage.centroid.y), 'y': paris.number(base + 54.5),
         'yaw': paris.number(math.atan2(*sides[0]), 3),
         'half': paris.number(min(np.linalg.norm(s) for s in sides) / 2, 2)},
        {'kind': 'eye', **at(*wheel), 'yaw': paris.number(math.atan2(bank[0], bank[1]), 3)},
        {'kind': 'palace', **at(*middle(palace)), 'rings': [ring_of(palace)],
         'face': [paris.number(v) for v in at_memorial]},
        {'kind': 'memorial', **at(*at_memorial), 'yaw': paris.number(heading(at_memorial, middle(palace)), 3)},
        {'kind': 'admiralty', **at(*arch_at), 'y': paris.number(height[k]), 'yaw': paris.number(arch_yaw, 3),
         'half': paris.number(width[k])},
        {'kind': 'column', **at(*middle(column))},
        {'kind': 'imax', **at(*middle(imax)), 'r': 16.5},
        {'kind': 'stpauls', **at(*xz(-0.09834, 51.51382))},
        {'kind': 'shard', **at(*xz(-0.08660, 51.50450))},
    ]
    for lon, lat in ((-0.12872, 51.50818), (-0.12731, 51.50818)):  # Trafalgar Square's two fountains
        marks.append({'kind': 'fountain', **at(*xz(lon, lat)), 'r': 7.0})
    lake = [rings for key, t, rings in ((k, t, [br.ring_xz(refs, nodes)]) for k, (refs, t) in ways.items()
                                        if t.get('natural') == 'water' and refs[0] == refs[-1] and all(r in nodes for r in refs))
            if t.get('name') == LAKE]
    lake += [rings for key, t, rings in water_rels(nodes, ways, rels) if t.get('name') == LAKE]
    for rings in lake:
        pond = np.asarray(rings[0])
        marks.append({'kind': 'basin', **at(*pond.mean(0)), 'ring': paris.flat(np.array(Polygon(pond).simplify(1.2).exterior.coords)[:-1])})

    # the two river bridges: their ends, for the lamps and the piers
    spans = []
    for a, b in deck:
        mid = (a + ((b - a) % len(points)) // 2) % len(points)
        name = names[mid]
        over = [k % len(points) for k in range(a, a + (b - a) % len(points) + 1) if bridge[k % len(points)]]
        ends = points[over[0]], points[over[-1]]
        spans.append(name)
        marks.append({'kind': 'thames', 'name': name, 'x': paris.number(points[mid, 0]), 'y': paris.number(height[mid]),
                      'z': paris.number(points[mid, 1]), 'a': [paris.number(v) for v in ends[0]],
                      'b': [paris.number(v) for v in ends[1]], 'half': paris.number(width[mid])})
    if sorted(spans) != ['Waterloo Bridge', 'Westminster Bridge']:
        raise SystemExit(f'expected the two bridges, found {spans}')

    # grandstands on the Mall, both sides, behind the barriers
    for side, offset in ((-1, 40.0), (1, 40.0), (-1, -90.0), (1, -90.0)):
        k = int(offset // ba.STEP) % len(points)
        t = points[(k + 3) % len(points)] - points[k - 3]
        t /= np.linalg.norm(t)
        right = np.array([-t[1], t[0]])
        spot = points[k] + right * side * (width[k] + 8.0)
        face = heading(spot, points[k])
        marks.append({'kind': 'stand', **at(*spot), 'yaw': paris.number(face, 3), 'long': 48})
        ahead = np.array([math.sin(face), math.cos(face)])
        planted = [tree for tree in planted
                   if not (abs((np.array([tree[0], tree[2]]) - spot) @ [ahead[1], -ahead[0]]) < 27
                           and -6 - tree[4] < (np.array([tree[0], tree[2]]) - spot) @ ahead < 4 + tree[4])]

    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz), 0)
    far = gaussian_filter(minimum_filter(far, 3), 1)
    box = shapely.box(-HILLS, -HILLS, HILLS, HILLS)
    shown = water.intersection(box).simplify(2)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    def flat_rings(coords):
        return [paris.number(v) for p in coords[:-1] for v in p]

    streets = [{'name': names[i], **({'bridge': 'yes'} if bridge[i] else {})} for i in range(len(points))]
    places = []
    for name, i in ba.places(streets):
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'london',
        'name': 'London',
        'credit': '© OpenStreetMap contributors · Terrain Tiles',
        'water': paris.number(ba.WATER),
        'track': {'points': [[paris.number(x, 2), paris.number(h, 3), paris.number(z, 2), paris.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[paris.number(v[0]), paris.number(v[1])] + [[paris.number(c) for c in r] for r in v[2:]] for v in buildings],
        'haussmann': True,  # stone fronts, rather than the glass of a modern city
        'glazed': glazed,   # except these
        'trees': planted,
        'landmarks': [{'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [paris.number(v) for q in p['r'] for v in q], 'y0': paris.number(p['y0']), 'y1': paris.number(p['y1']),
             **({'h': paris.number(p['h'])} if 'h' in p else {}),
             **({'g': [paris.number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]}] + marks,
        'ground': {'x0': paris.number(x0), 'z0': paris.number(z0), 'step': paris.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [],
                   'green': paris.greens(nodes, ways, rels, grid)},
        'river': [[flat_rings(np.array(p.exterior.coords))] + [flat_rings(np.array(h.coords)) for h in p.interiors] for p in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    d = everything.distance(points)[0]
    grade = np.gradient(height) / ba.STEP
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, steepest {np.abs(grade).max() * 100:.1f}%, '
          f'half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'round each roundabout: {", ".join(f"{k} {v:.0f} degrees" for k, v in sweeps.items())}')
    print(f'{len(buildings)} buildings ({len(glazed)} glazed), {len(parts)} landmark parts, {len(planted)} trees, ground {cols} x {rows}')
    print(f'decks {[[int(v * ba.STEP) for v in d] for d in deck]}, run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:8])
    print(f'nearest building to the centre line: {d.min():.1f} m, barrier closer than 0.2 m to one at',
          sorted({int(i * ba.STEP // 50 * 50) for i in np.nonzero(d < width + 0.2)[0]}))


def trim(items, glazed, points, width, runs):
    """London's streets are tight: a front the road clips is cut back to it rather than dropped whole."""
    loop = np.vstack([points, points[0]])
    corridor = list(shapely.buffer([LineString(loop[i:i + 2]) for i in range(len(points))], width + 0.6))
    # and where the barrier stands back for a run-off (with the 30 m it takes to get there and back)
    t, _ = ba.frame(points)
    right = np.c_[-t[:, 1], t[:, 0]]
    ease = int(30 / ba.STEP)
    for a, b, side, extra in runs:
        for i in (np.arange(a - ease, (b - a) % len(points) + a + ease + 1)) % len(points):
            corridor.append(Point(points[i] + right[i] * side * extra).buffer(width[i] + 0.6))
    road = shapely.union_all(corridor)
    shapely.prepare(road)
    out, still_glazed = [], set()
    for k, (h, min_h, rings, house) in enumerate(items):
        pieces = [rings]
        poly = shapely.make_valid(Polygon(rings[0], [hole for hole in rings[1:] if len(hole) >= 3]))
        if road.intersects(poly):
            left = poly.difference(road)
            left = [p for p in getattr(left, 'geoms', [left]) if p.geom_type == 'Polygon' and p.area > 60]
            # one that is mostly road stays whole, and the building list drops it
            if sum(p.area for p in left) > 0.35 * poly.area:
                pieces = [[np.array(r.coords)[:-1] for r in [p.exterior, *p.interiors]] for p in left]
        for piece in pieces:
            if k in glazed:
                still_glazed.add(len(out))
            out.append((h, min_h, piece, house))
    return out, still_glazed


def water_rels(nodes, ways, rels):
    """(key, tags, rings) of the water drawn as multipolygons."""
    for key, (members, tags) in rels.items():
        if tags.get('natural') != 'water':
            continue
        lines = [LineString(br.ring_xz(ways[m['ref']][0], nodes)) for m in members
                 if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner' and all(r in nodes for r in ways[m['ref']][0])]
        for piece in shapely.ops.polygonize(unary_union(lines)):
            yield key, tags, [np.array(piece.exterior.coords)[:-1]]


if __name__ == '__main__':
    main()
