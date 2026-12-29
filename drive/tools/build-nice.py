#!/usr/bin/env python3
"""Builds drive/public/data/nice.json, the Nice street circuit of DORD Drive.

The Promenade des Anglais, the Quai des États-Unis round the foot of the castle hill to Port
Lympia, back through Place Garibaldi and along Boulevard Jean Jaurès to Place Masséna and the
Promenade again. drive/tracks/nice.geojson holds the lap as straights that meet at corners (as
build-rouen2.py reads it), with the widths, the road heights, the start line and the run-offs as
points beside it. Open it in geojson.io, move a point and run this again.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-nice.py

Options: --cache DIR for the downloads (about 90 MB, default: dord-nice in the temp folder),
--out FILE.

Sources are build-rouen.py's: OpenStreetMap, (c) OpenStreetMap contributors (ODbL) — the sea is the
Baie des Anges and the Port de Nice relations, the buildings and trees the mapped ones — and
Terrain Tiles for the ground far off. The Hôtel Negresco stands where OpenStreetMap has it; its
dome, the castle on the hill, the palms, the beach and the boats are drawn by hand in js/nice.js.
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
DESIGN = REPO / 'drive/tracks/nice.geojson'

# the frame: x = metres east, z = metres south of 7.270 E 43.697 N
LON0, LAT0 = 7.27000, 43.69700
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 111210.0
ba.GRID, ba.AROUND = 6.0, 300.0
br.GRID = ba.GRID
ba.WATER, ba.SEABED = 0.0, -3.0
paris.SEA_LEVEL = 0.0      # the design's heights are already metres above the sea
BAY, PORT, NEGRESCO = 10708912, 2369265, 4563464  # the Baie des Anges, the Port de Nice, the hotel
HILLS, HILL_STEP = 3400.0, 80.0
BUILDINGS_WITHIN = 210.0   # metres from the lap
PARTS_WITHIN = 260.0       # of the 3D shapes, and further for the tall ones
r2.TREES_WITHIN = 70.0
SEAFRONT = {'Promenade des Anglais', 'Quai des États-Unis', 'Quai Rauba Capèu', 'Quai Lunel',
            'Quai de la Douane', 'Quai Papacino'}  # the streets along the Baie des Anges


def xz(lon, lat):
    return np.array(br.to_xz(lon, lat), float)


def load_osm(drawn, cache):
    """Every node, way and relation in small tiles along the drawn lap."""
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


def relation_water(key, cache):
    """One relation's water: its outer rings polygonised, minus its inner rings."""
    path = ba.fetch(f'{br.OSM}/relation/{key}/full.json', cache / f'relation_{key}.json')
    elements = json.loads(path.read_text(encoding='utf-8'))['elements']
    at = {e['id']: (e['lon'], e['lat']) for e in elements if e['type'] == 'node'}
    refs = {e['id']: e['nodes'] for e in elements if e['type'] == 'way'}
    relation = next(e for e in elements if e['type'] == 'relation' and e['id'] == key)
    lines = {'outer': [], 'inner': []}
    for m in relation['members']:
        if m['type'] == 'way' and m['ref'] in refs and all(r in at for r in refs[m['ref']]):
            line = LineString([xz(*at[r]) for r in refs[m['ref']]])
            lines[m.get('role') or 'outer'].append(line)
    water = unary_union(list(polygonize(unary_union(lines['outer']))))
    islands = unary_union(list(polygonize(unary_union(lines['inner'])))) if lines['inner'] else None
    return shapely.make_valid(water.difference(islands) if islands is not None else water)


def sea(nodes, ways, cache):
    """The Baie des Anges and the Port de Nice from their relations, plus any basin mapped in the tiles."""
    water = unary_union([relation_water(BAY, cache), relation_water(PORT, cache)])
    basins = []
    for refs, tags in ways.values():
        if tags.get('natural') == 'water' and not tags.get('tunnel') and len(refs) > 3 and refs[0] == refs[-1] \
                and all(r in nodes for r in refs):
            basins.append(Polygon(np.c_[ba.to_xz(*np.array([nodes[r] for r in refs]).T)]).buffer(0))
    return shapely.make_valid(unary_union([water, *basins]))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-nice')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/nice.json')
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
    water = sea(nodes, ways, args.cache)
    height = paris.heights_along(points, spots['height'])
    dem = br.Dem(args.cache)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = paris.Terrain(water, points, height, dem, *lo, *hi)

    bridge = np.zeros(len(points), bool)  # no bridge on this lap: it stays at street level
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 12, mode='wrap')  # wide changes ease in over ~100 m, not a kerb's step

    outline = LineString(np.vstack([points, points[0]]))
    all_prints = br.footprints(nodes, ways, rels)

    # the hotel is drawn by hand in js/nice.js, so not as a plain block
    negresco = paris.footprint_of(NEGRESCO, all_prints)
    special = unary_union([Polygon(r[0]).buffer(1.5) for r in negresco])
    shapely.prepare(special)

    # OpenStreetMap's 3D shapes: the cathedral and the churches near the lap
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    near = []
    for p in parts:
        shape = Polygon(p['r'])
        if special.intersects(shape) or (outline.distance(shape) > PARTS_WITHIN and p['y1'] - float(np.min(terrain(*np.asarray(p['r']).T))) < 45):
            continue
        near.append(p)
    parts = near

    items = []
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
    ba.RUNOFFS = [(r['at'][0], r['at'][1], r['extra']) for r in spots.get('runoff', [])]
    runs = ba.run_offs(points)
    items, _ = trim(items, points, width, runs)
    everything = br.Footprints(items)
    deck = ba.decks(points, height, terrain, bridge)  # empty: no bridge
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    # the ground never comes up through the road where that is level with the street
    level = height - terrain(*points.T) < 1.2
    dist, i = cKDTree(points[level]).query(np.c_[gx.ravel(), gz.ravel()])
    under = (height[level][i] - 0.3).reshape(gx.shape)
    y = np.where((dist < width[level][i] + ba.GRID * 1.42).reshape(gx.shape), np.minimum(y, under), y)
    # and it falls away to the sea as a beach, not a cliff, along the Promenade
    seafront = np.array([n in SEAFRONT for n in names])
    if seafront.any():
        t, right = ba.frame(points)
        toward = np.array([1.0 if shapely.contains_xy(water, *(points[k] + right[k] * (width[k] + 30))) else -1.0
                           for k in range(len(points))])
        beach = np.zeros(gx.shape, bool)
        edge = points[seafront]
        for k in np.nonzero(seafront)[0]:
            side = toward[k]
            for d in np.arange(width[k] + 1.0, width[k] + 24.0, ba.GRID):
                p = points[k] + right[k] * side * d
                beach |= (np.hypot(gx - p[0], gz - p[1]) < ba.GRID * 0.9) & ~shapely.contains_xy(water, gx, gz)
        hsea = np.interp(np.arange(len(points)), np.nonzero(seafront)[0], height[seafront], period=len(points))
        dist2, j = cKDTree(points).query(np.c_[gx.ravel(), gz.ravel()])
        diff = np.c_[gx.ravel(), gz.ravel()] - points[j]
        dsea = np.einsum('ij,ij->i', diff, right[j]) * toward[j]
        dsea = dsea.reshape(gx.shape) - width[j].reshape(gx.shape)
        slope = np.clip((dsea - 1.0) / 22.0, 0, 1)
        y = np.where(beach & (dsea > 0), hsea[j].reshape(gx.shape) - 0.3 - slope * (hsea[j].reshape(gx.shape) - 0.7), y)
    grid = (x0, z0, cols, rows, y)

    def grid_height(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)

    # terracotta roofs: the walls stop at the eaves, the roof slopes in to a flat top
    mansards = []
    for k, (building, source) in enumerate(zip(buildings, chosen)):
        tall, rings = building[1], everything.items[source][2]
        if not 12 <= tall <= 34 or len(building) != 3 or Polygon(rings[0]).area < 70:
            continue
        ring = building[2].reshape(-1, 2)
        roof = paris.inset(ring, 2.2)
        if roof is None:
            continue
        building[1] = tall - 3.0
        mansards.append([k, paris.flat(roof)])

    # trees: the mapped ones beside the road, except the palms of the Promenade, drawn by js/nice.js
    mapped = [(lon, lat, t) for i, t in node_tags.items() if t.get('natural') == 'tree'
              for lon, lat in [nodes[i]]]
    planted = r2.trees(mapped, everything, water, points, width, runs, grid_height, [])
    near = cKDTree(points)
    palms = []
    keep = []
    for tree in planted:
        d, k = near.query((tree[0], tree[2]))
        if d < 30 and names[k] in SEAFRONT:
            palms.append([tree[0], tree[1], tree[2], tree[3]])
        else:
            keep.append(tree)
    planted = keep

    # ---- the landmarks, drawn by js/nice.js: where each stands and how it faces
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

    # the Negresco, its long front to the Promenade
    negresco_at = middle(negresco)
    k = int(cKDTree(points).query(negresco_at)[1])
    negresco_yaw = heading(negresco_at, points[k])
    marks = [
        {'kind': 'negresco', **at(*negresco_at), 'yaw': paris.number(negresco_yaw, 3), 'ring': ring_of(negresco)},
    ]
    # the castle on the Colline du Château: the hill's highest ground, from the terrain data
    hx = np.arange(-900, 900, 8.0)
    mx, mz = np.meshgrid(hx, hx)
    hill_box = shapely.box(*points.min(0) - 900, *points.max(0) + 900)
    on_hill = dem(mx, mz)
    on_hill = np.where(shapely.contains_xy(water, mx, mz), -1e9, on_hill)
    k = int(np.argmax(on_hill))
    castle_at = np.array([mx.ravel()[k], mz.ravel()[k]])
    marks.append({'kind': 'chateau', **at(*castle_at), 'y': paris.number(float(on_hill.ravel()[k]))})
    # the palms of the Promenade, where OpenStreetMap maps them
    marks.append({'kind': 'palmrow', 'list': [[paris.number(t[0]), paris.number(t[1]), paris.number(t[2]), paris.number(t[3])] for t in palms]})
    # boats in the port, clear of the quays and the lap
    port = relation_water(PORT, args.cache)
    port_core = port.buffer(-14)
    boats = []
    rnd = np.random.default_rng(11)
    tries = 0
    while len(boats) < 9 and tries < 400:
        tries += 1
        p = shapely.Point(float(rnd.uniform(*port_core.bounds[::2])), float(rnd.uniform(*port_core.bounds[1::2])))
        if not port_core.contains(p) or outline.distance(p) < 30:
            continue
        boats.append([paris.number(p.x), paris.number(ba.WATER + 0.2), paris.number(p.y), paris.number(float(rnd.uniform(0, 6.28)), 2)])
    marks.append({'kind': 'boats', 'list': boats})
    # the pebble beach: a ribbon from the road's edge down to the water along the seafront
    if seafront.any():
        inner, outer = [], []
        for k in np.nonzero(seafront)[0][::3]:
            side = toward[k]
            a = points[k] + right[k] * side * (width[k] + 0.8)
            b = points[k] + right[k] * side * (width[k] + 21.0)
            inner += [paris.number(a[0], 2), paris.number(grid_height(*a) + 0.06, 2), paris.number(a[1], 2)]
            outer += [paris.number(b[0], 2), paris.number(max(grid_height(*b), ba.WATER + 0.25) + 0.06, 2), paris.number(b[1], 2)]
        marks.append({'kind': 'pebbles', 'inner': inner, 'outer': outer})

    # the distant ground: the hills behind Nice, the Alps to the north
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz), 0)
    far = gaussian_filter(minimum_filter(far, 3), 1)
    box = shapely.box(-HILLS, -HILLS, HILLS, HILLS)
    shown = water.intersection(box).simplify(2)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    def flat_rings(coords):
        return [paris.number(v) for p in coords[:-1] for v in p]

    streets = [{'name': names[i]} for i in range(len(points))]
    places = []
    for name, i in ba.places(streets):
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'nice',
        'name': 'Nice',
        'credit': '© OpenStreetMap contributors · Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
        'water': paris.number(ba.WATER),
        'quay': 0.6,          # the beach runs down to the water, no high quay wall
        'track': {'points': [[paris.number(x, 2), paris.number(h, 3), paris.number(z, 2), paris.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[paris.number(v[0]), paris.number(v[1])] + [[paris.number(c) for c in r] for r in v[2:]] for v in buildings],
        'nice': True,      # pastel fronts of the old town, terracotta roofs
        'mansards': mansards,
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
    print(f'{len(buildings)} buildings, {len(parts)} landmark parts, {len(planted)} trees, {len(palms)} palms, '
          f'{len(boats)} boats, ground {cols} x {rows}')
    print(f'run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped))
    print(f'nearest building to the centre line: {d.min():.1f} m')


def trim(items, points, width, runs):
    """Nice's streets are tight: a front the road clips is cut back to it rather than dropped whole."""
    loop = np.vstack([points, points[0]])
    corridor = list(shapely.buffer([LineString(loop[i:i + 2]) for i in range(len(points))], width + 0.6))
    t, _ = ba.frame(points)
    right = np.c_[-t[:, 1], t[:, 0]]
    ease = int(30 / ba.STEP)
    for a, b, side, extra in runs:
        for i in (np.arange(a - ease, (b - a) % len(points) + a + ease + 1)) % len(points):
            corridor.append(Point(points[i] + right[i] * side * extra).buffer(width[i] + 0.6))
    road = shapely.union_all(corridor)
    shapely.prepare(road)
    out = []
    for h, min_h, rings, house in items:
        pieces = [rings]
        poly = shapely.make_valid(Polygon(rings[0], [hole for hole in rings[1:] if len(hole) >= 3]))
        if road.intersects(poly):
            left = poly.difference(road)
            left = [p for p in getattr(left, 'geoms', [left]) if p.geom_type == 'Polygon' and p.area > 60]
            if sum(p.area for p in left) > 0.35 * poly.area:
                pieces = [[np.array(r.coords)[:-1] for r in [p.exterior, *p.interiors]] for p in left]
        for piece in pieces:
            out.append((h, min_h, piece, house))
    return out, set()


if __name__ == '__main__':
    main()
