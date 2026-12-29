#!/usr/bin/env python3
"""Builds drive/public/data/sanfrancisco.json, the San Francisco street circuit of DORD Drive.

Laid out like the second Rouen lap: drive/tracks/sanfrancisco.geojson holds it as straights that
meet at corners, each with a radius, with the widths, the start line and the crooked stretch as
points beside it. Open it in geojson.io, move a point and run this again.

Run from the repository root:

    python -m pip install numpy scipy shapely rasterio pyproj pillow
    python drive/tools/build-sanfrancisco.py

Options: --cache DIR for the downloads (about 90 MB, default: dord-sanfrancisco in the temp
folder), --out FILE.

Sources: OpenStreetMap for the streets, buildings, parks, trees, piers and the coastline,
(c) OpenStreetMap contributors (ODbL); Terrain Tiles for the heights, which in the United States
are the Geological Survey's 3DEP.

The design file:
  one LineString   the lap in driving order, closed. Its corners are the vertices; `radius` holds
                   one per vertex (metres) and `street` one name per straight
  width            a point: `half`, centre line to barrier there; it changes evenly between
  start            a point
  wiggle           a point where the road starts swinging from side to side, for `length` metres,
                   `waves` times, `amplitude` metres each way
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
from shapely.geometry import LineString, Polygon
from shapely.ops import linemerge, polygonize, unary_union

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location('build_rouen2', Path(__file__).with_name('build-rouen2.py'))
r2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(r2)
br, ba = r2.br, r2.ba  # build-rouen.py and build-auckland.py, which this moves to San Francisco

REPO = br.REPO
DESIGN = REPO / 'drive/tracks/sanfrancisco.geojson'

ba.LON0, ba.LAT0, ba.M_PER_LON, ba.M_PER_LAT = -122.405, 37.800, 87960.0, 110990.0
ba.GRID = br.GRID = 6.0
ba.AROUND = br.AROUND = 320.0
ba.WATER, ba.SEABED = 0.0, -3.0
br.ZOOM = 14
ba.RUNOFFS = []
QUAY = 4.4                  # the lowest the shore stands above the water: the quay wall's height
STEEPEST = 0.21             # the real streets reach 0.25 and more
SHARPEST = 0.007            # most change of slope per metre, on the summits and in the dips
HILLS, HILL_STEP = 4200.0, 70.0
CREDIT = '© OpenStreetMap contributors · Elevation: U.S. Geological Survey 3DEP'

# OpenStreetMap ways that js/sanfrancisco.js draws by hand in place of a plain block
DRAWN = {24222973: 'pyramid', 28824850: 'coit', 431972186: 'salesforce'}
PALMS = ('The Embarcadero',)  # streets lined with palms
RAILS = {'Hyde Street': 'cable car', 'California Street': 'cable car', 'The Embarcadero': None}
# Where the pastel houses are: west of this longitude, and no taller than this
PAINTED_WEST, PAINTED_TALL = -122.4060, 17.0


def xz(lon, lat):
    return np.array(ba.to_xz(lon, lat), float)


class Terrain(br.Terrain):
    """The ground: the survey here is bare earth, so it is only smoothed, never cut down."""

    def __init__(self, dem, water, x0, z0, x1, z1):
        self.water = water
        shapely.prepare(water)
        self.x0, self.z0 = x0, z0
        gx, gz = np.meshgrid(np.arange(x0, x1 + ba.GRID, ba.GRID), np.arange(z0, z1 + ba.GRID, ba.GRID))
        h = dem(gx, gz)
        land = ~shapely.contains_xy(water, gx, gz)
        weight = gaussian_filter(land.astype(float), 1.4)
        smooth = gaussian_filter(np.where(land, h, 0), 1.4) / np.maximum(weight, 1e-6)
        self.h = np.maximum(smooth, QUAY)


def bay(nodes, ways):
    """The bay: everything on the sea side of the mapped coast, which OpenStreetMap draws with the
    water on its right, closed far out; and the ponds."""
    lines = [LineString(np.c_[br.to_xz(*np.array([nodes[r] for r in refs]).T)])
             for refs, t in ways.values() if t.get('natural') == 'coastline' and all(r in nodes for r in refs)]
    chain = linemerge(lines)
    chain = max(getattr(chain, 'geoms', [chain]), key=lambda g: g.length)
    shore = np.array(chain.coords)
    if shore[0, 0] > shore[-1, 0]:
        shore = shore[::-1]  # from the west end to the south end
    (wx, wz), (sx, sz) = shore[0], shore[-1]
    far = HILLS + 100
    sea = Polygon(np.vstack([shore, [(sx, far), (far, far), (far, -far), (-far, -far), (-far, wz)]]))
    ponds = [Polygon(br.ring_xz(refs, nodes)).buffer(0) for refs, t in ways.values()
             if t.get('natural') == 'water' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs)]
    return shapely.make_valid(unary_union([sea.buffer(0), *ponds]))


def piers(nodes, ways, water):
    """The mapped piers that stand out over the water, as rings."""
    out = []
    for refs, t in ways.values():
        if t.get('man_made') == 'pier' and len(refs) > 3 and refs[0] == refs[-1] and all(r in nodes for r in refs):
            over = Polygon(br.ring_xz(refs, nodes)).buffer(0).intersection(water)
            out += [np.array(g.simplify(1).exterior.coords)[:-1] for g in getattr(over, 'geoms', [over])
                    if g.geom_type == 'Polygon' and g.area > 60]
    return out


def wiggle(line, names, spot, step):
    """Swings the line from side to side over a stretch of it, starting and ending straight."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    fine = np.arange(0, s[-1], step)
    pts = np.c_[np.interp(fine, s, line[:, 0]), np.interp(fine, s, line[:, 1])]
    called = [names[i] for i in np.clip(np.searchsorted(s, fine), 0, len(names) - 1)]
    first = int(cKDTree(pts).query(spot['at'])[1])
    n = int(spot['length'] / step)
    t = np.arange(n) / (n - 1)
    edge = 0.5 / spot['waves']  # the first and last half wave build up and die away
    ramp = np.clip(np.minimum(t, 1 - t) / edge, 0, 1)
    swing = spot['amplitude'] * np.sin(2 * math.pi * spot['waves'] * t) * ramp * ramp * (3 - 2 * ramp)
    tangent = np.gradient(pts, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    normal = np.c_[-tangent[:, 1], tangent[:, 0]]
    pts[first:first + n] += normal[first:first + n] * swing[:, None]
    mark = np.zeros(len(pts), bool)
    mark[first:first + n] = True
    return pts, called, mark


def gentle(height, step):
    """Takes the steepest pitches down to STEEPEST and rounds off the sharpest crests and dips,
    keeping the hills."""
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
            lines = [LineString(np.c_[br.to_xz(*np.array([nodes[r] for r in ways[m['ref']][0]]).T)])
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


def palms(points, width, streets, everything, terrain, height_at, spacing=18.0):
    """[x, y, z, height] beside the streets that have them, clear of the walls and the water."""
    out = []
    tangent = np.roll(points, -1, 0) - np.roll(points, 1, 0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    right = np.c_[-tangent[:, 1], tangent[:, 0]]
    every = int(spacing / ba.STEP)
    near = cKDTree(points)
    for i in range(0, len(points), every):
        if streets[i]['name'] not in PALMS:
            continue
        for side in (-1, 1):
            p = points[i] + side * (width[i] + 2.6) * right[i]
            here = shapely.Point(*p)
            if near.query(p)[0] < width[i] + 2.0 or not terrain.on_land(*p) \
                    or len(everything.tree.query(here.buffer(1.5), predicate='intersects')):
                continue
            out.append([ba.number(p[0]), ba.number(height_at(*p)), ba.number(p[1]), ba.number(9 + (i * 7 % 5) * 0.7)])
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'dord-sanfrancisco')
    parser.add_argument('--out', type=Path, default=REPO / 'drive/public/data/sanfrancisco.json')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    corners, radius, street, spots = r2.read_design(DESIGN)
    fine, fine_names, _ = r2.layout(corners, radius, street, {k: v for k, v in spots.items() if k != 'roundabout'})
    fine = np.vstack([fine, fine[0]])
    fine_names = fine_names + fine_names[:1]
    crooked = np.zeros(len(fine), bool)
    for spot in spots.get('wiggle', []):
        fine, fine_names, crooked = wiggle(fine, fine_names, spot, 0.5)
    points = ba.resample(fine, ba.STEP)
    start = spots['start'][0]['at']
    points = np.roll(points, -int(np.linalg.norm(points - start, axis=1).argmin()), axis=0)
    at_fine = cKDTree(fine).query(points)[1]
    names = [fine_names[i] for i in at_fine]
    crooked = crooked[at_fine]
    streets = [{'name': name} for name in names]

    drawn = np.c_[ba.to_lonlat(*points[::20].T)]
    nodes, ways, rels = br.load_osm(drawn, args.cache)
    water = bay(nodes, ways)
    lo, hi = points.min(0) - ba.AROUND - 60, points.max(0) + ba.AROUND + 60
    dem = br.Dem(args.cache)
    terrain = Terrain(dem, water, *lo, *hi)

    height = gentle(ba.road_heights(points, terrain, streets), ba.STEP)
    width = r2.along(points, [(w['at'], w['half']) for w in spots['width']])
    width = gaussian_filter1d(width, 6, mode='wrap')

    outline = LineString(np.vstack([points, points[0]]))
    parts, stood_in = br.landmarks(nodes, ways, rels, outline, terrain)
    prints = br.footprints(nodes, ways, rels)
    by_hand = {}
    for key, tags, rings in prints:
        if key in DRAWN:
            by_hand[DRAWN[key]] = (tags, rings[0])
    if missing := set(DRAWN.values()) - set(by_hand):
        # optional now: a lap need not pass the landmark (the City lanes do not pass the Ferry Building)
        print(f'OpenStreetMap no longer has the outline of: {sorted(missing)} — leaving those out')
    stood = [Polygon(ring) for _, ring in by_hand.values()]
    # OpenStreetMap's 3D parts: the churches keep their stone and roofs, the office towers are
    # drawn like any other modern block, and none stand inside what is drawn by hand
    churches = [Polygon(rings[0]).buffer(2) for _, tags, rings in prints
                if tags.get('building') in ('church', 'cathedral', 'chapel') or tags.get('amenity') == 'place_of_worship']
    kept = []
    for part in parts:
        middle = Polygon(part['r']).representative_point()
        if any(s.buffer(3).contains(middle) for s in stood):
            continue
        if not any(c.contains(middle) for c in churches):
            part = {k: v for k, v in part.items() if k not in ('k', 'h', 'g')} | {'m': 1}
        kept.append(part)
    parts = kept

    items = []
    for key, tags, rings in prints:
        if key in DRAWN or key in stood_in or tags.get('building') == 'roof' or tags.get('location') == 'underground' \
                or br.metres(tags.get('layer'), 0) < 0:
            continue
        poly = Polygon(rings[0])
        h = br.height_of(tags, key)
        far = outline.distance(poly)
        if poly.area < 12 or (far > 260 and not (h >= 60 and far < 1000)):
            continue
        if any(s.contains(poly.representative_point()) for s in stood):  # its own parts
            continue
        items.append((max(h, 2.5), br.metres(tags.get('min_height'), 0.0), rings,
                      tags.get('building') in ('house', 'detached')))
    everything = br.Footprints(items)

    runs = ba.run_offs(points)
    deck = []
    grid = ba.ground_grid(points, width, height, terrain, deck, runs)
    x0, z0, cols, rows, y = grid
    ground = terrain(*points.T)
    buildings, dropped, chosen = ba.building_list(everything, terrain, grid, points, width)

    def height_at(x, z):
        c = min(max(int(round((x - x0) / ba.GRID)), 0), cols - 1)
        r = min(max(int(round((z - z0) / ba.GRID)), 0), rows - 1)
        return float(y[r, c])

    centre_line = cKDTree(points)
    painted = []
    for k, source in enumerate(chosen):
        h, _, rings, _ = everything.items[source]
        middle = rings[0].mean(0)
        lon = ba.to_lonlat(*middle)[0]
        if h <= PAINTED_TALL and lon < PAINTED_WEST and centre_line.query(middle)[0] < 90:
            painted.append(k)

    palm = palms(points, width, streets, everything, terrain, height_at)
    trees = r2.trees(r2.tree_nodes(args.cache), everything, water, points, width, runs, height_at, [])

    def flat(ring, closed=True):
        ring = np.round(np.asarray(ring, float), 1)
        return [ba.number(v) for p in (ring[:-1] if closed else ring) for v in p]

    def spot_of(name):
        if name not in by_hand:
            return None
        tags, ring = by_hand[name]
        middle = np.array(Polygon(ring).centroid.coords[0])
        return {'kind': name, 'x': ba.number(middle[0]), 'y': ba.number(height_at(*middle)), 'z': ba.number(middle[1]),
                'height': ba.number(br.metres(tags.get('height'), 60.0)), 'ring': flat(ring, closed=False)}

    def placed(kind, lon, lat, **more):
        x, z = xz(lon, lat)
        return {'kind': kind, 'x': ba.number(x), 'y': ba.number(max(height_at(x, z), 0)), 'z': ba.number(z), **more}

    def stretch(mask):
        """The road over each run of `mask`, as [x, y, z, half width] every point."""
        n = len(mask)
        out = []
        for a in [i for i in range(n) if mask[i] and not mask[i - 1]]:
            run = []
            k = a
            while mask[k % n] and k - a < n:
                i = k % n
                run += [ba.number(points[i, 0], 2), ba.number(height[i], 3), ba.number(points[i, 1], 2), ba.number(width[i], 2)]
                k += 1
            out.append(run)
        return out

    centre = cKDTree(points)

    def lanterns(lon, lat):
        """A string of them across the road: the middle of the road there, and which way it goes."""
        i = int(centre.query(xz(lon, lat))[1])
        ahead = points[(i + 3) % len(points)] - points[i - 3]
        return {'kind': 'lanterns', 'x': ba.number(points[i, 0]), 'y': ba.number(height[i]), 'z': ba.number(points[i, 1]),
                'yaw': round(math.atan2(ahead[0], ahead[1]), 4), 'half': ba.number(width[i])}

    landmarks = [
        {'kind': 'parts', 'x': 0, 'y': 0, 'z': 0, 'yaw': 0, 'parts': [
            {**p, 'r': [ba.number(v) for q in p['r'] for v in q], 'y0': ba.number(p['y0']), 'y1': ba.number(p['y1']),
             **({'h': ba.number(p['h'])} if 'h' in p else {}),
             **({'g': [ba.number(v, 3) for v in p['g']]} if 'g' in p else {})} for p in parts]},
        *[sp for sp in (spot_of('pyramid'), spot_of('coit'), spot_of('salesforce')) if sp],
        # the Ferry Building's clock tower, on the middle of its front
        {**placed('clocktower', -122.39353, 37.79551, bearing=-126), 'y': QUAY},
        # the western Bay Bridge: the first tower as OpenStreetMap has it, the rest at the spans'
        # lengths along the bridge (704 m and 354 m)
        {'kind': 'baybridge', 'x': ba.number(xz(-122.38586, 37.79076)[0]), 'y': 0,
         'z': ba.number(xz(-122.38586, 37.79076)[1]), 'bearing': 40},
        # far off: drawn by hand where they stand, the Golden Gate brought nearer and made smaller
        # by the same share, so that it looks the right size and stays inside the camera's reach
        placed('alcatraz', -122.42297, 37.82670),
        {'kind': 'goldengate', 'x': ba.number(xz(-122.4484, 37.8135)[0]), 'y': 0,
         'z': ba.number(xz(-122.4484, 37.8135)[1]), 'scale': 0.48, 'bearing': -6},
        placed('island', -122.3664, 37.8103),
        # cable cars stood on the side streets, and the one on the turntable at the foot of Hyde
        *[placed('cablecar', lon, lat, bearing=bearing) for lon, lat, bearing in (
            (-122.42093, 37.80668, 35), (-122.41997, 37.80300, 81), (-122.40928, 37.79232, 171))],
        lanterns(-122.40653, 37.79515), lanterns(-122.40809, 37.79495), lanterns(-122.40596, 37.79246),
        {'kind': 'crooked', 'x': 0, 'y': 0, 'z': 0, 'road': stretch(crooked)},
        {'kind': 'rails', 'x': 0, 'y': 0, 'z': 0, 'road': stretch(np.array([RAILS.get(n) == 'cable car' for n in names]))},
        {'kind': 'piers', 'x': 0, 'y': 0, 'z': 0, 'rings': [flat(r, closed=False) for r in piers(nodes, ways, water)]},
        {'kind': 'palms', 'x': 0, 'y': 0, 'z': 0, 'at': [v for p in palm for v in p]},
    ]

    # distant ground, and the bay's outline out to the edge of it
    hx = np.arange(-HILLS, HILLS + HILL_STEP, HILL_STEP)
    mx, mz = np.meshgrid(hx, hx)
    far = np.where(shapely.contains_xy(water, mx, mz), 0, np.maximum(dem(mx, mz), 0))
    far = gaussian_filter(minimum_filter(far, 3), 1)
    shown = water.intersection(shapely.box(-HILLS, -HILLS, HILLS, HILLS)).simplify(1.5)
    pieces = [p for p in getattr(shown, 'geoms', [shown]) if p.geom_type == 'Polygon' and p.area > 500]

    places = []
    for name, i in ba.places(streets):
        if not places or places[-1][0] != name:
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
        'buildings': [[ba.number(v[0]), ba.number(v[1])] + [[ba.number(c) for c in r] for r in v[2:]] for v in buildings],
        'victorian': painted,
        'trees': trees,
        'landmarks': landmarks,
        'ground': {'x0': ba.number(x0), 'z0': ba.number(z0), 'step': ba.number(ba.GRID), 'cols': cols, 'rows': rows,
                   'y': np.round(y * 10).astype(int).ravel().tolist(), 'holes': [], 'green': greens(nodes, ways, rels, grid)},
        'river': [[flat(p.exterior.coords)] + [flat(h.coords) for h in p.interiors] for p in pieces],
        'hills': {'x0': -HILLS, 'z0': -HILLS, 'step': HILL_STEP, 'cols': len(hx), 'rows': len(hx),
                  'y': np.round(far).astype(int).ravel().tolist()},
        'places': places,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')

    lap = np.linalg.norm(np.roll(points, -1, 0) - points, axis=1).sum()
    grade = (np.roll(height, -1) - height) / ba.STEP
    bend = np.roll(height, -1) - 2 * height + np.roll(height, 1)
    print(f'wrote {args.out} ({args.out.stat().st_size / 1e6:.2f} MB)')
    print(f'lap {lap:.0f} m, {len(points)} points, tightest radius {ba.radius(points).min():.1f} m, '
          f'road {height.min():.1f} to {height.max():.1f} m, steepest {np.abs(grade).max() * 100:.1f}%, '
          f'sharpest crest {-bend.min() / ba.STEP ** 2:.4f}/m, half-width {width.min():.1f} to {width.max():.1f} m')
    worst = int(np.argmax(np.abs(height - ground)))
    print(f'furthest from the ground at {worst * ba.STEP:.0f} m ({names[worst]})')
    print(f'road above the ground by at most {(height - ground).max():.1f} m, below it by {(ground - height).max():.1f} m')
    print(f'{len(buildings)} buildings ({len(painted)} painted), {len(parts)} landmark parts, {len(trees)} trees, '
          f'{len(palm)} palms, ground {cols} x {rows}, {len(pieces)} water pieces')
    print('streets:', ' > '.join(f'{name} {i * ba.STEP:.0f}' for name, i in places))
    print('footprints dropped because the corridor cuts them:', len(dropped), sorted(dropped, key=lambda d: -d[1])[:10])


if __name__ == '__main__':
    main()
