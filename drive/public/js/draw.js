// The track you draw yourself: a line on a plan, in metres (x east, z south), turned into a
// circuit of the same shape as the track files, or what is wrong with the line, in words. It is
// out in the country (grass, gravel, woods, a grandstand) or in a city (walls close by and
// buildings behind them), flat or over hills, and where it crosses itself once there is a bridge.
// The same line always gives the same track. No three.js (drive/test.mjs).
import { DEG, hypot, clamp, smooth, mod, round, blur, noise, profile, land, woods, nearby } from './circuit.js';
import { cornersOf, wrapAngle } from './track.js';

export const LIMITS = { short: 700, long: 40000 }; // m of lap (a kart track may be as short as 300)
const STEP = 2; // m between points of the road
const HALF = { country: 7, city: 6.5, kart: 4 }; // half the road's width
const VERGE = { country: 8, city: 1.2, kart: 2.5 }; // from the white line to the barrier
const TIGHT = { country: 18, city: 12, kart: 6 }; // the radius of the tightest bend
const SMOOTH = { country: 3, city: 3, kart: 1 }; // the shake taken out, in points 4 m apart: a kart track's hairpins are kept
const CELL = 8; // m between points of the ground
const RISE = 6.5; // m of one road over the other where they cross
const RAMP = 130; // m each side of a crossing to climb and come down
const SHALLOW = 35 * DEG; // the flattest crossing that makes a bridge

const lengthOf = (line) => line.reduce((sum, p, i) => sum + hypot(line[(i + 1) % line.length].x - p.x, line[(i + 1) % line.length].z - p.z), 0);

/** Points `step` apart (near enough, to close the loop) along a closed line. */
function resample(line, step) {
  const along = [0];
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    along.push(along[i] + hypot(b.x - a.x, b.z - a.z));
  }
  const total = along[line.length], count = Math.max(8, Math.round(total / step)), ds = total / count;
  const out = [];
  for (let k = 0, i = 0; k < count; k++) {
    const s = k * ds;
    while (along[i + 1] < s) i++;
    const a = line[i], b = line[(i + 1) % line.length], t = (s - along[i]) / (along[i + 1] - along[i] || 1);
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}

const smoothed = (line, sigma) => {
  const xs = blur(line.map((p) => p.x), sigma), zs = blur(line.map((p) => p.z), sigma);
  return xs.map((x, i) => ({ x, z: zs[i] }));
};

/**
 * A loop closed by running on past where it began would leave a kink there: the tail is cut off
 * where it comes nearest the start again, going the same way.
 */
export function cutTail(points) {
  if (points.length < 8) return points;
  // the way the line goes, over some 30 m at `i`
  const way = (i, on) => {
    let j = i;
    for (let far = 0; far < 30 && j + on >= 0 && j + on < points.length; j += on) far += hypot(points[j + on].x - points[j].x, points[j + on].z - points[j].z);
    const x = (points[j].x - points[i].x) * on, z = (points[j].z - points[i].z) * on, d = hypot(x, z) || 1;
    return [x / d, z / d];
  };
  const [ax, az] = way(0, 1), room = lengthOf(points) * 0.2;
  let cut = -1, near = 60;
  for (let i = points.length - 1, back = 0; i > 0 && back < room; i--) {
    back += hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    const d = hypot(points[i].x - points[0].x, points[i].z - points[0].z);
    const [bx, bz] = way(i, -1);
    if (d < near && ax * bx + az * bz > 0.5) [near, cut] = [d, i];
  }
  return cut > 0 ? points.slice(0, cut) : points;
}

/** The radius of the circle through three points. */
function radius(a, b, c) {
  const ab = hypot(b.x - a.x, b.z - a.z), bc = hypot(c.x - b.x, c.z - b.z), ca = hypot(a.x - c.x, a.z - c.z);
  const twice = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
  return twice < 1e-9 ? Infinity : (ab * bc * ca) / (2 * twice);
}

/** The shake taken out of a hand-drawn line, and the bends too tight to drive opened up. */
export function ease(raw, tight, sigma) {
  let line = smoothed(resample(raw, 4), sigma);
  for (let pass = 0; pass < 600; pass++) {
    line = resample(line, 4);
    const n = line.length;
    const bad = line.map((p, i) => radius(line[mod(i - 3, n)], p, line[(i + 3) % n]) < tight);
    if (!bad.includes(true)) break;
    const near = line.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].some((k) => bad[mod(i + k, n)]));
    line = line.map((p, i) => {
      if (!near[i]) return p;
      const a = line[mod(i - 1, n)], b = line[(i + 1) % n];
      return { x: p.x * 0.5 + (a.x + b.x) * 0.25, z: p.z * 0.5 + (a.z + b.z) * 0.25 };
    });
  }
  return line;
}

/** Where the line crosses itself: [i, j, angle] for each pair of its segments that meet. */
function crossings(line) {
  const n = line.length, out = [];
  const way = (i) => {
    const a = line[mod(i - 2, n)], b = line[(i + 3) % n];
    const d = hypot(b.x - a.x, b.z - a.z) || 1;
    return [(b.x - a.x) / d, (b.z - a.z) / d];
  };
  const side = (a, b, c) => Math.sign((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
  const around = nearby(line); // only segments anywhere near each other can meet
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % n];
    for (const j of around(a.x, a.z, 12).sort((p, q) => p - q)) {
      if (j < i + 2 || (i === 0 && j === n - 1)) continue;
      const c = line[j], d = line[(j + 1) % n];
      if (Math.abs(a.x - c.x) > 12 || Math.abs(a.z - c.z) > 12) continue;
      if (side(a, b, c) === side(a, b, d) || side(c, d, a) === side(c, d, b)) continue;
      const [ux, uz] = way(i), [vx, vz] = way(j);
      const found = { i, j, angle: Math.acos(clamp(Math.abs(ux * vx + uz * vz), 0, 1)) };
      // the same crossing, met again a segment along
      if (!out.some((o) => Math.min(Math.abs(o.i - i), n - Math.abs(o.i - i)) < 8)) out.push(found);
    }
  }
  return out;
}

/** A small seeded generator: the same line, the same buildings. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number for a line, to tell one drawing's records from another's. */
export function stamp(raw, { city = false, hills = false, kart = false } = {}) {
  let h = 2166136261;
  // `kart` only ever adds a letter: a drawing saved before there were kart tracks keeps its stamp
  const text = `${city}${hills}${kart ? 'k' : ''}${raw.map(([x, z]) => `${Math.round(x)},${Math.round(z)}`).join(';')}`;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * `raw` is the line as drawn, [[x, z], ...] in metres. Gives `{ data, length, corners, bridge }`,
 * `data` shaped like a track file, or `{ error }`. Without `scenery` it stops at the road: no
 * ground, woods or buildings (`data.ground` is null), which is most of the work and enough to look at.
 */
export function trace(raw, { city = false, hills = false, kart = false, scenery = true } = {}) {
  const kind = kart ? 'kart' : city ? 'city' : 'country';
  const half = HALF[kind], margin = VERGE[kind], w = half + margin;
  const short = kind === 'kart' ? 300 : LIMITS.short; // a kart track may be little more than a loop of garages

  const points = cutTail(raw.map(([x, z]) => ({ x, z })).filter((p, i, all) => !i || hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) > 0.5));
  if (points.length < 3 || lengthOf(points) < short) return { error: `Too short. Draw at least ${short} m.` };
  if (lengthOf(points) > LIMITS.long) return { error: `Too long. ${LIMITS.long / 1000} km is the most.` };
  let line = ease(points, TIGHT[kind], SMOOTH[kind]);
  if (lengthOf(line) < short * 0.8) return { error: 'Too thin or too small to drive. Give the loop more room.' };

  /* ---- where it crosses itself, and too close to itself ---- */

  const over = crossings(line);
  if (over.length > 1) return { error: 'Cross over once at most.' };
  const ds4 = lengthOf(line) / line.length;
  const apart = (a, b, n) => Math.min(mod(a - b, n), mod(b - a, n));
  if (over.length) {
    if (over[0].angle < SHALLOW) return { error: 'Cross more squarely: it needs room for a bridge.' };
    if (apart(over[0].i, over[0].j, line.length) * ds4 < 2 * RAMP + 40) return { error: 'The two halves of that crossing are too short for a bridge.' };
  }
  const gap = w + half + 2; // no barrier stands on another stretch of road
  const room = over.length ? (w + half + 8) / Math.sin(over[0].angle) + 10 : 0;
  const crossedAt = over.length ? [over[0].i, over[0].j].map((i) => line[i]) : [];
  const around = nearby(line);
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    for (const j of around(p.x, p.z, gap)) {
      if (j <= i || apart(i, j, line.length) * ds4 < gap * 2.4) continue;
      const q = line[j];
      if (hypot(p.x - q.x, p.z - q.z) >= gap) continue;
      if (crossedAt.some((c) => hypot(p.x - c.x, p.z - c.z) < room && hypot(q.x - c.x, q.z - c.z) < room)) continue;
      return { error: 'Two stretches run into each other. Give them more room.' };
    }
  }

  /* ---- the road, 2 m a point, from a start line near the end of the longest straight ---- */

  let pts = resample(line, STEP);
  let n = pts.length;
  const heading = (list, i) => Math.atan2(list[(i + 2) % list.length].x - list[mod(i - 2, list.length)].x, list[(i + 2) % list.length].z - list[mod(i - 2, list.length)].z);
  const bend = pts.map((_, i) => Math.abs(wrapAngle(heading(pts, i + 3) - heading(pts, mod(i - 3, n)))) / (6 * STEP));
  const ramps = over.length ? [over[0].i, over[0].j].map((i) => Math.round((i * ds4) / STEP)) : [];
  const clear = (i) => bend[i] < 1 / 300 && !ramps.some((at) => apart(i, at, n) * STEP < RAMP + 40);
  let from = 0, run = 0;
  for (let i = 0, k = 0; i < 2 * n; i++) {
    k = clear(i % n) ? k + 1 : 0;
    if (k > run && k <= n) [from, run] = [mod(i - k + 1, n), k];
  }
  let start;
  if (run * STEP >= 40) start = mod(from + Math.min(run - 10, Math.round(run * 0.7)), n);
  else { // no straight to speak of: the gentlest stretch there is
    const easy = blur(bend, 20);
    start = easy.indexOf(Math.min(...easy));
  }
  pts = [...pts.slice(start), ...pts.slice(0, start)];

  let length = 0;
  pts.forEach((p, i) => {
    p.s = length;
    const q = pts[(i + 1) % n];
    length += hypot(q.x - p.x, q.z - p.z);
  });
  const indexAt = (s) => Math.min(n - 1, Math.max(0, Math.round((mod(s, length) / length) * n) % n));
  pts.forEach((p, i) => {
    const a = pts[mod(i - 2, n)], b = pts[(i + 2) % n];
    const d = hypot(b.x - a.x, b.z - a.z);
    p.fx = (b.x - a.x) / d;
    p.fz = (b.z - a.z) / d;
    p.psi = Math.atan2(b.x - a.x, b.z - a.z);
  });
  pts.forEach((p, i) => { p.kappa = wrapAngle(pts[(i + 2) % n].psi - pts[mod(i - 2, n)].psi) / (4 * STEP); });

  /* ---- heights, banking, widths ---- */

  const seed = stamp(raw, { city, hills, kart });
  let heights = new Array(n).fill(0);
  if (hills) {
    const count = Math.max(4, Math.round(length / 230));
    const level = (s) => Math.min(mod(s, length), mod(-s, length)); // how far from the line
    const knots = Array.from({ length: count }, (_, i) => {
      const s = (i * length) / count;
      return { s, y: 16 * noise(i * 0.83, 0.5, (seed % 97) + 1) * smooth(60, 260, level(s)) };
    });
    heights = blur(profile(pts, knots, length), 10);
    const steepest = Math.max(...heights.map((y, i) => Math.abs(heights[(i + 2) % n] - y) / (2 * STEP)));
    if (steepest > 0.08) heights = heights.map((y) => (y * 0.08) / steepest);
  }
  let cross = null;
  if (over.length) {
    // the pass further from the start line goes over
    const [a, b] = ramps.map((i) => mod(i - start, n));
    const far = (i) => Math.min(i, n - i);
    const [up, below] = far(a) >= far(b) ? [a, b] : [b, a];
    const lift = Math.max(0, heights[below] + RISE - heights[up]);
    heights = heights.map((y, i) => y + lift * (1 - smooth(20, RAMP, apart(i, up, n) * STEP)));
    cross = { over: up, under: below };
  }
  const lean = kind === 'country' ? blur(pts.map((p) => clamp(p.kappa * 2.4, -3 * DEG, 3 * DEG)), 8) : new Array(n).fill(0); // a kart track is flat
  pts.forEach((p, i) => {
    p.y = heights[i];
    p.bank = lean[i];
    p.half = half;
    p.w = w;
  });
  // the points that are up on the bridge
  const reach = cross ? Math.round(Math.max(46, (w + 6) / Math.sin(over[0].angle)) / STEP) : 0;
  const deck = cross && [mod(cross.over - reach, n), mod(cross.over + reach, n)];
  const onDeck = (i) => Boolean(deck) && mod(i - deck[0], n) <= 2 * reach;

  /* ---- corners, run-offs, names ---- */

  const corners = cornersOf(pts, STEP);
  // whether the barrier can stand `extra` further out on `side` from point `i` without
  // reaching another stretch of the road
  const near = nearby(pts);
  const free = (i, side, out) => {
    const p = pts[i], x = p.x - p.fz * side * out, z = p.z + p.fx * side * out;
    return near(x, z, half + 6).every((j) => apart(i, j, n) * STEP < out * 2 + 30 || hypot(x - pts[j].x, z - pts[j].z) > half + 4);
  };
  const runoffs = [];
  corners.forEach((corner, k) => {
    const before = corners[mod(k - 1, corners.length)];
    const straight = mod(corner.from - before.to, length);
    if (corner.angle < 0.9 || straight < 130) return;
    const i0 = indexAt(corner.from - 16), i1 = indexAt(corner.to + 26);
    const extra = kind === 'country' ? 14 : 6; // small verges on a kart track
    for (let i = i0; i !== i1; i = (i + 1) % n) if (onDeck(i) || !free(i, corner.way, w + extra)) return;
    runoffs.push(city ? [i0, i1, corner.way, extra] : [i0, i1, corner.way, extra, 'gravel']);
  });
  const extraOn = (i, side) => {
    let extra = 0;
    for (const [a, b, s, more] of runoffs) {
      if (s !== side) continue;
      const into = mod(pts[i].s - pts[a].s + 24, length), span = mod(pts[b].s - pts[a].s, length) + 48;
      if (into < span) extra = Math.max(extra, more * smooth(0, 24, Math.min(into, span - into)));
    }
    return extra;
  };
  // asked a great many times over by the ground: worked out once for each point and side
  const extras = [-1, 1].map((side) => Float64Array.from({ length: n }, (_, i) => extraOn(i, side)));
  const runAt = (i, side) => (side ? extras[side > 0 ? 1 : 0][i] : 0);
  const places = [['Start straight', 0], ...corners.map((corner, k) => [`Turn ${k + 1}`, indexAt(corner.from - 8)])];
  if (run * STEP >= 40) places.push(['Start straight', mod(from - start, n)]); // the grid is on it too
  if (cross) places.push(['DORD Bridge', deck[0]], ['Under the Bridge', mod(cross.under - 30, n)]);
  places.sort((a, b) => a[1] - b[1]);

  /* ---- what stands round it ---- */

  const stretch = (from, to) => ({ from: round(mod(from, length), 1), to: round(mod(to, length), 1) });
  const landmarks = [], keep = []; // keep: circles [x, z, radius] for the trees and buildings to stay out of
  if (cross) landmarks.push({ kind: 'crossover', x: round(pts[cross.over].x, 1), z: round(pts[cross.over].z, 1), noPiers: reach * STEP - 12 });
  // a stand or the pits by the start line, on a side with room for them
  const fits = (kindOf, side, from, to, deep) => {
    for (let s = from; s <= to; s += 8) {
      const i = indexAt(s);
      for (let out = w + 4; out <= w + deep; out += 6) if (onDeck(i) || !free(i, side, out)) return false;
      if (Math.abs(pts[i].kappa) > 1 / 90 && Math.sign(pts[i].kappa) === -side && kindOf === 'pits') return false; // no lane round a tight inside
    }
    return true;
  };
  const taken = new Set();
  // a kart track's grandstand and pits stand close in, and low
  const scale = kind === 'kart' ? 0.4 : 1;
  for (const [kindOf, from, to, deep, more] of [['grandstand', -110, 130, 30 * scale, { gap: 6 * scale, tiers: Math.max(3, Math.round(12 * scale)) }], ['pits', -90, 150, 40 * scale, {}]]) {
    const side = [1, -1].find((s) => !taken.has(s) && fits(kindOf, s, from, to, deep));
    if (!side || (city && kindOf === 'pits')) continue;
    taken.add(side);
    landmarks.push({ kind: kindOf, side, ...more, ...stretch(from, to) });
    for (let s = from - 10; s <= to + 10; s += 10) {
      const p = pts[indexAt(s)], out = w + deep * 0.6;
      keep.push([p.x - p.fz * side * out, p.z + p.fx * side * out, deep * 0.7]);
    }
  }
  const straightish = (s) => [-12, 0, 12].every((d) => Math.abs(pts[indexAt(s + d)].kappa) < 1 / 200 && !onDeck(indexAt(s + d)));
  for (let s = length * 0.3; s < length * 0.8; s += 20) {
    if (!straightish(s)) continue;
    landmarks.push({ kind: 'arch', s: round(s, 1) });
    break;
  }

  // the pit lane, where the start straight has room for one beyond the barrier on a side: walled
  // off from the road except at the entry and exit gaps (world.js draws it from `pitlane` in the data)
  let pitlane = null;
  {
    const laneWidth = kind === 'kart' ? 8 : 10;
    const laneFits = (side, from, to) => {
      for (let s = from; s <= to; s += 4) {
        const i = indexAt(s);
        if (onDeck(i) || Math.abs(pts[i].kappa) > 1 / 120) return false; // the lane follows a gentle bend at most
        for (let out = w + 2; out <= w + runAt(i, side) + laneWidth + 3; out += 4) if (!free(i, side, out)) return false;
      }
      return true;
    };
    let a = 0, b = 0; // how far the start straight runs either way, bends this gentle included
    while (a > -length / 2 && Math.abs(pts[indexAt(a - STEP)].kappa) < 1 / 120 && !onDeck(indexAt(a - STEP))) a -= STEP;
    while (b < length / 2 && Math.abs(pts[indexAt(b + STEP)].kappa) < 1 / 120 && !onDeck(indexAt(b + STEP))) b += STEP;
    for (const side of [1, -1]) {
      const minSpan = kind === 'kart' ? 100 : 240; // a kart race's field is small; boxes may clamp
      const from0 = Math.max(a + 15, -80), to = Math.min(b - 15, from0 + 460);
      const from = to - from0 < minSpan ? Math.max(a + 15, to - minSpan) : from0; // reach back along the straight
      if (to - from < minSpan) continue; // room for the gaps and a queue of boxes
      if (!laneFits(side, from, to)) continue;
      const span = to - from;
      const entry = [from + 12, from + 12 + Math.min(80, span * 0.35)], exit = [to - 10 - Math.min(60, span * 0.25), to - 10];
      pitlane = {
        from: round(mod(from, length), 1), to: round(mod(to, length), 1), side, width: laneWidth,
        entry: entry.map((v) => round(mod(v, length), 1)), exit: exit.map((v) => round(mod(v, length), 1)),
      };
      // the trees and buildings keep out of the lane's corridor (a run-off moves it out with `run`)
      for (let s = from - 10; s <= to + 10; s += 10) {
        const i = indexAt(s), p = pts[i], out = w + runAt(i, side) + laneWidth * 0.55;
        keep.push([p.x - p.fz * side * out, p.z + p.fx * side * out, laneWidth * 0.75 + 10]); // plus a tree's reach
      }
      break;
    }
  }

  const cell = kind === 'kart' ? 4 : CELL; // the ground is looked at more closely on a small track
  const ground = scenery ? land(pts, { run: runAt, onDeck, cell, margin: kind === 'kart' ? 140 : city ? 240 : 330, hills: city || kind === 'kart' ? 0 : hills ? 1 : 0.6, every: 8 }) : null;
  const buildings = ground && kind === 'city' ? blocksAlong(pts, { ground, run: runAt, onDeck, length, indexAt, keep, seed, w }) : [];
  // trees half the size on a kart track: the road is 8 m wide
  const trees = ground && kind !== 'city' ? woods(pts, { ground, run: runAt, keep }).map(([x, y, z, r, h]) => kind === 'kart' ? [x, y, z, round(r * 0.45, 1), round(h * 0.45, 1)] : [x, y, z, r, h]) : [];

  const data = {
    id: 'yours',
    name: 'Your track',
    credit: 'Your own line: no map data',
    country: !city,
    ...(kind === 'kart' ? { kart: true } : {}), // a kart track looks like one (tyre walls, world.js); older drawings have no flag
    plain: city && ground ? round(ground.y.reduce((a, b) => Math.min(a, b)) - 0.1, 1) : undefined, // flat land all round a drawn city
    verge: kind === 'city' ? null : 'grass',
    margin,
    kerbRadius: kind === 'kart' ? 40 : kind === 'city' ? 70 : 100,
    water: -60,
    track: { points: pts.map((p) => [round(p.x, 2), round(p.y, 3), round(p.z, 2), round(p.w, 2), round(p.bank, 4)]) },
    places,
    runoffs,
    bridges: deck ? [deck] : [],
    under: [],
    tunnels: [],
    buildings,
    timber: [],
    trees,
    landmarks,
    ...(pitlane ? { pitlane } : {}),
    ground: ground && { x0: ground.x0, z0: ground.z0, step: cell, cols: ground.cols, rows: ground.rows, y: ground.y.map((v) => Math.round(v * 10)) },
    ...(cross ? { crossing: cross } : {}),
  };
  return { data, length, corners: corners.length, bridge: Boolean(cross) };
}

/** Blocks along both sides of the road, and a second rank behind them. */
function blocksAlong(pts, { ground, run, onDeck, length, indexAt, keep, seed, w }) {
  const rnd = random(seed);
  const near = nearby(pts);
  const blocks = [], placed = new Map(), CELLS = 60;
  const cell = (x, z) => `${Math.floor(x / CELLS)},${Math.floor(z / CELLS)}`;
  const crowded = (x, z, r) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const [bx, bz, br] of placed.get(cell(x + i * CELLS, z + j * CELLS)) ?? []) if (hypot(x - bx, z - bz) < r + br) return true;
    }
    return keep.some(([kx, kz, kr]) => hypot(x - kx, z - kz) < r + kr);
  };
  const open = (x, z) => near(x, z, 48).every((i) => hypot(x - pts[i].x, z - pts[i].z) > w + run(i, 1) + run(i, -1) + 1.5);
  // one block `front` m from the middle of the road, `wide` along it and `deep` back from it
  const block = (s, side, front, wide, deep, tall) => {
    const i = indexAt(s), p = pts[i];
    if (onDeck(i)) return false;
    const out = [-p.fz * side, p.fx * side];
    const corner = (a, d) => [p.x + p.fx * a + out[0] * d, p.z + p.fz * a + out[1] * d];
    const ring = [corner(-wide / 2, front), corner(wide / 2, front), corner(wide / 2, front + deep), corner(-wide / 2, front + deep)];
    const [cx, cz] = corner(0, front + deep / 2);
    const r = hypot(wide, deep) * 0.46;
    if (crowded(cx, cz, r)) return false;
    const probes = [...ring, corner(0, front), corner(-wide / 2, front + deep / 2), corner(wide / 2, front + deep / 2), [cx, cz]];
    if (!probes.every(([x, z]) => open(x, z))) return false;
    const base = Math.min(...ring.map(([x, z]) => ground.heightAt(x, z))) + 0.4;
    const key = cell(cx, cz);
    if (!placed.has(key)) placed.set(key, []);
    placed.get(key).push([cx, cz, r]);
    blocks.push([round(base, 1), round(tall, 1), ring.flatMap(([x, z]) => [round(x, 1), round(z, 1)])]);
    return true;
  };
  for (const [first, step, setback, height] of [[0, 3, 2.5, [8, 22]], [1, 14, 34, [12, 44]]]) {
    for (const side of [1, -1]) {
      for (let s = first * 17; s < length - 8;) {
        const wide = 14 + rnd() * 16, deep = 10 + rnd() * 10;
        const tall = height[0] + (height[1] - height[0]) * rnd() ** 2 + (rnd() > 0.95 ? 22 : 0);
        const i = indexAt(s + wide / 2);
        const front = pts[i].w + run(i, side) + setback + rnd() * (first ? 30 : 3);
        s += block(s + wide / 2, side, front, wide, deep, tall) ? wide + step + rnd() * 5 : 7;
      }
    }
  }
  return blocks;
}
