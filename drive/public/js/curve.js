// A closed curve of points with two handles each, as a drawing program has them: fitted to a loop
// drawn by hand, bent by dragging, and laid out again as the line draw.js builds a track from.
// A point is {x, z, ax, az, bx, bz}: where it is, then the handle coming in and the one going
// out, both measured from it. `corner` is set once the two have been pulled apart. Nothing here
// changes what it is given: each edit is a new list, so undo is keeping the old one.
// No three.js (drive/test.mjs).

const hypot = Math.hypot;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const tenth = (v) => Math.round(v * 10) / 10 || 0;

// the four control points of the stretch from point `i` to the next
function stretch(points, i) {
  const p = points[i], q = points[(i + 1) % points.length];
  return [[p.x, p.z], [p.x + p.bx, p.z + p.bz], [q.x + q.ax, q.z + q.az], [q.x, q.z]];
}
function at(c, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]];
}
const chord = (a, b) => hypot(b[0] - a[0], b[1] - a[1]);
const roughly = (c) => (chord(c[0], c[3]) + chord(c[0], c[1]) + chord(c[1], c[2]) + chord(c[2], c[3])) / 2;

/** The curve as points [x, z] about `step` metres apart, round the loop once. */
export function lay(points, step = 4) {
  const line = [];
  for (let i = 0; i < points.length; i++) {
    const c = stretch(points, i), count = Math.max(4, Math.ceil(roughly(c) / step));
    for (let k = 0; k < count; k++) {
      const [x, z] = at(c, k / count);
      line.push([tenth(x), tenth(z)]);
    }
  }
  return line;
}

/* ---- from a drawing ---- */

// points `gap` apart round a closed line of [x, z]
function even(line, gap) {
  const along = [0];
  for (let i = 0; i < line.length; i++) along.push(along[i] + chord(line[i], line[(i + 1) % line.length]));
  const total = along[line.length], count = Math.max(12, Math.round(total / gap)), out = [];
  for (let k = 0, i = 0; k < count; k++) {
    const s = (k * total) / count;
    while (along[i + 1] < s) i++;
    const a = line[i], b = line[(i + 1) % line.length], t = (s - along[i]) / (along[i + 1] - along[i] || 1);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

const unit = (x, z) => {
  const d = hypot(x, z) || 1;
  return [x / d, z / d];
};

/**
 * One stretch from `run[0]` to the last of `run`, leaving along `from` and arriving against `to`
 * (both pointing into the stretch), with each sample at `u` along it: the two handles' lengths that
 * come nearest to the samples.
 */
function handles(run, u, from, to) {
  const p = run[0], q = run[run.length - 1];
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < run.length; i++) {
    const t = u[i], s = 1 - t, b1 = 3 * s * s * t, b2 = 3 * s * t * t;
    const a = [from[0] * b1, from[1] * b1], b = [to[0] * b2, to[1] * b2];
    const flat = at([p, p, q, q], t);
    const d = [run[i][0] - flat[0], run[i][1] - flat[1]];
    c00 += a[0] * a[0] + a[1] * a[1];
    c01 += a[0] * b[0] + a[1] * b[1];
    c11 += b[0] * b[0] + b[1] * b[1];
    x0 += a[0] * d[0] + a[1] * d[1];
    x1 += b[0] * d[0] + b[1] * d[1];
  }
  const det = c00 * c11 - c01 * c01, across = chord(p, q);
  let first = det ? (x0 * c11 - x1 * c01) / det : 0, second = det ? (c00 * x1 - c01 * x0) / det : 0;
  // no sensible answer: a third of the way each
  if (!(first > across * 0.01 && second > across * 0.01)) first = second = across / 3;
  return [p, [p[0] + from[0] * first, p[1] + from[1] * first], [q[0] + to[0] * second, q[1] + to[1] * second], q];
}

// the sample furthest from the curve, and how far
function worst(run, u, c) {
  let most = 0, where = Math.floor(run.length / 2);
  for (let i = 1; i < run.length - 1; i++) {
    const d = chord(at(c, u[i]), run[i]);
    if (d > most) [most, where] = [d, i];
  }
  return [most, where];
}

// each sample's place along the curve, moved to the nearest the curve comes to it (Newton)
function refine(run, u, c) {
  return u.map((t, i) => {
    const s = 1 - t, p = at(c, t);
    const d1 = [0, 1].map((k) => 3 * (s * s * (c[1][k] - c[0][k]) + 2 * s * t * (c[2][k] - c[1][k]) + t * t * (c[3][k] - c[2][k])));
    const d2 = [0, 1].map((k) => 6 * (s * (c[2][k] - 2 * c[1][k] + c[0][k]) + t * (c[3][k] - 2 * c[2][k] + c[1][k])));
    const off = [p[0] - run[i][0], p[1] - run[i][1]];
    const under = d1[0] * d1[0] + d1[1] * d1[1] + off[0] * d2[0] + off[1] * d2[1];
    return under ? clamp(t - (off[0] * d1[0] + off[1] * d1[1]) / under, 0, 1) : t;
  });
}

// samples: no two points are put nearer than this, or dragging one of the pair folds the road
const APART = 14;

/** Stretches that stay within `near` metres of `run` (Schneider's fitting: split where it is worst). */
function follow(run, from, to, near, out) {
  if (run.length < 4) {
    const [p, q] = [run[0], run[run.length - 1]], d = chord(p, q) / 3;
    out.push([p, [p[0] + from[0] * d, p[1] + from[1] * d], [q[0] + to[0] * d, q[1] + to[1] * d], q]);
    return;
  }
  const along = [0];
  for (let i = 1; i < run.length; i++) along.push(along[i - 1] + chord(run[i - 1], run[i]));
  let u = along.map((s) => s / along[along.length - 1]);
  let c = handles(run, u, from, to);
  let [off, where] = worst(run, u, c);
  for (let pass = 0; pass < 12 && off > near && off < near * 4; pass++) {
    u = refine(run, u, c);
    c = handles(run, u, from, to);
    [off, where] = worst(run, u, c);
  }
  if (off <= near || run.length <= 2 * APART) {
    out.push(c);
    return;
  }
  where = clamp(where, APART, run.length - 1 - APART);
  const [a, b] = [run[where - 2], run[where + 2]];
  const mid = unit(a[0] - b[0], a[1] - b[1]); // back the way it came
  follow(run.slice(0, where + 1), from, mid, near, out);
  follow(run.slice(where), [-mid[0], -mid[1]], to, near, out);
}

/**
 * The points for a loop drawn as `line` ([x, z] each), keeping within `near` metres of it: the
 * gentlest places get them first, so that bends are left to the handles.
 */
export function fit(line, near = 8) {
  const gap = Math.max(2, near / 2);
  let loop = even(line, gap);
  const n = loop.length, get = (i) => loop[((i % n) + n) % n];
  // the shake of the hand out of it
  const reach = Math.max(1, Math.round(near / gap));
  loop = loop.map((_, i) => {
    let x = 0, z = 0, all = 0;
    for (let k = -2 * reach; k <= 2 * reach; k++) {
      const w = Math.exp(-(k * k) / (2 * reach * reach)), p = get(i + k);
      x += p[0] * w;
      z += p[1] * w;
      all += w;
    }
    return [x / all, z / all];
  });
  const way = (i) => unit(get(i + 3)[0] - get(i - 3)[0], get(i + 3)[1] - get(i - 3)[1]);
  const bend = (i) => {
    let turn = 0;
    for (let k = -6; k < 6; k++) {
      const a = way(i + k), b = way(i + k + 1);
      turn += Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
    }
    return turn;
  };
  const gentlest = (about, spread) => {
    let best = about, least = Infinity;
    for (let i = about - spread; i <= about + spread; i++) {
      const b = bend(i) + Math.abs(i - about) * 1e-4;
      if (b < least) [best, least] = [i, b];
    }
    return best;
  };
  // three or more starting places, about 900 m apart at the most
  const parts = Math.max(3, Math.round((n * gap) / 900));
  const first = gentlest(0, Math.floor(n / 2));
  const cuts = Array.from({ length: parts }, (_, k) => (k ? gentlest(first + Math.round((k * n) / parts), Math.floor(n / parts / 4)) : first));
  const curves = [];
  cuts.forEach((from, k) => {
    const to = k + 1 < parts ? cuts[k + 1] : first + n;
    const run = Array.from({ length: to - from + 1 }, (_, i) => get(from + i));
    const out = way(from), back = way(to);
    follow(run, out, [-back[0], -back[1]], near, curves);
  });
  return curves.map((c, i) => {
    const before = curves[(i + curves.length - 1) % curves.length];
    return {
      x: tenth(c[0][0]), z: tenth(c[0][1]),
      ax: tenth(before[2][0] - c[0][0]), az: tenth(before[2][1] - c[0][1]),
      bx: tenth(c[1][0] - c[0][0]), bz: tenth(c[1][1] - c[0][1]),
    };
  });
}

/* ---- editing ---- */

/** Where the curve comes nearest (x, z): {i, t, d}, the stretch, how far along it and how far off. */
export function nearest(points, x, z) {
  let best = { i: 0, t: 0, d: Infinity };
  for (let i = 0; i < points.length; i++) {
    const c = stretch(points, i), count = Math.max(16, Math.ceil(roughly(c) / 8));
    for (let k = 0; k <= count; k++) {
      const p = at(c, k / count), d = hypot(p[0] - x, p[1] - z);
      if (d < best.d) best = { i, t: k / count, d, step: 1 / count };
    }
  }
  const c = stretch(points, best.i), { t: rough, step } = best;
  for (let k = -10; k <= 10; k++) {
    const t = clamp(rough + (k / 10) * step, 0, 1), p = at(c, t), d = hypot(p[0] - x, p[1] - z);
    if (d < best.d) Object.assign(best, { t, d });
  }
  return { i: best.i, t: best.t, d: best.d };
}

/** A new point `t` along stretch `i`, leaving the shape as it was. It is point `i + 1`. */
export function split(points, i, t) {
  const [p0, p1, p2, p3] = stretch(points, i);
  const mix = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const q0 = mix(p0, p1), q1 = mix(p1, p2), q2 = mix(p2, p3), r0 = mix(q0, q1), r1 = mix(q1, q2), s = mix(r0, r1);
  const j = (i + 1) % points.length;
  const out = points.map((p, k) => {
    if (k !== i && k !== j) return p;
    return { ...p, ...(k === i && { bx: q0[0] - p0[0], bz: q0[1] - p0[1] }), ...(k === j && { ax: q2[0] - p3[0], az: q2[1] - p3[1] }) };
  });
  out.splice(i + 1, 0, { x: s[0], z: s[1], ax: r0[0] - s[0], az: r0[1] - s[1], bx: r1[0] - s[0], bz: r1[1] - s[1] });
  return out;
}

/** Without point `i`, the handles either side reaching further to make up for it. */
export function remove(points, i) {
  const n = points.length, before = (i + n - 1) % n, after = (i + 1) % n;
  const one = roughly(stretch(points, before)), two = roughly(stretch(points, i));
  const share = clamp(one / (one + two || 1), 0.15, 0.85);
  return points.map((p, k) => {
    if (k === before) return { ...p, bx: p.bx / share, bz: p.bz / share };
    if (k === after) return { ...p, ax: p.ax / (1 - share), az: p.az / (1 - share) };
    return p;
  }).filter((_, k) => k !== i);
}

/** Point `i` moved to (x, z), its handles going with it. */
export const move = (points, i, x, z) => points.map((p, k) => (k === i ? { ...p, x, z } : p));

/**
 * The handle `side` ('a' in, 'b' out) of point `i` pulled to (x, z). The other one swings to stay
 * in line with it, unless this one is pulled away `alone`, which makes the point a corner for good.
 */
export function pull(points, i, side, x, z, alone = false) {
  const other = side === 'a' ? 'b' : 'a';
  return points.map((p, k) => {
    if (k !== i) return p;
    const hx = x - p.x, hz = z - p.z;
    const next = { ...p, [`${side}x`]: hx, [`${side}z`]: hz };
    if (alone || p.corner) return { ...next, corner: true };
    const [ux, uz] = unit(-hx, -hz), long = hypot(p[`${other}x`], p[`${other}z`]);
    if (hx || hz) Object.assign(next, { [`${other}x`]: ux * long, [`${other}z`]: uz * long });
    return next;
  });
}
