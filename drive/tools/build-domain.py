#!/usr/bin/env python3
"""Builds drive/public/data/domain.json, the Auckland Domain circuit of DORD Drive.

Run from the repository root, with the same setup as build-auckland.py:

    python drive/tools/build-domain.py PATH/TO/yann-durandet-portfolio

The line, hills and buildings are made as for the other Auckland lap, with build-auckland.py's own
helpers. This adds the Domain's trees (heights from the LiDAR surface model), and where the museum,
the cenotaph and the Grafton Bridge arch stand (js/domain.js draws them).

Sources, besides build-auckland.py's:
  drive/tracks/domain.geojson     the route, drawn on a map
  nz-elevation, AWS Open Data     LINZ Auckland 1 m LiDAR surface model (2024), same sheet (CC BY 4.0)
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
from rasterio.features import rasterize
from rasterio.windows import from_bounds
from scipy.ndimage import gaussian_filter, gaussian_filter1d, maximum_filter, maximum_filter1d
from scipy.spatial import cKDTree

sys.dont_write_bytecode = True  # no __pycache__ beside the tools
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('build_auckland', HERE / 'build-auckland.py')
ba = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ba)

ROUTE = ba.REPO / 'drive/tracks/domain.geojson'
OUT = ba.REPO / 'drive/public/data/domain.json'
DSM_URL = ba.DEM_URL.replace('/dem_1m/', '/dsm_1m/')

START_BEFORE_T1 = 300  # the start line, in metres before the Beach Road / Stanley Street corner
SMOOTH = 12            # heights smoothed over 24 m: the Domain's slopes are steeper than the city's
OPEN_HALF = 8.5        # centre line to barrier wherever no building needs it narrower, the bridge included
TAPER = 40             # metres of road for each metre it narrows by, so no corner exit pinches shut
# Stretches wider than OPEN_HALF where no building is in the way: from a spot, to a spot, and the
# half-width there.
WIDER = [((755, 1255), (1300, 2066), 10.5),   # the climb through the park, which felt like a squeeze
         ((799, 807), (752, 555), 9.5)]       # Anzac Avenue, where a quick bend runs the car wide
OPENED = [(913, 1302, 18.0), (1108, 1881, 20.0)]  # the climb's two slowest hairpins, rounded out
# The line moved sideways off a facade, so the road keeps its width: a spot and metres, + right.
SHIFTED = [(757, 1343, 1.5), (848, 703, 1.1)]
# A building on the side where a car runs wide on Anzac Avenue, set back: its centre and metres.
SET_BACK = [(854, 638, 2.0)]
# Footprints of city.json left out: two slivers that are Grafton Bridge itself, and a park shed at
# the braking point into Carlton Gore Road.
NOT_THERE = [(61, 1830), (99, 1872), (899, 2396)]
ALSO = {'Grandstand Road South'}  # service roads the lap uses
# The one made-up road: 200 m of lawn behind the museum, from Museum Circuit down to Football Road.
# It crosses the slope at an angle, so the drop stays under 10%.
LINKS = [('Museum Circuit', [(1205, 2104), (1178, 2118), (1157, 2142), (1136, 2177), (1112, 2212), (1083, 2246),
                              (1053, 2279)])]
RIDE_BRIDGES = {'Grafton Bridge', 'Lower Domain Drive', 'Symonds Street'}
# Corners with room to run wide: a point near each, metres of extra width.
RUNOFFS = [
    (999, 933, 16.0),   # Beach Road into Stanley Street
    (721, 1316, 12.0),  # the hairpin at the foot of Lower Domain Drive
    (-30, 1764, 8.0),   # Park Road onto Grafton Bridge
    (679, 367, 16.0),   # the hairpin at the bottom of Anzac Avenue
]

def trimmed(runs):
    """Run-offs cut back where a building stands beside them (they come in RUNOFFS' order)."""
    beach, hairpin, bridge, anzac = runs
    beach = [beach[0], beach[0] + 21, *beach[2:]]     # a building at the exit: stop short of it
    bridge = [bridge[0], bridge[0] + 21, *bridge[2:]]  # likewise, going onto Grafton Bridge
    # a building at the braking point: shallow there, all of it from just past the apex
    return [beach, hairpin, bridge, [*anzac[:3], 3.5], [anzac[0] + 29, *anzac[1:]]]


# The museum's footprints in city.json, which js/domain.js draws by hand instead.
MUSEUM = (1180, 1950, 1280, 2102)  # x0, z0, x1, z1
CENOTAPH = (1231, 1921)
ARCH = {'at': (108, 1871), 'span': 97.6, 'rise': 25.6}  # Grafton Bridge's main arch, over the gully


def load_roads(drawn, cache):
    """Like ba.load_streets, plus the service roads named in ALSO and the made-up LINKS."""
    wanted = ba.ROADS
    ba.ROADS = wanted | {'service'}
    try:
        nodes, ways = ba.load_streets(drawn, cache)
    finally:
        ba.ROADS = wanted
    ways = {k: (refs, tags) for k, (refs, tags) in ways.items()
            if tags['highway'] != 'service' or tags.get('name') in ALSO}
    ids = list({r for refs, _ in ways.values() for r in refs if r in nodes})
    at = np.c_[ba.to_xz(*np.array([nodes[i] for i in ids]).T)]
    for k, (name, line) in enumerate(LINKS):
        first, last = (ids[int(np.linalg.norm(at - np.array(p), axis=1).argmin())] for p in (line[0], line[-1]))
        refs = [first]
        for j, (x, z) in enumerate(line[1:-1]):
            key = f'link{k}.{j}'
            lon, lat = ba.to_lonlat(x, z)
            nodes[key] = (float(lon), float(lat))
            refs.append(key)
        ways[f'link{k}'] = (refs + [last], {'highway': 'unclassified', 'name': name})
    return nodes, ways


def leave_out(walls, spots):
    centres = shapely.get_coordinates(shapely.centroid(walls.polys))
    gone = [k for k, c in enumerate(centres) if min(math.dist(c, s) for s in spots) < 3]
    if len(gone) != len(spots):
        raise SystemExit(f'the footprints to leave out have moved: {len(gone)} of {len(spots)} found')
    walls.items = [item for k, item in enumerate(walls.items) if k not in gone]
    walls.polys = np.delete(walls.polys, gone)
    walls.tree = shapely.STRtree(walls.polys)


def set_back(walls, spots, points):
    """Moves a footprint straight away from the road, so the barrier in front of it can too."""
    centres = shapely.get_coordinates(shapely.centroid(walls.polys))
    for x, z, metres in spots:
        k = int(np.hypot(*(centres - (x, z)).T).argmin())
        if math.dist(centres[k], (x, z)) > 3:
            raise SystemExit(f'the building to set back at {x}, {z} has moved')
        away = centres[k] - points[np.hypot(*(points - centres[k]).T).argmin()]
        step = metres * away / np.linalg.norm(away)
        height, min_height, rings, house = walls.items[k]
        walls.items[k] = (height, min_height, [ring + step for ring in rings], house)
        walls.polys[k] = shapely.transform(walls.polys[k], lambda xy: xy + step)
    walls.tree = shapely.STRtree(walls.polys)


def opened(points, spots):
    """Rounds out hairpins: where the road bends tighter than asked, its points are drawn toward
    their neighbours until it does not. The rest of the lap stays where it was."""
    out, n = points.copy(), len(points)
    for x, z, radius in spots:
        near = np.nonzero(np.hypot(*(points - (x, z)).T) < 25)[0]
        apex = int(near[ba.radius(points)[near].argmin()])
        corner = (apex + np.arange(-45, 46)) % n
        for _ in range(5000):
            tight = np.zeros(n)
            tight[corner] = ba.radius(out)[corner] < radius
            if not tight.any():
                break
            pull = gaussian_filter1d(maximum_filter1d(tight, 13, mode='wrap'), 3, mode='wrap')
            out += 0.4 * pull[:, None] * ((np.roll(out, 1, 0) + np.roll(out, -1, 0)) / 2 - out)
        else:
            raise SystemExit(f'the hairpin at {x}, {z} will not open to {radius} m')
    return out


def shifted(points, moves, span=70.0):
    """Moves the line sideways around a spot, easing in and out over `span` metres each way."""
    out, n = points.copy(), len(points)
    _, normal = ba.frame(points)
    for x, z, metres in moves:
        i = int(np.hypot(*(points - (x, z)).T).argmin())
        away = np.abs((np.arange(n) - i + n // 2) % n - n // 2) * ba.STEP
        ease = np.where(away < span, 0.5 + 0.5 * np.cos(np.pi * away / span), 0)
        out += normal * (metres * ease)[:, None]
    return out


def open_half(points):
    """Centre line to barrier where nothing is in the way, at each point of the lap."""
    half = np.full(len(points), OPEN_HALF)
    for start, end, wide in WIDER:
        a, b = (int(np.hypot(*(points - spot).T).argmin()) for spot in (start, end))
        half[a:b + 1] = wide
    return half


def even_widths(width, walls, points):
    """The Domain is open ground, graded to the road, so a bank need not pinch the lap; where a
    building does, the road narrows gently."""
    width = np.maximum(width, np.minimum(walls.distance(points)[0] - ba.WALL_GAP, open_half(points)))
    step = ba.STEP / TAPER
    out = width.copy()
    widest = max(wide for *_, wide in WIDER)
    for k in range(1, math.ceil((widest - ba.HALF_MIN) / step) + 1):
        for near in (np.roll(width, k), np.roll(width, -k)):
            out = np.minimum(out, near + k * step)
    return out


# ---------------------------------------------------------------- trees

def trees(terrain, dsm_path, walls, points, width, nodes, ways, ground):
    """[x, y, z, height, radius] of the trees round the lap, read off the LiDAR canopy."""
    x0, x1 = points[:, 0].min() - 320, points[:, 0].max() + 320
    z0, z1 = points[:, 1].min() - 320, points[:, 1].max() + 320
    lon, lat = ba.to_lonlat(np.array([x0, x1, x0, x1]), np.array([z0, z0, z1, z1]))
    east, north = terrain.to_nztm.transform(lon, lat)
    with rasterio.open(dsm_path) as ds:
        window = from_bounds(east.min(), north.min(), east.max(), north.max(), ds.transform).round_offsets().round_lengths()
        surface = ds.read(1, window=window)
        affine = ds.window_transform(window)
    rows = int(window.row_off), int(window.row_off + window.height)
    cols = int(window.col_off), int(window.col_off + window.width)
    bare = terrain.dem[rows[0]:rows[1], cols[0]:cols[1]]
    canopy = np.where((surface < -100) | (bare < -100), 0, surface - bare)

    # not trees: buildings, anything over a road (cars, wires) and the decks of bridges
    def nztm(shape):
        def move(xy):
            lon, lat = ba.to_lonlat(xy[:, 0], xy[:, 1])
            return np.c_[terrain.to_nztm.transform(lon, lat)]
        return shapely.transform(shape, move)

    frame_box = shapely.box(x0, z0, x1, z1)
    cover = [p.buffer(2.5) for p in walls.polys[walls.tree.query(frame_box)]]
    for refs, tags in ways.values():
        line = [ba.to_xz(*nodes[r]) for r in refs if r in nodes]
        if len(line) > 1:
            line = shapely.LineString(line)
            if line.intersects(frame_box):
                cover.append(line.buffer(13 if tags.get('bridge') else 3.5))
    hidden = rasterize([nztm(c) for c in cover], out_shape=canopy.shape, transform=affine, dtype=np.uint8)
    canopy[hidden > 0] = 0

    smooth = gaussian_filter(canopy, 1.0)
    peak = (smooth == maximum_filter(smooth, 7)) & (smooth > 4.5) & (smooth < 40)
    r, c = np.nonzero(peak)
    tall = maximum_filter(canopy, 3)[r, c]
    east, north = affine * (c + 0.5, r + 0.5)
    lon, lat = terrain.to_nztm.transform(east, north, direction='INVERSE')
    at = np.c_[ba.to_xz(lon, lat)]
    radius = np.clip(0.34 * tall, 1.8, 6.0)

    near = cKDTree(points)
    far, i = near.query(at)
    keep = (far > width[i] + 1.5 + 0.6 * radius) & (far < 320)
    at, tall, radius, far = at[keep], tall[keep], radius[keep], far[keep]

    # the tallest first, spaced wider the further they are from the road
    spacing = np.where(far < 60, 5.0, np.where(far < 140, 8.5, 14.0))
    chosen, cells = [], {}
    for k in np.argsort(-tall):
        x, z = at[k]
        cx, cz = int(x // 14), int(z // 14)
        close = any((at[j, 0] - x) ** 2 + (at[j, 1] - z) ** 2 < spacing[k] ** 2
                    for dx in (-1, 0, 1) for dz in (-1, 0, 1) for j in cells.get((cx + dx, cz + dz), ()))
        if not close:
            cells.setdefault((cx, cz), []).append(k)
            chosen.append(k)
    base = ground(at[chosen, 0], at[chosen, 1])
    return [[ba.number(at[k, 0]), ba.number(y), ba.number(at[k, 1]), ba.number(tall[k]), ba.number(radius[k])]
            for k, y in zip(chosen, base)]


def grid_height(grid):
    """The ground as it is drawn: heights between the points of ba.ground_grid()."""
    x0, z0, cols, rows, y = grid

    def at(x, z):
        fx = np.clip((x - x0) / ba.GRID, 0, cols - 1.001)
        fz = np.clip((z - z0) / ba.GRID, 0, rows - 1.001)
        i, j = fx.astype(int), fz.astype(int)
        a, b = fx - i, fz - j
        return (y[j, i] * (1 - a) * (1 - b) + y[j, i + 1] * a * (1 - b)
                + y[j + 1, i] * (1 - a) * b + y[j + 1, i + 1] * a * b)
    return at


# ---------------------------------------------------------------- landmarks

def museum_footprints(walls):
    """The indices in walls.items of the museum's parts, and the outline of the largest."""
    x0, z0, x1, z1 = MUSEUM
    ours = []
    for k, (_, _, rings, _) in enumerate(walls.items):
        c = rings[0].mean(0)
        if x0 < c[0] < x1 and z0 < c[1] < z1:
            ours.append(k)
    if not ours:
        raise SystemExit('the museum is not where it was')
    outline = max((walls.items[k][2][0] for k in ours), key=lambda r: shapely.Polygon(r).area)
    return set(ours), outline


def arch_spot(points, height):
    i = int(np.linalg.norm(points - np.array(ARCH['at']), axis=1).argmin())
    t, _ = ba.frame(points)
    return {'kind': 'graftonArch', 'x': ba.number(points[i, 0]), 'y': ba.number(height[i], 2),
            'z': ba.number(points[i, 1]), 'yaw': ba.number(math.atan2(t[i, 0], t[i, 1]), 4),
            'span': ARCH['span'], 'rise': ARCH['rise'],
            # world.js stands no columns this close to the middle of the arch: it carries the deck
            'noPiers': ba.number(ARCH['span'] / 2 + 2)}


# ---------------------------------------------------------------- output

def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('portfolio', type=Path, help='a checkout of yann-durandet-portfolio')
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-auckland')
    parser.add_argument('--out', type=Path, default=OUT)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    ba.START_BEFORE_T1, ba.SMOOTH, ba.RUNOFFS = START_BEFORE_T1, SMOOTH, RUNOFFS
    ba.REROUTE, ba.RIDE_BRIDGES, ba.BRIDGE_HALF = {}, RIDE_BRIDGES, OPEN_HALF

    city = json.loads((args.portfolio / 'next/city.json').read_text(encoding='utf-8'))
    route = json.loads(ROUTE.read_text(encoding='utf-8'))
    drawn = np.array(route['features'][0]['geometry']['coordinates'])
    walls = ba.Footprints(city)
    leave_out(walls, NOT_THERE)
    dem = ba.fetch(ba.DEM_URL, args.cache / 'BA32_10000_0401.tiff')
    terrain = ba.Terrain(dem, city)
    nodes, ways = load_roads(drawn, args.cache)

    line, tags = ba.match_route(drawn, nodes, ways)
    osm = ba.resample(line, ba.STEP)
    over = np.array([bool(t.get('bridge')) for t in ba.street_at(osm, line, tags)])
    points = ba.elastic_band(ba.nudge_off_walls(osm, walls, terrain, over), walls)
    points = ba.resample(shifted(opened(points, OPENED), SHIFTED), ba.STEP)
    points = ba.start_at_queen_street(points, drawn)  # START_BEFORE_T1 before the first drawn corner
    set_back(walls, SET_BACK, points)
    streets = ba.street_at(points, line, tags)
    height = ba.road_heights(points, terrain, streets)
    bridge = np.array([bool(t.get('bridge')) for t in streets])
    width = even_widths(ba.half_widths(points, walls, terrain, height, bridge), walls, points)
    # A bank the road stands proud of, just past a mapped bridge, is not a second bridge.
    deck = [[a, b] for a, b in ba.decks(points, height, terrain, bridge) if bridge[a:b + 1].any()]
    runs = trimmed(ba.run_offs(points))
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    reach = width.copy()
    for a, b, _, e in runs:
        reach[np.arange(a - 12, b + 13 + (len(points) if b < a else 0)) % len(points)] += e

    ours, outline = museum_footprints(walls)
    buildings, dropped, chosen = ba.building_list(walls, terrain, grid, points, reach)
    buildings = [b for b, k in zip(buildings, chosen) if k not in ours]

    at = grid_height(grid)
    ground = float(np.median(at(*outline.T)))
    landmarks = [
        {'kind': 'museum', 'x': ba.number(outline[:, 0].mean()), 'y': ba.number(ground), 'z': ba.number(outline[:, 1].mean()),
         'parts': [[ba.number(walls.items[k][0]), [ba.number(v) for v in walls.items[k][2][0].ravel()]] for k in sorted(ours)]},
        {'kind': 'cenotaph', 'x': CENOTAPH[0], 'y': ba.number(at(*np.array(CENOTAPH, float))), 'z': CENOTAPH[1], 'yaw': 0},
        arch_spot(points, height),
    ]
    canopy = ba.fetch(DSM_URL, args.cache / 'dsm_BA32_10000_0401.tiff')
    wood = trees(terrain, canopy, walls, points, reach, nodes, ways, at)

    ba.RIDE_BRIDGES = set()  # places() calls a bridge in this set a flyover, and Grafton is not one
    x0, z0, cols, rows, y = grid
    track = np.c_[points[:, 0], height, points[:, 1], width]
    roads = {k: v for k, v in ways.items() if v[1]['highway'] not in ('service', 'pedestrian')}
    data = {
        'id': 'domain',
        'name': 'Auckland Domain',
        'credit': '\u00a9 OpenStreetMap contributors \u00b7 LINZ data, CC BY 4.0',
        'water': ba.number(ba.WATER),
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2)] for x, h, z, w in track]},
        'bridges': deck,
        'under': ba.under_decks(points, deck, nodes, roads),
        'runoffs': runs,
        'buildings': [[ba.number(b[0]), ba.number(b[1])] + [[ba.number(v) for v in r] for r in b[2:]] for b in buildings],
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist()},
        'tower': [ba.TOWER[0], ba.number(terrain(*ba.TOWER)), ba.TOWER[1]],
        'places': ba.places(streets),
        'landmarks': landmarks,
        'trees': wood,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'{len(buildings)} buildings, {len(wood)} trees, ground {cols} x {rows}')
    print('streets:', ' > '.join(name for name, _ in data['places']))
    print('decks:', deck, 'run-offs:', runs)
    print('footprints dropped because the corridor cuts them:', dropped or 'none')


if __name__ == '__main__':
    main()
