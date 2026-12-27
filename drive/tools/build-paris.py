#!/usr/bin/env python3
"""Builds drive/public/data/paris.json, the Paris street circuit of DORD Drive.

Laid out like the second Rouen lap: drive/tracks/paris.geojson holds the lap as straights that
meet at corners, each corner a radius or a roundabout, with the widths, the road heights, the
start line and the run-offs as points beside it. Open it in geojson.io, move a point and run
this again.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-paris.py

Options: --cache DIR for the downloads (default: dord-paris in the temp folder), --out FILE.

Sources are build-rouen.py's: OpenStreetMap, (c) OpenStreetMap contributors (ODbL), and
Terrain Tiles (EU-DEM here). The road heights are written by hand in the design file (a radar surface
is too lumpy in a dense city); the terrain tiles only give the far hills. The landmarks stand
where OpenStreetMap has them and are drawn by hand in js/paris.js.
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
from shapely.ops import polygonize, unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen2', Path(__file__).with_name('build-rouen2.py'))
r2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(r2)
br, ba = r2.br, r2.ba  # build-rouen.py and build-auckland.py, set up for this frame below

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/paris.geojson'

# the frame: x = metres east, z = metres south of 2.30 E 48.866 N
LON0, LAT0 = 2.3, 48.866
ba.LON0, ba.LAT0 = LON0, LAT0
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(LAT0)), 111210.0
ba.GRID, ba.AROUND = 6.0, 300.0
br.GRID = ba.GRID
ba.WATER, ba.SEABED = 0.0, -3.0

SEA_LEVEL = 29.5           # metres above sea that the game calls 0: the Seine
SEINE = 2191006            # its outline through central Paris, a multipolygon relation
HILLS, HILL_STEP = 3400.0, 80.0  # far enough to have Montmartre on the skyline
BUILDINGS_WITHIN = 220.0   # metres from the lap
r2.TREES_WITHIN = 60.0

# OpenStreetMap outlines that js/paris.js draws itself, so they are not drawn as plain blocks
CHAILLOT, PETIT, GRAND, ARC, BOURBON, MADELEINE = 6826569, 2778854, 56185523, 226413508, 1019368, 54180046
EIFFEL_AT = (-402.0, 860.0)
OBELISK_AT = (1547.2, 57.7)


def xz(lon, lat):
    return np.array(br.to_xz(lon, lat), float)


# ---------------------------------------------------------------- downloads

def load_osm(drawn, cache):
    """Every node, way and relation in small tiles along the drawn lap (not its whole box)."""
    tx, ty = 0.005, 0.004
    tiles = set()
    loop = np.vstack([drawn, drawn[0]])
    for a, b in zip(loop, loop[1:]):
        for t in np.linspace(0, 1, int(np.abs(b - a).max() / 0.0004) + 2):
            x, y = a + (b - a) * t
            for dx in (-0.0038, 0, 0.0038):
                for dy in (-0.0026, 0, 0.0026):
                    tiles.add((math.floor((x + dx) / tx), math.floor((y + dy) / ty)))
    nodes, ways, rels, tags = {}, {}, {}, {}
    for i, j in sorted(tiles):
        bbox = f'{i * tx:.3f},{j * ty:.3f},{(i + 1) * tx:.3f},{(j + 1) * ty:.3f}'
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


def seine(cache):
    """The river, from the full relation: its outline minus its islands."""
    path = ba.fetch(f'{br.OSM}/relation/{SEINE}/full.json', cache / f'relation_{SEINE}.json')
    elements = json.loads(path.read_text(encoding='utf-8'))['elements']
    at = {e['id']: (e['lon'], e['lat']) for e in elements if e['type'] == 'node'}
    refs = {e['id']: e['nodes'] for e in elements if e['type'] == 'way'}
    relation = next(e for e in elements if e['type'] == 'relation' and e['id'] == SEINE)
    lines = {'outer': [], 'inner': []}
    for m in relation['members']:
        if m['type'] == 'way' and m['ref'] in refs:
            line = LineString([xz(*at[r]) for r in refs[m['ref']]])
            lines[m.get('role') or 'outer'].append(line)
    water = unary_union(list(polygonize(unary_union(lines['outer']))))
    islands = unary_union(list(polygonize(unary_union(lines['inner']))))
    return shapely.make_valid(water.difference(islands))


# ---------------------------------------------------------------- ground

class Terrain:
    """The ground: level with the road nearby (a weighted average of the road's designed heights),
    easing to the radar heights far from it. Water at 0."""

    STEP = 24.0

    def __init__(self, water, points, height, dem, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + self.STEP, self.STEP), np.arange(z0, z1 + self.STEP, self.STEP))
        flat = np.c_[gx.ravel(), gz.ravel()]
        road = points[::5]
        road_h = height[::5]
        tree = cKDTree(road)
        dist, i = tree.query(flat, k=60)
        weight = np.exp(-((dist - dist[:, :1]) / 55.0) ** 2)  # the nearest road counts most
        near = (weight * road_h[i]).sum(1) / weight.sum(1)
        far = np.maximum(dem(gx, gz) - SEA_LEVEL, 2.0)
        far = gaussian_filter(minimum_filter(far, 7), 4).ravel()
        blend = np.clip((dist[:, 0] - 150) / 250, 0, 1)
        h = near * (1 - blend) + far * blend
        self.h = gaussian_filter(h.reshape(gx.shape), 1)

    def on_land(self, x, z):
        return ~shapely.contains_xy(self.water, x, z)

    def __call__(self, x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        rows, cols = self.h.shape
        fx = np.clip((x - self.x0) / self.STEP, 0, cols - 1.001)
        fz = np.clip((z - self.z0) / self.STEP, 0, rows - 1.001)
        i, j = fx.astype(int), fz.astype(int)
        a, b = fx - i, fz - j
        h = (self.h[j, i] * (1 - a) * (1 - b) + self.h[j, i + 1] * a * (1 - b)
             + self.h[j + 1, i] * (1 - a) * b + self.h[j + 1, i + 1] * a * b)
        return np.where(self.on_land(x, z), h, ba.WATER)


def greens(nodes, ways, rels, grid):
    """Ground vertices that are lawn or park, as [first, count, first, count, ...]."""
    x0, z0, cols, rows, _ = grid
    areas = []
    park = lambda t: t.get('leisure') in ('park', 'garden') or t.get('landuse') in ('grass', 'meadow', 'forest') \
        or t.get('natural') in ('wood', 'grassland')
    for refs, t in ways.values():
        if park(t) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            areas.append(Polygon([xz(*nodes[r]) for r in refs]).buffer(0))
    for members, t in rels.values():
        if park(t) and t.get('type') == 'multipolygon':
            outers = [LineString([xz(*nodes[r]) for r in ways[m['ref']][0] if r in nodes]) for m in members
                      if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner']
            areas += list(polygonize(unary_union(outers)))
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    green = unary_union(areas)
    shapely.prepare(green)
    mask = shapely.contains_xy(green, gx, gz).ravel()
    out, k = [], 0
    while k < mask.size:
        if not mask[k]:
            k += 1
            continue
        start = k
        while k < mask.size and mask[k]:
            k += 1
        out += [start, k - start]
    return out


# ---------------------------------------------------------------- buildings

HEIGHTS = {'yes': 19, 'apartments': 20, 'residential': 19, 'office': 21, 'commercial': 18, 'retail': 14,
           'hotel': 21, 'house': 10, 'detached': 10, 'church': 20, 'chapel': 12, 'school': 14,
           'university': 18, 'government': 19, 'public': 17, 'kiosk': 3, 'service': 4, 'garage': 3,
           'garages': 3, 'shed': 3, 'greenhouse': 4, 'toilets': 3, 'roof': 4, 'construction': 12}


def height_of(tags, key):
    if (h := br.metres(tags.get('height'))) is not None:
        return h
    if (levels := br.metres(tags.get('building:levels'))) is not None:
        return 3.2 * max(levels, 1) + 1.5
    spread = 0.9 + 0.2 * ((key * 2654435761) % 1000) / 1000
    return HEIGHTS.get(tags.get('building'), 18) * spread


def inset(ring, by):
    """The outline moved `by` metres inwards, a vertex for each vertex (mitred), or None."""
    pts = np.asarray(ring, float)
    area = 0.5 * np.sum(pts[:, 0] * np.roll(pts[:, 1], -1) - np.roll(pts[:, 0], -1) * pts[:, 1])
    way = 1 if area > 0 else -1
    before = pts - np.roll(pts, 1, 0)
    after = np.roll(pts, -1, 0) - pts
    lb, la = np.linalg.norm(before, axis=1), np.linalg.norm(after, axis=1)
    if (lb < 0.3).any() or (la < 0.3).any():
        return None
    before, after = before / lb[:, None], after / la[:, None]
    n1 = way * np.c_[-before[:, 1], before[:, 0]]  # inward normals of the two walls at each vertex
    n2 = way * np.c_[-after[:, 1], after[:, 0]]
    reach = np.maximum(1 + (n1 * n2).sum(1), 0.35)[:, None]
    out = pts + by * (n1 + n2) / reach
    inner = Polygon(out)
    if not inner.is_valid or inner.area < 0.4 * abs(area):
        return None
    return out


def footprint_of(key, parts):
    """The rings of one footprint by its way or relation id."""
    out = [r for k, _, r in parts if k == key or k // 10 == key]
    if not out:
        raise SystemExit(f'OpenStreetMap data has no outline {key}')
    return out


# ---------------------------------------------------------------- the road

def heights_along(points, spots):
    """The road's height at each point: straight between the designed spots, then rounded off."""
    keys = [(s['at'], s['m'] - SEA_LEVEL) for s in spots]
    return gaussian_filter1d(r2.along(points, keys), 14, mode='wrap', truncate=4)


def number(v, digits=1):
    return ba.number(v, digits)


def flat(ring, digits=1):
    return [number(v, digits) for p in ring for v in p]


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-paris')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/paris.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, sweeps = r2.layout(corners, radius, street, spots)
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]
    # the quay changes name where Avenue de la Bourdonnais and Pont de l'Alma meet it
    for k, name in enumerate(names):
        if name.startswith('Quai'):
            x = points[k, 0]
            names[k] = 'Quai Jacques Chirac' if x < -330 else 'Quai Branly' if x < 100 else "Quai d'Orsay"

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels, node_tags = load_osm(drawn, args.cache)
    water = seine(args.cache)
    height = heights_along(points, spots['height'])
    dem = br.Dem(args.cache)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    terrain = Terrain(water, points, height, dem, *lo, *hi)

    bridge = shapely.contains_xy(water.buffer(3), *points.T)
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')

    outline = LineString(np.vstack([points, points[0]]))
    all_prints = br.footprints(nodes, ways, rels)
    chaillot = footprint_of(CHAILLOT, all_prints)
    grand = footprint_of(GRAND, all_prints)
    petit = footprint_of(PETIT, all_prints)
    special = unary_union([Polygon(r[0]).buffer(1) for k in (CHAILLOT, PETIT, GRAND, ARC, BOURBON, MADELEINE)
                           for r in footprint_of(k, all_prints)]
                          + [shapely.Point(EIFFEL_AT).buffer(90), shapely.Point(OBELISK_AT).buffer(20)])
    shapely.prepare(special)

    # the 3D shapes OpenStreetMap has for churches and towers, except the landmarks drawn by hand
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    parts = [p for p in parts if not special.intersects(Polygon(p['r']))]

    items = []
    for key, t, rings in all_prints:
        if key in stood_in or t.get('building') == 'roof' or t.get('location') == 'underground' \
                or br.metres(t.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 25 or outline.distance(poly) > BUILDINGS_WITHIN or special.intersects(poly):
            continue
        h = height_of(t, key)
        # fewer points in the outlines: half a metre is invisible from the road
        kept = []
        for r in rings:
            s = np.array(Polygon(r).simplify(0.6).exterior.coords)[:-1] if len(r) > 6 else r
            kept.append(s if len(s) >= 3 else r)
        items.append((max(h, 2.5), br.metres(t.get('min_height'), 0.0), kept, t.get('building') in ('house', 'detached')))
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

    # Haussmann roofs: stone walls up to the cornice, then a zinc mansard stepping in
    mansards = []
    for k, (building, source) in enumerate(zip(buildings, chosen)):
        tall, rings = building[1], everything.items[source][2]
        if not 12 <= tall <= 34 or len(building) != 3 or Polygon(rings[0]).area < 70:
            continue
        ring = building[2].reshape(-1, 2)
        roof = inset(ring, 2.2)
        if roof is None:
            continue
        building[1] = tall - 3.0  # the walls stop at the eaves
        mansards.append([k, flat(roof)])

    # trees: the mapped ones near the road
    mapped = [(lon, lat, t) for i, t in node_tags.items() if t.get('natural') == 'tree'
              for lon, lat in [nodes[i]]]
    planted = r2.trees(mapped, everything, water, points, width, runs, grid_height, [])

    # ---- the landmarks, drawn by js/paris.js: where each stands and how it faces
    def at(x, z, **extra):
        return {'x': number(x), 'y': number(grid_height(x, z)), 'z': number(z), **extra}

    def ring_of(rings):
        big = max(rings, key=lambda r: Polygon(r[0]).area)
        return flat(np.array(Polygon(big[0]).simplify(0.8).exterior.coords)[:-1])

    def heading(a, b):  # the game's: 0 faces +z and grows turning left
        return math.atan2(b[0] - a[0], b[1] - a[1])

    arc_at = corners[0]
    champs_axis = heading(arc_at, OBELISK_AT)
    eiffel_axis = heading((-636.0, 634.0), EIFFEL_AT)  # square to Pont d'Iéna
    marks = [
        {'kind': 'arc', **at(*arc_at), 'yaw': number(champs_axis, 3)},
        {'kind': 'eiffel', **at(*EIFFEL_AT), 'yaw': number(eiffel_axis, 3)},
        {'kind': 'obelisk', **at(*OBELISK_AT)},
        {'kind': 'chaillot', **at(-849, 416), 'rings': [flat(np.array(Polygon(r[0]).simplify(0.8).exterior.coords)[:-1])
                                                        for r in chaillot]},
        {'kind': 'grandpalais', **at(926, -22), 'ring': ring_of(grand)},
        {'kind': 'petitpalais', **at(1093, -6), 'ring': ring_of(petit)},
        # the Palais Bourbon's colonnade faces the Concorde across the river; the Madeleine stands up Rue Royale
        {'kind': 'temple', **at(1341, 470), 'yaw': number(heading((1341, 470), (1341 + 10, 470 - 100)), 3),
         'wide': 62, 'deep': 14, 'tall': 22, 'columns': 12, 'around': False},
        {'kind': 'temple', **at(1783, -435), 'yaw': number(heading((1783, -435), (1547, 58)), 3),
         'wide': 43, 'deep': 104, 'tall': 30, 'columns': 8, 'around': True},
        {'kind': 'invalides', **at(915, 1223), 'front': 930},
        {'kind': 'montparnasse', 'x': 1611, 'y': 10, 'z': 2658},
        {'kind': 'sacrecoeur', 'x': 3156, 'y': number(max(float(dem(3156.0, -2302.0)) - SEA_LEVEL, 60)), 'z': -2302},
    ]
    for x, z, r in ((1575, 1, 8.5), (1519, 115, 8.5)):  # the Concorde's two fountains
        marks.append({'kind': 'fountain', **at(x, z), 'r': r})
    centre = corners[13]
    for x, z in ((724, -366), (704, -323), (726, -298), (759, -296), (778, -340), (757, -364)):
        away = np.array([x, z]) - centre  # set out to the edge of the Rond-Point, clear of the chicane
        spot = centre + away / np.linalg.norm(away) * 49
        marks.append({'kind': 'fountain', **at(*spot), 'r': 4.0})
    # water in the gardens: the Trocadéro's long basin and any pond near the lap. Not under the road,
    # and not where a fountain is drawn (the Rond-Point's real basins sit where the chicane now runs)
    fountains = [shapely.Point(m['x'], m['z']) for m in marks if m['kind'] == 'fountain']
    road = shapely.union_all(shapely.buffer(shapely.points(points), width + 1))
    for key, (refs, t) in ways.items():
        if t.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            ring = np.array([xz(*nodes[r]) for r in refs])[:-1]
            poly = Polygon(ring)
            if 40 < poly.area < 8000 and outline.distance(poly) < 250 and not water.intersects(poly):
                c = ring.mean(0)
                if road.intersects(poly) or np.linalg.norm(c - centre) < 60 or any(f.distance(poly) < 10 for f in fountains):
                    continue
                marks.append({'kind': 'basin', **at(*c), 'ring': flat(np.array(poly.simplify(0.8).exterior.coords)[:-1])})

    # the two river bridges: the ends of each crossing, for their pylons, statues and arch
    spans = []
    for a, b in deck:
        mid = (a + ((b - a) % len(points)) // 2) % len(points)
        name = names[mid]
        over = [k % len(points) for k in range(a, a + (b - a) % len(points) + 1) if bridge[k % len(points)]]
        ends = points[over[0]], points[over[-1]]
        spans.append(name)
        marks.append({'kind': 'alexandre' if 'Alexandre' in name else 'iena',
                      'x': number(points[mid, 0]), 'y': number(height[mid]), 'z': number(points[mid, 1]),
                      'a': [number(v) for v in ends[0]], 'b': [number(v) for v in ends[1]],
                      'half': number(width[mid]),
                      # one arch carries the Pont Alexandre III: nothing stands in the river under it
                      **({'noPiers': number(np.linalg.norm(ends[1] - ends[0]) / 2 + 5)} if 'Alexandre' in name else {})})
    if sorted(spans) != ['Pont Alexandre III', "Pont d'Iéna"]:
        raise SystemExit(f'expected the two bridges, found {spans}')

    # grandstands on the start straight, both sides, behind the barriers
    for side, offset in ((-1, 60.0), (1, 60.0), (-1, -120.0)):
        k = int(offset // ba.STEP) % len(points)
        t = points[(k + 3) % len(points)] - points[k - 3]
        t /= np.linalg.norm(t)
        right = np.array([-t[1], t[0]])
        spot = points[k] + right * side * (width[k] + 7.5)
        face = heading(spot, points[k])
        marks.append({'kind': 'stand', **at(*spot), 'yaw': number(face, 3), 'long': 56})
        # no tree grows up through the seats
        ahead = np.array([math.sin(face), math.cos(face)])
        planted = [tree for tree in planted
                   if not (abs((np.array([tree[0], tree[2]]) - spot) @ [ahead[1], -ahead[0]]) < 31
                           and -5 - tree[4] < (np.array([tree[0], tree[2]]) - spot) @ ahead < 4 + tree[4])]

    # distant ground: Paris's hills, Montmartre to the north-east
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz) - SEA_LEVEL, 0)
    far = gaussian_filter(minimum_filter(far, 3), 1)
    box = shapely.box(-HILLS, -HILLS, HILLS, HILLS)
    shown = water.intersection(box).simplify(2)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    def rings(coords):
        return [number(v) for p in coords[:-1] for v in p]

    streets = [{'name': names[i], **({'bridge': 'yes'} if bridge[i] else {})} for i in range(len(points))]
    places = []
    for name, i in ba.places(streets):
        name = name.removesuffix(' flyover')
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'paris',
        'name': 'Paris',
        'credit': '© OpenStreetMap contributors · Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
        'water': number(ba.WATER),
        'track': {'points': [[number(x, 2), number(h, 3), number(z, 2), number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': [],
        'buildings': [[number(v[0]), number(v[1])] + [[number(c) for c in r] for r in v[2:]] for v in buildings],
        'haussmann': True,  # stone fronts with balconies, rather than the glass of a modern city
        'mansards': mansards,
        'trees': planted,
        'landmarks': [{'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [number(v) for q in p['r'] for v in q], 'y0': number(p['y0']), 'y1': number(p['y1']),
             **({'h': number(p['h'])} if 'h' in p else {}),
             **({'g': [number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]}] + marks,
        'ground': {'x0': number(x0), 'z0': number(z0), 'step': number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [],
                   'green': greens(nodes, ways, rels, grid)},
        'river': [[rings(np.array(p.exterior.coords))] + [rings(np.array(h.coords)) for h in p.interiors] for p in pieces],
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
    print(f'{len(buildings)} buildings ({len(mansards)} with mansards), {len(parts)} landmark parts, {len(planted)} trees, ground {cols} x {rows}')
    print(f'decks {[[int(v * ba.STEP) for v in d] for d in deck]}, run-offs {[[int(a * ba.STEP), int(b * ba.STEP), s, e] for a, b, s, e in runs]}')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:8])
    print(f'nearest building to the centre line: {d.min():.1f} m, barrier closer than 0.2 m to one at',
          sorted({int(i * ba.STEP // 50 * 50) for i in np.nonzero(d < width + 0.2)[0]}))


if __name__ == '__main__':
    main()
