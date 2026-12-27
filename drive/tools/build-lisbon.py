#!/usr/bin/env python3
"""Builds drive/public/data/lisbon.json, the Lisbon street circuit of DORD Drive.

Laid out like the Paris lap: drive/tracks/lisbon.geojson holds the lap as straights that meet at
corners, each corner a radius or a roundabout, with the widths, the road heights, the start line,
the run-offs, the parked trams and the far bank of the Tagus beside it. Open it in geojson.io,
move a point and run this again.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-lisbon.py

Options: --cache DIR for the downloads (default: dord-lisbon in the temp folder), --out FILE.

Sources are build-rouen.py's: OpenStreetMap, (c) OpenStreetMap contributors (ODbL), and
Terrain Tiles (EU-DEM here). The road heights are written by hand in the design file. Unlike the
other laps, a building the road would cut is trimmed back to the barrier rather than left out, so
the old streets stay closed in. The landmarks stand where OpenStreetMap has them and are drawn by
hand in js/lisbon.js.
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
from shapely.ops import linemerge, unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_paris', Path(__file__).with_name('build-paris.py'))
p = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(p)
r2, br, ba = p.r2, p.br, p.ba  # the earlier builders, set up for this frame below

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/lisbon.geojson'

# the frame: x = metres east, z = metres south of 9.14 W 38.71 N
LON0, LAT0 = -9.14, 38.71
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 111210.0
ba.GRID, ba.AROUND = 6.0, 320.0
br.GRID = ba.GRID
ba.WATER, ba.SEABED = 0.0, -3.0
p.SEA_LEVEL = 0.0          # the game's 0 is the Tagus

HILLS, HILL_STEP = 3400.0, 80.0  # far enough for Almada across the river
BUILDINGS_WITHIN = 240.0   # metres from the lap
r2.TREES_WITHIN = 60.0
SETBACK = 1.6              # barrier to a trimmed facade
QUAY = 1.9                 # the river wall, above the water
# along these, driving west, the Tagus comes right up to the barrier on the left
RIVERSIDE = {'Avenida Infante Dom Henrique', 'Avenida da Ribeira das Naus'}

# OpenStreetMap outlines that js/lisbon.js draws itself, so they are not drawn as plain blocks
ARCH_AT, KING_AT, LIFT_AT = (284.0, 180.0), (307.5, 276.0), (54.5, -235.5)
THEATRE_AT, PEDRO_AT, POMBAL_AT = (20.0, -531.0), (54.5, -422.0), (-869.0, -1698.0)
RESTAURADORES_AT, CASTLE_AT, PANTEON_AT = (-147.0, -640.0), (565.0, -437.0), (1331.0, -554.0)
CATHEDRAL_AT, COLUMNS_AT = (643.0, 30.0), (333.0, 385.0)
ELSEWHERE = [(ARCH_AT, 17), (KING_AT, 16), (LIFT_AT, 12), (PEDRO_AT, 8), (POMBAL_AT, 30),
             (RESTAURADORES_AT, 14), (CASTLE_AT, 46), (PANTEON_AT, 30), (CATHEDRAL_AT, 34), (COLUMNS_AT, 30)]
# the yellow arcades round Praça do Comércio: x0, z0, x1, z1
COMERCIO = (140.0, 110.0, 520.0, 330.0)


def xz(lon, lat):
    return np.array(br.to_xz(lon, lat), float)


def tagus(nodes, ways, south):
    """The river: north of the far bank drawn in the design file, south of OpenStreetMap's coast."""
    lines = [LineString([xz(*nodes[r]) for r in refs]) for refs, t in ways.values()
             if t.get('natural') == 'coastline' and len(refs) > 1 and all(r in nodes for r in refs)]
    merged = linemerge(unary_union(lines))
    chain = max(getattr(merged, 'geoms', [merged]), key=lambda g: g.length)
    shore = np.array(chain.coords)
    if shore[0, 0] > shore[-1, 0]:
        shore = shore[::-1]
    # carried on straight past the ends of the downloaded tiles
    north = np.vstack([[-4000, shore[0, 1]], shore, [4000, shore[-1, 1]]])
    far = np.vstack([[-4000, south[0, 1]], south, [4000, south[-1, 1]]])
    water = Polygon(np.vstack([north, far[::-1]]))
    return shapely.make_valid(water)


def quayside(points, width, names, turn):
    """The strip between the river road and the Tagus, which the game gives to the water. `turn` is
    the index of the hairpin: the eastbound leg before it is inland."""
    idx = [i for i in range(turn, len(points)) if names[i] in RIVERSIDE]
    near, far = [], []
    for i in idx:
        t = points[(i + 4) % len(points)] - points[i - 4]
        t /= np.linalg.norm(t)
        out = np.array([-t[1], t[0]])
        out = out if out[1] > 0 else -out  # south
        near.append(points[i] + out * (width[i] + 1.2))
        far.append(points[i] + out * 260)
    return shapely.make_valid(Polygon(np.vstack([near, far[::-1]]))).buffer(0)


class Terrain(p.Terrain):
    """Paris's ground, keeping more of the hills: Lisbon is made of them."""

    def __init__(self, water, points, height, dem, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + self.STEP, self.STEP), np.arange(z0, z1 + self.STEP, self.STEP))
        flat = np.c_[gx.ravel(), gz.ravel()]
        road, road_h = points[::4], height[::4]
        dist, i = cKDTree(road).query(flat, k=24)
        weight = np.exp(-((dist - dist[:, :1]) / 32.0) ** 2)  # the nearest road counts most
        near = (weight * road_h[i]).sum(1) / weight.sum(1)
        far = np.maximum(dem(gx, gz), 2.5)
        far = gaussian_filter(minimum_filter(far, 3), 1.5).ravel()
        blend = np.clip((dist[:, 0] - 60) / 200, 0, 1)
        h = near * (1 - blend) + far * blend
        self.h = gaussian_filter(h.reshape(gx.shape), 1)


def trim(items, corridor):
    """Each building cut back to the road's edge: (height, min height, rings, is a house)."""
    shapely.prepare(corridor)
    out, trimmed = [], 0
    for height, low, rings, house in items:
        poly = shapely.make_valid(Polygon(rings[0], rings[1:]))
        if not corridor.intersects(poly):
            out.append((height, low, rings, house))
            continue
        trimmed += 1
        rest = poly.difference(corridor)
        for piece in getattr(rest, 'geoms', [rest]):
            if piece.geom_type != 'Polygon' or piece.area < 40:
                continue
            piece = piece.simplify(0.4)
            if piece.geom_type != 'Polygon' or piece.is_empty:
                continue
            kept = [np.array(r.coords)[:-1] for r in [piece.exterior, *piece.interiors]]
            out.append((height, low, [r for r in kept if len(r) >= 3], house))
    return out, trimmed


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-lisbon')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/lisbon.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, sweeps = r2.layout(corners, radius, street, spots)
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels, node_tags = p.load_osm(drawn, args.cache)
    features = json.loads(DESIGN.read_text(encoding='utf-8'))['features']
    south = np.array([xz(*c) for c in next(f for f in features if f['properties']['kind'] == 'south-bank')
                      ['geometry']['coordinates']])
    water = tagus(nodes, ways, south)
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')
    strip = quayside(points, width, names, names.index('Santa Apolónia'))
    water = shapely.make_valid(unary_union([water, strip]))

    height = p.heights_along(points, spots['height'])
    dem = br.Dem(args.cache)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = Terrain(water, points, height, dem, *lo, *hi)
    outline = LineString(np.vstack([points, points[0]]))
    road = cKDTree(points)

    ba.RUNOFFS = [(r['at'][0], r['at'][1], r['extra']) for r in spots.get('runoff', [])]
    runs = ba.run_offs(points)
    reach = width.copy()
    for a, b, _, extra in runs:
        reach[np.arange(a - 8, b + 9 + (len(points) if b < a else 0)) % len(points)] += extra

    def heading(a, b):  # the game's: 0 faces +z and grows turning left
        return math.atan2(b[0] - a[0], b[1] - a[1])

    # the parked trams: each a little back from the barrier, along the street
    trams = []
    for spot in spots.get('tram', []):
        k = int(road.query(spot['at'])[1])
        along = points[(k + 3) % len(points)] - points[k - 3]
        along /= np.linalg.norm(along)
        right = np.array([-along[1], along[0]])
        side = 1 if (spot['at'] - points[k]) @ right > 0 else -1
        at = points[k] + right * side * (reach[k] + 2.6)
        trams.append((at, math.atan2(along[0], along[1])))

    # the grandstands on the start straight
    stands = []
    for side, offset in ((-1, 40.0), (1, 40.0), (-1, -110.0), (1, -110.0)):
        k = int(offset // ba.STEP) % len(points)
        along = points[(k + 3) % len(points)] - points[k - 3]
        along /= np.linalg.norm(along)
        right = np.array([-along[1], along[0]])
        spot = points[k] + right * side * (width[k] + 7.5)
        stands.append((spot, heading(spot, points[k]), LineString([spot - along * 29, spot + along * 29]).buffer(6)))

    # ---- buildings
    corridor = unary_union([shapely.union_all(shapely.buffer(shapely.points(points), reach + SETBACK, quad_segs=6))]
                           + [LineString([at - 5 * np.array([math.sin(y), math.cos(y)]),
                                          at + 5 * np.array([math.sin(y), math.cos(y)])]).buffer(2.2) for at, y in trams]
                           + [s for _, _, s in stands] + [strip]).simplify(0.25)
    special = unary_union([Point(at).buffer(r) for at, r in ELSEWHERE])
    theatre = Point(THEATRE_AT).buffer(14)
    shapely.prepare(special)
    all_prints = br.footprints(nodes, ways, rels)
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    parts = [q for q in parts if not special.intersects(Polygon(q['r'])) and not corridor.intersects(Polygon(q['r']))]

    items = []
    for key, t, rings in all_prints:
        if key in stood_in or t.get('building') == 'roof' or t.get('location') == 'underground' \
                or br.metres(t.get('layer'), 0) < 0:
            continue
        poly = shapely.make_valid(Polygon(rings[0]))
        if poly.area < 25 or outline.distance(poly) > BUILDINGS_WITHIN or theatre.intersects(poly) \
                or special.contains(poly.representative_point()):
            continue
        h = p.height_of({**t, 'building': t.get('building')}, key) * (0.85 if not (t.get('height') or t.get('building:levels')) else 1)
        kept = []
        for r in rings:
            s = np.array(Polygon(r).simplify(0.7).exterior.coords)[:-1] if len(r) > 6 else r
            kept.append(s if len(s) >= 3 else r)
        items.append((max(h, 2.5), br.metres(t.get('min_height'), 0.0), kept, t.get('building') in ('house', 'detached')))
    items, trimmed = trim(items, corridor)
    everything = br.Footprints(items)

    deck = ba.decks(points, height, terrain, np.zeros(len(points), bool))  # no bridge on this lap
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    # the ground never comes up through the road
    dist, i = road.query(np.c_[gx.ravel(), gz.ravel()])
    under = (height[i] - 0.3).reshape(gx.shape)
    y = np.where((dist < width[i] + ba.GRID * 1.42).reshape(gx.shape), np.minimum(y, under), y)
    # and the ground stops at the river wall
    y = np.where(shapely.contains_xy(strip, gx, gz) & (dist > width[i] - 4.0).reshape(gx.shape), ba.SEABED, y)
    grid = (x0, z0, cols, rows, y)

    def grid_height(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)

    # tiled roofs: the walls stop at the eaves and a low roof slopes in from them
    roofs, comercio = [], []
    cx0, cz0, cx1, cz1 = COMERCIO
    for k, (building, source) in enumerate(zip(buildings, chosen)):
        tall, rings = building[1], everything.items[source][2]
        centre = rings[0].mean(0)
        if cx0 < centre[0] < cx1 and cz0 < centre[1] < cz1 and Polygon(rings[0]).area > 150:
            comercio.append(k)
            building[1] = 17.0 if tall > 8 else tall
        if not 6 <= building[1] <= 30 or len(building) != 3 or Polygon(rings[0]).area < 60:
            continue
        roof = p.inset(building[2].reshape(-1, 2), 2.6)
        if roof is None:
            continue
        building[1] -= 1.0
        roofs.append([k, p.flat(roof)])

    # trees: the mapped ones near the road, but not in the stands or the trams
    mapped = [(lon, lat, t) for i_, t in node_tags.items() if t.get('natural') == 'tree' for lon, lat in [nodes[i_]]]
    planted = r2.trees(mapped, everything, water, points, width, runs, grid_height, [])
    clear = unary_union([s for _, _, s in stands] + [Point(at).buffer(5) for at, _ in trams]
                        + [Point(a).buffer(r) for a, r in ELSEWHERE] + [theatre.buffer(8)])
    planted = [t for t in planted if not clear.intersects(Point(t[0], t[2]).buffer(t[4]))]

    # pines on the castle's hill, which is too far from the road for its houses to be drawn
    rnd = np.random.default_rng(1755)
    for _ in range(260):
        turn, far_out = rnd.uniform(0, 2 * math.pi), rnd.uniform(48, 135)
        x, z = CASTLE_AT[0] + far_out * math.cos(turn), CASTLE_AT[1] + far_out * math.sin(turn)
        if road.query((x, z))[0] > 180:
            tall = rnd.uniform(6, 10)
            planted.append([p.number(x), p.number(grid_height(x, z)), p.number(z), p.number(tall), p.number(tall * 0.34)])

    # ---- the landmarks, drawn by js/lisbon.js: where each stands and how it faces
    def at(x, z, **extra):
        return {'x': p.number(x), 'y': p.number(grid_height(x, z)), 'z': p.number(z), **extra}

    def square(name):
        refs = max((r for r, t in ways.values() if t.get('name') == name and r[0] == r[-1] and len(r) > 3),
                   key=lambda r: Polygon([xz(*nodes[n]) for n in r]).area)
        return p.flat([xz(*nodes[n]) for n in refs[:-1]])

    marks = [
        {'kind': 'ruaaugusta', **at(*ARCH_AT), 'yaw': 0},           # its front to the square, south
        {'kind': 'king', **at(*KING_AT), 'yaw': 0},
        {'kind': 'columns', 'x': p.number(COLUMNS_AT[0]), 'y': 0, 'z': p.number(COLUMNS_AT[1])},
        {'kind': 'lift', **at(*LIFT_AT)},
        {'kind': 'pedro', **at(*PEDRO_AT)},
        {'kind': 'temple', **at(THEATRE_AT[0], THEATRE_AT[1] + 20), 'yaw': 0, 'wide': 44, 'deep': 36, 'tall': 22,
         'columns': 6, 'around': False},                            # the Teatro D. Maria II
        {'kind': 'obelisk', **at(*RESTAURADORES_AT)},
        {'kind': 'pombal', **at(*POMBAL_AT), 'yaw': p.number(heading(POMBAL_AT, (-83.0, -554.0)), 3)},
        {'kind': 'castle', 'x': CASTLE_AT[0], 'y': p.number(float(terrain(*CASTLE_AT))), 'z': CASTLE_AT[1]},
        {'kind': 'cathedral', **at(*CATHEDRAL_AT), 'yaw': p.number(heading((643, 30), (560, 45)), 3)},
        {'kind': 'panteon', **at(*PANTEON_AT)},
        # across the river, nearer than in life so that they are in view down the river road
        {'kind': 'abril', 'x': -1650, 'y': 0, 'z': 1350, 'yaw': 0.16},
        {'kind': 'cristo', 'x': -1250, 'y': p.number(max(float(dem(-1250.0, 2400.0)), 25.0)), 'z': 2400},
    ]
    marks += [{'kind': 'stand', **at(*spot), 'yaw': p.number(face, 3), 'long': 56} for spot, face, _ in stands]
    marks += [{'kind': 'tram', **at(*spot), 'yaw': p.number(face, 3)} for spot, face in trams]
    for x, z in ((45.0, -470.0), (66.0, -372.0)):  # Rossio's two fountains
        marks.append({'kind': 'fountain', **at(x, z), 'r': 6.5})
    # the black and white wave pavement of the two great squares
    for name in ('Praça Dom Pedro IV',):
        marks.append({'kind': 'calcada', 'x': 0, 'y': 0, 'z': 0, 'ring': square(name)})
    marks.append({'kind': 'calcada', 'x': 0, 'y': 0, 'z': 0,
                  'ring': [225, 186, 390, 186, 390, 318, 225, 318]})

    # distant ground: the city's hills and Almada's across the river
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz), 0)
    far = gaussian_filter(minimum_filter(far, 3), 1)
    box = shapely.box(-HILLS, -HILLS, HILLS, HILLS)
    shown = water.intersection(box).simplify(2)
    pieces = [q for q in getattr(shown, 'geoms', [shown]) if q.geom_type == 'Polygon' and q.area > 500]

    def rings(coords):
        return [p.number(v) for q in coords[:-1] for v in q]

    streets = [{'name': names[i]} for i in range(len(points))]
    places = []
    for name, i in ba.places(streets):
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'lisbon',
        'name': 'Lisbon',
        'credit': '© OpenStreetMap contributors · Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
        'water': p.number(ba.WATER),
        'quay': QUAY,
        'track': {'points': [[p.number(x, 2), p.number(h, 3), p.number(z, 2), p.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[p.number(v[0]), p.number(v[1])] + [[p.number(c) for c in r] for r in v[2:]] for v in buildings],
        'lisbon': True,  # painted and tiled fronts, red roofs
        'mansards': roofs,
        'arcades': comercio,
        'trees': planted,
        'landmarks': [{'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**q, 'r': [p.number(v) for r in q['r'] for v in r], 'y0': p.number(q['y0']), 'y1': p.number(q['y1']),
             **({'h': p.number(q['h'])} if 'h' in q else {}),
             **({'g': [p.number(v, 3) for v in q['g']]} if 'g' in q else {})} for q in parts]}] + marks,
        'ground': {'x0': p.number(x0), 'z0': p.number(z0), 'step': p.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [],
                   'green': p.greens(nodes, ways, rels, grid)},
        'river': [[rings(np.array(q.exterior.coords))] + [rings(np.array(h.coords)) for h in q.interiors] for q in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    d = everything.distance(points)[0]
    grade = np.gradient(height) / ba.STEP
    steep = int(np.abs(grade).argmax())
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, steepest {np.abs(grade).max() * 100:.1f}% at {steep * ba.STEP:.0f} m, '
          f'half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'{len(buildings)} buildings ({len(roofs)} roofs, {len(comercio)} arcaded, {trimmed} trimmed), '
          f'{len(parts)} landmark parts, {len(planted)} trees, {len(trams)} trams, ground {cols} x {rows}')
    print(f'run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped))
    print(f'nearest building to the centre line: {d.min():.1f} m, barrier closer than 0.2 m to one at',
          sorted({int(i * ba.STEP // 50 * 50) for i in np.nonzero(d < width + 0.2)[0]}))


if __name__ == '__main__':
    main()
