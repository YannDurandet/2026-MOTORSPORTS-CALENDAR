// The track: a closed centreline sampled about every metre, with banking and a width.
// Plain maths with no three.js, so the physics can be tested in Node (drive/test.mjs).
//
// Axes: x/z is the ground, y is up. A heading `psi` of 0 faces +z and grows turning left.
// `s` is metres along the lap, `off` metres from the centreline (positive to the right).

const DEG = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const forwardOf = (psi) => [Math.sin(psi), Math.cos(psi)];
export const rightOf = (psi) => [-Math.cos(psi), Math.sin(psi)];
const mod = (a, b) => ((a % b) + b) % b;
const ramp = (x, from, to) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Any closed loop is a track once it is a list of evenly spaced points:
 * {x, z, psi, kappa, bank}. `bank` is in radians, positive when the right side is raised.
 * A street circuit drawn on a map only has to produce this list.
 */
export function makeTrack({ points, length, width, margin, kerbs = [] }) {
  const count = points.length;
  const ds = length / count;
  const half = width / 2;
  const edge = half + margin; // centreline to barrier

  function frame(s) {
    const u = mod(s, length) / ds;
    const i = Math.floor(u) % count;
    const a = points[i], b = points[(i + 1) % count], t = u - Math.floor(u);
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      psi: a.psi + wrapAngle(b.psi - a.psi) * t,
      kappa: a.kappa + (b.kappa - a.kappa) * t,
      bank: a.bank + (b.bank - a.bank) * t,
    };
  }

  // The road is a flat plane tilted across the track, its lower edge on the ground.
  const height = (f, off) => off * Math.tan(f.bank) + edge * Math.tan(Math.abs(f.bank));

  function point(s, off = 0) {
    const f = frame(s);
    const [rx, rz] = rightOf(f.psi);
    return { x: f.x + rx * off, y: height(f, off), z: f.z + rz * off, psi: f.psi };
  }

  // Where (x, z) is on the track. `hint` is the last sample index, to search only nearby.
  function locate(x, z, hint) {
    const from = hint === undefined ? 0 : hint - 40;
    const to = hint === undefined ? count - 1 : hint + 40;
    let best = 0, bestD = Infinity;
    for (let k = from; k <= to; k++) {
      const i = mod(k, count);
      const d = (x - points[i].x) ** 2 + (z - points[i].z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    const a = points[best];
    const [fx, fz] = forwardOf(a.psi);
    const s = mod(best * ds + (x - a.x) * fx + (z - a.z) * fz, length);
    const f = frame(s);
    const [rx, rz] = rightOf(f.psi);
    return { i: best, s, off: (x - f.x) * rx + (z - f.z) * rz, frame: f };
  }

  const onKerb = (s, off) =>
    Math.abs(off) > half - 0.2 &&
    kerbs.some((k) => Math.sign(off) === k.side && mod(s - k.from, length) < k.to - k.from);

  const indexAt = (s) => Math.floor(mod(s, length) / ds) % count;

  return { length, half, edge, kerbs, frame, height, point, locate, onKerb, indexAt };
}

/**
 * The first track: two straights and two banked 180° left-handers. Each turn eases in and
 * out over `ease` metres, so the steering and the banking arrive gradually.
 * The lap starts in the middle of the main straight.
 */
export function makeOval({
  radius = 110, straight = 380, ease = 70,
  turnBank = 24, straightBank = 4, width = 15, margin = 1.6,
} = {}) {
  const turn = Math.PI * radius + ease; // the arc plus both easing ramps, 180° in all
  const halfLap = straight + turn;
  const length = 2 * halfLap;
  const enter = straight / 2, exit = enter + turn; // the first turn, in metres round the lap

  const kappaAt = (s) => clamp(Math.min(s % halfLap - enter, exit - s % halfLap) / ease, 0, 1) / radius;
  const bankAt = (s) => {
    const u = s % halfLap;
    const w = ramp(u, enter - 30, enter + ease) * (1 - ramp(u, exit - ease, exit + 30));
    return (straightBank + (turnBank - straightBank) * w) * DEG;
  };

  const count = Math.round(length);
  const ds = length / count;
  const points = [];
  let x = 0, z = 0, psi = 0;
  for (let i = 0; i < count; i++) {
    const s = i * ds;
    points.push({ x, z, psi: wrapAngle(psi), kappa: kappaAt(s), bank: bankAt(s) });
    const turned = kappaAt(s + ds / 2) * ds;
    x += Math.sin(psi + turned / 2) * ds;
    z += Math.cos(psi + turned / 2) * ds;
    psi += turned;
  }
  // close the few centimetres of rounding error, then centre the oval on the origin
  points.forEach((p, i) => { p.x -= (x * i) / count; p.z -= (z * i) / count; });
  const mid = (key) => (Math.min(...points.map((p) => p[key])) + Math.max(...points.map((p) => p[key]))) / 2;
  const cx = mid('x'), cz = mid('z');
  points.forEach((p) => { p.x -= cx; p.z -= cz; });

  const kerbs = [0, halfLap].flatMap((o) => [
    { side: -1, from: o + enter + ease * 0.5, to: o + exit - ease * 0.5 }, // inside of the turn
    { side: 1, from: o + exit - ease * 0.8, to: o + exit + 50 }, // way out
  ]);

  return makeTrack({ points, length, width, margin, kerbs });
}
