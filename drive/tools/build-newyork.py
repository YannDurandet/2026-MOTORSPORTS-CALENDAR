#!/usr/bin/env python3
"""Builds drive/public/data/newyork.json, the New York street circuit of DORD Drive.

Lower Manhattan: from Pearl Street by the Seaport round the jogs of Water, Fulton and Front
Streets, up Pearl Street past the Civic Center and over Park Row to Chatham Square, up the Bowery
to Canal Street and onto the Manhattan Bridge (OpenStreetMap ways 46179210/46179217/46189305), over
the East River to Adams Street, south through York, Bridge and Tillary Streets and back north over
Sands and Prospect to Old Fulton Street, then over the Brooklyn Bridge (way 46177152) and home.
drive/tracks/newyork.geojson holds the lap as straights that meet at corners (as build-rouen2.py
reads it), with the widths, the road heights (4.5 m on land, 16 m on the two bridge decks), the
start line and the run-offs as points beside it. The lap is 6.6 km, not a round 6: the streets that
join the two bridge landings up without crossing the FDR Drive or one another give 6.6 km of
them, 1.2 km of it the two bridges.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-newyork.py

Options: --cache DIR for the downloads (about 250 MB, default: dord-newyork in the temp folder),
--out FILE.

Sources are build-rouen.py's: OpenStreetMap, (c) OpenStreetMap contributors (ODbL), and Terrain
Tiles for the ground far off. The East River and the Hudson are OpenStreetMap multipolygon
relations; the bridges, the water towers on the roofs, the parked cabs and the skyline are drawn
by hand in js/newyork.js.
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
from shapely.ops import polygonize, unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_paris', Path(__file__).with_name('build-paris.py'))
paris = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(paris)
r2, br, ba = paris.r2, paris.br, paris.ba  # set up for this frame below

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/newyork.geojson'

# the frame: x = metres east, z = metres south of 74.0105 W 40.7195 N
LON0, LAT0 = -74.0105, 40.7195
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 111210.0
ba.GRID, ba.AROUND = 6.0, 300.0
br.GRID = ba.GRID
ba.WATER, ba.SEABED = 0.0, -3.0
paris.SEA_LEVEL = 0.0      # the design's heights are already metres above the rivers
EAST_RIVER, HUDSON = 5912630, 2148192   # the East River and the Hudson, as multipolygons
BROOKLYN_WATER = (2389633, 2389611)    # two more mapped stretches of the harbour
HILLS, HILL_STEP = 3400.0, 80.0
BUILDINGS_WITHIN = 210.0   # metres from the lap
PARTS_WITHIN = 260.0       # of the 3D shapes, and further for the tall ones
r2.TREES_WITHIN = 45.0     # the Battery and City Hall Park are the only green on the lap

# the bridges, as OpenStreetMap maps them: their ways' names, for the deck signs
BRIDGES = ('Manhattan Bridge', 'Brooklyn Bridge')


def xz(lon, lat):
    return np.array(br.to_xz(lon, lat), float)


def load_osm(drawn, cache):
    """Every node, way and relation in small tiles along the drawn lap: lower Manhattan has too
    much in it for build-paris.py's size of tile."""
    tx, ty = 0.005, 0.004
    tiles = set()
    loop = np.vstack([drawn, drawn[0]])
    for a, b in zip(loop, loop[1:]):
        for t in np.linspace(0, 1, int(np.abs(b - a).max() / 0.0005) + 2):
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


def multipolygon(members, ways, nodes):
    """The polygon(s) of a water relation: outer members polygonized, inner ones cut out."""
    lines = {'outer': [], 'inner': []}
    for m in members:
        if m['type'] == 'way' and m['ref'] in ways:
            role = m.get('role')
            if role not in (None, 'outer', 'inner'):
                continue
            refs = ways[m['ref']][0] if isinstance(ways[m['ref']], tuple) else ways[m['ref']]
            q = np.c_[[xz(*nodes[r]) for r in refs if r in nodes]]
            if len(q) > 1:
                lines[role or 'outer'].append(LineString(q))
    if not lines['outer']:
        return None
    w = unary_union(list(polygonize(unary_union(lines['outer']))))
    if lines['inner']:
        w = w.difference(unary_union(list(polygonize(unary_union(lines['inner'])))))
    return shapely.make_valid(w)


def rivers(cache):
    """The East River, the Hudson and the harbour's other mapped water."""
    pieces = []
    for key in (EAST_RIVER, HUDSON, *BROOKLYN_WATER):
        nodes, ways, rels = relation(key, cache)
        w = multipolygon(rels[key][0], ways, nodes)
        if w is not None:
            pieces.extend(getattr(w, 'geoms', [w]))
    return unary_union([p for p in pieces if p.geom_type == 'Polygon' and p.area > 100])


def water_rels(nodes, ways, rels):
    """(key, tags, rings) of the water drawn as multipolygons or closed ways in the tiles."""
    out = []
    for key, (members, tags) in rels.items():
        if tags.get('natural') != 'water':
            continue
        lines = [LineString(br.ring_xz(ways[m['ref']][0], nodes)) for m in members
                 if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner' and all(r in nodes for r in ways[m['ref']][0])]
        for piece in shapely.ops.polygonize(unary_union(lines)):
            out.append((key, tags, [np.array(piece.exterior.coords)[:-1]]))
    for key, (refs, tags) in ways.items():
        if tags.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            out.append((key, tags, [np.array(br.ring_xz(refs, nodes))]))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-newyork')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/newyork.json')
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
    water = unary_union([rivers(args.cache)] + [Polygon(r[0]) for _, _, r in water_rels(nodes, ways, rels)])
    shapely.prepare(water)
    height = paris.heights_along(points, spots['height'])
    dem = br.Dem(args.cache)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = paris.Terrain(water, points, height, dem, *lo, *hi)

    bridge = shapely.contains_xy(water.buffer(3), *points.T)
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')

    outline = LineString(np.vstack([points, points[0]]))
    all_prints = br.footprints(nodes, ways, rels)

    # OpenStreetMap's 3D shapes near the lap (churches, the municipal buildings, towers)
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    near = []
    for p in parts:
        shape = Polygon(p['r'])
        ground = float(np.min(terrain(*np.asarray(p['r']).T)))
        if outline.distance(shape) > PARTS_WITHIN and p['y1'] - ground < 45:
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
        if poly.area < 25 or outline.distance(poly) > BUILDINGS_WITHIN:
            continue
        h = paris.height_of(t, key)
        kept = []
        for r in rings:
            s = np.array(Polygon(r).simplify(0.6).exterior.coords)[:-1] if len(r) > 6 else r
            kept.append(s if len(s) >= 3 else r)
        items.append((max(h, 2.5), br.metres(t.get('min_height'), 0.0), kept, t.get('building') in ('house', 'detached')))
        # the glass towers are glazed; everything else in these canyons is brick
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
    brick = [k for k, source in enumerate(chosen) if source not in glazed_keys]

    mapped = [(lon, lat, t) for i, t in node_tags.items() if t.get('natural') == 'tree'
              for lon, lat in [nodes[i]]]
    planted = r2.trees(mapped, everything, water, points, width, runs, grid_height, [])

    # ---- the landmarks, drawn by js/newyork.js: where each stands and how it faces
    def at(x, z, **extra):
        return {'x': paris.number(x), 'y': paris.number(grid_height(x, z)), 'z': paris.number(z), **extra}

    def heading(a, b):  # the game's: 0 faces +z and grows turning left
        return math.atan2(b[0] - a[0], b[1] - a[1])

    marks = []

    # the two suspension bridges over the East River: ends, deck height, half width
    spans = []
    for a, b in deck:
        mid = (a + ((b - a) % len(points)) // 2) % len(points)
        name = names[mid]
        over = [k % len(points) for k in range(a, a + (b - a) % len(points) + 1) if bridge[k % len(points)]]
        ends = points[over[0]], points[over[-1]]
        spans.append(name)
        marks.append({'kind': 'suspension', 'name': name, 'x': paris.number(points[mid, 0]), 'y': paris.number(height[mid]),
                      'z': paris.number(points[mid, 1]), 'a': [paris.number(v) for v in ends[0]],
                      'b': [paris.number(v) for v in ends[1]], 'half': paris.number(width[mid])})
    if sorted(spans) != sorted(BRIDGES):
        raise SystemExit(f'expected the two bridges, found {spans}')

    # grandstands on the long straights, both sides, behind the barriers
    t, _ = ba.frame(points)
    right = np.c_[-t[:, 1], t[:, 0]]
    for frac, side in ((0.30, 1), (0.62, -1), (0.82, 1)):
        k = int(frac * len(points))
        if not names[k] or bridge[k]:
            continue
        spot = points[k] + right[k] * side * (width[k] + 9.0)
        face = heading(spot, points[k])
        marks.append({'kind': 'stand', **at(*spot), 'yaw': paris.number(face, 3), 'long': 42})

    # water towers on the roofs of the brick buildings near the lap
    rnd = np.random.default_rng(11)
    tanks = []
    for k, (building, source) in enumerate(zip(buildings, chosen)):
        base, h, rings = building[0], building[1], everything.items[source][2]
        if not (10 <= h <= 30) or source in glazed_keys:
            continue
        ring = np.asarray(rings[0])
        if outline.distance(Polygon(ring)) > 130:
            continue
        c = ring.mean(0)
        tanks.append((float(c[0]), float(base + h), float(c[1]), float(min(h, 22))))
    for x, ty, z, h in sorted(tanks, key=lambda v: -v[3])[:14]:
        marks.append({'kind': 'watertank', 'x': paris.number(x), 'y': paris.number(ty), 'z': paris.number(z),
                      'w': paris.number(4.6), 'h': paris.number(4.2)})

    # yellow cabs parked behind the walls, on the pavement just off the barrier
    cab_spots = []
    for frac, side in ((0.12, 1), (0.24, -1), (0.38, 1), (0.47, -1), (0.55, 1), (0.71, -1), (0.9, 1)):
        k = int(frac * len(points))
        if bridge[k] or names[k] in BRIDGES:
            continue
        spot = points[k] + right[k] * side * (width[k] + 3.2)
        cab_spots.append((spot[0], height[k], spot[1], math.atan2(t[k, 0], t[k, 1])))
    for x, cy, z, yaw in cab_spots:
        marks.append({'kind': 'cabs', 'x': paris.number(x), 'y': paris.number(cy), 'z': paris.number(z),
                      'yaw': paris.number(yaw, 3), 'n': 3})

    # the skyline: glass towers on the far ground, round the hills
    for k in range(12):
        ang = 2 * math.pi * k / 12 + 0.26
        dist = 2300 + 500 * ((k * 7) % 3) / 2
        x, z = 1400 + dist * math.sin(ang), 1500 + dist * math.cos(ang)
        if shapely.contains_xy(water, x, z):
            continue
        ty = float(np.maximum(dem(x, z), 2.0))
        h = 120 + 160 * ((k * 5) % 4) / 3
        marks.append({'kind': 'skyline', 'x': paris.number(x), 'y': paris.number(ty), 'z': paris.number(z),
                      'w': paris.number(26 + (k * 13) % 20), 'd': paris.number(26 + (k * 7) % 20),
                      'h': paris.number(h), 'yaw': paris.number(k * 0.52, 3)})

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
        'id': 'newyork',
        'name': 'New York',
        'credit': '© OpenStreetMap contributors · Terrain Tiles',
        'water': paris.number(ba.WATER),
        'track': {'points': [[paris.number(x, 2), paris.number(h, 3), paris.number(z, 2), paris.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[paris.number(v[0]), paris.number(v[1])] + [[paris.number(c) for c in r] for r in v[2:]] for v in buildings],
        'glazed': glazed,   # the glass towers
        'brick': brick,     # everything else: the brick canyons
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
    print(f'{len(buildings)} buildings ({len(glazed)} glazed, {len(brick)} brick), {len(parts)} landmark parts, {len(planted)} trees, ground {cols} x {rows}')
    print(f'decks {[[int(v * ba.STEP) for v in d] for d in deck]}, run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('landmarks:', [(m['kind'], m.get('name', '')) for m in marks])
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:8])
    print(f'nearest building to the centre line: {d.min():.1f} m, barrier closer than 0.2 m to one at',
          sorted({int(i * ba.STEP // 50 * 50) for i in np.nonzero(d < width + 0.2)[0]}))


def trim(items, glazed, points, width, runs):
    """The streets are tight: a front the road clips is cut back to it rather than dropped whole."""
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


if __name__ == '__main__':
    main()
