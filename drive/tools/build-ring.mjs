// DORD Ring, a permanent circuit that exists nowhere: it is drawn here and written to
// drive/public/data/ring.json by `node drive/tools/build-ring.mjs`. The same run gives the same
// file every time.
//
// The road is a polygon with rounded corners, in metres (x east, z south). Heights and banking
// are given at a few places along it and eased between them, and the ground is built up to the
// road, with hills round the outside.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STEP = 2;    // m between points of the road
const CELL = 6;    // m between points of the ground
const VERGE = 8;   // m of grass from the white line to the barrier
const DEG = Math.PI / 180;

// [x, z, radius, name]: the corners, in the order they are driven. The two diagonals cross at
// (0, 0): the first pass goes over on a bridge, the second under it.
const CORNERS = [
  [780, 300, 34, 'kauri'],
  [780, 160, 55, 'climb'],
  [700, 40, 70, 'tuiA'],
  [775, -90, 70, 'tuiB'],
  [715, -210, 60, 'tuiC'],
  [715, -390, 95, 'rimu'],
  [380, -380, 90, 'drop'],
  [-340, 340, 70, 'plunge'],
  [-720, 340, 190, 'bowlA'],
  [-720, -300, 190, 'bowlB'],
  [-480, -300, 26, 'pohuA'],
  [-440, -340, 26, 'pohuB'],
  [-390, -340, 26, 'pohuC'],
  [-350, -300, 26, 'pohuD'],
  [-300, -300, 60, 'under'],
  [300, 300, 90, 'last'],
];
const LINE = [470, 300]; // the start line, on the pit straight

// A place along the lap: the point of the road nearest (x, z), going the way (dx, dz).
const at = (x, z, dx, dz) => ({ x, z, dx, dz });
const E = [1, 0], W = [-1, 0], N = [0, -1], SW = [-0.7, 0.7], SE = [0.7, 0.7], NW = [-0.7, -0.7];

// Height of the road, m.
const HEIGHTS = [
  [at(470, 300, ...E), 0], [at(760, 300, ...E), -1.5], [at(780, 180, ...N), 0.5], [at(718, 45, ...N), 4],
  [at(757, -90, ...N), 9], [at(718, -210, ...N), 13], [at(690, -385, ...W), 17], [at(500, -385, ...W), 18.5],
  [at(360, -360, ...SW), 17.6], [at(0, 0, ...SW), 10.5], [at(-150, 150, ...SW), 3.5], [at(-330, 335, ...SW), -7],
  [at(-520, 340, ...W), -2], [at(-720, 120, ...N), 8], [at(-720, -110, ...N), 11], [at(-540, -300, ...E), 9],
  [at(-300, -300, ...SE), 5.5], [at(0, 0, ...SE), 2], [at(170, 170, ...SE), 0.4],
];

// Banking in degrees, positive with the right side up (for a left-hander), over a corner from
// `before` metres ahead of it to `after` metres past it.
const BANKS = [['kauri', 'kauri', 2], ['rimu', 'rimu', 4], ['bowlA', 'bowlB', -11], ['last', 'last', 2]];

// Half the width of the road, from one corner to the next (the rest is 7 m).
const WIDTHS = [['last', 'kauri', 8], ['bowlA', 'bowlB', 8], ['pohuA', 'pohuD', 6.4]];

// Run-offs on the outside of a corner: how far back the barrier stands, and what lies there.
const RUNOFFS = [
  ['kauri', 24, 'gravel'], ['tuiA', 10, 'gravel'], ['tuiB', 10, 'gravel'], ['rimu', 15, 'gravel'], ['plunge', 16, 'gravel'],
  ['pohuA', 9], ['last', 8],
];

// What the road is called, from each of these places on.
const PLACES = [
  ['Pit Straight', at(470, 300, ...E)], ['Kauri', at(680, 300, ...E)], ['The Climb', at(780, 210, ...N)],
  ['Tui Esses', at(760, 100, ...N)], ['Rimu', at(715, -260, ...N)], ['The Drop', at(520, -385, ...W)],
  ['DORD Bridge', at(70, -70, ...SW)], ['The Plunge', at(-100, 100, ...SW)], ['The Wall', at(-420, 340, ...W)],
  ['The Bowl', at(-640, 300, ...NW)], ['Pohutukawa', at(-560, -300, ...E)], ['Under the Bridge', at(-200, -200, ...SE)],
  ['Last Corner', at(200, 200, ...SE)],
];

const hypot = Math.hypot;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mod = (a, b) => ((a % b) + b) % b;
const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places || 0;

/** The polygon with its corners rounded: dense points, and where along them each corner runs. */
function outline() {
  const dense = [], arcs = {};
  const n = CORNERS.length;
  const unit = (x, z) => [x / hypot(x, z), z / hypot(x, z)];
  const tangents = CORNERS.map(([x, z, r], i) => {
    const [px, pz] = CORNERS[(i + n - 1) % n], [qx, qz] = CORNERS[(i + 1) % n];
    const u = unit(x - px, z - pz), v = unit(qx - x, qz - z);
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); // negative to the left
    const back = r * Math.tan(Math.abs(turn) / 2);
    return { u, v, turn, back, a: [x - u[0] * back, z - u[1] * back], b: [x + v[0] * back, z + v[1] * back], r };
  });
  tangents.forEach(({ back }, i) => {
    const before = tangents[(i + n - 1) % n].back, [px, pz] = CORNERS[(i + n - 1) % n];
    const leg = hypot(CORNERS[i][0] - px, CORNERS[i][1] - pz);
    if (before + back > leg) throw new Error(`no room for the corners either side of ${CORNERS[i][3]}`);
  });
  let along = 0;
  const push = (x, z) => {
    const last = dense.at(-1);
    if (last) along += hypot(x - last[0], z - last[1]);
    dense.push([x, z, along]);
  };
  for (let i = 0; i < n; i++) {
    const t = tangents[i], from = tangents[(i + n - 1) % n].b;
    const straight = hypot(t.a[0] - from[0], t.a[1] - from[1]);
    for (let d = 0; d < straight; d += 0.5) push(from[0] + ((t.a[0] - from[0]) * d) / straight, from[1] + ((t.a[1] - from[1]) * d) / straight);
    // the arc, about a centre on the inside of the turn
    const side = Math.sign(t.turn), normal = [-t.u[1] * side, t.u[0] * side];
    const cx = t.a[0] + normal[0] * t.r, cz = t.a[1] + normal[1] * t.r;
    const start = Math.atan2(t.a[1] - cz, t.a[0] - cx), length = t.r * Math.abs(t.turn);
    const begin = along;
    for (let d = 0; d < length; d += 0.5) {
      const angle = start + (t.turn * d) / length;
      push(cx + t.r * Math.cos(angle), cz + t.r * Math.sin(angle));
    }
    arcs[CORNERS[i][3]] = { from: begin, to: along, way: t.turn < 0 ? 1 : -1 }; // way: 1 turns left
  }
  push(dense[0][0], dense[0][1]);
  return { dense, arcs, total: along };
}

/** Even points round the lap from the start line, eased where straight meets arc. */
function sample() {
  const { dense, arcs, total } = outline();
  let start = 0, best = Infinity;
  for (const [x, z, s] of dense) {
    const d = hypot(x - LINE[0], z - LINE[1]);
    if (d < best) [best, start] = [d, s];
  }
  const count = Math.round(total / STEP), ds = total / count;
  let k = 0;
  const raw = [];
  for (let i = 0; i < count; i++) {
    const s = mod(start + i * ds, total);
    if (i === 0 || s < ds) k = 0;
    while (dense[k + 1][2] < s) k++;
    const [ax, az, as] = dense[k], [bx, bz, bs] = dense[k + 1], t = (s - as) / (bs - as || 1);
    raw.push([ax + (bx - ax) * t, az + (bz - az) * t]);
  }
  const points = blur(raw.map((p) => p[0]), 3).map((x) => ({ x }));
  blur(raw.map((p) => p[1]), 3).forEach((z, i) => { points[i].z = z; });
  let length = 0;
  points.forEach((p, i) => {
    p.s = length;
    const q = points[(i + 1) % count];
    length += hypot(q.x - p.x, q.z - p.z);
  });
  for (const [name, arc] of Object.entries(arcs)) {
    arcs[name] = { from: mod(arc.from - start, total), to: mod(arc.to - start, total), way: arc.way };
  }
  return { points, arcs, length };
}

/** A gaussian blur round a closed list. */
function blur(values, sigma) {
  const n = values.length, reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b, 0);
  return values.map((_, i) => weights.reduce((total, w, k) => total + w * values[mod(i + k - reach, n)], 0) / sum);
}

/** The index of the point nearest a place, among those going its way. */
function find(points, { x, z, dx, dz }) {
  const n = points.length;
  let best = -1, away = Infinity;
  points.forEach((p, i) => {
    const q = points[(i + 3) % n], hx = q.x - p.x, hz = q.z - p.z;
    if ((hx * dx + hz * dz) / (hypot(hx, hz) * hypot(dx, dz)) < 0.6) return;
    const d = hypot(p.x - x, p.z - z);
    if (d < away) [best, away] = [i, d];
  });
  if (away > 60) throw new Error(`nothing of the road near ${x}, ${z}`);
  return best;
}

/** Heights at every point: a monotone cubic through the ones given, round the lap. */
function heights(points, length) {
  const knots = HEIGHTS.map(([place, y]) => ({ s: points[find(points, place)].s, y })).sort((a, b) => a.s - b.s);
  const n = knots.length;
  const knot = (i) => ({ s: knots[mod(i, n)].s + Math.floor(i / n) * length, y: knots[mod(i, n)].y });
  const slope = (i) => (knot(i + 1).y - knot(i).y) / (knot(i + 1).s - knot(i).s);
  const tangent = (i) => {
    const a = slope(i - 1), b = slope(i);
    if (a * b <= 0) return 0; // level at a top or a bottom
    const h0 = knot(i).s - knot(i - 1).s, h1 = knot(i + 1).s - knot(i).s;
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  };
  const y = points.map((p) => {
    let i = -1;
    while (knot(i + 1).s <= p.s) i++;
    const a = knot(i), b = knot(i + 1), h = b.s - a.s, t = (p.s - a.s) / h;
    const t2 = t * t, t3 = t2 * t;
    return a.y * (2 * t3 - 3 * t2 + 1) + tangent(i) * h * (t3 - 2 * t2 + t) + b.y * (-2 * t3 + 3 * t2) + tangent(i + 1) * h * (t3 - t2);
  });
  return blur(y, 8);
}

/** 0 to 1 over a stretch from corner `a` to corner `b`, easing in and out over `ease` metres. */
function weight(arcs, a, b, s, length, ease = 40) {
  const from = arcs[a].from - ease / 2, span = mod(arcs[b].to + ease / 2 - from, length);
  const u = mod(s - from, length);
  return u > span ? 0 : smooth(0, ease, Math.min(u, span - u));
}

/** Seeded noise on a grid, -1 to 1, smooth between the points. */
function noise(x, z, seed) {
  const value = (i, j) => {
    const v = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return (v - Math.floor(v)) * 2 - 1;
  };
  const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  const mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(value(i, j), value(i + 1, j), u), mix(value(i, j + 1), value(i + 1, j + 1), u), v);
}

export function ring() {
  const { points, arcs, length } = sample();
  const count = points.length;
  const y = heights(points, length);
  points.forEach((p, i) => {
    p.y = y[i];
    p.bank = BANKS.reduce((sum, [a, b, deg]) => sum + deg * DEG * weight(arcs, a, b, p.s, length, 70), 0);
    p.half = WIDTHS.reduce((half, [a, b, wide]) => half + (wide - 7) * weight(arcs, a, b, p.s, length, 60), 7);
    p.w = p.half + VERGE;
  });
  points.forEach((p, i) => {
    const a = points[mod(i - 2, count)], b = points[(i + 2) % count];
    const d = hypot(b.x - a.x, b.z - a.z);
    p.fx = (b.x - a.x) / d;
    p.fz = (b.z - a.z) / d;
  });
  const indexAt = (s) => {
    let lo = 0, hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid].s <= mod(s, length)) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  // the barrier on the outside of the corners that have somewhere to run off to
  const runoffs = RUNOFFS.map(([corner, extra, kind]) => {
    const { from, to, way } = arcs[corner]; // turning left, the outside is the right (+1)
    const reach = corner === 'kauri' ? [30, 34] : [12, 26];
    return [indexAt(from - reach[0]), indexAt(to + reach[1]), way, extra, ...(kind ? [kind] : [])];
  });
  const run = (i, side) => {
    let extra = 0;
    for (const [a, b, s, more] of runoffs) {
      if (s !== side) continue;
      const into = mod(points[i].s - points[a].s + 24, length), span = mod(points[b].s - points[a].s, length) + 48;
      if (into < span) extra = Math.max(extra, more * smooth(0, 24, Math.min(into, span - into)));
    }
    return extra;
  };

  // where the road crosses itself, and the bridge over it
  const cross = find(points, at(0, 0, ...SW)), below = find(points, at(0, 0, ...SE));
  const deck = [indexAt(points[cross].s - 46), indexAt(points[cross].s + 46)];
  const onDeck = (i) => mod(i - deck[0], count) <= mod(deck[1] - deck[0], count);

  // the road's surface at (x, z), seen from point i: how far across, and how high
  const surface = (i, x, z) => {
    const p = points[i];
    const off = (x - p.x) * -p.fz + (z - p.z) * p.fx; // positive to the right
    const across = clamp(off, -p.w, p.w);
    return { off, y: p.y + across * Math.tan(p.bank) + p.w * Math.tan(Math.abs(p.bank)) };
  };

  /* ---- the ground ---- */

  const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
  const margin = 430;
  const x0 = Math.floor((Math.min(...xs) - margin) / CELL) * CELL, z0 = Math.floor((Math.min(...zs) - margin) / CELL) * CELL;
  const cols = Math.ceil((Math.max(...xs) + margin - x0) / CELL) + 1, rows = Math.ceil((Math.max(...zs) + margin - z0) / CELL) + 1;
  const BIN = 48, bins = new Map();
  points.forEach((p, i) => {
    const key = `${Math.floor(p.x / BIN)},${Math.floor(p.z / BIN)}`;
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(i);
  });
  const around = (x, z, reach) => {
    const found = [];
    for (let i = Math.floor((x - reach) / BIN); i <= Math.floor((x + reach) / BIN); i++) {
      for (let j = Math.floor((z - reach) / BIN); j <= Math.floor((z + reach) / BIN); j++) found.push(...(bins.get(`${i},${j}`) ?? []));
    }
    return found;
  };
  const sparse = points.map((_, i) => i).filter((i) => i % 5 === 0 && !onDeck(i)).map((i) => points[i]);
  const ground = [], open = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * CELL, z = z0 + r * CELL;
      // how far the road is, and the lie of the land it sets: smooth over the whole map
      let near = Infinity, sum = 0, weights = 0;
      for (const p of sparse) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
        near = Math.min(near, d2);
        const k = 1 / (d2 * d2 + 1);
        sum += p.y * k;
        weights += k;
      }
      near = Math.sqrt(near);
      let height = sum / weights - 0.5;
      // beside the road it follows the surface; under it, it stays below the lowest road there
      let under = Infinity, beside = 0, share = 0;
      if (near < 100) {
        for (const i of around(x, z, 96)) {
          const p = points[i];
          if (onDeck(i)) continue; // the ground passes under a bridge
          const d = hypot(x - p.x, z - p.z);
          const { off, y: top } = surface(i, x, z);
          const room = p.w + run(i, Math.sign(off)) + 7;
          if (d <= room + 1 && Math.abs((x - p.x) * p.fx + (z - p.z) * p.fz) <= CELL) under = Math.min(under, top - 0.45);
          const k = 1 / (d ** 4 + 1);
          beside += top * k;
          share += k;
        }
      }
      if (share) height += (beside / share - 0.5 - height) * (1 - smooth(40, 90, near));
      // the hills, further out: rolling, and rising towards the edge of the world
      const hills = 7 + 13 * noise(x / 240, z / 240, 1) + 5 * noise(x / 90, z / 90, 2) + 46 * smooth(140, 420, near);
      height += (hills - height) * smooth(34, 170, near);
      ground.push(under < Infinity ? under : height);
      open.push(under === Infinity && near > 40);
    }
  }
  // round off the creases out in the open, where the land turns from one stretch to another
  let was = [...ground];
  for (let pass = 0; pass < 24; pass++) {
    const now = [...was];
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const k = r * cols + c;
        if (open[k]) now[k] = (4 * was[k] + was[k - 1] + was[k + 1] + was[k - cols] + was[k + cols]) / 8;
      }
    }
    was = now;
  }
  ground.splice(0, ground.length, ...was);

  /* ---- what stands round it ---- */

  const line = 0;
  const stretch = (from, to) => ({ from: round(mod(from, length), 1), to: round(mod(to, length), 1) });
  const { kauri, bowlA, bowlB, pohuA, pohuD, tuiA } = arcs;
  const landmarks = [
    { kind: 'crossover', x: 0, z: 0, noPiers: 34 },
    { kind: 'pits', side: -1, ...stretch(line - 110, line + 170) },
    { kind: 'grandstand', side: 1, gap: 6, tiers: 14, ...stretch(line - 130, line + 190) },
    { kind: 'grandstand', side: 1, gap: 6, tiers: 10, ...stretch(kauri.from - 70, kauri.to) },
    { kind: 'grandstand', side: -1, gap: 5, tiers: 12, ...stretch(bowlA.to - 40, bowlB.from + 60) },
    { kind: 'grandstand', side: 1, gap: 5, tiers: 8, ...stretch(pohuA.from - 60, pohuD.to + 10) },
    { kind: 'arch', s: round(tuiA.from - 50, 1) },
  ];
  // keep the trees off the stands and the paddock
  const keep = [];
  for (const spot of landmarks) {
    if (spot.from === undefined) continue;
    const span = mod(spot.to - spot.from, length);
    for (let d = -20; d <= span + 20; d += 10) {
      const i = indexAt(spot.from + d), p = points[i];
      const far = p.w + (spot.kind === 'pits' ? 60 : 26);
      keep.push([p.x - p.fz * spot.side * far, p.z + p.fx * spot.side * far, spot.kind === 'pits' ? 55 : 30]);
    }
  }
  const heightAt = (x, z) => {
    const c = clamp((x - x0) / CELL, 0, cols - 1.001), r = clamp((z - z0) / CELL, 0, rows - 1.001);
    const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j;
    const g = (a, b) => ground[b * cols + a];
    return u + v <= 1 ? g(i, j) + (g(i + 1, j) - g(i, j)) * u + (g(i, j + 1) - g(i, j)) * v
      : g(i + 1, j + 1) + (g(i, j + 1) - g(i + 1, j + 1)) * (1 - u) + (g(i + 1, j) - g(i + 1, j + 1)) * (1 - v);
  };
  const trees = [];
  const GRID = 13;
  for (let gz = z0 + 60; gz < z0 + (rows - 1) * CELL - 60; gz += GRID) {
    for (let gx = x0 + 60; gx < x0 + (cols - 1) * CELL - 60; gx += GRID) {
      const x = gx + noise(gx / 7, gz / 7, 3) * GRID * 0.4, z = gz + noise(gx / 7, gz / 7, 4) * GRID * 0.4;
      const wood = noise(x / 170, z / 170, 5) + 0.5 * noise(x / 55, z / 55, 6);
      if (wood < 0.22 || keep.some(([kx, kz, r]) => hypot(x - kx, z - kz) < r)) continue;
      // nearest road at all, bridge and everything: none within reach of the barriers
      let clear = true, far = Infinity;
      for (const i of around(x, z, 96)) {
        const p = points[i], d = hypot(x - p.x, z - p.z);
        far = Math.min(far, d);
        if (d < p.w + run(i, Math.sign(surface(i, x, z).off)) + 11) clear = false;
      }
      if (!clear || far > 330) continue;
      const size = 0.5 + 0.5 * noise(x / 23, z / 23, 7);
      trees.push([round(x, 1), round(heightAt(x, z) - 0.2, 1), round(z, 1), round(7 + 7 * size, 1), round(2.6 + 2.2 * size, 1)]);
    }
  }

  return {
    id: 'ring',
    name: 'DORD Ring',
    credit: 'DORD Ring is a made-up circuit: no map data',
    country: true,
    verge: 'grass',
    margin: VERGE,
    kerbRadius: 110, // the sweepers have kerbs too
    water: -60,
    track: { points: points.map((p) => [round(p.x, 2), round(p.y, 3), round(p.z, 2), round(p.w, 2), round(p.bank, 4)]) },
    places: PLACES.map(([name, place]) => [name, find(points, place)]).sort((a, b) => a[1] - b[1]),
    runoffs,
    bridges: [deck],
    under: [],
    tunnels: [],
    buildings: [],
    timber: [],
    trees,
    landmarks,
    ground: { x0, z0, step: CELL, cols, rows, y: ground.map((v) => Math.round(v * 10)) },
    crossing: { over: cross, under: below },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = ring();
  writeFileSync(new URL('../public/data/ring.json', import.meta.url), `${JSON.stringify(data)}\n`);
  const { track: { points }, ground, trees, crossing } = data;
  const length = points.reduce((sum, p, i) => sum + hypot(points[(i + 1) % points.length][0] - p[0], points[(i + 1) % points.length][2] - p[2]), 0);
  const up = points.map((p) => p[1]);
  console.log(`wrote ring.json: ${Math.round(length)} m, ${Math.min(...up).toFixed(1)} to ${Math.max(...up).toFixed(1)} m high, `
    + `bridge ${(points[crossing.over][1] - points[crossing.under][1]).toFixed(1)} m over the road below, ground ${ground.cols} x ${ground.rows}, ${trees.length} trees`);
}
