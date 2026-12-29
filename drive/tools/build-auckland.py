#!/usr/bin/env python3
"""Builds drive/public/data/auckland.json, the Auckland street circuit of DORD Drive.

Run from the repository root with Python 3.11+ (`python3` on a Mac, `python` on Windows), ideally
in a virtual environment (tested with numpy 2.5, scipy 1.18, shapely 2.2, rasterio 1.5, pyproj 3.8):

    python -m pip install numpy scipy shapely rasterio pyproj
    python drive/tools/build-auckland.py PATH/TO/yann-durandet-portfolio

Options: --cache DIR for the downloads (default: dord-auckland in the temp folder), --out FILE.

Sources (the last two are downloaded once, about 70 MB, into the cache):
  drive/tracks/auckland.geojson   the route, drawn on a map
  next/city.json (portfolio)      buildings, houses, land: (c) OpenStreetMap contributors (ODbL),
                                  LINZ (CC BY 4.0)
  api.openstreetmap.org           street centrelines: (c) OpenStreetMap contributors (ODbL)
  nz-elevation, AWS Open Data     LINZ Auckland 1 m LiDAR DEM (2024), sheet BA32_10000_0401 (CC BY 4.0)

The frame is city.json's: x = metres east, z = metres south, the Sky Tower at (-161.8, 661.9).
"""
import argparse
import collections
import heapq
import json
import math
import tempfile
import time
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
import shapely
from pyproj import Transformer
from scipy import sparse
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, median_filter, minimum_filter1d
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely.geometry import Polygon
from shapely.strtree import STRtree

REPO = Path(__file__).resolve().parents[2]
DEM_URL = ('https://nz-elevation.s3-ap-southeast-2.amazonaws.com/auckland/auckland-part-1_2024/'
           'dem_1m/2193/BA32_10000_0401.tiff')

# city.json's projection, recovered by fitting its footprints to OpenStreetMap (0.09 m rms)
LON0, LAT0, M_PER_LON, M_PER_LAT = 174.764, -36.8425, 89088.0, 110949.0
TOWER = (-161.8, 661.9)

STEP = 2.0                    # metres between track points
HALF_MIN, HALF_MAX = 6.0, 9.5  # centre line to barrier
WALL_GAP = 1.5                # barrier to facade
NUDGE_PAST = 2.0              # extra room aimed for when shifting the line: the smoothing gives some back
START_BEFORE_T1 = 110         # the start line, in metres before the Queen / Customs Street corner
WATER, SEABED, WHARF = 0.0, -3.0, 2.5
GRID, AROUND = 5.0, 400.0     # ground grid spacing, and how far it reaches past the track
SMOOTH = 8                    # heights are smoothed over this many points (16 m): hills stay, bumps go
RIDE_BRIDGES = {'Lower Hobson Street'}  # bridges the lap goes over rather than past
BRIDGE_HALF = 7.0             # centre line to parapet on them
RUNOFFS = [(-45, 1765, 20.0)] # corners with room to run wide: a point near each, metres of extra width
# Where the drawn line could mean two streets, this says which: drawn point number -> the points that
# replace it, each (x, z, street, on its bridge). Here: up the Lower Hobson flyover, then Fanshawe
# Street down to Nelson Street, instead of the lanes beside the flyover and Sturdee Street.
REROUTE = {5: [(-24, 102, 'Lower Hobson Street', True), (-55, 186, 'Lower Hobson Street', True),
               (-140, 251, 'Fanshawe Street', False), (-215, 313, 'Fanshawe Street', False)],
           6: []}

ROADS = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary',
         'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street',
         'pedestrian', 'busway'}


def to_xz(lon, lat):
    return (np.asarray(lon) - LON0) * M_PER_LON, (LAT0 - np.asarray(lat)) * M_PER_LAT


def to_lonlat(x, z):
    return np.asarray(x) / M_PER_LON + LON0, LAT0 - np.asarray(z) / M_PER_LAT


def fetch(url, path):
    if not path.exists():
        print('downloading', url)
        request = urllib.request.Request(url, headers={'User-Agent': 'map-build/1.0'})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(request, timeout=180) as response:
                    data = response.read()
                break
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(5 * (attempt + 1))
        part = path.with_name(path.name + '.part')
        part.write_bytes(data)
        part.replace(path)
        time.sleep(1)
    return path


# ---------------------------------------------------------------- closed polylines

def resample(points, step):
    """A closed polyline as evenly spaced points; the last one is one step before the first."""
    loop = np.vstack([points, points[0]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))]
    n = int(round(s[-1] / step))
    at = np.arange(n) * s[-1] / n
    return np.c_[np.interp(at, s, loop[:, 0]), np.interp(at, s, loop[:, 1])]


def frame(points, k=4):
    """Unit tangent and right-hand normal at each point."""
    t = np.roll(points, -k, 0) - np.roll(points, k, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    return t, np.c_[-t[:, 1], t[:, 0]]


def radius(points):
    """Radius of the circle through each point and its two neighbours."""
    a, b, c = np.roll(points, 1, 0), points, np.roll(points, -1, 0)
    ab, bc, ca = (np.linalg.norm(v, axis=1) for v in (b - a, c - b, a - c))
    cross = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0])
    return ab * bc * ca / np.maximum(2 * cross, 1e-12)


# ---------------------------------------------------------------- inputs

class Footprints:
    """Buildings and houses of city.json, without the boxes that stand in for the Sky Tower."""

    def __init__(self, city):
        self.items = []  # height, min height, rings (metres), is a house
        for h, m, *rings in city['b']:
            rings = [np.array(r, float).reshape(-1, 2) / 5 for r in rings]
            if math.dist(rings[0][0], TOWER) < 24 and (h / 5 > 150 or m / 5 > 25):
                continue
            self.items.append((h / 5, m / 5, rings, False))
        for h, *c in city['f']:
            self.items.append((float(h), 0.0, [np.cumsum(np.array(c, float).reshape(-1, 2), axis=0)], True))
        self.items = [i for i in self.items if len(i[2][0]) >= 3]
        polys = [Polygon(r[0], [hole for hole in r[1:] if len(hole) >= 3]) for _, _, r, _ in self.items]
        self.polys = np.array([p if p.is_valid else shapely.make_valid(p) for p in polys], dtype=object)
        self.tree = STRtree(self.polys)

    def distance(self, points):
        """Distance to the nearest footprint (negative inside) and the unit vector away from it."""
        dots = shapely.points(points)
        (ask, hit), dist = self.tree.query_nearest(dots, return_distance=True, all_matches=False)
        d = np.full(len(points), 1e9)
        away = np.zeros_like(points)
        d[ask] = dist
        inside = dist < 1e-6
        targets = np.where(inside, shapely.boundary(self.polys[hit]), self.polys[hit])
        ends = shapely.get_coordinates(shapely.shortest_line(dots[ask], targets))[1::2]
        v = np.where(inside[:, None], ends - points[ask], points[ask] - ends)
        length = np.linalg.norm(v, axis=1)
        away[ask] = v / np.maximum(length, 1e-9)[:, None]
        d[ask] = np.where(inside, -length, dist)
        return d, away

    def ray(self, points, directions, far):
        lines = shapely.linestrings(np.stack([points, points + directions * far], axis=1))
        out = np.full(len(points), far)
        line, poly = self.tree.query(lines, predicate='intersects')
        cut = shapely.intersection(lines[line], self.polys[poly])
        d = shapely.distance(shapely.points(points)[line], cut)
        np.minimum.at(out, line, np.nan_to_num(d, nan=far))
        return out


class Terrain:
    """Bare-earth height (metres above sea level) anywhere in the frame."""

    def __init__(self, tif, city):
        with rasterio.open(tif) as ds:
            self.dem = ds.read(1)
            self.to_pixel = ~ds.transform
        self.to_nztm = Transformer.from_crs(4326, 2193, always_xy=True)
        land = [Polygon(np.array(r[0]).reshape(-1, 2) / 5,
                        [np.array(h).reshape(-1, 2) / 5 for h in r[1:]]) for r in city['l']]
        self.land = shapely.union_all([shapely.make_valid(p) for p in land])
        shapely.prepare(self.land)

    def on_land(self, x, z):
        return shapely.contains_xy(self.land, x, z)

    def __call__(self, x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        east, north = self.to_nztm.transform(*to_lonlat(x, z))
        col, row = self.to_pixel * (east, north)
        col, row = col - 0.5, row - 0.5
        c, r = np.floor(col).astype(int), np.floor(row).astype(int)
        fc, fr = col - c, row - r
        a = self.dem
        h = (a[r, c] * (1 - fc) * (1 - fr) + a[r, c + 1] * fc * (1 - fr)
             + a[r + 1, c] * (1 - fc) * fr + a[r + 1, c + 1] * fc * fr)
        # the bare-earth model has no wharf decks: land that reads as water is one
        return np.where((h < 0.5) & self.on_land(x, z), WHARF, h)


def load_streets(drawn, cache):
    """OpenStreetMap ways a car could use, fetched in small tiles along the route."""
    tx, ty = 0.004, 0.003
    tiles = set()
    loop = np.vstack([drawn, drawn[0]])
    for a, b in zip(loop, loop[1:]):
        for t in np.linspace(0, 1, int(np.abs(b - a).max() / 0.0002) + 2):
            x, y = a + (b - a) * t
            for dx in (-0.0011, 0, 0.0011):
                for dy in (-0.0009, 0, 0.0009):
                    tiles.add((math.floor((x + dx) / tx), math.floor((y + dy) / ty)))
    nodes, ways = {}, {}
    for i, j in sorted(tiles):
        bbox = f'{i * tx:.4f},{j * ty:.4f},{(i + 1) * tx:.4f},{(j + 1) * ty:.4f}'
        path = fetch(f'https://api.openstreetmap.org/api/0.6/map.json?bbox={bbox}', cache / f'osm_{i}_{j}.json')
        for e in json.loads(path.read_text(encoding='utf-8'))['elements']:
            tags = e.get('tags', {})
            if e['type'] == 'node':
                nodes[e['id']] = (e['lon'], e['lat'])
            elif e['type'] == 'way' and tags.get('highway') in ROADS and tags.get('area') != 'yes':
                ways[e['id']] = (e['nodes'], tags)
    return nodes, ways


# ---------------------------------------------------------------- the line

def match_route(drawn, nodes, ways):
    """Snaps the drawn route to street centrelines (Viterbi over candidates, Dijkstra between them).

    Returns the line along the streets and, for each of its points, the tags of the street.
    """
    pos, adj, index = [], [], {}

    def add(xz):
        pos.append(xz)
        adj.append({})
        return len(pos) - 1

    for refs, tags in ways.values():
        refs = [r for r in refs if r in nodes]
        for r in refs:
            if r not in index:
                index[r] = add(np.array(to_xz(*nodes[r]), float))
        for a, b in zip(refs, refs[1:]):
            pa, pb = pos[index[a]], pos[index[b]]
            length = np.linalg.norm(pb - pa)
            k = max(1, math.ceil(length / 3))
            chain = [index[a]] + [add(pa + (pb - pa) * j / k) for j in range(1, k)] + [index[b]]
            for u, v in zip(chain, chain[1:]):
                adj[u][v] = adj[v][u] = (length / k, tags)
    pos = np.array(pos)
    anchors, wanted = [], []
    for k, (lon, lat) in enumerate(drawn[:, :2]):
        if k not in REROUTE:
            anchors.append(to_xz(lon, lat))
            wanted.append(None)
        for x, z, name, bridge in REROUTE.get(k, []):
            anchors.append((x, z))
            wanted.append((name, bridge))
    anchors = np.array(anchors, float)
    m = len(anchors)

    def off_segment(p, a, b):
        d = b - a
        t = np.clip((p - a) @ d / max(d @ d, 1e-9), 0, 1)
        return np.linalg.norm(p - a - np.multiply.outer(t, d), axis=-1)

    candidates = []
    for p, want in zip(anchors, wanted):
        d = np.linalg.norm(pos - p, axis=1)
        chosen, per_street = [], collections.Counter()
        for j in np.argsort(d):
            if d[j] > 16:
                break
            if want and not any(t.get('name') == want[0] and bool(t.get('bridge')) == want[1] for _, t in adj[j].values()):
                continue
            streets = {id(tags) for _, tags in adj[j].values()}
            if streets and any(per_street[s] < 3 for s in streets) \
                    and all(np.linalg.norm(pos[j] - pos[k]) > 2.5 for k in chosen):
                chosen.append(int(j))
                per_street.update(streets)
        if not chosen:
            raise SystemExit(f'no street within 16 m of the drawn point at {p.round()}')
        candidates.append(chosen)

    legs = []  # for each drawn segment: from each candidate, the cheapest way to everywhere near
    for i in range(m):
        a, b = anchors[i], anchors[(i + 1) % m]
        near = set(np.nonzero(off_segment(pos, a, b) < 45)[0].tolist())
        leg = {}
        for start in candidates[i]:
            cost, prev, heap = {start: 0.0}, {}, [(0.0, start)]
            while heap:
                c, u = heapq.heappop(heap)
                if c > cost[u]:
                    continue
                for v, (length, tags) in adj[u].items():
                    if v not in near:
                        continue
                    stray = off_segment((pos[u] + pos[v]) / 2, a, b)
                    shun = tags.get('bridge') and tags.get('name') not in RIDE_BRIDGES
                    new = c + length * (3 if shun else 1) * (1 + (stray / 10) ** 2)
                    if new < cost.get(v, math.inf):
                        cost[v], prev[v] = new, u
                        heapq.heappush(heap, (new, v))
            leg[start] = (cost, prev)
        legs.append(leg)

    def snap_cost(i, j):
        return (np.linalg.norm(pos[j] - anchors[i]) / 3) ** 2

    best = (math.inf, None)
    for first in candidates[0]:
        total, back = {first: snap_cost(0, first)}, [{}]
        for i in range(1, m):
            step, trail = {}, {}
            for v in candidates[i]:
                c, u = min(((total[u] + legs[i - 1][u][0].get(v, math.inf), u) for u in total),
                           default=(math.inf, None))
                if c < math.inf:
                    step[v], trail[v] = c + snap_cost(i, v), u
            total, back = step, back + [trail]
        c, u = min(((total[u] + legs[-1][u][0].get(first, math.inf), u) for u in total),
                   default=(math.inf, None))
        if c < best[0]:
            seq = [u]
            for i in range(m - 1, 0, -1):
                seq.append(back[i][seq[-1]])
            best = (c, seq[::-1])
    if best[1] is None:
        raise SystemExit('the drawn route does not connect along the streets')

    line, tags = [], []
    seq = best[1]
    for i in range(m):
        u, v = seq[i], seq[(i + 1) % m]
        path = [v]
        while path[-1] != u:
            path.append(legs[i][u][1][path[-1]])
        path = path[::-1]
        for a, b in zip(path, path[1:]):
            line.append(pos[a])
            tags.append(adj[a][b][1])
    return np.array(line), tags


def nudge_off_walls(line, walls, terrain, bridge):
    """Shifts the line sideways only where a facade (or a retaining wall) is too close for full width."""
    _, n = frame(line)
    ground = terrain(*line.T)
    space = {}
    for side in (-1, 1):
        edge = np.full(len(line), 30.0)
        for o in np.arange(10, 1.5, -0.5):
            step = np.abs(terrain(*(line + side * o * n).T) - ground) > 1.5 + 0.06 * o
            edge[step] = o
        space[side] = np.minimum(walls.ray(line, side * n, 30), edge + WALL_GAP)
    left, right = space[-1], space[1]
    short = np.maximum(HALF_MAX + WALL_GAP + NUDGE_PAST - np.minimum(left, right), 0)
    offset = np.sign(right - left) * np.minimum(short, np.abs(right - left) / 2)  # never past the middle
    t, _ = frame(line, 2)
    heading = np.arctan2(t[:, 1], t[:, 0])
    turning = np.abs(np.angle(np.exp(1j * (np.roll(heading, -10) - np.roll(heading, 10))))) > np.radians(22)
    s = np.arange(len(line))
    offset = np.interp(s, s[~turning], offset[~turning], period=len(line))  # rays mean nothing mid-corner
    offset = median_filter(np.clip(offset, -6, 6), 31, mode='wrap')
    offset[maximum_filter1d(bridge.astype(int), 41, mode='wrap') > 0] = 0
    return line + n * gaussian_filter1d(offset, 14, mode='wrap')[:, None]  # eases in over some 30 m


def elastic_band(target, walls, stiffness=20000.0, min_radius=13.0, clear=8.0, rounds=150):
    """Rounds the corners: stays near the target, bends gently, keeps `clear` metres off walls.

    Minimises distance^2 + stiffness * (curvature^2 + 36 * curvature-change^2), and stiffens the
    band wherever it still bends tighter than `min_radius`.
    """
    dense = resample(target, 0.25)
    dense = gaussian_filter1d(dense, 10, axis=0, mode='wrap')  # blunt needle corners
    m = len(dense)
    points = resample(dense, STEP)

    def operators(n):
        shift = sparse.diags([np.ones(n - 1), [1]], [1, -(n - 1)], shape=(n, n), format='csr')
        d1 = shift - sparse.identity(n, format='csr')
        return d1 @ d1, d1 @ d1 @ d1

    def nearest_on_target(pts):
        return cKDTree(dense).query(pts)[1]

    n = len(points)
    d2, d3 = operators(n)
    u = nearest_on_target(points)
    boost = np.ones(n)
    window = np.arange(-160, 161)
    for it in range(rounds):
        cand = (u[:, None] + window[None, :]) % m  # only nearby arc: never jump across a hairpin
        u = cand[np.arange(n), ((dense[cand] - points[:, None, :]) ** 2).sum(2).argmin(1)]
        d, away = walls.distance(points)
        need = np.maximum(clear - d, 0)
        weight_wall = np.where(need > 0, 20.0, 0.0)
        tight = radius(points) < min_radius
        tight = np.convolve(np.r_[tight[-4:], tight, tight[:4]], np.ones(9), 'valid') > 0
        boost = np.where(tight, np.minimum(boost * 1.15, 60),
                         np.maximum(boost * 0.99, 1) if it < 80 else boost)
        h = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).mean()
        b = np.roll(boost, -1)
        a = (sparse.diags(h + weight_wall)
             + d2.T @ sparse.diags(stiffness * b / h ** 3) @ d2
             + d3.T @ sparse.diags(stiffness * 36 * np.sqrt(b) / h ** 5) @ d3).tocsc()
        rhs = h * dense[u] + weight_wall[:, None] * (points + away * need[:, None])
        points = points + 0.7 * (spsolve(a, rhs) - points)
        if it % 25 == 24:
            old = n
            points = resample(points, STEP)
            n = len(points)
            d2, d3 = operators(n)
            u = nearest_on_target(points)
            boost = np.interp(np.arange(n) / n, np.arange(old) / old, boost)
    return resample(points, STEP)


def start_at_queen_street(points, drawn):
    """Point 0: on the Queen Street straight, before the corner where the drawn route begins."""
    first = np.array(to_xz(*drawn[0]))
    near = np.nonzero(np.linalg.norm(points - first, axis=1) < 45)[0]
    apex = near[radius(points)[near].argmin()]
    return np.roll(points, -(apex - int(round(START_BEFORE_T1 / STEP))), axis=0)


# ---------------------------------------------------------------- heights and widths

def street_at(points, line, tags):
    """The street (its tags) under each track point, following the lap in order."""
    loop = np.vstack([line, line[0]])
    fine, owner = [], []
    for i, (a, b) in enumerate(zip(loop, loop[1:])):
        k = max(1, math.ceil(np.linalg.norm(b - a) / 0.5))
        fine += [a + (b - a) * j / k for j in range(k)]
        owner += [i] * k
    fine = np.array(fine)
    m = len(fine)
    u = int(cKDTree(fine).query(points[0])[1])
    out = []
    for p in points:
        cand = (u + np.arange(-20, 160)) % m
        u = int(cand[((fine[cand] - p) ** 2).sum(1).argmin()])
        out.append(tags[owner[u]])
    return out


def road_heights(points, terrain, streets):
    _, n = frame(points)
    h = np.median([terrain(*(points + o * n).T) for o in (-3, -1.5, 0, 1.5, 3)], axis=0)
    bridge = np.array([bool(s.get('bridge')) for s in streets])
    if bridge.any():  # a straight deck between the two ends
        s = np.arange(len(h))
        solid = ~(minimum_filter1d((~bridge).astype(int), 7, mode='wrap') == 0)
        h = np.where(solid, h, np.interp(s, s[solid], h[solid], period=len(h)))
    return gaussian_filter1d(h, SMOOTH, mode='wrap')


def half_widths(points, walls, terrain, height, bridge):
    _, n = frame(points)
    w = np.minimum(walls.distance(points)[0] - WALL_GAP, HALF_MAX)
    for side in (-1, 1):
        for o in np.arange(10, 5.5, -0.5):  # stop short of a drop or a retaining wall
            step = np.abs(terrain(*(points + side * o * n).T) - height) > 1.5
            w = np.where(step & ~bridge, np.minimum(w, o - 0.5), w)
    w = np.maximum(np.minimum(w, radius(points) - 2), HALF_MIN)
    w = np.where(bridge, BRIDGE_HALF, w)
    # take the narrowest within 20 m, then ease in and out; never wider than the raw value
    return gaussian_filter1d(minimum_filter1d(w, 21, mode='wrap'), 3, mode='wrap', truncate=3)


def places(streets):
    """[name, index] wherever the lap turns onto another street, starting with the one at point 0."""
    names = [f"{s['name'].removesuffix(' Street')} flyover" if s.get('bridge') and s.get('name') in RIDE_BRIDGES
             else s.get('name') for s in streets]
    n = len(names)
    for _ in range(2):  # unnamed slip lanes belong to the street they lead to
        for i in range(n - 1, -1, -1):
            names[i] = names[i] or names[(i + 1) % n]
    runs = []
    for i, name in enumerate(names):
        if not runs or runs[-1][0] != name:
            runs.append([name, i, 1])
        else:
            runs[-1][2] += 1
    merged = []
    for name, start, length in runs:
        if length * STEP < 30 and merged:
            continue
        if not merged or merged[-1][0] != name:
            merged.append([name, start])
    return merged


def decks(points, height, terrain, bridge):
    """[from, to] point indices of each stretch that stands off the ground on a bridge."""
    up = height - terrain(*points.T) > 0.6
    near = maximum_filter1d(bridge.astype(int), 81, mode='wrap') > 0  # the ramps on and off too
    on = up & near
    n = len(on)
    starts = [i for i in range(n) if on[i] and not on[i - 1]]
    out = []
    for i in starts:
        j = i
        while on[(j + 1) % n]:
            j += 1
        if (j - i) * STEP > 20:
            out.append([i, j % n])
    return out


def under_decks(points, deck, nodes, ways):
    """The streets that pass beneath the decks, as flat [x, z, x, z, ...] lines, so they can be drawn."""
    out = []
    for a, b in deck:
        idx = np.arange(a + 8, b - 7 + (len(points) if b < a else 0)) % len(points)
        span = shapely.LineString(points[idx])
        for refs, tags in ways.values():
            if tags.get('bridge') or tags.get('tunnel'):
                continue
            line = [to_xz(*nodes[r]) for r in refs if r in nodes]
            if len(line) > 1 and shapely.LineString(line).crosses(span):
                part = shapely.LineString(line).intersection(span.buffer(40))
                for piece in getattr(part, 'geoms', [part]):
                    out.append([number(v) for p in piece.coords for v in p])
    return out


def run_offs(points):
    """[from, to, side, extra]: where the barrier stands back on the outside of a corner."""
    t, _ = frame(points)
    heading = np.arctan2(t[:, 0], t[:, 1])
    turn = np.angle(np.exp(1j * (np.roll(heading, -15) - np.roll(heading, 15))))
    out = []
    for x, z, extra in RUNOFFS:
        near = np.nonzero(np.hypot(points[:, 0] - x, points[:, 1] - z) < 60)[0]
        apex = int(near[radius(points)[near].argmin()])
        side = 1 if turn[apex] > 0 else -1  # turning left, the outside is on the right
        out.append([(apex - int(50 / STEP)) % len(points), (apex + int(16 / STEP)) % len(points), side, extra])
    return out


def ground_grid(points, width, height, terrain, deck, runs):
    x0, z0 = (math.floor((points[:, k].min() - AROUND) / GRID) * GRID for k in (0, 1))
    cols, rows = (math.ceil((points[:, k].max() + AROUND - o) / GRID) + 1 for k, o in ((0, x0), (1, z0)))
    gx, gz = np.meshgrid(x0 + np.arange(cols) * GRID, z0 + np.arange(rows) * GRID)
    around = [terrain(gx + dx, gz + dz) for dx in (-1.7, 0, 1.7) for dz in (-1.7, 0, 1.7)]
    y = np.where(terrain.on_land(gx, gz), np.maximum(np.mean(around, axis=0), WATER + 0.5), SEABED)
    # Grade the ground to the road. Every corner of a cell the track touches sits just under the
    # road, so it neither pokes through nor leaves a gap, however the renderer splits the cells.
    fine = resample(points, 1.0)
    s = np.arange(len(fine)) / len(fine)
    s0 = np.arange(len(points) + 1) / len(points)
    w = np.interp(s, s0, np.r_[width, width[0]])
    h = np.interp(s, s0, np.r_[height, height[0]])
    dist, i = cKDTree(fine).query(np.c_[gx.ravel(), gz.ravel()])
    dist, i = dist.reshape(gx.shape), i.reshape(gx.shape)
    # no grading under a deck, and further out where a run-off needs flat ground
    on_deck, extra = np.zeros(len(points)), np.zeros(len(points))
    for a, b in deck:
        on_deck[np.arange(a, b + 1 + (len(points) if b < a else 0)) % len(points)] = 1
    for a, b, _, e in runs:
        extra[np.arange(a - 12, b + 13 + (len(points) if b < a else 0)) % len(points)] = e
    clear = height - terrain(*points.T)
    flat = np.interp(s, s0, np.r_[(on_deck == 0) | (clear < 1.2), True]) > 0.5
    w = w + np.interp(s, s0, np.r_[extra, extra[0]])
    y = np.where((dist < w[i] + GRID * 1.5) & flat[i], h[i] - 0.3, y)
    return x0, z0, cols, rows, y


def building_list(walls, terrain, grid, points, width):
    """Footprints for the view, each with the ground under it, and those cut by the corridor."""
    x0, z0, cols, rows, y = grid
    x1, z1 = x0 + (cols - 1) * GRID, z0 + (rows - 1) * GRID

    def grid_height(x, z):
        fx = np.clip((x - x0) / GRID, 0, cols - 1.001)
        fz = np.clip((z - z0) / GRID, 0, rows - 1.001)
        i, j = fx.astype(int), fz.astype(int)
        a, b = fx - i, fz - j
        return (y[j, i] * (1 - a) * (1 - b) + y[j, i + 1] * a * (1 - b)
                + y[j + 1, i] * (1 - a) * b + y[j + 1, i + 1] * a * b)

    loop = np.vstack([points, points[0]])
    line = shapely.linestrings(loop)
    away = shapely.distance(line, walls.polys)
    probes = np.vstack([points, (points + np.roll(points, -1, 0)) / 2])
    reach = np.r_[width, np.minimum(width, np.roll(width, -1))]
    probe_tree = cKDTree(probes)
    out, dropped, chosen = [], [], []
    for k, (h, min_h, rings, house) in enumerate(walls.items):
        outline = rings[0]
        inside = (outline[:, 0].min() < x1 and outline[:, 0].max() > x0
                  and outline[:, 1].min() < z1 and outline[:, 1].max() > z0)
        if house:
            if away[k] > 150:
                continue
        elif not (away[k] < 300 or (h >= 40 and inside)):
            continue
        poly = walls.polys[k]
        if away[k] < HALF_MAX:
            centre = shapely.get_coordinates(poly.centroid)[0]
            size = np.linalg.norm(outline - centre, axis=1).max()
            near = probe_tree.query_ball_point(centre, size + HALF_MAX)
            if near and (shapely.distance(shapely.points(probes[near]), poly) < reach[near]).any():
                dropped.append((np.round(centre).tolist(), h))
                continue
        edges = zip(outline, np.roll(outline, -1, 0))
        at = np.vstack([a + (b - a) * t for a, b in edges for t in np.linspace(0, 1, int(math.dist(a, b) / 4) + 1,
                                                                               endpoint=False)] + [outline.mean(0)])
        # the ground as it is rendered, at every grid corner under the footprint too: an edge sample
        # every 4 m can miss a low corner on a steep slope, and the base would stand in the air
        ci0 = max(0, int((outline[:, 0].min() - x0) // GRID) - 1)
        ci1 = min(cols - 1, int((outline[:, 0].max() - x0) // GRID) + 1)
        cj0 = max(0, int((outline[:, 1].min() - z0) // GRID) - 1)
        cj1 = min(rows - 1, int((outline[:, 1].max() - z0) // GRID) + 1)
        corners = np.array([(x, z) for x in x0 + np.arange(ci0, ci1 + 1) * GRID
                                   for z in z0 + np.arange(cj0, cj1 + 1) * GRID])
        if len(corners):
            hit = shapely.contains_xy(poly.buffer(GRID), corners[:, 0], corners[:, 1])
            if hit.any():
                at = np.vstack([at, corners[hit]])
        under = np.minimum(terrain(*at.T), np.where(terrain.on_land(*at.T), grid_height(*at.T), np.inf))
        typical = float(np.median(terrain(*at.T)))
        if min_h > 0:  # an upper part (bridge between towers, roof block): leave it in the air
            base, tall = typical + min_h, h - min_h
        else:          # stand on the lowest ground, keep the roof where it was
            base = float(under.min())
            tall = typical + h - base
        clean = []
        for r in rings:
            r = np.round(r, 1)
            r = r[np.any(r != np.roll(r, 1, 0), axis=1)]
            if len(r) >= 3:
                clean.append(r)
        if clean and tall > 0:
            out.append([base, tall] + [r.ravel() for r in clean])
            chosen.append(k)
    # doubled footprints: one outline inside another (OSM maps the same building twice) - the
    # smaller is dropped, so the two walls do not z-fight in the same place
    if len(out) > 1:
        polys = [shapely.Polygon(np.asarray(b[2]).reshape(-1, 2)) for b in out]
        tree = shapely.STRtree(polys)
        keep = []
        for i in sorted(range(len(out)), key=lambda k: polys[k].area, reverse=True):
            p = polys[i]
            if any(p.intersection(polys[j]).area > 0.95 * p.area
                   for j in tree.query(p) if polys[j].area > p.area):
                continue
            keep.append(i)
        if len(keep) < len(out):
            out = [out[i] for i in sorted(keep)]
            chosen = [chosen[i] for i in sorted(keep)]
    return out, dropped, chosen


# ---------------------------------------------------------------- output

def number(v, digits=1):
    v = round(float(v), digits)
    return int(v) if v == int(v) else v


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('portfolio', type=Path, help='a checkout of yann-durandet-portfolio')
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-auckland')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/auckland.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    city = json.loads((args.portfolio / 'next/city.json').read_text(encoding='utf-8'))
    route = json.loads((REPO / 'drive/tracks/auckland.geojson').read_text(encoding='utf-8'))
    drawn = np.array(route['features'][0]['geometry']['coordinates'])
    walls = Footprints(city)
    terrain = Terrain(fetch(DEM_URL, args.cache / 'BA32_10000_0401.tiff'), city)
    nodes, ways = load_streets(drawn, args.cache)

    line, tags = match_route(drawn, nodes, ways)
    osm = resample(line, STEP)
    over = np.array([bool(t.get('bridge')) for t in street_at(osm, line, tags)])
    points = elastic_band(nudge_off_walls(osm, walls, terrain, over), walls)
    points = start_at_queen_street(points, drawn)
    streets = street_at(points, line, tags)
    height = road_heights(points, terrain, streets)
    bridge = np.array([bool(t.get('bridge')) for t in streets])
    width = half_widths(points, walls, terrain, height, bridge)
    deck = decks(points, height, terrain, bridge)
    runs = run_offs(points)
    grid = ground_grid(points, width, height, terrain, deck, runs)
    reach = width.copy()
    for a, b, _, e in runs:
        reach[np.arange(a - 12, b + 13 + (len(points) if b < a else 0)) % len(points)] += e
    buildings, dropped, _ = building_list(walls, terrain, grid, points, reach)

    x0, z0, cols, rows, y = grid
    track = np.c_[points[:, 0], height, points[:, 1], width]
    data = {
        'id': 'auckland',
        'name': 'Auckland',
        'credit': '\u00a9 OpenStreetMap contributors \u00b7 LINZ data, CC BY 4.0',
        'water': number(WATER),
        # centimetres matter for heights: rounded to 10 cm, the road is a staircase and the camera shakes
        'track': {'points': [[number(x, 2), number(y, 3), number(z, 2), number(w, 2)] for x, y, z, w in track]},
        'bridges': deck,
        'under': under_decks(points, deck, nodes, ways),
        'runoffs': runs,
        'buildings': [[number(b[0]), number(b[1])] + [[number(v) for v in r] for r in b[2:]] for b in buildings],
        'ground': {'x0': number(x0), 'z0': number(z0), 'step': number(GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist()},
        'tower': [TOWER[0], number(terrain(*TOWER)), TOWER[1]],
        'places': places(streets),
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, half-width {width.min():.1f} to {width.max():.1f} m')
    print(f'{len(buildings)} buildings, ground {cols} x {rows}')
    print('streets:', ' > '.join(name for name, _ in data['places']))
    print('footprints dropped because the corridor cuts them:', dropped or 'none')


if __name__ == '__main__':
    main()
