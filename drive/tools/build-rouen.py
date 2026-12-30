#!/usr/bin/env python3
"""Builds drive/public/data/rouen.json, the Rouen street circuit of DORD Drive.

Run from the repository root, like build-auckland.py, whose line matching and road building it
borrows:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-rouen.py

Options: --cache DIR for the downloads (default: dord-rouen in the temp folder), --out FILE.

Sources (downloaded once, about 60 MB, into the cache):
  drive/tracks/rouen.geojson               the route, drawn on a map
  api.openstreetmap.org                    streets, buildings, the Seine and the 3D shapes of the
                                           cathedral and churches: (c) OpenStreetMap contributors (ODbL)
  s3.amazonaws.com/elevation-tiles-prod    Terrain Tiles (EU-DEM here, about 30 m), AWS Open Data

The frame: x = metres east, z = metres south of 1.09 E 49.44 N.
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
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, minimum_filter
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_auckland', Path(__file__).with_name('build-auckland.py'))
ba = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ba)

REPO = ba.REPO
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
ZOOM = 14
OSM = 'https://api.openstreetmap.org/api/0.6'
SEINE = 13820                  # the river's relation
FLECHE, FLECHE_TOP = 777334965, 151.0  # the cathedral's cast-iron spire, and its published height

# the frame, and the settings build-auckland.py reads from itself
ba.LON0, ba.LAT0, ba.M_PER_LON, ba.M_PER_LAT = 1.09, 49.44, 72480.0, 111218.0
ba.RIDE_BRIDGES = {'Pont Corneille', 'Pont Guillaume-le-Conquérant'}
ba.REROUTE = {}
ba.BRIDGE_HALF = 7.5
ba.SMOOTH = 10
ba.WATER, ba.SEABED = 0.0, -3.0

TUNNELS = {'Tunnel Saint-Herbland', 'Rue Eugène Boudin'}  # the only tunnels the lap may take
TUNNEL_NAME = 'Tunnel Saint-Herbland'
DEPTH = 5.6                    # road below street level in the tunnel: 4.8 m of air and the slab
RAMP = 80.0                    # metres to get down to that, and back up
STEEPEST = 0.085               # no ramp steeper than this: the trench starts earlier instead
TUNNEL_HALF = 6.5              # centre line to tunnel wall
CUT = 1.0                      # this far below the street, the road is in a cutting
SEA_LEVEL = 1.0                # the Seine in the height data; the game's water is at 0
QUAY = 4.5                     # the lowest the banks stand above the water
DECK = 10.0                    # the river bridges' road above the water, as high as their arches need
ON_RAMP = 100.0                # metres to climb up to it from the quay, and to come down
CAMBER = 1.0                   # metres more in the middle of each
START = (1.0885, 49.43445)     # start line, on Cours Clemenceau
GRID, AROUND = ba.GRID, 250.0
HILLS, HILL_STEP = 2600.0, 60.0  # how far the distant ground reaches, and its grid


def to_xz(lon, lat):
    return ba.to_xz(lon, lat)


# ---------------------------------------------------------------- downloads

def load_osm(drawn, cache):
    """Every node, way and relation in small tiles round the route."""
    tx, ty, pad = 0.005, 0.004, 0.0075
    lon0, lat0 = drawn.min(0) - pad
    lon1, lat1 = drawn.max(0) + pad
    nodes, ways, rels = {}, {}, {}
    for i in range(math.floor(lon0 / tx), math.floor(lon1 / tx) + 1):
        for j in range(math.floor(lat0 / ty), math.floor(lat1 / ty) + 1):
            bbox = f'{i * tx:.3f},{j * ty:.3f},{(i + 1) * tx:.3f},{(j + 1) * ty:.3f}'
            path = ba.fetch(f'{OSM}/map.json?bbox={bbox}', cache / f'osm_{i}_{j}.json')
            for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
                if e['type'] == 'node':
                    nodes[e['id']] = (e['lon'], e['lat'])
                elif e['type'] == 'way':
                    ways[e['id']] = (e['nodes'], e.get('tags', {}))
                else:
                    rels[e['id']] = (e['members'], e.get('tags', {}))
    return nodes, ways, rels


def river(nodes, ways, cache):
    """The water: the Seine from its full relation, plus docks and basins in the tiles."""
    path = ba.fetch(f'{OSM}/relation/{SEINE}/full.json', cache / f'relation_{SEINE}.json')
    elements = json.loads(path.read_text(encoding='utf-8'))['elements']
    at = {e['id']: (e['lon'], e['lat']) for e in elements if e['type'] == 'node'}
    refs = {e['id']: e['nodes'] for e in elements if e['type'] == 'way'}
    relation = next(e for e in elements if e['type'] == 'relation' and e['id'] == SEINE)
    lines = {'outer': [], 'inner': []}
    for m in relation['members']:
        if m['type'] == 'way' and m['ref'] in refs:
            xz = np.c_[to_xz(*np.array([at[r] for r in refs[m['ref']]]).T)]
            lines[m.get('role') or 'outer'].append(LineString(xz))
    water = unary_union(list(polygonize(unary_union(lines['outer']))))
    islands = unary_union(list(polygonize(unary_union(lines['inner']))))
    basins = []
    for refs_, tags in ways.values():
        if tags.get('natural') == 'water' and len(refs_) > 3 and refs_[0] == refs_[-1] and all(r in nodes for r in refs_):
            basins.append(Polygon(np.c_[to_xz(*np.array([nodes[r] for r in refs_]).T)]).buffer(0))
    return shapely.make_valid(unary_union([water.difference(islands), *basins]))


class Dem:
    """Heights from the Terrain Tiles, in metres above sea level."""

    def __init__(self, cache):
        self.cache, self.tiles = cache, {}

    def tile(self, x, y):
        if (x, y) not in self.tiles:
            path = ba.fetch(f'{TILES}/{ZOOM}/{x}/{y}.png', self.cache / f'terrain_{ZOOM}_{x}_{y}.png')
            a = np.asarray(Image.open(path).convert('RGB'), float)
            self.tiles[x, y] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        return self.tiles[x, y]

    def __call__(self, x, z):
        lon, lat = ba.to_lonlat(x, z)
        n = 256 * 2 ** ZOOM
        px = (np.asarray(lon) + 180) / 360 * n - 0.5
        py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - 0.5
        ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
        fx, fy = px - ix, py - iy
        out = np.zeros(np.shape(px))
        for dx in (0, 1):
            for dy in (0, 1):
                qx, qy = ix + dx, iy + dy
                v = np.zeros(np.shape(px))
                for key in set(zip(np.ravel(qx // 256), np.ravel(qy // 256))):
                    mine = (qx // 256 == key[0]) & (qy // 256 == key[1])
                    v = np.where(mine, self.tile(*map(int, key))[qy % 256, qx % 256], v)
                out += v * (fx if dx else 1 - fx) * (fy if dy else 1 - fy)
        return out


class Terrain:
    """The ground in the game: smoothed, banks at least QUAY above the water, water at 0.

    The height data is a radar surface, so roofs lift it in town: take the low values round
    each spot, then smooth.
    """

    def __init__(self, dem, water, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + GRID, GRID), np.arange(z0, z1 + GRID, GRID))
        h = dem(gx, gz) - SEA_LEVEL
        land = ~shapely.contains_xy(water, gx, gz)
        low = minimum_filter(np.where(land, h, 1e9), 7)
        low = np.where(land, low, 0)
        weight = gaussian_filter(land.astype(float), 8)
        smooth = gaussian_filter(np.where(land, low, 0), 8) / np.maximum(weight, 1e-6)
        self.h = np.maximum(smooth, QUAY)

    def on_land(self, x, z):
        return ~shapely.contains_xy(self.water, x, z)

    def __call__(self, x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        rows, cols = self.h.shape
        fx = np.clip((x - self.x0) / GRID, 0, cols - 1.001)
        fz = np.clip((z - self.z0) / GRID, 0, rows - 1.001)
        i, j = fx.astype(int), fz.astype(int)
        a, b = fx - i, fz - j
        h = (self.h[j, i] * (1 - a) * (1 - b) + self.h[j, i + 1] * a * (1 - b)
             + self.h[j + 1, i] * (1 - a) * b + self.h[j + 1, i + 1] * a * b)
        return np.where(self.on_land(x, z), h, ba.WATER)


# ---------------------------------------------------------------- buildings

def metres(text, default=None):
    try:
        return float(str(text).split()[0].replace(',', '.'))
    except (ValueError, IndexError):
        return default


HEIGHTS = {'house': 8, 'detached': 8, 'garage': 3, 'garages': 3, 'shed': 3, 'church': 17, 'chapel': 11,
           'school': 11, 'retail': 8, 'commercial': 14, 'office': 18, 'industrial': 9, 'apartments': 15,
           'kiosk': 3, 'service': 4}


def height_of(tags, key):
    if (h := metres(tags.get('height'))) is not None:
        return h
    if (levels := metres(tags.get('building:levels'))) is not None:
        return 3.1 * max(levels, 1) + 2.5
    spread = 0.75 + 0.5 * ((key * 2654435761) % 1000) / 1000  # the same for the same building, every time
    return HEIGHTS.get(tags.get('building'), 13) * spread


def ring_xz(refs, nodes):
    xz = np.c_[to_xz(*np.array([nodes[r] for r in refs if r in nodes]).T)]
    if len(xz) > 1 and np.allclose(xz[0], xz[-1]):
        xz = xz[:-1]
    return xz


def footprints(nodes, ways, rels):
    """[key, tags, rings] of every building, from closed ways and multipolygons."""
    out = []
    for key, (refs, tags) in ways.items():
        if tags.get('building') and refs[0] == refs[-1] and all(r in nodes for r in refs):
            out.append((key, tags, [ring_xz(refs, nodes)]))
    for key, (members, tags) in rels.items():
        if not tags.get('building') or tags.get('type') != 'multipolygon':
            continue
        rings = {'outer': [], 'inner': []}
        for m in members:
            if m['type'] == 'way' and m['ref'] in ways and all(r in nodes for r in ways[m['ref']][0]):
                xz = np.c_[to_xz(*np.array([nodes[r] for r in ways[m['ref']][0]]).T)]
                rings[m.get('role') or 'outer'].append(LineString(xz))
        holes = list(polygonize(unary_union(rings['inner']))) if rings['inner'] else []
        for k, outer in enumerate(polygonize(unary_union(rings['outer']))):
            inside = [np.array(h.exterior.coords)[:-1] for h in holes if outer.contains(h.representative_point())]
            out.append((key * 10 + k, tags, [np.array(outer.exterior.coords)[:-1], *inside]))
    return [(k, t, r) for k, t, r in out if len(r[0]) >= 3]


class Footprints(ba.Footprints):
    """build-auckland.py's footprint queries, over OpenStreetMap buildings."""

    def __init__(self, items):  # (height, min height, rings, is a house)
        self.items = items
        polys = [Polygon(r[0], [hole for hole in r[1:] if len(hole) >= 3]) for _, _, r, _ in items]
        self.polys = np.array([p if p.is_valid else shapely.make_valid(p) for p in polys], dtype=object)
        self.tree = STRtree(self.polys)


def landmarks(nodes, ways, rels, line, terrain):
    """The 3D parts OpenStreetMap has for the cathedral, churches and towers within sight.

    Returns the parts to draw, and the outlines they stand in for.
    """
    parts, outlines = [], []
    for key, (refs, tags) in ways.items():
        tall = tags.get('building:part') and tags.get('building:part') != 'no'
        tower = tags.get('building') and tags.get('roof:shape') == 'pyramidal' and metres(tags.get('height'), 0) >= 20
        if not (tall or tower) or refs[0] != refs[-1] or not all(r in nodes for r in refs):
            continue
        ring = ring_xz(refs, nodes)
        top, bottom = metres(tags.get('height')), metres(tags.get('min_height'), 0.0)
        if len(ring) < 3 or top is None or top <= bottom:
            continue
        if line.distance(shapely.points(ring.mean(0))) > 700:
            continue
        ground = float(np.min(terrain(*ring.T)))
        shape = {'pyramidal': 'p', 'gabled': 'g'}.get(tags.get('roof:shape'))
        rect = np.array(Polygon(ring).minimum_rotated_rectangle.exterior.coords)[:4]
        sides = [np.linalg.norm(rect[1] - rect[0]), np.linalg.norm(rect[2] - rect[1])]
        roof = 0.0
        if shape:
            roof = metres(tags.get('roof:height'), min(sides) * (0.7 if shape == 'p' else 0.45))
            roof = min(roof, top - bottom)
        part = {'r': ring, 'y0': ground + bottom, 'y1': ground + top}
        if shape:
            part['k'], part['h'] = shape, roof
        if shape == 'g':  # the ridge runs along the longer side
            a, b = (rect[1] - rect[0], rect[2] - rect[1])
            along, across = (a, b) if sides[0] >= sides[1] else (b, a)
            centre = rect.mean(0)
            part['g'] = [*centre, *(along / np.linalg.norm(along)), np.linalg.norm(along) / 2, np.linalg.norm(across) / 2]
        parts.append(part)
        if key == FLECHE:  # the mast that takes it to its full height
            x, z = ring.mean(0)
            square = np.array([[x - 0.6, z - 0.6], [x + 0.6, z - 0.6], [x + 0.6, z + 0.6], [x - 0.6, z + 0.6]])
            parts.append({'r': square, 'y0': ground + top - 8, 'y1': ground + FLECHE_TOP, 'k': 'p', 'h': FLECHE_TOP - top + 4})
    centres = [Polygon(p['r']).representative_point() for p in parts]
    tree = STRtree(centres)
    for key, tags, rings in footprints(nodes, ways, rels):
        if len(tree.query(Polygon(rings[0]).buffer(0), predicate='contains')) >= 3:
            outlines.append(key)
    return parts, set(outlines)


# ---------------------------------------------------------------- the road

def tunnel_range(streets):
    """(first, last) point index of the covered stretch."""
    inside = np.array([bool(s.get('tunnel')) for s in streets])
    if not inside.any():
        raise SystemExit('the line does not go through the tunnel')
    idx = np.nonzero(inside)[0]
    return int(idx.min()), int(idx.max())


def dip(height, a, b):
    """The road height with the tunnel dug into it over points a..b, ramps either side."""
    s = np.arange(len(height)) * ba.STEP
    into = np.maximum(a * ba.STEP - s, 0) + np.maximum(s - b * ba.STEP, 0)  # metres outside the tunnel
    t = np.clip(1 - into / RAMP, 0, 1)
    road = height - DEPTH * t * t * (3 - 2 * t)
    # near the tunnel, dig further out wherever that would still be too steep
    rise = STEEPEST * ba.STEP
    window = range(max(a - 120, 1), min(b + 120, len(road) - 1))
    for i in window:
        road[i] = min(road[i], road[i - 1] + rise)
    for i in reversed(window):
        road[i] = min(road[i], road[i + 1] + rise)
    return gaussian_filter1d(road, 5, mode='wrap', truncate=3)


def bridges(height, bridge):
    """Lifts the road over each river bridge to DECK, with ramps from the quays and a slight hump."""
    n, steps = len(height), ON_RAMP / ba.STEP
    out = height.copy()
    firsts = [i for i in range(n) if bridge[i] and not bridge[i - 1]]
    for a in firsts:
        length = 1
        while bridge[(a + length) % n]:
            length += 1
        if length * ba.STEP < 100:
            continue
        for k in range(-int(steps), length + int(steps)):
            i = (a + k) % n
            t = min(1.0, max(0.0, 1 + min(k, length - 1 - k) / steps))  # 1 on the bridge, easing off outside
            lift = height[i] + (max(DECK, height[i]) - height[i]) * t * t * (3 - 2 * t)
            if 0 <= k < length:
                lift += CAMBER * math.sin(math.pi * k / (length - 1)) ** 2
            out[i] = max(out[i], lift)
    return gaussian_filter1d(out, 6, mode='wrap')


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-rouen')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/rouen.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    route = json.loads((REPO / 'drive/tracks/rouen.geojson').read_text(encoding='utf-8'))
    drawn = np.array(route['features'][0]['geometry']['coordinates'], float)
    if np.allclose(drawn[0], drawn[-1], atol=1e-4):
        drawn = drawn[:-1]
    nodes, ways, rels = load_osm(drawn, args.cache)
    water = river(nodes, ways, args.cache)

    anchors = np.c_[to_xz(*drawn.T)]
    lo, hi = anchors.min(0) - AROUND - 60, anchors.max(0) + AROUND + 60
    dem = Dem(args.cache)
    terrain = Terrain(dem, water, *lo, *hi)

    # the streets the lap may use: nothing pedestrian, and no other tunnel
    roads = {k: (refs, tags) for k, (refs, tags) in ways.items()
             if tags.get('highway') in ba.ROADS - {'pedestrian'} and tags.get('area') != 'yes'
             and not (tags.get('tunnel') and tags.get('name') not in TUNNELS)}
    line, tags = ba.match_route(drawn, nodes, roads)

    outline = LineString(np.vstack([line, line[0]]))
    parts, stood_in = landmarks(nodes, ways, rels, outline, terrain)

    items, near_items = [], []
    covering = LineString(np.vstack([line, line[0]]))
    under_ways = unary_union([LineString(np.c_[to_xz(*np.array([nodes[r] for r in refs if r in nodes]).T)])
                              for refs, t in roads.values() if (t.get('tunnel') or t.get('bridge'))
                              and (t.get('name') in TUNNELS | ba.RIDE_BRIDGES)]).buffer(11)
    shapely.prepare(under_ways)
    for key, t, rings in footprints(nodes, ways, rels):
        if key in stood_in or t.get('building') == 'roof' or t.get('location') == 'underground' or metres(t.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 12 or covering.distance(poly) > 260:
            continue
        h = height_of(t, key)
        item = (max(h, 2.5), metres(t.get('min_height'), 0.0), rings, t.get('building') in ('house', 'detached'))
        items.append(item)
        if not under_ways.intersects(poly):  # what is above the tunnel or below a bridge does not push the line
            near_items.append(item)
    walls, everything = Footprints(near_items), Footprints(items)

    osm = ba.resample(line, ba.STEP)
    marks = ba.street_at(osm, line, tags)
    over = np.array([bool(t.get('bridge') or t.get('tunnel')) for t in marks])
    points = ba.elastic_band(ba.nudge_off_walls(osm, walls, terrain, over), walls)
    start = np.array(to_xz(*START))
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)

    streets = ba.street_at(points, line, tags)
    bridge = np.array([bool(t.get('bridge')) for t in streets])
    a, b = tunnel_range(streets)
    covered = np.zeros(len(points), bool)
    covered[a:b + 1] = True
    surface = bridges(ba.road_heights(points, terrain, streets), bridge)
    height = dip(surface, a, b)
    depth = surface - height

    width = ba.half_widths(points, walls, terrain, height, bridge)
    width = np.where(covered, TUNNEL_HALF, width)
    width = gaussian_filter1d(width, 4, mode='wrap')

    deck = ba.decks(points, height, terrain, bridge)
    grid = ba.ground_grid(points, width, height, terrain, deck, [])
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * GRID, z0 + np.arange(rows) * GRID)

    # the ground keeps its own height over the tunnel and along the cuttings down to it...
    sunk = depth > CUT
    vertices = np.c_[gx.ravel(), gz.ravel()]
    dist, i = cKDTree(points[sunk]).query(vertices)
    natural = np.where(terrain.on_land(gx, gz), np.maximum(terrain(gx, gz), ba.WATER + 0.5), ba.SEABED)
    y = np.where((dist < width[sunk][i] + GRID * 1.5).reshape(gx.shape), natural, y)
    # ...but never comes up through the road where that is still level with the street
    level = ~sunk & (height - terrain(*points.T) < 1.2)
    dist, i = cKDTree(points[level]).query(vertices)
    under = (height[level][i] - 0.3).reshape(gx.shape)
    y = np.where((dist < width[level][i] + GRID * 1.42).reshape(gx.shape), np.minimum(y, under), y)
    # ...and it is cut open where the ramps go down into it
    ramps = ba.resample(points, 1.0)
    near = cKDTree(points).query(ramps)[1]
    open_ramp = sunk[near] & ~covered[near]
    holes = set()
    for p, r in zip(ramps[open_ramp], width[near][open_ramp] + 0.4):
        c0, c1 = int((p[0] - r - x0) // GRID), int((p[0] + r - x0) // GRID)
        r0, r1 = int((p[1] - r - z0) // GRID), int((p[1] + r - z0) // GRID)
        for row in range(r0, r1 + 1):
            for col in range(c0, c1 + 1):
                dx = max(x0 + col * GRID - p[0], 0, p[0] - x0 - (col + 1) * GRID)
                dz = max(z0 + row * GRID - p[1], 0, p[1] - z0 - (row + 1) * GRID)
                if math.hypot(dx, dz) < r:
                    holes.add(row * (cols - 1) + col)
    grid = (x0, z0, cols, rows, y)

    reach = np.where(covered, -1.0, width)  # buildings stand over the tunnel
    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, reach)

    # timber frames in the old town, the right bank round the cathedral and the old market
    old = Polygon(np.c_[to_xz(*np.array([(1.0835, 49.4405), (1.0875, 49.4375), (1.1010, 49.4380),
                                          (1.1020, 49.4450), (1.0860, 49.4460)]).T)])
    timber = []
    for k, (building, source) in enumerate(zip(buildings, chosen)):
        rings = everything.items[source][2]
        if building[1] <= 19 and old.contains(shapely.points(rings[0].mean(0))) and (source * 7919) % 100 < 60:
            timber.append(k)

    # distant ground: the hills round the town
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz) - SEA_LEVEL, 0)
    far = minimum_filter(far, 3)
    far = gaussian_filter(far, 1)
    box = shapely.box(-HILLS, -HILLS, HILLS, HILLS)
    shown = water.intersection(box).simplify(2)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    def flat(coords):
        return [ba.number(v) for p in coords[:-1] for v in p]

    for i in np.nonzero(covered)[0]:  # one name all through the tunnel
        streets[i] = {**streets[i], 'name': TUNNEL_NAME}
    places = []
    for name, i in ba.places(streets):
        name = name.removesuffix(' flyover')  # places() calls a ridden bridge a flyover
        if not places or places[-1][0] != name:
            places.append([name, i])
    y = grid[4]
    data = {
        'id': 'rouen',
        'name': 'Rouen',
        'credit': '© OpenStreetMap contributors · Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
        'water': ba.number(ba.WATER),
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': ba.under_decks(points, deck, nodes, ways),
        'runoffs': [],
        'tunnels': [[a, b, TUNNEL_NAME]],
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]] for v in buildings],
        'timber': timber,
        'landmarks': [{'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [ba.number(v) for q in p['r'] for v in q], 'y0': ba.number(p['y0']), 'y1': ba.number(p['y1']),
             **({'h': ba.number(p['h'])} if 'h' in p else {}),
             **({'g': [ba.number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]}],
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': sorted(holes)},
        'river': [[flat(np.array(p.exterior.coords))] + [flat(np.array(h.coords)) for h in p.interiors] for p in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'{len(buildings)} buildings ({len(timber)} timber), {len(parts)} landmark parts, ground {cols} x {rows}, {len(holes)} holes')
    print(f'tunnel {a * ba.STEP:.0f} to {b * ba.STEP:.0f} m, decks {[[int(v * ba.STEP) for v in d] for d in deck]}')
    print('streets:', ' > '.join(name for name, _ in places))
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:8])


if __name__ == '__main__':
    main()
