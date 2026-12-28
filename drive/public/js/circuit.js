// What it takes to turn a line on a plan into a circuit: heights round the lap, the ground under
// and around the road, and woods. DORD Ring (tools/build-ring.mjs) and the tracks you draw
// yourself (draw.js) are both built with it. No three.js (drive/test.mjs).
//
// A `point` here is {x, z, s, y, bank, w, half, fx, fz}: a place on the centreline in metres, how
// far round the lap, how high, how banked (radians), how far out the barrier and the white line
// are, and the way the road heads there.

export const DEG = Math.PI / 180;
export const hypot = Math.hypot;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mod = (a, b) => ((a % b) + b) % b;
export const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places || 0;

/** A gaussian blur round a closed list. */
export function blur(values, sigma) {
  const n = values.length, reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b, 0);
  return values.map((_, i) => weights.reduce((total, w, k) => total + w * values[mod(i + k - reach, n)], 0) / sum);
}

/** Seeded noise on a grid, -1 to 1, smooth between the points. */
export function noise(x, z, seed) {
  const value = (i, j) => {
    const v = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return (v - Math.floor(v)) * 2 - 1;
  };
  const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  const mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(value(i, j), value(i + 1, j), u), mix(value(i, j + 1), value(i + 1, j + 1), u), v);
}

/** A monotone cubic through `knots` ({s, y}, in order of s), taken round the lap: the height at
 *  every point. */
export function profile(points, knots, length) {
  const n = knots.length;
  const knot = (i) => ({ s: knots[mod(i, n)].s + Math.floor(i / n) * length, y: knots[mod(i, n)].y });
  const slope = (i) => (knot(i + 1).y - knot(i).y) / (knot(i + 1).s - knot(i).s);
  const tangent = (i) => {
    const a = slope(i - 1), b = slope(i);
    if (a * b <= 0) return 0; // level at a top or a bottom
    const h0 = knot(i).s - knot(i - 1).s, h1 = knot(i + 1).s - knot(i).s;
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  };
  return points.map((p) => {
    let i = -1;
    while (knot(i + 1).s <= p.s) i++;
    const a = knot(i), b = knot(i + 1), h = b.s - a.s, t = (p.s - a.s) / h;
    const t2 = t * t, t3 = t2 * t;
    return a.y * (2 * t3 - 3 * t2 + 1) + tangent(i) * h * (t3 - 2 * t2 + t) + b.y * (-2 * t3 + 3 * t2) + tangent(i + 1) * h * (t3 - t2);
  });
}

/** The road's surface at (x, z), seen from point `p`: how far across, and how high. */
export function surface(p, x, z) {
  const off = (x - p.x) * -p.fz + (z - p.z) * p.fx; // positive to the right
  const across = clamp(off, -p.w, p.w);
  return { off, y: p.y + across * Math.tan(p.bank) + p.w * Math.tan(Math.abs(p.bank)) };
}

const BIN = 48;
/** `around(x, z, reach)`: the points anywhere near a place, quickly. */
export function nearby(points) {
  const bins = new Map();
  points.forEach((p, i) => {
    const key = `${Math.floor(p.x / BIN)},${Math.floor(p.z / BIN)}`;
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(i);
  });
  return (x, z, reach) => {
    const found = [];
    for (let i = Math.floor((x - reach) / BIN); i <= Math.floor((x + reach) / BIN); i++) {
      for (let j = Math.floor((z - reach) / BIN); j <= Math.floor((z + reach) / BIN); j++) found.push(...(bins.get(`${i},${j}`) ?? []));
    }
    return found;
  };
}

// Past this many cell-and-point pairs (a lap of more than 9 km or so) the lie of the land is worked
// out from runs of road rather than point by point, and away from the road only every few cells
// and filled in between, or the longest tracks would take minutes.
const EXACT = 120e6, RUN = 16;

/**
 * `lie(x, z)`: how far the nearest of `points` is, and the height the land takes from all of them,
 * the nearer ones counting far more. A run of `run` points well away counts as one at its middle.
 */
function lieOf(points, run) {
  const runs = [];
  for (let i = 0; i < points.length; i += run) {
    const part = run === Infinity ? points : points.slice(i, i + run);
    const mean = (key) => part.reduce((sum, p) => sum + p[key], 0) / part.length;
    const x = mean('x'), z = mean('z');
    runs.push({ part, x, z, y: mean('y'), far: run === Infinity ? Infinity : 4 * part.reduce((most, p) => Math.max(most, hypot(p.x - x, p.z - z)), 1) });
    if (run === Infinity) break;
  }
  return (x, z) => {
    let near = Infinity, sum = 0, weights = 0;
    for (const { part, x: cx, z: cz, y, far } of runs) {
      const mid = (x - cx) ** 2 + (z - cz) ** 2;
      // all of it too far to be the nearest, and far enough to take as one
      if (mid > far * far && (Math.sqrt(mid) - far / 4) ** 2 > near) {
        const k = part.length / (mid * mid + 1);
        sum += y * k;
        weights += k;
        continue;
      }
      for (const p of part) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
        near = Math.min(near, d2);
        const k = 1 / (d2 * d2 + 1);
        sum += p.y * k;
        weights += k;
      }
    }
    return [Math.sqrt(near), sum / weights];
  };
}

/** `lie` asked only every `step` metres and filled in between, except near the road. */
function coarsely(lie, x0, z0, step) {
  const known = new Map();
  const corner = (i, j) => {
    const key = i * 100003 + j;
    let value = known.get(key);
    if (!value) known.set(key, value = lie(x0 + i * step, z0 + j * step));
    return value;
  };
  return (x, z) => {
    const u = (x - x0) / step, v = (z - z0) / step, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    const near = (a[0] * (1 - s) + b[0] * s) * (1 - t) + (c[0] * (1 - s) + d[0] * s) * t;
    if (near < 130) return lie(x, z); // beside the road it has to be right
    return [near, (a[1] * (1 - s) + b[1] * s) * (1 - t) + (c[1] * (1 - s) + d[1] * s) * t];
  };
}

/**
 * The ground: a grid of heights that follows the road beside it, stays under it, and rolls into
 * hills further out. `run(i, side)` is how far a run-off takes the barrier back at point `i`,
 * `onDeck(i)` whether the road there is on a bridge (the ground passes under it), `cell` the
 * grid's spacing, `margin` how far the grid reaches past the road, `hills` how tall the far
 * ones stand (0 for a plain) and `every` how many points apart the ones are that set the lie of
 * the land.
 */
export function land(points, { run, onDeck = () => false, cell = 6, margin = 430, hills: tall = 1, every = 5 }) {
  const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
  const x0 = Math.floor((Math.min(...xs) - margin) / cell) * cell, z0 = Math.floor((Math.min(...zs) - margin) / cell) * cell;
  const cols = Math.ceil((Math.max(...xs) + margin - x0) / cell) + 1, rows = Math.ceil((Math.max(...zs) + margin - z0) / cell) + 1;
  const around = nearby(points);
  const sparse = points.map((_, i) => i).filter((i) => i % every === 0 && !onDeck(i)).map((i) => points[i]);
  const big = cols * rows * sparse.length > EXACT;
  const lie = big ? coarsely(lieOf(sparse, RUN), x0, z0, cell * 4) : lieOf(sparse, Infinity);
  const ground = [], open = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * cell, z = z0 + r * cell;
      // how far the road is, and the lie of the land it sets: smooth over the whole map
      const [near, level] = lie(x, z);
      let height = level - 0.5;
      // beside the road it follows the surface; under it, it stays below the lowest road there
      let under = Infinity, beside = 0, share = 0;
      if (near < 100) {
        for (const i of around(x, z, 96)) {
          const p = points[i];
          if (onDeck(i)) continue; // the ground passes under a bridge
          const d = hypot(x - p.x, z - p.z);
          const { off, y: top } = surface(p, x, z);
          const room = p.w + run(i, Math.sign(off)) + 7;
          if (d <= room + 1 && Math.abs((x - p.x) * p.fx + (z - p.z) * p.fz) <= cell) under = Math.min(under, top - 0.45);
          const k = 1 / (d ** 4 + 1);
          beside += top * k;
          share += k;
        }
      }
      if (share) height += (beside / share - 0.5 - height) * (1 - smooth(40, 90, near));
      // the hills, further out: rolling, and rising towards the edge of the world
      if (tall) {
        const rise = tall * (7 + 13 * noise(x / 240, z / 240, 1) + 5 * noise(x / 90, z / 90, 2) + 46 * smooth(140, 420, near));
        height += (rise - height) * smooth(34, 170, near);
      }
      ground.push(under < Infinity ? under : height);
      open.push(under === Infinity && near > 40);
    }
  }
  // round off the creases out in the open, where the land turns from one stretch to another
  let was = Float64Array.from(ground), now = Float64Array.from(ground);
  for (let pass = 0; pass < 24; pass++) {
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const k = r * cols + c;
        if (open[k]) now[k] = (4 * was[k] + was[k - 1] + was[k + 1] + was[k - cols] + was[k + cols]) / 8;
      }
    }
    [was, now] = [now, was];
  }
  const grid = Array.from(was);
  /** The ground's height anywhere on the grid. */
  const heightAt = (x, z) => {
    const c = clamp((x - x0) / cell, 0, cols - 1.001), r = clamp((z - z0) / cell, 0, rows - 1.001);
    const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j;
    const g = (a, b) => grid[b * cols + a];
    return u + v <= 1 ? g(i, j) + (g(i + 1, j) - g(i, j)) * u + (g(i, j + 1) - g(i, j)) * v
      : g(i + 1, j + 1) + (g(i, j + 1) - g(i + 1, j + 1)) * (1 - u) + (g(i + 1, j) - g(i + 1, j + 1)) * (1 - v);
  };
  return { x0, z0, step: cell, cols, rows, y: grid, heightAt };
}

/**
 * Trees ([x, foot, z, height, radius]) in clumps over the land, clear of the road, its run-offs
 * and the `keep` circles ([x, z, radius]).
 */
export function woods(points, { ground: { x0, z0, step, cols, rows, heightAt }, run, keep = [] }) {
  const around = nearby(points);
  const trees = [];
  const GRID = 13;
  for (let gz = z0 + 60; gz < z0 + (rows - 1) * step - 60; gz += GRID) {
    for (let gx = x0 + 60; gx < x0 + (cols - 1) * step - 60; gx += GRID) {
      const x = gx + noise(gx / 7, gz / 7, 3) * GRID * 0.4, z = gz + noise(gx / 7, gz / 7, 4) * GRID * 0.4;
      const wood = noise(x / 170, z / 170, 5) + 0.5 * noise(x / 55, z / 55, 6);
      if (wood < 0.22 || keep.some(([kx, kz, r]) => hypot(x - kx, z - kz) < r)) continue;
      // nearest road at all, bridge and everything: none within reach of the barriers
      let clear = true, far = Infinity;
      for (const i of around(x, z, 96)) {
        const p = points[i], d = hypot(x - p.x, z - p.z);
        far = Math.min(far, d);
        if (d < p.w + run(i, Math.sign(surface(p, x, z).off)) + 11) clear = false;
      }
      if (!clear || far > 330) continue;
      const size = 0.5 + 0.5 * noise(x / 23, z / 23, 7);
      trees.push([round(x, 1), round(heightAt(x, z) - 0.2, 1), round(z, 1), round(7 + 7 * size, 1), round(2.6 + 2.2 * size, 1)]);
    }
  }
  return trees;
}
