#!/usr/bin/env python3
"""Build drive/public/data/sanfrancisco.json, the San Francisco street circuit.

The lap in tracks/sanfrancisco.geojson is a connected route along OpenStreetMap road
centrelines, not a fictional outline.  It links western Lombard Street, Presidio Boulevard,
Lincoln Boulevard, Crissy Field, Mason Street, Marina Boulevard and Divisadero Street.
The builder snaps that route to OSM again, eases corners only enough for the game car,
and samples the road and surrounding ground from elevation tiles.

Run from the repository root, in an environment with the geospatial packages:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-sanfrancisco.py

Options: --cache DIR (default: dord-sanfrancisco in the temp folder), --out FILE.

Sources (cached on the first run):
  drive/tracks/sanfrancisco.geojson       the OSM-centreline route and start
  overpass-api.de/api/interpreter         streets, buildings, parks and mapped trees:
                                           (c) OpenStreetMap contributors (ODbL)
  api.openstreetmap.org/api/0.6/relation/9451753/full.json
                                           San Francisco Bay multipolygon, same licence
  s3.amazonaws.com/elevation-tiles-prod   Terrarium terrain tiles, AWS Open Data;
                                           United States 3DEP (formerly NED), zoom 14

The frame is UTM zone 10N, with x metres east and z metres south of 122.44 W 37.802 N.
Road heights are in metres above the game's water level.  Corners are eased for the game
car, as on the other street laps; the route itself comes from the mapped road centrelines.
"""
import argparse
import importlib.util
import json
import math
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from scipy.ndimage import gaussian_filter, gaussian_filter1d, minimum_filter
from scipy.optimize import linprog
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent

def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

ba = load_module('build_auckland', HERE / 'build-auckland.py')
br = load_module('build_rouen', HERE / 'build-rouen.py')
# build-rouen imports its own copy of build-auckland; use that same copy for its helpers.
ba = br.ba
REPO = ba.REPO
DESIGN = REPO / 'drive/tracks/sanfrancisco.geojson'
OVERPASS = 'https://overpass-api.de/api/interpreter'
BAY = 'https://api.openstreetmap.org/api/0.6/relation/9451753/full.json'
BBOX = (37.790, -122.480, 37.820, -122.400)  # south, west, north, east
AREA_QUERY = f'''[out:json][timeout:180];(
  way["highway"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["building"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["natural"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["waterway"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["landuse"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["leisure"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["tourism"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["man_made"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);out body;>;out skel qt;'''
TREE_QUERY = f'[out:json][timeout:120];node["natural"="tree"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});out body;'

# Shared-builder settings.  These are game clearances, not claims about the real pavement.
ba.STEP = 2.0
ba.GRID = 5.0
ba.AROUND = 360.0
ba.SMOOTH = 5
ba.HALF_MIN = 5.0
ba.HALF_MAX = 9.5
ba.WALL_GAP = 1.5
ba.BRIDGE_HALF = 7.0
ba.WATER = 0.0
ba.SEABED = -3.0
ba.RUNOFFS = []
ba.REROUTE = {}
ba.RIDE_BRIDGES = set()
br.GRID = ba.GRID
br.AROUND = ba.AROUND
br.SEA_LEVEL = 0.0
br.QUAY = 1.5
br.ZOOM = 14
GRID = ba.GRID
AROUND = ba.AROUND
HILLS, HILL_STEP = 3000.0, 60.0
START = (-122.4500, 37.8052)  # on the Marina/Mason straight, before Divisadero
PALACE = 288371295  # OSM way: Palace of Fine Arts, building=temple, height=48
CREDIT = '© OpenStreetMap contributors · U.S. Geological Survey 3DEP'

# Use one projected, metre-based frame for every shared helper and for the DEM sampler.
FORWARD = Transformer.from_crs('EPSG:4326', 'EPSG:32610', always_xy=True)
INVERSE = Transformer.from_crs('EPSG:32610', 'EPSG:4326', always_xy=True)
ORIGIN_X, ORIGIN_Y = FORWARD.transform(-122.44, 37.802)

def to_xz(lon, lat):
    x, y = FORWARD.transform(lon, lat)
    return np.asarray(x) - ORIGIN_X, -(np.asarray(y) - ORIGIN_Y)

def to_lonlat(x, z):
    return INVERSE.transform(np.asarray(x) + ORIGIN_X, -np.asarray(z) + ORIGIN_Y)

ba.to_xz = to_xz
ba.to_lonlat = to_lonlat
br.to_xz = to_xz


def fetch_post(query, path):
    """Cache an Overpass POST, with the same retry behaviour as the other builders."""
    if path.exists():
        return path
    print('downloading', OVERPASS, path.name)
    request = urllib.request.Request(
        OVERPASS, data=urllib.parse.urlencode({'data': query}).encode(),
        headers={'User-Agent': 'DORD-Drive-track-builder/1.0'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=240) as response:
                payload = response.read()
            break
        except OSError:
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
    part = path.with_name(path.name + '.part')
    part.write_bytes(payload)
    part.replace(path)
    return path


def read_osm(cache):
    area = json.loads(fetch_post(AREA_QUERY, cache / 'osm-area.json').read_text(encoding='utf-8'))
    nodes = {e['id']: (e['lon'], e['lat']) for e in area['elements'] if e['type'] == 'node'}
    ways, rels = {}, {}
    for e in area['elements']:
        if e['type'] == 'way':
            refs = e['nodes']
            # Zero-length OSM segments make the shared matcher divide by zero.
            refs = [r for i, r in enumerate(refs) if i == 0 or r != refs[i - 1]]
            ways[e['id']] = (refs, e.get('tags', {}))
        elif e['type'] == 'relation':
            rels[e['id']] = (e.get('members', []), e.get('tags', {}))
    tree_data = json.loads(fetch_post(TREE_QUERY, cache / 'osm-trees.json').read_text(encoding='utf-8'))
    trees = [(e['lon'], e['lat'], e.get('tags', {})) for e in tree_data['elements']
             if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree']
    return nodes, ways, rels, trees


def bay_water(nodes, ways, cache):
    """The mapped bay, its islands, and the small mapped ponds beside the lap."""
    data = json.loads(ba.fetch(BAY, cache / 'san-francisco-bay.json').read_text(encoding='utf-8'))
    at = {e['id']: (e['lon'], e['lat']) for e in data['elements'] if e['type'] == 'node'}
    refs = {e['id']: e['nodes'] for e in data['elements'] if e['type'] == 'way'}
    relation = next(e for e in data['elements'] if e['type'] == 'relation' and e['id'] == 9451753)
    lines = {'outer': [], 'inner': []}
    for member in relation['members']:
        if member['type'] == 'way' and member['ref'] in refs:
            coords = [at[r] for r in refs[member['ref']] if r in at]
            if len(coords) > 1:
                lines[member.get('role') or 'outer'].append(LineString(np.c_[to_xz(*np.array(coords).T)]))
    outer = unary_union(list(polygonize(unary_union(lines['outer']))))
    inner = unary_union(list(polygonize(unary_union(lines['inner'])))) if lines['inner'] else Polygon()
    water = outer.difference(inner)
    ponds = []
    for refs_, tags in ways.values():
        if tags.get('natural') == 'water' and len(refs_) > 3 and refs_[0] == refs_[-1] \
                and all(r in nodes for r in refs_):
            ponds.append(Polygon(np.c_[to_xz(*np.array([nodes[r] for r in refs_]).T)]).buffer(0))
    return shapely.make_valid(unary_union([water, *ponds]))


def yes(value):
    return value not in (None, 'no', 'false', '0', 0, False)


def greens(nodes, ways, rels, grid):
    """Mapped parks and grass, as runs of ground vertices for city.js."""
    x0, z0, cols, rows, _ = grid
    areas = []
    def park(tags):
        return tags.get('leisure') in ('park', 'garden', 'common') \
            or tags.get('landuse') in ('grass', 'meadow', 'forest', 'recreation_ground') \
            or tags.get('natural') in ('wood', 'grassland')
    for refs, tags in ways.values():
        if park(tags) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            areas.append(Polygon(np.c_[to_xz(*np.array([nodes[r] for r in refs]).T)]).buffer(0))
    for members, tags in rels.values():
        if not park(tags) or tags.get('type') != 'multipolygon':
            continue
        lines = [LineString(np.c_[to_xz(*np.array([nodes[r] for r in ways[m['ref']][0] if r in nodes]).T)])
                 for m in members if m['type'] == 'way' and m['ref'] in ways
                 and m.get('role') != 'inner' and all(r in nodes for r in ways[m['ref']][0])]
        if lines:
            areas.extend(polygonize(unary_union(lines)))
    if not areas:
        return []
    gx, gz = np.meshgrid(x0 + np.arange(cols) * GRID, z0 + np.arange(rows) * GRID)
    green = unary_union(areas)
    shapely.prepare(green)
    mask = shapely.contains_xy(green, gx, gz).ravel()
    out, k = [], 0
    while k < mask.size:
        if not mask[k]:
            k += 1
            continue
        first = k
        while k < mask.size and mask[k]:
            k += 1
        out += [first, k - first]
    return out


def mapped_trees(tree_nodes, everything, water, points, width, grid):
    """Mapped trees near the road; missing dimensions are deterministic game approximations."""
    x0, z0, cols, rows, y = grid
    def ground(x, z):
        fx = np.clip((x - x0) / GRID, 0, cols - 1.001)
        fz = np.clip((z - z0) / GRID, 0, rows - 1.001)
        i, j = int(fx), int(fz)
        a, b = fx - i, fz - j
        return float(y[j, i] * (1 - a) * (1 - b) + y[j, i + 1] * a * (1 - b)
                     + y[j + 1, i] * (1 - a) * b + y[j + 1, i + 1] * a * b)
    rng = np.random.default_rng(7)
    near = cKDTree(points)
    out, taken = [], []
    for lon, lat, tags in sorted(tree_nodes, key=lambda t: (round(t[0], 5), round(t[1], 5))):
        x, z = map(float, to_xz(lon, lat))
        dist, i = near.query((x, z))
        if dist < width[i] + 2.0 or dist > 75:
            continue
        here = Point(x, z)
        if water.contains(here) or len(everything.tree.query(here.buffer(1.5), predicate='intersects')):
            continue
        if any(math.hypot(x - px, z - pz) < 3 for px, pz in taken[-400:]):
            continue
        taken.append((x, z))
        tall = br.metres(tags.get('height'), float(rng.uniform(7, 11)))
        crown = br.metres(tags.get('diameter_crown'), float(rng.uniform(4.5, 7))) / 2
        out.append([ba.number(x), ba.number(ground(x, z)), ba.number(z),
                    ba.number(min(max(tall, 4), 20)), ba.number(min(max(crown, 1.5), 5))])
    return out


def gradual_width(raw, lag=20, change=1.0):
    """Keep facade clearance while limiting width changes over each 40 m.

    An isolated building can make the raw profile fall several metres at once.  This
    linear program lowers the wide side of that transition, never raises the road into
    a facade, and limits both narrowing and widening around the closed lap.
    """
    raw = np.asarray(raw, float)
    n = len(raw)
    rows, cols, values, bounds = [], [], [], []
    for i in range(n):
        j = (i + lag) % n
        for sign in (1, -1):
            row = len(bounds)
            rows.extend([row, row])
            cols.extend([i, j])
            values.extend([sign, -sign])
            bounds.append(change)
    matrix = coo_matrix((values, (rows, cols)), shape=(len(bounds), n)).tocsr()
    lower = np.full(n, ba.HALF_MIN)
    upper = np.maximum(raw, ba.HALF_MIN)
    result = linprog(-np.ones(n), A_ub=matrix, b_ub=np.array(bounds),
                     bounds=list(zip(lower, upper)), method='highs')
    if not result.success:
        raise SystemExit(f'could not make the road widths gradual: {result.message}')
    return result.x


def flat_ring(ring):
    return [ba.number(v) for p in np.asarray(ring)[:-1] for v in p]


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-sanfrancisco')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/sanfrancisco.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    route = json.loads(DESIGN.read_text(encoding='utf-8'))
    drawn = np.array(route['features'][0]['geometry']['coordinates'], float)
    if np.allclose(drawn[0], drawn[-1], atol=1e-4):
        drawn = drawn[:-1]
    drawn = drawn[np.r_[True, np.any(np.diff(drawn, axis=0) != 0, axis=1)]]
    nodes, ways, rels, tree_nodes = read_osm(args.cache)
    water = bay_water(nodes, ways, args.cache)
    anchors = np.column_stack(to_xz(drawn[:, 0], drawn[:, 1]))
    lo, hi = anchors.min(0) - AROUND - 60, anchors.max(0) + AROUND + 60
    dem = br.Dem(args.cache)
    terrain = br.Terrain(dem, water, *lo, *hi)

    roads = {k: (refs, tags) for k, (refs, tags) in ways.items()
             if tags.get('highway') in ba.ROADS | {'service'} and tags.get('area') != 'yes'}
    line, tags = ba.match_route(drawn, nodes, roads)
    properties = route['features'][0].get('properties', {})
    crooked = properties.get('crookedWay')
    if crooked and not any(t.get('name') == 'Lombard Street' and t.get('width') == '5.75' for t in tags):
        raise SystemExit(f'the map-match lost OSM way {crooked}, Lombard\'s crooked block')
    required = set(properties.get('streets', []))
    found = {t.get('name') for t in tags}
    if required and not required <= found:
        raise SystemExit(f'the map-match lost streets: {sorted(required - found)}')
    if any(yes(t.get('tunnel')) for t in tags):
        raise SystemExit('this lap is intended to stay on the surface')

    outline = LineString(np.vstack([line, line[0]]))
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    all_prints = br.footprints(nodes, ways, rels)
    palace_print = next((p for p in all_prints if p[0] == PALACE), None)
    if palace_print is None or palace_print[1].get('name') != 'Palace of Fine Arts':
        raise SystemExit(f'OSM way {PALACE} (Palace of Fine Arts) is missing from the cached map')
    _, palace_tags, palace_rings = palace_print
    items = []
    for key, tags_, rings in all_prints:
        if key == PALACE or key in stood_in or tags_.get('building') == 'roof' or tags_.get('location') == 'underground' \
                or br.metres(tags_.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 12 or outline.distance(poly) > 280:
            continue
        h = br.height_of(tags_, key)
        items.append((max(h, 2.5), br.metres(tags_.get('min_height'), 0.0), rings,
                      tags_.get('building') in ('house', 'detached')))
    everything = br.Footprints(items)

    osm = ba.resample(line, ba.STEP)
    osm_streets = ba.street_at(osm, line, tags)
    over = np.array([yes(t.get('bridge')) or yes(t.get('tunnel')) for t in osm_streets])
    # Keep the matched road as the target.  The band only eases tight junctions/hairpins;
    # its clearance term stops it running through the mapped facades.
    points = ba.elastic_band(osm, everything, min_radius=10.0, clear=4.0, rounds=100)
    start = np.array(to_xz(*properties.get('start', START)))
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    streets = ba.street_at(points, line, tags)
    bridge = np.array([yes(t.get('bridge')) for t in streets])
    height = ba.road_heights(points, terrain, streets)
    height = np.maximum(height, ba.WATER + 0.8)
    width = ba.half_widths(points, everything, terrain, height, bridge)
    width = gaussian_filter1d(width, 3, mode='wrap')
    width = gradual_width(width)
    deck = ba.decks(points, height, terrain, bridge)
    runs = ba.run_offs(points)
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)
    x0, z0, cols, rows, y = grid

    # The Palace keeps its mapped outline, but its rotunda and columns are simplified in
    # sanfrancisco.js.  Use the same rounded, duplicate-free ring as the building pipeline.
    palace_ring = np.round(np.asarray(palace_rings[0], float), 1)
    palace_ring = palace_ring[np.any(palace_ring != np.roll(palace_ring, 1, axis=0), axis=1)]
    palace_polygon = Polygon(palace_ring)
    if len(palace_ring) < 3 or not palace_polygon.is_valid:
        raise SystemExit('the Palace of Fine Arts outline is not a valid ring')
    palace_center = np.array(palace_polygon.centroid.coords[0])
    fx = float(np.clip((palace_center[0] - x0) / GRID, 0, cols - 1.001))
    fz = float(np.clip((palace_center[1] - z0) / GRID, 0, rows - 1.001))
    i, j = int(fx), int(fz)
    a, b = fx - i, fz - j
    palace_y = float(y[j, i] * (1 - a) * (1 - b) + y[j, i + 1] * a * (1 - b)
                     + y[j + 1, i] * (1 - a) * b + y[j + 1, i + 1] * a * b)
    palace_height = br.metres(palace_tags.get('height'), 48.0)

    # Distant terrain and the actual bay outline, clipped to the scenery frame.
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.maximum(dem(mx, mz), 0)
    far = gaussian_filter(minimum_filter(far, 3), 1)
    shown = water.intersection(box(-HILLS, -HILLS, HILLS, HILLS)).simplify(2)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]
    trees = mapped_trees(tree_nodes, everything, water, points, width, grid)

    places = []
    for name, i in ba.places(streets):
        if name and (not places or places[-1][0] != name):
            places.append([name, i])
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
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]]
                      for v in buildings],
        'trees': trees,
        'landmarks': [
            {'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
                {**p, 'r': [ba.number(v) for q in p['r'] for v in q],
                 'y0': ba.number(p['y0']), 'y1': ba.number(p['y1']),
                 **({'h': ba.number(p['h'])} if 'h' in p else {}),
                 **({'g': [ba.number(v, 3) for v in p['g']]} if 'g' in p else {})}
                for p in parts]},
            {'kind': 'palace', 'x': ba.number(palace_center[0]), 'y': ba.number(palace_y),
             'z': ba.number(palace_center[1]), 'height': ba.number(palace_height),
             'ring': [ba.number(v) for p in palace_ring for v in p],
             'source': f'OpenStreetMap way {PALACE}'},
        ],
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(GRID),
                   'cols': cols, 'rows': rows, 'y': np.round(y * 10).astype(int).ravel().tolist(),
                   'holes': [], 'green': greens(nodes, ways, rels, grid)},
        'river': [[flat_ring(np.array(p.exterior.coords))] +
                  [flat_ring(np.array(h.coords)) for h in p.interiors] for p in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    source_line = LineString(np.vstack([osm, osm[0]]))
    deviation = np.array([source_line.distance(Point(p)) for p in points[::10]])
    grade = np.gradient(height, ba.STEP)
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, steepest {np.abs(grade).max() * 100:.1f}%, '
          f'half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'OSM-centreline deviation after easing: max {deviation.max():.1f} m, '
          f'95th percentile {np.quantile(deviation, .95):.1f} m')
    print(f'{len(buildings)} buildings, {len(parts)} landmark parts, {len(trees)} trees, '
          f'ground {cols} x {rows}, {len(pieces)} water pieces')
    print('streets:', ' > '.join(name for name, _ in places))
    print('footprints dropped because the corridor cuts them:', len(dropped),
          sorted(dropped, key=lambda d: -d[1])[:8])


if __name__ == '__main__':
    main()
