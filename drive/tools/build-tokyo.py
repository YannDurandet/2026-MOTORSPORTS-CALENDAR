#!/usr/bin/env python3
"""Builds drive/public/data/tokyo.json, the Tokyo night circuit of DORD Drive.

Laid out like the Paris lap: drive/tracks/tokyo.geojson holds the lap as straights that meet at
corners, each with a radius, with the widths, the road heights, the start line and the run-offs
as points beside it. Open it in geojson.io, move a point and run this again.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-tokyo.py

Options: --cache DIR for the downloads (default: dord-tokyo in the temp folder), --out FILE.

The source is OpenStreetMap, (c) OpenStreetMap contributors (ODbL): streets, buildings, parks,
the palace moats and the railway and expressway viaducts. The road heights are written by hand
in the design file, and no height data is downloaded: central Tokyo is nearly flat away from the
road. The landmarks stand where OpenStreetMap has them and are drawn by hand in js/tokyo.js.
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
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, polygonize, unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_paris', Path(__file__).with_name('build-paris.py'))
bp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bp)
r2, br, ba = bp.r2, bp.br, bp.ba  # build-rouen2.py, build-rouen.py and build-auckland.py

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/tokyo.geojson'

# the frame: x = metres east, z = metres south of 139.755 E 35.665 N
LON0, LAT0 = 139.755, 35.665
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 110950.0
ba.GRID, ba.AROUND = 6.0, 280.0
br.GRID = ba.GRID
ba.WATER, ba.SEABED = 0.0, -3.0
bp.SEA_LEVEL = 0.0      # the road heights in the design are metres above the moats already
r2.TREES_WITHIN = 60.0
LAND = 4.5              # the height of the ground away from the road

BUILDINGS_WITHIN, TOWERS_WITHIN, TOWER = 140.0, 420.0, 40.0  # metres from the lap; a tower's height

# the palace moats, as whole relations
MOATS = (5415351, 5415353, 5415354, 5415355, 5415356)
# OpenStreetMap outlines that js/tokyo.js draws itself
TOKYO_TOWER, DAIMON, SANMON, DAIDEN, WAKO, SANAI, SAKURADAMON = 4247312, 411383314, 30516556, 751591140, 103509469, 103509442, (145400030, 145402305)
OVERHEAD = (275929292,)  # mapped as buildings, but the road runs under them

HEIGHTS = {'yes': 26, 'commercial': 32, 'office': 40, 'retail': 24, 'apartments': 32, 'residential': 24,
           'hotel': 36, 'house': 8, 'detached': 8, 'shrine': 12, 'temple': 12, 'school': 16, 'university': 24,
           'government': 34, 'public': 22, 'roof': 5, 'garage': 3, 'shed': 3, 'kiosk': 3, 'toilets': 3,
           'train_station': 14, 'construction': 30, 'parking': 18}


def height_of(tags, key):
    if (h := br.metres(tags.get('height'))) is not None:
        return h
    if (levels := br.metres(tags.get('building:levels'))) is not None:
        return 3.5 * max(levels, 1) + 1.5
    spread = 0.65 + 0.75 * ((key * 2654435761) % 1000) / 1000  # a ragged Tokyo roofline
    return HEIGHTS.get(tags.get('building'), 26) * spread


def number(v, digits=1):
    return ba.number(v, digits)


def flat(ring, digits=1):
    return [number(v, digits) for p in ring for v in p]


def moats(nodes, ways, cache):
    pieces = []
    for key in MOATS:
        path = ba.fetch(f'{br.OSM}/relation/{key}/full.json', cache / f'relation_{key}.json')
        elements = json.loads(path.read_text(encoding='utf-8'))['elements']
        at = {e['id']: (e['lon'], e['lat']) for e in elements if e['type'] == 'node'}
        refs = {e['id']: e['nodes'] for e in elements if e['type'] == 'way'}
        relation = next(e for e in elements if e['type'] == 'relation' and e['id'] == key)
        lines = {'outer': [], 'inner': []}
        for m in relation['members']:
            if m['type'] == 'way' and m['ref'] in refs:
                lines[m.get('role') or 'outer'].append(LineString([bp.xz(*at[r]) for r in refs[m['ref']]]))
        water = unary_union(list(polygonize(unary_union(lines['outer']))))
        islands = unary_union(list(polygonize(unary_union(lines['inner']))))
        pieces.append(water.difference(islands))
    for refs, tags in ways.values():  # ponds in the gardens
        if tags.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            pieces.append(Polygon([bp.xz(*nodes[r]) for r in refs]).buffer(0))
    return shapely.make_valid(unary_union(pieces))


def polygons(shape, least=1.0):
    return [p for p in getattr(shape, 'geoms', [shape]) if p.geom_type == 'Polygon' and p.area > least]


def viaducts(nodes, ways, outline, points, width, terrain):
    """Railway and expressway bridges near the lap: their decks, the pillars under them and the
    line a train runs along."""
    groups, tracks = {}, []
    for refs, tags in ways.values():
        rail = tags.get('railway') in ('rail', 'light_rail', 'monorail')
        road = tags.get('highway') in ('motorway', 'motorway_link')
        if not (rail or road) or not tags.get('bridge') or tags.get('tunnel') or not all(r in nodes for r in refs):
            continue
        line = LineString([bp.xz(*nodes[r]) for r in refs])
        if outline.distance(line) > 230:
            continue
        layer = max(1, min(3, int(br.metres(tags.get('layer'), 1))))
        groups.setdefault(('rail' if rail else 'road', layer), []).append(line)
        if tags.get('name') == '東海道新幹線':
            tracks.append(line)
    loop = cKDTree(points)
    decks, pillars = [], []
    for (kind, layer), lines in sorted(groups.items()):
        top = (8.6 if kind == 'rail' else 9.8) + 4.2 * (layer - 1)  # above the ground
        half = 2.9 if kind == 'rail' else 4.8
        shape = unary_union([line.buffer(half, cap_style='flat') for line in lines]).buffer(0.6).buffer(-0.6)
        for p in polygons(shape, 30):
            p = p.simplify(0.8)
            ring = np.array(p.exterior.coords)[:-1]
            ground = float(np.median(terrain(*ring.T)))
            decks.append({'k': kind, 'y': number(ground + top), 'r': flat(ring),
                          'h': [flat(np.array(h.coords)[:-1]) for h in p.interiors if Polygon(h).area > 8]})
        for line in lines:
            for d in np.arange(6, line.length, 24):
                x, z = line.interpolate(d).coords[0]
                dist, i = loop.query((x, z))
                if dist < width[i] + 3.5 or any(math.hypot(x - a, z - b) < 7 for a, _, b, _ in pillars):
                    continue
                ground = float(terrain(x, z))
                pillars.append([number(x), number(ground), number(z), number(ground + top - 1.2)])
    train = []
    if tracks:
        merged = linemerge(tracks)
        longest = max(getattr(merged, 'geoms', [merged]), key=lambda g: g.length)
        train = flat(np.array(longest.simplify(1.0).coords))
    return decks, pillars, train


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-tokyo')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/tokyo.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, _ = r2.layout(corners, radius, street, spots)
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels, node_tags = bp.load_osm(drawn, args.cache)
    # the hand-drawn landmarks (tower, palace gates, the Ginza clock) must load whatever the lap
    # passes near: always fetch the whole old lap's box, one call, and merge it in
    for i in range(int(139.742 / 0.005), int(139.766 / 0.005) + 1):
        for j in range(int(35.653 / 0.004), int(35.6845 / 0.004) + 1):
            bbox = f'{i * 0.005:.3f},{j * 0.004:.3f},{(i + 1) * 0.005:.3f},{(j + 1) * 0.004:.3f}'
            path = ba.fetch(f'{br.OSM}/map.json?bbox={bbox}', args.cache / f'osm_lm_{i}_{j}.json')
            for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
                if e['type'] == 'node':
                    nodes[e['id']] = (e['lon'], e['lat'])
                    if e.get('tags'):
                        node_tags[e['id']] = e['tags']
                elif e['type'] == 'way':
                    ways[e['id']] = (e['nodes'], e.get('tags', {}))
                else:
                    rels[e['id']] = (e['members'], e.get('tags', {}))
    water = moats(nodes, ways, args.cache)
    height = bp.heights_along(points, spots['height'])
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = bp.Terrain(water, points, height, lambda x, z: np.full(x.shape, LAND), *lo, *hi)

    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = bp.gaussian_filter1d(width, 6, mode='wrap')
    outline = LineString(np.vstack([points, points[0]]))
    wet = shapely.contains_xy(water, *points.T)
    if wet.any():
        raise SystemExit(f'the road runs into the water at {points[wet][0]}')

    ba.RUNOFFS = [(r['at'][0], r['at'][1], r['extra']) for r in spots.get('runoff', [])]
    runs = ba.run_offs(points)
    grid = ba.ground_grid(points, width, height, terrain, [], runs)
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    dist, i = cKDTree(points).query(np.c_[gx.ravel(), gz.ravel()])  # the ground never comes up through the road
    under = (height[i] - 0.3).reshape(gx.shape)
    y = np.where((dist < width[i] + ba.GRID * 1.42).reshape(gx.shape) & terrain.on_land(gx, gz), np.minimum(y, under), y)
    grid = (x0, z0, cols, rows, y)

    def grid_height(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    def at(x, z, **extra):
        return {'x': number(x), 'y': number(grid_height(x, z)), 'z': number(z), **extra}

    # ---- buildings
    prints = br.footprints(nodes, ways, rels)
    by_key = {}
    for key, tags, rings in prints:
        by_key.setdefault(key, rings)
        by_key.setdefault(key // 10, rings)

    def ring(key):
        if key not in by_key:
            raise SystemExit(f'OpenStreetMap data has no outline {key}')
        return np.asarray(by_key[key][0], float)

    drawn_by_hand = [TOKYO_TOWER, DAIMON, SANMON, DAIDEN, WAKO, SANAI, *SAKURADAMON, *OVERHEAD]
    special = unary_union([Polygon(ring(k)).buffer(1.5) for k in drawn_by_hand])
    shapely.prepare(special)
    # what the road, its barriers and its run-offs take up: a building that reaches in is cut back
    # to it, so the street wall stays unbroken (the widths here are the lap's, not the real road's)
    reach = width + 1.6
    for a, b, _, extra in runs:
        reach[np.arange(a, b + 1 + (len(points) if b < a else 0)) % len(points)] += extra
    corridor = unary_union(shapely.buffer(shapely.points(points), reach, quad_segs=4))
    shapely.prepare(corridor)
    items, cut = [], 0
    for key, tags, rings in prints:
        if tags.get('building') == 'roof' or tags.get('location') == 'underground' or br.metres(tags.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 30 or special.intersects(poly):
            continue
        tall = max(height_of(tags, key), 3.0)
        away = outline.distance(poly)
        if away > (TOWERS_WITHIN if tall >= TOWER else BUILDINGS_WITHIN) or (away > 70 and poly.area < 90):
            continue
        if corridor.intersects(poly):
            rest = polygons(shapely.make_valid(poly).difference(corridor), 40)
            if not rest:
                continue
            piece = max(rest, key=lambda g: g.area)
            rings = [np.array(piece.exterior.coords)[:-1]]
            cut += 1
        kept = []
        for r in rings:
            s = np.array(Polygon(r).simplify(0.7).exterior.coords)[:-1] if len(r) > 5 else r
            kept.append(s if len(s) >= 3 else r)
        items.append((tall, br.metres(tags.get('min_height'), 0.0), kept, False))
    everything = br.Footprints(items)
    blocks, dropped, _ = ba.building_list(everything, terrain, grid, points, width)

    # ---- trees: the mapped ones, more in the parks, and cherry trees round the temple and the moat
    rnd = np.random.default_rng(11)
    mapped = [(lon, lat, t) for i, t in node_tags.items() if t.get('natural') == 'tree' for lon, lat in [nodes[i]]]
    park = lambda t: t.get('leisure') in ('park', 'garden') or t.get('landuse') in ('grass', 'forest', 'cemetery') \
        or t.get('natural') == 'wood' or t.get('amenity') == 'place_of_worship'
    greens = [Polygon([bp.xz(*nodes[r]) for r in refs]).buffer(0) for refs, t in ways.values()
              if park(t) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    green = unary_union([g for g in greens if outline.distance(g) < 80])
    shapely.prepare(green)
    for px in np.arange(lo[0], hi[0], 9.5):
        for pz in np.arange(lo[1], hi[1], 9.5):
            x, z = px + rnd.uniform(-3, 3), pz + rnd.uniform(-3, 3)
            if green.contains(Point(x, z)) and outline.distance(Point(x, z)) < 55:
                lon, lat = ba.to_lonlat(x, z)
                mapped.append((float(lon), float(lat), {}))
    planted = r2.trees(mapped, everything, shapely.union_all([water, special]), points, width, runs, grid_height, [])

    # a row of cherry trees each side of the temple approach and along the moat
    sakura = []
    for i in range(0, len(points), 5):
        here = points[i]
        temple = names[i] in ('Daimon-dori', 'Hibiya-dori', 'Shiba-koen')
        moat = names[i] == 'Harumi-dori' and water.distance(Point(here)) < 60
        if not (temple or moat):
            continue
        t = points[(i + 3) % len(points)] - points[i - 3]
        t /= np.linalg.norm(t)
        right = np.array([-t[1], t[0]])
        for side in (-1, 1):
            spot = here + right * side * (width[i] + 5.0 + rnd.uniform(0, 2.5))
            p = Point(spot)
            clear = outline.distance(p) > width[i] + 3.5 and not water.buffer(1.5).contains(p) \
                and not len(everything.tree.query(p.buffer(2.0), predicate='intersects')) and not special.contains(p)
            if clear:
                sakura.append([number(spot[0]), number(grid_height(*spot)), number(spot[1]),
                               number(rnd.uniform(6.5, 9)), number(rnd.uniform(2.6, 3.6))])
    planted = [t for t in planted if not any(math.hypot(t[0] - s[0], t[2] - s[2]) < 4 for s in sakura)]

    # ---- the landmarks, drawn by js/tokyo.js
    def heading(a, b):  # the game's: 0 faces +z and grows turning left
        return math.atan2(b[0] - a[0], b[1] - a[1])

    tower = ring(TOKYO_TOWER)
    box = np.array(Polygon(tower).minimum_rotated_rectangle.exterior.coords)[:-1]
    centre = Polygon(tower).centroid.coords[0]
    daimon = Polygon(ring(DAIMON)).centroid.coords[0]
    k = int(np.linalg.norm(points - daimon, axis=1).argmin())
    sanmon = Polygon(ring(SANMON)).centroid.coords[0]
    daiden = Polygon(ring(DAIDEN)).centroid.coords[0]
    wako = ring(WAKO)
    sanai = Polygon(ring(SANAI)).centroid.coords[0]
    ginza = corners[0]
    corner_of_wako = wako[np.linalg.norm(wako - ginza, axis=1).argmin()]
    inward = np.array(Polygon(wako).centroid.coords[0]) - corner_of_wako
    clock = corner_of_wako + inward / np.linalg.norm(inward) * 9

    crossings = []
    for x, z in ((907, -690), (690, -868), (395, -1152), (-414, -900), (-756, 34), (-884, 1110), (-462, 1224),
                 (-429, 861), (-30, 912), (22, 503), (565, -295)):
        i = int(np.linalg.norm(points - (x, z), axis=1).argmin())
        crossings.append(i)

    decks, pillars, train = viaducts(nodes, ways, outline, points, width, terrain)

    tokyo = {
        'kind': 'tokyo', 'x': 0, 'y': 0, 'z': 0,
        'blocks': [[number(v[0]), number(v[1])] + [[number(c) for c in r] for r in v[2:]] for v in blocks],
        'sakura': sakura,
        # the tower's legs stand at the corners of its footprint
        'tower': at(*centre, yaw=number(heading(box[0], box[1]), 3)),
        'daimon': at(*daimon, yaw=number(heading(points[k - 3], points[(k + 3) % len(points)]), 3), half=number(width[k])),
        'sanmon': at(*sanmon, yaw=number(heading(sanmon, corners[4]), 3)),
        'daiden': at(*daiden, yaw=number(heading(daiden, sanmon), 3)),
        'wako': {**at(*Polygon(wako).centroid.coords[0]), 'ring': flat(wako), 'clock': [number(clock[0]), number(clock[1])],
                 'face': number(heading(clock, ginza), 3)},
        'sanai': at(*sanai),
        'gates': [at(*Polygon(ring(k)).centroid.coords[0], ring=flat(ring(k))) for k in SAKURADAMON],
        'crossings': crossings,
        'decks': decks,
        'pillars': pillars,
        'train': train,
    }

    # ---- the ground beyond: flat, and the moats as the map has them
    hills, step = 2600.0, 200.0
    hx = np.arange(-hills, hills + step, step)
    shown = water.intersection(shapely.box(-1800, -2200, 1800, 1600)).simplify(1.0)

    def rings(coords):
        return [number(v) for p in coords[:-1] for v in p]

    streets = [{'name': n} for n in names]
    places = []
    for name, i in ba.places(streets):
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'tokyo',
        'name': 'Tokyo',
        'credit': '© OpenStreetMap contributors',
        'water': number(ba.WATER),
        'track': {'points': [[number(x, 2), number(h, 3), number(z, 2), number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': [],
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [],  # js/tokyo.js draws them: they are lit differently from the other cities
        'trees': planted,
        'landmarks': [tokyo],
        'ground': {'x0': number(x0), 'z0': number(z0), 'step': number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [],
                   'green': bp.greens(nodes, ways, rels, grid)},
        'river': [[rings(np.array(p.exterior.coords))] + [rings(np.array(h.coords)) for h in p.interiors]
                  for p in polygons(shown, 60)],
        'hills': {'x0': -hills, 'z0': -hills, 'step': step, 'cols': len(hx), 'rows': len(hx),
                  'y': [int(LAND) - 1] * (len(hx) ** 2)},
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
    print(f'{len(blocks)} buildings, {len(planted)} trees, {len(sakura)} cherry trees, {len(decks)} decks, '
          f'{len(pillars)} pillars, train {len(train) // 2} points, ground {cols} x {rows}')
    print(f'run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print(f'footprints cut back to the barriers: {cut}, still dropped: {len(dropped)}')
    print(f'nearest building to the centre line: {d.min():.1f} m')


if __name__ == '__main__':
    main()
