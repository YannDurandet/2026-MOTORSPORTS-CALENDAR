// The ideal racing line: the path round a track that turns as gently as the road allows, how
// fast it can be taken, and so where to brake. Plain maths (drive/test.mjs drives it).
import { clamp, wrapAngle, rightOf } from './track.js';
import { CARS, DEFAULT_CAR } from './cars.js';
import { gripOf } from './physics.js';

const G = 9.81;
const LANE = 3; // m off the line, the other two paths speeds are worked out for
const ROUND = 30; // m either side, what those paths are smoothed over

/**
 * The line as evenly spaced stations: where it runs (`off` from the centreline), the speed to be
 * doing there, whether that means braking, and the braking points. `grip` and `braking` are the
 * shares of the car's limit it asks for, so a keyboard can manage it (a car may ask for less,
 * cars.js `line`); `inset` is how far inside the white line the middle of the car stays.
 */
export function racingLine(track, { cls = DEFAULT_CAR, inset, grip, braking } = {}) {
  const car = CARS[cls] ?? CARS[DEFAULT_CAR];
  grip ??= car.line?.grip ?? 0.94;
  braking ??= car.line?.braking ?? 0.85;
  const { x, z, off, s, n } = shape(track, inset ?? car.radius - 0.2);
  const { speed, step, slope } = speeds(track, x, z, s, n, grip, braking, car);
  // The same road driven a few metres to either side of the line, as a car going by another must:
  // tighter or edge-bound paths are slower, and a driver off the line has to know it.
  // Where the line already runs by an edge, the road beside it stops there, and a path cut off like
  // that has corners in it that no car would drive: they are rounded off before speeds are read.
  const lanes = [-LANE, LANE].map((shift) => {
    let across = Float64Array.from(off, (at, i) => {
      const room = track.frame(s[i]).w - track.margin - 0.9;
      return clamp(at + shift, -room, room);
    });
    const span = Math.round((ROUND * n) / track.length);
    for (let pass = 0; pass < 2; pass++) {
      const from = across;
      across = new Float64Array(n);
      let sum = 0;
      for (let k = -span; k <= span; k++) sum += from[(k + n) % n];
      for (let i = 0; i < n; i++) {
        across[i] = sum / (2 * span + 1);
        sum += from[(i + span + 1) % n] - from[(i - span + n) % n];
      }
    }
    const px = new Float64Array(n), pz = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = track.point(s[i], across[i]);
      [px[i], pz[i]] = [p.x, p.z];
    }
    return speeds(track, px, pz, s, n, grip, braking, car).speed;
  });

  // braking is where lifting off would not be enough
  const brake = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = speed[i], next = speed[(i + 1) % n];
    const needed = (v * v - next * next) / (2 * step[i]);
    brake[i] = needed > car.engineBrake + car.drag * v * v + car.rolling + slope(i) + 3 ? 1 : 0;
  }
  const points = zones(brake, speed, step);

  const spacing = track.length / n;
  /** The line beside track distance `at`: {off, speed, brake}. */
  function near(at) {
    const u = (((at % track.length) + track.length) % track.length) / spacing;
    const i = Math.floor(u) % n, j = (i + 1) % n, t = u - Math.floor(u);
    return { off: off[i] + (off[j] - off[i]) * t, speed: speed[i] + (speed[j] - speed[i]) * t, brake: brake[i] };
  }
  /** The speed to be doing at `at`, `shift` metres to the right of the line. */
  function paced(at, shift) {
    const u = (((at % track.length) + track.length) % track.length) / spacing;
    const i = Math.floor(u) % n, j = (i + 1) % n, t = u - Math.floor(u);
    const mine = speed[i] + (speed[j] - speed[i]) * t;
    if (!shift) return mine;
    const lane = lanes[shift > 0 ? 1 : 0];
    const there = Math.min(mine, lane[i] + (lane[j] - lane[i]) * t);
    return mine + (there - mine) * Math.min(1, Math.abs(shift) / LANE);
  }

  return { n, s, x, z, off, speed, brake, points, near, paced, cls, wet: Boolean(track.wet), top: car.top };
}

// The same object every call, so painting the line ahead of the car makes no garbage.
const heat = { h: 0, lift: 0 };
/**
 * How hard the brakes must work at `s` for a car doing `v0` at `fromS` to be down to the line's
 * speed there, `d` metres on: `h` is 0 when the foot stays down and 1 at the car's full brakes,
 * beyond 1 when even they are not enough; `lift` is the share of `h` that lifting off covers.
 * The car's own numbers (cars.js), the road's slope and the rain all come in here; the line's
 * speed at `s` already has its grip, banking and hills worked in (speeds, above).
 */
export function brakeAt(ideal, track, P, fromS, v0, s, grip = 1, a = 0) {
  let d = s - fromS;
  if (d > track.length / 2) d -= track.length;
  else if (d < -track.length / 2) d += track.length;
  const v = ideal.near(s).speed * Math.sqrt(grip); // worn tyres take the bend slower
  const f = track.frame((((s % track.length) + track.length) % track.length));
  const slope = (G * f.grade) / Math.hypot(1, f.grade); // climbing slows, descending hurries
  const drag = P.drag * v0 * v0 + P.rolling + slope;
  const full = (P.brake + P.brakeAero * v0 * v0) * gripOf(track, P) * grip + drag; // full brakes, as in physics.js
  const lift = P.engineBrake + drag; // foot off
  // judge from the speed the car will have at `d`, not the speed now: on a short straight it is
  // still pulling when the line ahead already needs the brakes
  const vAt2 = d > 0 ? Math.max(v * v, v0 * v0 + 2 * a * d) : v0 * v0;
  const need = d > 0 ? (vAt2 - v * v) / (2 * Math.max(d, 2)) : -1; // m/s² to reach v in d
  heat.h = clamp(need / full, 0, 1.25);
  heat.lift = clamp(lift / full, 0, 0.85);
  return heat;
}

// The shape of the line depends on the road and how close to its edge it goes, not on the car:
// worked out once, as it takes a moment.
const shapes = new WeakMap();
function shape(track, inset) {
  if (!shapes.has(track)) shapes.set(track, new Map());
  const known = shapes.get(track), key = inset.toFixed(3);
  if (!known.has(key)) known.set(key, leastTurning(track, inset));
  return known.get(key);
}

// How fast each station of a path can be taken.
function speeds(track, x, z, s, n, grip, braking, car) {
  const step = new Float64Array(n); // metres from each station to the next
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    step[i] = Math.hypot(x[j] - x[i], z[j] - z[i]);
  }

  // the fastest each bend of the path can be taken, with the help of banking, dips and air
  const heading = (i) => Math.atan2(x[(i + 1) % n] - x[(i - 1 + n) % n], z[(i + 1) % n] - z[(i - 1 + n) % n]);
  const speed = new Float64Array(n), frames = [];
  const wet = gripOf(track, car); // in the rain the tyres, brakes and power are all worth less
  const care = track.wet ? 0.93 : 1; // and a slide takes longer to catch: leave more in hand
  // In the dry the banking holds the car flat out even with the oval's short lock. Wet, it doesn't.
  const reach = track.wet ? Math.min(1, 1.05 * track.lock) : 1;
  for (let i = 0; i < n; i++) {
    const f = frames[i] = track.frame(s[i]);
    let run = 0;
    for (let k = -3; k < 3; k++) run += step[(i + k + n) % n];
    const bend = wrapAngle(heading((i + 3) % n) - heading((i - 3 + n) % n)) / run; // positive turns left
    const cos = Math.cos(f.bank), lean = Math.sign(bend) * Math.sin(f.bank);
    const load = f.kappa * Math.sin(f.bank) + f.crest;
    const tyres = grip * car.mu * cos * wet * care;
    const still = reach * G * cos * (tyres + lean); // what can be held at walking pace
    const more = reach * (tyres * (load + car.downforce) + load * lean); // and what speed adds, times v²
    const short = Math.abs(bend) - more;
    speed[i] = short > 1e-6 ? Math.min(car.top, Math.sqrt(Math.max(1, still / short))) : car.top;
  }

  // you can only arrive as fast as the brakes, and leave as fast as the engine, allow
  const slope = (i) => (G * frames[i].grade) / Math.hypot(1, frames[i].grade);
  for (let k = 2 * n - 1; k >= 0; k--) {
    const i = k % n, v = speed[(i + 1) % n];
    const slowing = braking * care * (car.brake + car.brakeAero * v * v) * wet + car.drag * v * v + car.rolling + slope(i);
    speed[i] = Math.min(speed[i], Math.sqrt(v * v + 2 * Math.max(1, slowing) * step[i]));
  }
  for (let k = 0; k < 2 * n; k++) {
    const i = k % n, j = (i + 1) % n, v = speed[i];
    const pull = Math.min(car.maxDrive * wet, car.power / Math.max(v, 1)) - car.drag * v * v - car.rolling - slope(i);
    speed[j] = Math.min(speed[j], Math.sqrt(v * v + 2 * Math.max(0, pull) * step[i]));
  }

  return { speed, step, slope };
}

// Braking zones worth showing: little gaps are closed and dabs that barely slow the car dropped.
function zones(brake, speed, step) {
  const n = brake.length;
  const run = (i, value) => {
    let k = 0, metres = 0;
    while (k < n && brake[(i + k) % n] === value) metres += step[(i + k++) % n];
    return { k, metres };
  };
  const starts = (value) => [...Array(n).keys()].filter((i) => brake[i] === value && brake[(i - 1 + n) % n] !== value);
  for (const i of starts(0)) {
    const gap = run(i, 0);
    if (gap.metres < 12) for (let k = 0; k < gap.k; k++) brake[(i + k) % n] = 1;
  }
  const points = [];
  for (const i of starts(1)) {
    const zone = run(i, 1);
    const drop = speed[i] - speed[(i + zone.k) % n];
    // too little to brake for: a lift covers it
    if (drop < 10 || zone.metres < 6) for (let k = 0; k < zone.k; k++) brake[(i + k) % n] = 0;
    else points.push({ i, metres: zone.metres, from: speed[i], to: speed[(i + zone.k) % n] });
  }
  return points;
}

// Slide the points of the line across the road until it bends as little as it can (the least
// curvature squared along its own length), first with points far apart and then ever closer.
// Its own length matters: inside a bend the points bunch up, and counting their spacing as even
// would let the line cut in far too tight.
function leastTurning(track, inset) {
  const { length, margin } = track;
  let off = null, n = 0, x, z, s;
  for (const [spacing, rounds] of [[32, 600], [16, 500], [8, 400], [4, 300], [2, 200]]) {
    const m = Math.max(8, Math.round(length / spacing));
    const cx = new Float64Array(m), cz = new Float64Array(m), rx = new Float64Array(m), rz = new Float64Array(m);
    const lo = new Float64Array(m), hi = new Float64Array(m), next = new Float64Array(m), h = new Float64Array(m);
    s = new Float64Array(m);
    x = new Float64Array(m);
    z = new Float64Array(m);
    for (let j = 0; j < m; j++) {
      s[j] = (j * length) / m;
      const f = track.frame(s[j]);
      [cx[j], cz[j]] = [f.x, f.z];
      [rx[j], rz[j]] = rightOf(f.psi);
      const room = Math.max(0, f.w - margin - inset);
      lo[j] = -room;
      hi[j] = room;
      let start = 0;
      if (off) { // start from the last, coarser answer
        const u = (j * n) / m, i = Math.floor(u) % n, t = u - Math.floor(u);
        start = off[i] + (off[(i + 1) % n] - off[i]) * t;
      }
      next[j] = clamp(start, lo[j], hi[j]);
      x[j] = cx[j] + rx[j] * next[j];
      z[j] = cz[j] + rz[j] * next[j];
    }
    for (let round = 0; round < rounds; round++) {
      for (let j = 0; j < m; j++) h[j] = Math.max(0.2, Math.hypot(x[(j + 1) % m] - x[j], z[(j + 1) % m] - z[j]));
      for (let j = 0; j < m; j++) {
        // the point is part of three bends, its own and its neighbours': move it to the place
        // that makes their weighted squares smallest
        let pull = 0, weight = 0;
        for (let d = -1; d <= 1; d++) {
          const k = (j + d + m) % m, p = (k - 1 + m) % m, q = (k + 1) % m;
          const span = (h[p] + h[k]) / 2;
          const ap = 1 / (h[p] * span), aq = 1 / (h[k] * span), ak = -(ap + aq);
          const bx = ap * x[p] + ak * x[k] + aq * x[q], bz = ap * z[p] + ak * z[k] + aq * z[q];
          const a = d === 0 ? ak : d < 0 ? aq : ap; // how much this point moves that bend
          pull += span * a * (bx * rx[j] + bz * rz[j]);
          weight += span * a * a;
        }
        next[j] = clamp(next[j] - (1.5 * pull) / weight, lo[j], hi[j]);
        x[j] = cx[j] + rx[j] * next[j];
        z[j] = cz[j] + rz[j] * next[j];
      }
    }
    off = next;
    n = m;
  }
  return { x, z, off, s, n };
}
