#!/usr/bin/env python3
"""Builds drive/public/data/rio.json, the Rio de Janeiro street circuit of DORD Drive.

Laid out like the second Rouen lap: drive/tracks/rio.geojson holds the lap as straights that
meet at corners, each with a radius, with the widths and the start line as points beside it.
Open it in geojson.io, move a point and run this again.

The lap: along Copacabana's Avenida Atlântica (the beach on its right, one-way north-east as
OpenStreetMap has it), up Avenida Princesa Isabel, through the Túnel Novo to Botafogo, along the
bay's shore streets to the Rua Real Grandeza, and back through the Túnel Velho to Praça Vereador
Rocha Leão, down Rua Siqueira Campos to the beach again. About 5.4 km.

Run from the repository root, with build-rouen.py's setup:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-rio.py

Options: --cache DIR for the downloads (about 90 MB, default: dord-rio in the temp folder),
--out FILE.

Sources: OpenStreetMap for the streets, buildings, parks, trees and the coastline, (c) OpenStreetMap
contributors (ODbL); Terrain Tiles for the heights, AWS Open Data. The beach, the wave-paved
promenade, the palms, Sugarloaf and the Christ statue are drawn by hand in js/rio.js, at the places
OpenStreetMap puts them.

The design file:
  one LineString   the lap in driving order, closed. Its corners are the vertices; `radius` holds
                   one per vertex (metres) and `street` one name per straight
  width            a point: `half`, centre line to barrier there; it changes evenly between
  start            a point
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
from scipy.ndimage import gaussian_filter, gaussian_filter1d, maximum_filter1d, minimum_filter
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union
from shapely.strtree import STRtree

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen2', Path(__file__).with_name('build-rouen2.py'))
r2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(r2)
br, ba = r2.br, r2.ba  # build-rouen.py and build-auckland.py, which this moves to Rio

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/rio.geojson'

# the frame: x = metres east, z = metres south of 43.182 W 22.969 S
ba.LON0, ba.LAT0 = -43.182, -22.969
ba.M_PER_LON, ba.M_PER_LAT = 111320 * math.cos(math.radians(-22.969)), 111210.0
ba.GRID = br.GRID = 6.0
ba.AROUND = br.AROUND = 320.0
ba.WATER, ba.SEABED = 0.0, -3.0
br.ZOOM = 14
ba.RUNOFFS = []

SEA_LEVEL = 0.0             # the Atlantic in the height data
QUAY = 3.0                  # the lowest the shore stands above the water: the quay wall's height
STEEPEST = 0.10             # no ramp steeper than this out of a tunnel
SHARPEST = 0.003            # most change of slope per metre
HILLS, HILL_STEP = 3800.0, 70.0
BUILDINGS_WITHIN = 240.0    # metres from the lap
CREDIT = '© OpenStreetMap contributors · Terrain Tiles'

TUNNELS = ('Túnel Novo', 'Túnel Velho')  # the only tunnels the lap takes
DEPTH = 5.6                 # road below street level in a tunnel: 4.8 m of air and the slab
RAMP = 90.0                 # metres to get down to that, and back up
CUT = 1.0                   # this far below the street, the road is in a cutting
TUNNEL_HALF = 7.0           # centre line to tunnel wall

BEACH = 'Avenida Atlântica'             # the sand and the palms run along this street
PROMENADE = 170.0           # metres of beach from the road's edge out to the water
CALCADA = 9.0               # of that, the wave-paved promenade beside the road

# where js/rio.js draws by hand (lon, lat): Sugarloaf and the Christ statue on the Corcovado
SUGARLOAF = (-43.15354, -22.95751)
URCA = (-43.15710, -22.95870)
CHRIST = (-43.21075, -22.95194)


def xz(lon, lat):
    return np.array(ba.to_xz(lon, lat), float)


# ---------------------------------------------------------------- downloads

def load_osm(drawn, cache):
    """Every node, way and relation in small tiles along the drawn lap, wide enough to take in
    the bay's shore north of Botafogo."""
    tx, ty = 0.005, 0.004
    tiles = set()
    loop = np.vstack([drawn, drawn[0]])
    for a, b in zip(loop, loop[1:]):
        for t in np.linspace(0, 1, int(np.abs(b - a).max() / 0.0004) + 2):
            x, y = a + (b - a) * t
            for dx in (-0.0062, 0, 0.0062):
                for dy in (-0.0054, 0, 0.0054):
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


def sea(nodes, ways, lo, hi):
    """The water: the Atlantic and the Guanabara Bay, each the right-hand side of its mapped coast
    (which is how OpenStreetMap draws a coast), closed far out to sea; and the ponds."""
    lines = [np.c_[ba.to_xz(*np.array([nodes[r] for r in refs]).T)]
             for refs, t in ways.values() if t.get('natural') == 'coastline' and all(r in nodes for r in refs)]
    # within the frame, vote each piece the coast cuts it into, to know which side is sea
    frame = box(lo[0], lo[1], hi[0], hi[1])
    pieces = list(polygonize(unary_union([frame.boundary, *(LineString(l) for l in lines)])))
    tree = STRtree(pieces)
    votes = np.zeros(len(pieces))
    for line in lines:
        for a, b in zip(line, line[1:]):
            d = b - a
            length = np.linalg.norm(d)
            if length < 2:
                continue
            right = np.array([-d[1], d[0]]) / length  # x east, z south: right of travel
            for side, say in ((1, 1), (-1, -1)):
                p = Point((a + b) / 2 + right * side * 1.0)
                for k in tree.query(p, predicate='within'):
                    votes[k] += say * min(length, 30)
    near_sea = shapely.make_valid(unary_union([p for p, v in zip(pieces, votes) if v > 0]))
    shapely.prepare(near_sea)

    far = HILLS + 300
    out = []
    for chain in getattr(linemerge([LineString(l) for l in lines]), 'geoms', [linemerge([LineString(l) for l in lines])]):
        coords = np.array(chain.coords)
        if len(coords) < 2 or np.allclose(coords[0], coords[-1]):
            continue
        # orient the chain so the sea lies on its right
        i = len(coords) // 2
        d = coords[min(i + 1, len(coords) - 1)] - coords[max(i - 1, 0)]
        right = np.array([-d[1], d[0]]) / max(np.linalg.norm(d), 1e-9)
        if not shapely.contains_xy(near_sea, *(coords[i] + right * 40)):
            coords = coords[::-1]
        d0 = coords[1] - coords[0]
        r0 = np.array([-d0[1], d0[0]]) / max(np.linalg.norm(d0), 1e-9)
        d1 = coords[-1] - coords[-2]
        r1 = np.array([-d1[1], d1[0]]) / max(np.linalg.norm(d1), 1e-9)
        ring = np.vstack([coords, coords[-1] + r1 * far, coords[0] + r0 * far])
        out.append(Polygon(ring).buffer(0))
    ponds = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, t in ways.values()
             if t.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    return shapely.make_valid(unary_union([*out, *ponds]))


class Terrain(br.Terrain):
    """The ground: a radar surface, so roofs lift it in town — take the low values round each
    spot first, then smooth. The shore stands at least QUAY above the water."""

    def __init__(self, dem, water, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + ba.GRID, ba.GRID), np.arange(z0, z1 + ba.GRID, ba.GRID))
        h = dem(gx, gz) - SEA_LEVEL
        land = ~shapely.contains_xy(water, gx, gz)
        low = minimum_filter(np.where(land, h, 1e9), 7)
        low = np.where(land, low, 0)
        weight = gaussian_filter(land.astype(float), 8)
        smooth = gaussian_filter(np.where(land, low, 0), 8) / np.maximum(weight, 1e-6)
        self.h = np.maximum(smooth, QUAY)


def gentle(height, step):
    """Takes the steepest pitches down to STEEPEST and rounds off the sharpest crests and dips."""
    h = height.copy()
    for _ in range(4000):
        rise = np.roll(h, -1) - h
        over = np.clip(np.abs(rise) - STEEPEST * step, 0, None) * np.sign(rise)
        bend = np.roll(h, -1) - 2 * h + np.roll(h, 1)
        sharp = np.abs(bend) > SHARPEST * step ** 2
        if not sharp.any() and np.abs(over).max() < 1e-3:
            break
        h += 0.25 * over - 0.25 * np.roll(over, 1)
        near = maximum_filter1d(sharp.astype(float), 9, mode='wrap') > 0
        h = np.where(near, gaussian_filter1d(h, 2, mode='wrap'), h)
    return h


def dip(height, a, b):
    """The road height with the tunnel dug into it over points a..b, ramps either side."""
    s = np.arange(len(height)) * ba.STEP
    into = np.maximum(a * ba.STEP - s, 0) + np.maximum(s - b * ba.STEP, 0)  # metres outside the tunnel
    t = np.clip(1 - into / RAMP, 0, 1)
    road = height - DEPTH * t * t * (3 - 2 * t)
    rise = STEEPEST * ba.STEP
    window = range(max(a - 140, 1), min(b + 140, len(road) - 1))
    for i in window:
        road[i] = min(road[i], road[i - 1] + rise)
    for i in reversed(window):
        road[i] = min(road[i], road[i + 1] + rise)
    return gaussian_filter1d(road, 5, mode='wrap', truncate=3)


def greens(nodes, ways, rels, grid):
    """Mapped parks and grass, as runs of ground vertices for city.js."""
    x0, z0, cols, rows, _ = grid

    def park(tags):
        return tags.get('leisure') in ('park', 'garden', 'common') \
            or tags.get('landuse') in ('grass', 'meadow', 'forest', 'recreation_ground') \
            or tags.get('natural') in ('wood', 'grassland', 'scrub')

    areas = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, tags in ways.values()
             if park(tags) and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    for members, tags in rels.values():
        if park(tags) and tags.get('type') == 'multipolygon':
            lines = [LineString(np.c_[ba.to_xz(*np.array([nodes[r] for r in ways[m['ref']][0]]).T)])
                     for m in members if m['type'] == 'way' and m['ref'] in ways and m.get('role') != 'inner'
                     and all(r in nodes for r in ways[m['ref']][0])]
            areas += list(polygonize(unary_union(lines))) if lines else []
    if not areas:
        return []
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)
    green = unary_union(areas)
    shapely.prepare(green)
    mask = shapely.contains_xy(green, gx, gz).ravel()
    edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
    return [int(v) for a, b in zip(edges[::2], edges[1::2]) for v in (a, b - a)]


def tunnel_mask(points, nodes, ways):
    """For each point, the tunnel it is inside, from the mapped tunnel ways."""
    out = np.full(len(points), '', dtype=object)
    for name in TUNNELS:
        lines = [LineString(np.c_[ba.to_xz(*np.array([nodes[r] for r in refs if r in nodes]).T)])
                 for refs, t in ways.values()
                 if t.get('name') == name and t.get('tunnel') and t.get('highway')]
        if not lines:
            # optional now: a lap that never enters the tunnel does not need it mapped
            print(f'OpenStreetMap has no tunnel called {name} — the lap does not use it')
            continue
        deck = unary_union(lines).buffer(9)
        out[shapely.distance(deck, shapely.points(points)) < 1] = name
    return out


def beach_strip(points, width, names, water, terrain):
    """The sand between the road and the water along the beach street: its outer ring, and the
    ring of the paved promenade beside the road, as flat [x, z, ...] each."""
    on_beach = np.array([n == BEACH for n in names])
    if not on_beach.any():
        raise SystemExit(f'the lap never runs along {BEACH}')
    t, _ = ba.frame(points)
    right = np.c_[-t[:, 1], t[:, 0]]
    # the sea side: the one with water further out
    side = np.zeros(len(points), int)
    # find the sea in any direction (the beach street need not run along the shore), then
    # call it the side the water lies on, left or right of the road
    for i in np.nonzero(on_beach)[0]:
        for reach in (50, 90, 140, 190, 260, 340):
            for ang in range(0, 360, 15):
                a = math.radians(ang)
                p = points[i] + np.array([math.sin(a), math.cos(a)]) * reach
                if shapely.contains_xy(water, p[0], p[1]):
                    d = np.array([math.sin(a), math.cos(a)])
                    side[i] = 1 if d @ right[i] > 0 else -1
                    break
            if side[i] != 0:
                break
    edge = points + right * ((side * (width + 1.5))[:, None])
    far = points + right * ((side * (width + PROMENADE))[:, None])
    keep = on_beach & (side != 0) & terrain.on_land(*edge.T) & ~shapely.contains_xy(water, *edge.T)
    if keep.sum() < 10:
        raise SystemExit('could not find the beach beside the road')

    def ribbon(a, b):
        idx = np.nonzero(keep)[0]
        ring = np.vstack([a[idx], b[idx][::-1]])
        poly = Polygon(ring).buffer(0.5)
        if poly.geom_type == 'MultiPolygon':
            poly = max(poly.geoms, key=lambda g: g.area)
        return np.array(poly.exterior.coords)[:-1]

    outer = ribbon(edge, far)
    inner = ribbon(edge, points + right * ((side * (width + 1.5 + CALCADA))[:, None]))
    # only the part on land is sand
    land = shapely.make_valid(Polygon(outer).difference(water))
    pieces = [p for p in getattr(land, 'geoms', [land]) if p.geom_type == 'Polygon' and p.area > 200]
    if not pieces:
        raise SystemExit('the beach beside the road is all water')
    big = max(pieces, key=lambda p: p.area)
    sand = np.array(big.exterior.coords)[:-1]
    pave = Polygon(inner).intersection(big).buffer(0)
    pave = max((p for p in getattr(pave, 'geoms', [pave]) if p.geom_type == 'Polygon'), key=lambda p: p.area)
    return sand, np.array(pave.exterior.coords)[:-1]


def palms(points, width, names, everything, water, terrain, height_at, spacing=10.0):
    """[x, y, z, height] along the beach street, on the promenade side, clear of the walls."""
    out = []
    t, _ = ba.frame(points)
    right = np.c_[-t[:, 1], t[:, 0]]
    every = int(spacing / ba.STEP)
    near = cKDTree(points)
    for i in range(0, len(points), every):
        if names[i] != BEACH:
            continue
        for side in (-1, 1):
            p = points[i] + right[i] * (side * (width[i] + 4.5))
            here = shapely.Point(*p)
            if near.query(p)[0] < width[i] + 2.0 or not terrain.on_land(*p) \
                    or shapely.contains_xy(water, *p) \
                    or len(everything.tree.query(here.buffer(1.5), predicate='intersects')):
                continue
            out.append([ba.number(p[0]), ba.number(height_at(*p)), ba.number(p[1]), ba.number(10 + (i * 7 % 5) * 0.8)])
    return out


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-rio')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/rio.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, _ = r2.layout(corners, radius, street, {k: v for k, v in spots.items() if k != 'roundabout'})
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    names = [fine_names[i] for i in cKDTree(fine).query(points)[1]]
    global BEACH  # the sand runs along whichever beach street the lap takes
    if not any(n == BEACH for n in names):
        BEACH = next((n for n in names if n.startswith('Praia ')), BEACH)

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels, node_tags = load_osm(drawn, args.cache)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    water = sea(nodes, ways, lo, hi)
    dem = br.Dem(args.cache)
    terrain = Terrain(dem, water, *lo, *hi)

    streets = [{'name': name} for name in names]
    covered = tunnel_mask(points, nodes, ways)
    for i in np.nonzero(covered != '')[0]:  # one name all through each tunnel
        streets[i] = {**streets[i], 'name': covered[i]}
    surface = gentle(ba.road_heights(points, terrain, streets), ba.STEP)

    # the two tunnels, dug out of the hills they pass under
    tunnels = []
    height = surface.copy()
    inside = covered != ''
    for name in TUNNELS:
        idx = np.nonzero(covered == name)[0]
        if not len(idx):
            # optional now: a lap that never enters the tunnel does not dig it
            print(f'the lap does not go through {name} — no tunnel dug')
            continue
        a, b = int(idx.min()), int(idx.max())
        height = dip(height, a, b)
        tunnels.append([a, b, name])
    # the mapped tunnel way often covers the portal mouth itself, so the ground is kept over it
    # and the tunnel starts as a wall of terrain: mark a few metres either side of each end
    portal = np.zeros(len(points), bool)
    for a, b, _ in tunnels:
        portal[max(0, a - 8):a + 8] = True
        portal[max(0, b - 8):min(len(points), b + 8)] = True
    height = gentle(height, ba.STEP)  # round off the portals' kinks
    depth = surface - height

    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = np.where(inside, TUNNEL_HALF, width)
    width = gaussian_filter1d(width, 14, mode='wrap')  # wide eases, so the road never pinches

    outline = LineString(np.vstack([points, points[0]]))
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    prints = br.footprints(nodes, ways, rels)

    items = []
    for key, tags, rings in prints:
        if key in stood_in or tags.get('building') == 'roof' or tags.get('location') == 'underground' \
                or br.metres(tags.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        if poly.area < 12 or outline.distance(poly) > BUILDINGS_WITHIN:
            continue
        h = br.height_of(tags, key)
        items.append((max(h, 2.5), br.metres(tags.get('min_height'), 0.0), rings,
                      tags.get('building') in ('house', 'detached')))
    everything = br.Footprints(items)

    runs = ba.run_offs(points)
    deck = []
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    x0, z0, cols, rows, y = grid
    gx, gz = np.meshgrid(x0 + np.arange(cols) * ba.GRID, z0 + np.arange(rows) * ba.GRID)

    # the ground keeps its own height over the tunnels and along the cuttings down to them...
    sunk = depth > CUT
    vertices = np.c_[gx.ravel(), gz.ravel()]
    if sunk.any():  # no tunnels dug, nothing sunk: skip
        dist, i = cKDTree(points[sunk]).query(vertices)
        natural = np.where(terrain.on_land(gx, gz), np.maximum(terrain(gx, gz), ba.WATER + 0.5), ba.SEABED)
        y = np.where((dist < width[sunk][i] + ba.GRID * 1.5).reshape(gx.shape), natural, y)
    # ...but never comes up through the road where that is still level with the street
    level = ~sunk & (height - terrain(*points.T) < 1.2)
    dist, i = cKDTree(points[level]).query(vertices)
    under = (height[level][i] - 0.3).reshape(gx.shape)
    y = np.where((dist < width[level][i] + ba.GRID * 1.42).reshape(gx.shape), np.minimum(y, under), y)
    # ...and it is cut open where the ramps go down into the tunnels
    ramps = ba.resample(points, 1.0)
    near = cKDTree(points).query(ramps)[1]
    open_ramp = sunk[near] & (~inside[near] | portal[near])
    holes = set()
    for p, r in zip(ramps[open_ramp], width[near][open_ramp] + 0.4):
        c0, c1 = int((p[0] - r - x0) // ba.GRID), int((p[0] + r - x0) // ba.GRID)
        r0, r1 = int((p[1] - r - z0) // ba.GRID), int((p[1] + r - z0) // ba.GRID)
        for row in range(r0, r1 + 1):
            for col in range(c0, c1 + 1):
                dx = max(x0 + col * ba.GRID - p[0], 0, p[0] - x0 - (col + 1) * ba.GRID)
                dz = max(z0 + row * ba.GRID - p[1], 0, p[1] - z0 - (row + 1) * ba.GRID)
                if math.hypot(dx, dz) < r:
                    holes.add(row * (cols - 1) + col)
    grid = (x0, z0, cols, rows, y)

    def height_at(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)

    # the barriers stand w + runoff out from the centre line, and a fillet pulls the built line
    # inside a corner towards whatever stands on the inside: drop anything whose edge comes
    # within w + runoff of the line (the test's clearOfBuildings flags it at room - 0.3)
    probe = cKDTree(points)
    room = width.astype(float).copy()
    for a, b, side, extra, *rest in runs:
        span = (b - a) % len(points)
        for i in range(span + 1):
            room[(a + i) % len(points)] = max(room[(a + i) % len(points)], extra)
    kept_b, kept_c = [], []
    for b, k in zip(buildings, chosen):
        ring = np.asarray(b[2]).reshape(-1, 2)
        at = np.vstack([a + (c - a) * t for a, c in zip(ring, np.roll(ring, -1, 0))
                        for t in np.linspace(0, 1, max(2, int(math.dist(a, c)) + 1), endpoint=False)])
        d, i = probe.query(at)
        if (d < room[i] - 0.2).any():
            dropped.append((np.round(shapely.get_coordinates(everything.polys[k].centroid)[0]).tolist(), b[1]))
            continue
        kept_b.append(b)
        kept_c.append(k)
    buildings, chosen = kept_b, kept_c

    mapped = [(lon, lat, t) for i, t in node_tags.items() if t.get('natural') == 'tree'
              for lon, lat in [nodes[i]]]
    trees = r2.trees(mapped, everything, water, points, width, runs, height_at, [])
    palm = palms(points, width, names, everything, water, terrain, height_at)
    sand, pave = beach_strip(points, width, names, water, terrain)

    def flat(ring, digits=1):
        ring = np.round(np.asarray(ring, float), digits)
        return [ba.number(v) for p in ring for v in p]

    def placed(kind, lon, lat, **more):
        x, z = xz(lon, lat)
        return {'kind': kind, 'x': ba.number(x), 'y': ba.number(max(height_at(x, z), 0)), 'z': ba.number(z), **more}

    landmarks = [
        {'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [ba.number(v) for q in p['r'] for v in q], 'y0': ba.number(p['y0']), 'y1': ba.number(p['y1']),
             **({'h': ba.number(p['h'])} if 'h' in p else {}),
             **({'g': [ba.number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]},
        # the sand and the wave-paved promenade along Copacabana, with the palms on it
        {'kind': 'beach', 'x': 0, 'y': 0, 'z': 0, 'ring': flat(sand), 'pave': flat(pave),
         'at': [v for p in palm for v in p]},
        # on the skyline, drawn by hand where they stand: Sugarloaf in the bay, Christ on the Corcovado
        {**placed('sugarloaf', *SUGARLOAF, other=[ba.number(v) for v in xz(*URCA)]), 'y': 0},
        {**placed('christ', *CHRIST), 'y': ba.number(max(float(dem(*xz(*CHRIST))) - SEA_LEVEL, 0.0))},
    ]

    # distant ground, and the water's outline out to the edge of it
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.where(shapely.contains_xy(water, mx, mz), 0, np.maximum(dem(mx, mz) - SEA_LEVEL, 0))
    far = gaussian_filter(minimum_filter(far, 3), 1)
    shown = water.intersection(box(-HILLS, -HILLS, HILLS, HILLS)).simplify(1.5)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    places = []
    for name, i in ba.places(streets):
        name = name.removesuffix(' flyover')
        if not places or places[-1][0] != name:
            places.append([name, i])

    data = {
        'id': 'rio',
        'name': 'Rio de Janeiro',
        'credit': CREDIT,
        'water': ba.number(ba.WATER),
        'track': {'points': [[ba.number(x, 2), ba.number(h, 3), ba.number(z, 2), ba.number(w, 2)]
                             for (x, z), h, w in zip(points, height, width)]},
        'bridges': deck,
        'under': [],
        'runoffs': runs,
        'tunnels': tunnels,
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]] for v in buildings],
        'trees': trees,
        'landmarks': landmarks,
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': sorted(holes),
                   'green': greens(nodes, ways, rels, grid)},
        'river': [[flat(np.array(p.exterior.coords))] + [flat(np.array(h.coords)) for h in p.interiors] for p in pieces],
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
    print(f'tunnels {[[int(v * ba.STEP) for v in t[:2]] + [t[2]] for t in tunnels]}, '
          f'{len(buildings)} buildings, {len(parts)} landmark parts, {len(trees)} trees, {len(palm)} palms, '
          f'ground {cols} x {rows}, {len(holes)} holes, {len(pieces)} water pieces')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:8])
    print(f'nearest building to the centre line: {d.min():.1f} m, barrier closer than 0.2 m to one at',
          sorted({int(i * ba.STEP // 50 * 50) for i in np.nonzero(d < width + 0.2)[0]}))


if __name__ == '__main__':
    main()
