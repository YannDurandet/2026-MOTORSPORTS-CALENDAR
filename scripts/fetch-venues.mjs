#!/usr/bin/env node
// Venue maps from OpenStreetMap → data/venues/{slug}.json
//
//   npm run venues:fetch -- silverstone monza     one or more track slugs
//   npm run venues:fetch -- --f1                  every F1 venue of the season
//   npm run venues:fetch -- --all                 every track in tracks.json
//
// Uses the main OSM API (api.openstreetmap.org, /map and /relation/{id}/full),
// one request at a time, as its usage policy asks. The data is © OpenStreetMap
// contributors under the ODbL: every page that draws it credits OSM (see
// src/components/VenueMap.astro). Re-running a slug overwrites its file.
//
// What is kept (local metres from the track's lat/lng, x east, y south, so the
// file draws straight into an SVG and the track's pin sits at 0,0):
//   circuits    every OSM `type=circuit` relation (one per layout), its lap and pit lane
//   track       every other motor-racing `highway=raceway` way (alternative loops, links)
//   pitLanes    `raceway=pit_lane` ways
//   start       nodes tagged as the start/finish line
//   grandstands `building=grandstand` / `leisure=bleachers`, with their names
//   runoff      gravel and sand traps (`surface=gravel|sand`, `natural=sand`)
//   buildings   buildings within 150 m of the track (pits, paddock, towers)
//   parking     `amenity=parking` areas
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { ROOT, readJson, parseArgs, walkCalendar, defaultYear } from './lib.mjs';

const API = 'https://api.openstreetmap.org/api/0.6';
const UA = 'dord-venue-maps/1.0 (+https://dord.racing)';
const M_LAT = 110574;                 // metres per degree of latitude
const NEAR = 150;                     // buildings kept within this many metres of the track
const MARGIN = 250;                   // metres around the circuits fetched for the venue

/** The English name where OSM has one (Suzuka's circuit is 鈴鹿サーキット, name:en Suzuka Circuit). */
const nameOf = (t = {}) => t['name:en'] ?? t.name ?? null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.ok) return res.json();
    const body = (await res.text()).slice(0, 200);
    // 400: too many nodes in the area. The caller splits the box.
    if (res.status === 400) { const e = new Error(body); e.tooBig = true; throw e; }
    if (attempt >= 4 || ![429, 500, 502, 503, 504, 509].includes(res.status)) throw new Error(`${res.status} ${path}: ${body}`);
    await sleep(2000 * attempt);
  }
}

/** Every element in a box, splitting it into quarters when the API says it holds too many nodes. */
async function mapBox([w, s, e, n], depth = 0) {
  try {
    await sleep(800);
    return (await get(`/map.json?bbox=${w.toFixed(5)},${s.toFixed(5)},${e.toFixed(5)},${n.toFixed(5)}`)).elements;
  } catch (err) {
    if (!err.tooBig || depth >= 3) throw err;
    const mx = (w + e) / 2, my = (s + n) / 2;
    const out = [];
    for (const b of [[w, s, mx, my], [mx, s, e, my], [w, my, mx, n], [mx, my, e, n]]) out.push(...await mapBox(b, depth + 1));
    return out;
  }
}

// ── geometry ────────────────────────────────────────────────────────────────

function projector(lat0, lng0) {
  const mLng = M_LAT * Math.cos(lat0 * Math.PI / 180) * 1.00674;   // ≈ 111320·cos φ
  return {
    xy: (lat, lng) => [(lng - lng0) * mLng, (lat0 - lat) * M_LAT],
    ll: (x, y) => [lat0 - y / M_LAT, lng0 + x / mLng],
  };
}

/** Douglas–Peucker, tolerance in metres. */
function simplify(pts, tol = 1) {
  if (pts.length < 3) return pts;
  const [f, l] = [pts[0], pts[pts.length - 1]];
  if (f[0] === l[0] && f[1] === l[1]) {
    // A closed loop has no chord to measure against: simplify each half.
    const mid = pts.length >> 1;
    return simplify(pts.slice(0, mid + 1), tol).concat(simplify(pts.slice(mid), tol).slice(1));
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const round = (pts) => pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
const lineLength = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

function pointAlong(pts, dist) {
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (dist <= seg) { const t = seg ? dist / seg : 0; return [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])]; }
    dist -= seg;
  }
  return pts[pts.length - 1];
}

function distToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Join ways that share end points into as few polylines as possible. */
function chain(lines) {
  const key = (p) => `${p[0]},${p[1]}`;
  const pool = lines.map((l) => [...l]);
  const out = [];
  while (pool.length) {
    let cur = pool.shift();
    for (let grown = true; grown;) {
      grown = false;
      for (let i = 0; i < pool.length; i++) {
        const l = pool[i];
        const [h, t] = [key(cur[0]), key(cur[cur.length - 1])];
        const [lh, lt] = [key(l[0]), key(l[l.length - 1])];
        if (t === lh) cur = cur.concat(l.slice(1));
        else if (t === lt) cur = cur.concat([...l].reverse().slice(1));
        else if (h === lt) cur = l.concat(cur.slice(1));
        else if (h === lh) cur = [...l].reverse().concat(cur.slice(1));
        else continue;
        pool.splice(i, 1); grown = true; break;
      }
    }
    out.push(cur);
  }
  return out;
}

// ── water ───────────────────────────────────────────────────────────────────
// The sea comes from `natural=coastline` ways, which OSM draws with the land on
// their left: clip them to the venue box and close each piece along the box
// edge, walking so the water stays on the right. Lakes, rivers and harbours
// are ordinary areas (`natural=water`, multipolygons included).

/** Join directed lines head to tail only (a coastline's direction matters). */
function chainDirected(lines) {
  const pool = lines.map((l) => [...l]);
  const k = (p) => `${p[0]},${p[1]}`;
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < pool.length && !merged; i++) {
      for (let j = 0; j < pool.length; j++) {
        if (i !== j && k(pool[i][pool[i].length - 1]) === k(pool[j][0])) {
          pool[i] = pool[i].concat(pool[j].slice(1));
          pool.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return pool;
}

/** Pieces of a polyline inside the box [x0,y0,x1,y1], cut exactly at its edge. */
function clipLine(line, [x0, y0, x1, y1]) {
  const out = [];
  let cur = null;
  for (let i = 1; i < line.length; i++) {
    let [ax, ay] = line[i - 1], [bx, by] = line[i];
    // Liang–Barsky
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    let ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; }
      else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (!ok) { if (cur) { out.push(cur); cur = null; } continue; }
    const a = [ax + t0 * dx, ay + t0 * dy], b = [ax + t1 * dx, ay + t1 * dy];
    if (!cur) cur = [a];
    cur.push(b);
    if (t1 < 1) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.filter((p) => p.length > 1);
}

/** Position along the box edge, clockwise on screen from the top-left corner. */
function edgePos([x, y], [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0, e = 0.01;
  if (Math.abs(y - y0) < e) return x - x0;
  if (Math.abs(x - x1) < e) return w + (y - y0);
  if (Math.abs(y - y1) < e) return w + h + (x1 - x);
  return 2 * w + h + (y1 - y);
}

/** Sea polygons inside the box from the coastline pieces crossing it. */
function seaRings(coast, box) {
  const [x0, y0, x1, y1] = box;
  const per = 2 * (x1 - x0) + 2 * (y1 - y0);
  const corners = [[0, [x0, y0]], [x1 - x0, [x1, y0]], [x1 - x0 + y1 - y0, [x1, y1]], [2 * (x1 - x0) + y1 - y0, [x0, y1]]];
  const pieces = coast.flatMap((l) => clipLine(l, box))
    .filter((p) => p.length > 1)
    .map((p) => ({ p, in: edgePos(p[0], box), out: edgePos(p[p.length - 1], box) }));
  // Only pieces that cross the box from edge to edge can be closed along it.
  const onEdge = (q) => Math.abs(q[0] - x0) < 0.01 || Math.abs(q[0] - x1) < 0.01 || Math.abs(q[1] - y0) < 0.01 || Math.abs(q[1] - y1) < 0.01;
  const open = pieces.filter((c) => onEdge(c.p[0]) && onEdge(c.p[c.p.length - 1]));
  const used = new Set();
  const rings = [];
  for (let s = 0; s < open.length; s++) {
    if (used.has(s)) continue;
    const ring = [];
    let i = s;
    for (let guard = 0; guard < open.length + 1; guard++) {
      used.add(i);
      ring.push(...open[i].p);
      // From this piece's exit, walk clockwise to the nearest entry.
      const from = open[i].out;
      let next = -1, best = Infinity;
      for (let j = 0; j < open.length; j++) {
        const d = (open[j].in - from + per) % per;
        if (d < best) { best = d; next = j; }
      }
      for (const [pos, pt] of [...corners, ...corners.map(([q, c]) => [q + per, c])]) {
        const d = pos - from;
        if (d > 0 && d < best) ring.push(pt);
      }
      if (next === s || used.has(next)) break;
      i = next;
    }
    rings.push(ring);
  }
  // Islands: coastline rings wholly inside the box are land on the sea.
  const islands = coast.filter((l) => l.length > 3 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1]
    && l.every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1));
  return { sea: rings, islands };
}

// ── tags ────────────────────────────────────────────────────────────────────

const NOT_CARS = /kart|motocross|dirt|speedway|bmx|cycling|running|horse/i;
// `temporary:highway=raceway`: a street circuit built for the event week (Berlin Tempelhof).
const isMotorRaceway = (t = {}) => (t.highway === 'raceway' || t['temporary:highway'] === 'raceway') && !NOT_CARS.test(t.sport ?? '') && !['dirt', 'unpaved', 'grass', 'sand'].includes(t.surface);
const isPit = (t = {}) => t.raceway === 'pit_lane' || /pit ?lane/i.test(t.name ?? '');
const isStart = (t = {}) => /start|finish/i.test(t.raceway ?? '');
const isStand = (t = {}) => t.building === 'grandstand' || t.leisure === 'bleachers' || t['building:use'] === 'grandstand';
const isRunoff = (t = {}) => (!t.highway && !t.building && ['gravel', 'sand', 'fine_gravel'].includes(t.surface)) || t.natural === 'sand';
const isParking = (t = {}) => t.amenity === 'parking';
const isWater = (t = {}) => t.natural === 'water' || t.waterway === 'riverbank' || ['reservoir', 'basin'].includes(t.landuse) || t.natural === 'bay';

/**
 * The loop of racing ways whose length is closest to the track's own (metres),
 * within 15%: OSM ways split at every junction, then a depth-first search for
 * simple cycles. Returns its points, the ways it uses (for corner names) and the
 * ids of the ways it uses whole, or null.
 */
function lapLoop(ways, ptsOf, target) {
  const uses = new Map();
  for (const w of ways) for (const id of new Set(w.nodes)) uses.set(id, (uses.get(id) ?? 0) + 1);
  // Edges between junctions (a node shared by two ways, or a way's end).
  const edges = [];
  for (const w of ways) {
    const p = ptsOf(w);
    if (p.length !== w.nodes.length) continue;               // a node outside the download
    let from = 0;
    for (let i = 1; i < w.nodes.length; i++) {
      if (i === w.nodes.length - 1 || uses.get(w.nodes[i]) > 1) {
        const seg = p.slice(from, i + 1);
        edges.push({ a: w.nodes[from], b: w.nodes[i], pts: seg, len: lineLength(seg), w, whole: from === 0 && i === w.nodes.length - 1 });
        from = i;
      }
    }
  }
  if (edges.length > 400) return null;
  const adj = new Map();
  edges.forEach((e, i) => { for (const n of [e.a, e.b]) { if (!adj.has(n)) adj.set(n, []); adj.get(n).push(i); } });
  let best = null, budget = 200000;
  const max = target * 1.15;
  const walk = (start, node, len, path, seen) => {
    if (--budget < 0 || len > max) return;
    for (const i of adj.get(node) ?? []) {
      if (path.includes(i)) continue;
      const e = edges[i], next = e.a === node ? e.b : e.a, l = len + e.len;
      if (next === start) {
        if (l > max || l < target * 0.85) continue;
        if (!best || Math.abs(l - target) < Math.abs(best.len - target)) best = { len: l, path: [...path, i], start };
        continue;
      }
      if (seen.has(next)) continue;
      seen.add(next); path.push(i);
      walk(start, next, l, path, seen);
      path.pop(); seen.delete(next);
    }
  };
  for (const n of adj.keys()) walk(n, n, 0, [], new Set([n]));
  if (!best) return null;
  // Points around the loop, each edge turned to follow on.
  const points = [];
  let at = best.start;
  for (const i of best.path) {
    const e = edges[i];
    const seg = e.a === at ? e.pts : [...e.pts].reverse();
    points.push(...(points.length ? seg.slice(1) : seg));
    at = e.a === at ? e.b : e.a;
  }
  const used = best.path.map((i) => edges[i]);
  const partly = new Set(edges.filter((e, i) => !best.path.includes(i)).map((e) => e.w.id));
  return {
    points,
    ways: [...new Set(used.map((e) => e.w))],
    whole: new Set(used.map((e) => e.w.id).filter((id) => !partly.has(id))),
  };
}

// ── one venue ───────────────────────────────────────────────────────────────

async function fetchVenue(track) {
  const { slug, lat, lng } = track;
  const P = projector(lat, lng);
  const node = new Map(), way = new Map(), rel = new Map();
  const add = (els) => {
    for (const el of els) {
      if (el.type === 'node') node.set(el.id, el);
      else if (el.type === 'way') way.set(el.id, el);
      else if (el.type === 'relation') rel.set(el.id, el);
    }
  };

  // 1. Probe ±~2 km around the pin for racing ways and the circuit relations that use them.
  const d = 0.018, dLng = d / Math.cos(lat * Math.PI / 180);
  add(await mapBox([lng - dLng, lat - d, lng + dLng, lat + d]));
  const circuitIds = [...rel.values()]
    // Laps are `type=circuit`, or a `route=raceway` route (Le Mans' 24-hour circuit).
    .filter((r) => (r.tags?.type === 'circuit' || (r.tags?.type === 'route' && r.tags.route === 'raceway'))
      && !NOT_CARS.test(`${r.tags.sport ?? ''} ${r.tags.name ?? ''}`))
    .map((r) => r.id);

  // 2. Each circuit in full: a long lap (Spa, Le Mans) leaves the probe box.
  for (const id of circuitIds) { await sleep(800); add((await get(`/relation/${id}/full.json`)).elements); }

  // 3. The venue: everything within MARGIN of the circuits (or of the raceways
  //    near the pin when OSM has no circuit relation here).
  // A relation that reaches far from the pin (a road rally stage, a mis-tagged
  // route) is not this venue's lap: Darwin's drew a box past the API's limit.
  for (let i = circuitIds.length - 1; i >= 0; i--) {
    const far = rel.get(circuitIds[i]).members.some((m) => m.type === 'way' && way.get(m.ref)?.nodes.some((id) => {
      const n = node.get(id);
      return n && Math.hypot(...P.xy(n.lat, n.lon)) > 15000;
    }));
    if (far) circuitIds.splice(i, 1);
  }
  // (Miami's circuit relation lists ways OSM no longer has: then the raceways decide.)
  const relWays = circuitIds.flatMap((id) => rel.get(id).members.filter((m) => m.type === 'way').map((m) => way.get(m.ref)).filter(Boolean));
  const coreWays = relWays.length ? relWays : [...way.values()].filter((w) => isMotorRaceway(w.tags));
  const corePts = coreWays.flatMap((w) => w.nodes.map((id) => node.get(id)).filter(Boolean)).map((n) => P.xy(n.lat, n.lon));
  if (!corePts.length) throw new Error('no circuit or raceway found in OSM near this pin');
  const xs = corePts.map((p) => p[0]), ys = corePts.map((p) => p[1]);
  const box = [Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN, Math.max(...xs) + MARGIN, Math.max(...ys) + MARGIN];
  const [n0, w0] = P.ll(box[0], box[1]), [s0, e0] = P.ll(box[2], box[3]);
  add(await mapBox([w0, s0, e0, n0]));

  const pts = (w) => w.nodes.map((id) => node.get(id)).filter(Boolean).map((n) => P.xy(n.lat, n.lon));
  const inBox = ([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
  const line = (w, tol = 1) => round(simplify(pts(w), tol));
  // Named lap ways are corners and straights (Copse, Hangar Straight): label each once, at its middle.
  const cornersOf = (ws) => [...new Map(ws.filter((w) => nameOf(w.tags))
    .map((w) => { const p = pts(w); return [nameOf(w.tags), { name: nameOf(w.tags), at: round([pointAlong(p, lineLength(p) / 2)])[0] }]; })).values()];

  // Circuits: lap ways and pit ways from each relation.
  const circuits = circuitIds.map((id) => {
    const r = rel.get(id);
    // Members can repeat (Silverstone's GP relation lists half its lap twice): keep each way once.
    const seen = new Set();
    const ways = r.members.filter((m) => m.type === 'way' && !seen.has(m.ref) && seen.add(m.ref))
      .map((m) => ({ role: m.role, w: way.get(m.ref) })).filter((m) => m.w && !['outer', 'inner'].includes(m.role));
    const lapWays = ways.filter((m) => !/pit/i.test(m.role) && !isPit(m.w.tags)).map((m) => pts(m.w));
    const pitWays = ways.filter((m) => /pit/i.test(m.role) || isPit(m.w.tags)).map((m) => pts(m.w));
    const startNodes = r.members.filter((m) => m.type === 'node').map((m) => node.get(m.ref)).filter((n) => n && isStart(n.tags));
    const lap = chain(lapWays.map(round)).map((l) => round(simplify(l, 0.8)));
    return {
      name: nameOf(r.tags ?? {}),
      osm: r.id,
      lengthKm: Math.round(lap.reduce((s, l) => s + lineLength(l), 0)) / 1000,
      lap,
      pit: chain(pitWays.map(round)).map((l) => round(simplify(l, 0.8))),
      start: startNodes.map((n) => round([P.xy(n.lat, n.lon)])[0]),
      // Named lap ways are corners and straights (Copse, Hangar Straight): label each once, at its middle.
      corners: cornersOf(ways.filter((m) => !isPit(m.w.tags) && !/pit/i.test(m.role)).map((m) => m.w)),
    };
  }).filter((c) => c.lengthKm >= 0.5);   // area relations (role outer) and stubs are not laps   // area relations (role outer) and stubs are not laps

  const ways = [...way.values()];
  const motor = ways.filter((w) => isMotorRaceway(w.tags) && pts(w).some(inBox));
  const trackLines = motor.filter((w) => !isPit(w.tags)).map((w) => line(w));
  const allTrack = [...trackLines, ...circuits.flatMap((c) => c.lap)];
  const nearTrack = (ring) => ring.some((p) => allTrack.some((l) => l.some((q, i) => i && distToSegment(p, l[i - 1], q) < NEAR)));
  const area = (w) => w.nodes.length > 3 && w.nodes[0] === w.nodes[w.nodes.length - 1];
  const rings = (test, extra = () => true) => ways.filter((w) => area(w) && test(w.tags ?? {}) && pts(w).some(inBox)).map((w) => line(w, 0.6)).filter(extra);

  // No circuit relation here: look for a loop of racing ways as long as the
  // track (Ruapuna's GP circuit inside its club layouts, Miami's F1 lap among
  // its link roads). The ways it leaves out stay as `track`.
  // Also when the relations OSM has are none of them the track's lap (Croft's
  // relation is an old 4 km layout, Red Bull Ring's runs the outer loop): the
  // loop is added beside them and, being nearest the track's length, opens.
  const hasLap = circuits.some((c) => track.length && Math.abs(c.lengthKm - track.length) / track.length <= 0.15);
  if (!hasLap && trackLines.length && track.length) {
    const alone = !circuits.length;
    const loop = lapLoop(motor.filter((w) => !isPit(w.tags)), (w) => pts(w), track.length * 1000);
    if (loop) {
      const lap = [round(simplify(loop.points, 0.8))];
      const km = Math.round(lineLength(lap[0])) / 1000;
      // Named after the track's layout of that length, when it has layouts.
      const layout = (track.layouts ?? []).filter((l) => l.length)
        .sort((a, b) => Math.abs(a.length - km) - Math.abs(b.length - km))[0];
      circuits.push({
        name: layout?.label ?? 'Circuit',
        osm: null,
        lengthKm: km,
        lap,
        pit: [],
        start: [],
        corners: cornersOf(loop.ways),
      });
      // Frame the plan on that loop: other raceways farther off (Ruapuna's
      // speedway ovals) would leave it in a corner.
      const lx = lap[0].map((p) => p[0]), ly = lap[0].map((p) => p[1]);
      if (alone) box.splice(0, 4, Math.max(box[0], Math.min(...lx) - MARGIN), Math.max(box[1], Math.min(...ly) - MARGIN),
        Math.min(box[2], Math.max(...lx) + MARGIN), Math.min(box[3], Math.max(...ly) + MARGIN));
      trackLines.length = 0;
      trackLines.push(...motor.filter((w) => !isPit(w.tags) && !loop.whole.has(w.id) && pts(w).some(inBox)).map((w) => line(w)));
    }
  }

  // Still none (Portimão, Istanbul): the venue's racing ways are the circuit.
  if (!circuits.length && trackLines.length) {
    const lap = chain(trackLines);
    circuits.push({
      name: null,
      osm: null,
      lengthKm: Math.round(lap.reduce((sum, l) => sum + lineLength(l), 0)) / 1000,
      lap,
      pit: [],
      start: [],
      corners: cornersOf(motor.filter((w) => !isPit(w.tags))),
    });
    trackLines.length = 0;
  }

  // Water: the sea from the coastline, then lakes, rivers and harbours.
  const coast = chainDirected(ways.filter((w) => w.tags?.natural === 'coastline').map((w) => pts(w)));
  const { sea, islands } = seaRings(coast, box);
  const lakes = ways.filter((w) => area(w) && isWater(w.tags ?? {})).map((w) => line(w, 1.5));
  const lakeIslands = [];
  for (const r of rel.values()) {
    if (r.tags?.type !== 'multipolygon' || !isWater(r.tags)) continue;
    const part = (role) => chain(r.members.filter((m) => m.type === 'way' && m.role === role).map((m) => way.get(m.ref)).filter(Boolean).map((w) => round(pts(w))));
    lakes.push(...part('outer').map((l) => round(simplify(l, 1.5))));
    lakeIslands.push(...part('inner').map((l) => round(simplify(l, 1.5))));
  }
  // A ring counts when its extent overlaps the box (a lake can surround it).
  const overlaps = (ring) => {
    const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
    return Math.min(...xs) <= box[2] && Math.max(...xs) >= box[0] && Math.min(...ys) <= box[3] && Math.max(...ys) >= box[1];
  };
  const water = [...sea.map((l) => round(simplify(l, 1.5))), ...lakes].filter((ring) => ring.length > 2 && overlaps(ring));
  const land = [...islands.map((l) => round(simplify(l, 1.5))), ...lakeIslands].filter((ring) => ring.length > 2 && overlaps(ring));

  const startNodes = [...node.values()].filter((n) => isStart(n.tags)).map((n) => round([P.xy(n.lat, n.lon)])[0]).filter(inBox);
  const starts = [...new Map([...circuits.flatMap((c) => c.start), ...startNodes].map((p) => [p.join(), p])).values()];

  return {
    slug,
    name: track.name,
    fetched: new Date().toISOString().slice(0, 10),
    source: 'OpenStreetMap',
    attribution: '© OpenStreetMap contributors',
    license: 'ODbL-1.0',
    origin: [lat, lng],
    box: box.map(Math.round),
    circuits,
    track: trackLines,
    pitLanes: motor.filter((w) => isPit(w.tags)).map((w) => line(w, 0.8)),
    start: starts,
    grandstands: ways.filter((w) => area(w) && isStand(w.tags) && pts(w).some(inBox))
      .map((w) => ({ name: nameOf(w.tags), ring: line(w, 0.6) })),
    runoff: rings(isRunoff, nearTrack),
    buildings: rings((t) => t.building && !isStand(t), nearTrack),
    parking: rings(isParking),
    water,
    land,
  };
}

/** JSON with one feature per line: point pairs stay inline, so a file reads (and diffs) as features, not numbers. */
function compact(v) {
  return JSON.stringify(v, null, 1)
    .replace(/\[\s*(-?\d+),\s*(-?\d+)\s*\]/g, '[$1,$2]')
    .replace(/\{\s*"name": ("[^"]*"),\s*"at": (\[-?\d+,-?\d+\])\s*\}/g, '{ "name": $1, "at": $2 }')
    .replace(/\[\s*((?:\[-?\d+,-?\d+\],?\s*)+)\]/g, (_, inner) => `[${inner.replace(/\s+/g, '')}]`) + '\n';
}

// ── CLI ─────────────────────────────────────────────────────────────────────

function f1Slugs(tracks) {
  const bySvg = {};
  for (const t of tracks) for (const s of [t.browserSvg, ...(t.calendarSvgs ?? []), ...(t.layouts ?? []).flatMap((l) => l.calendarSvgs ?? [])]) bySvg[s] = t.slug;
  const out = new Set();
  for (const { ev, month } of walkCalendar(readJson('data/calendar.json'))) {
    if (ev.series === 'f1' && month.year === defaultYear && bySvg[ev.track]) out.add(bySvg[ev.track]);
  }
  return [...out];
}

const { args, has } = parseArgs();
const tracks = readJson('data/tracks.json');
const slugs = has('--all') ? tracks.map((t) => t.slug) : has('--f1') ? f1Slugs(tracks) : args;
if (!slugs.length) { console.error('usage: npm run venues:fetch -- <slug…> | --f1 | --all'); process.exit(1); }

mkdirSync(resolve(ROOT, 'data/venues'), { recursive: true });
let failed = 0;
for (const slug of slugs) {
  const track = tracks.find((t) => t.slug === slug);
  if (!track) { console.error(`✗ ${slug}: not in tracks.json`); failed++; continue; }
  try {
    const v = await fetchVenue(track);
    if (!v.circuits.length) throw new Error('OSM has buildings here but no racing line to draw');
    writeFileSync(resolve(ROOT, `data/venues/${slug}.json`), compact(v));
    console.log(`✓ ${slug}: ${v.circuits.length} circuits (${v.circuits.map((c) => `${c.name ?? '?'} ${c.lengthKm} km`).join(', ') || 'none'}), ${v.grandstands.length} stands, ${v.runoff.length} run-off, ${v.buildings.length} buildings`);
  } catch (err) {
    console.error(`✗ ${slug}: ${err.message}`);
    failed++;
  }
}
process.exit(failed ? 1 : 0);
