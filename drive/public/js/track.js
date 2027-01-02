// The track: a closed centreline sampled every metre or two, with banking, height and a width.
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

// A kerb straddles the white line: up a ramp with saw teeth on it, so it shakes the car.
export const KERB = { inner: 0.35, width: 1.5, height: 0.07, tooth: 0.025, pitch: 1.4, crown: 0.7 };

/** Height of a kerb above the road, `u` of the way across it (0 road side, 1 barrier side). */
export function kerbProfile(u, s) {
  if (u <= 0 || u >= 1) return 0;
  const across = u < KERB.crown ? u / KERB.crown : 1 - ((u - KERB.crown) / (1 - KERB.crown)) * 0.35;
  const t = mod(s, KERB.pitch) / KERB.pitch;
  const tooth = t < 0.7 ? t / 0.7 : (1 - t) / 0.3;
  return across * (KERB.height + KERB.tooth * tooth);
}

export const RUNOFF_EASE = 24; // m, how gradually a run-off opens and closes

// An apron is a flat strip inside a banked track. The banking stops LIP metres outside the white
// line, and bends into the flat over BEND either side of there.
const LIP = 1.1, BEND = 0.5;
/** Where across the bend (metres outside the white line) the road mesh needs points. */
export const APRON_BEND = [-1, -0.5, 0, 0.5, 1].map((u) => LIP + u * BEND);

/**
 * Any closed loop is a track once it is a list of evenly spaced points:
 * {x, z, psi, kappa, bank, y, w}. `bank` is in radians, positive when the right side is raised,
 * `y` is the road's height and `w` the distance from the centreline to the barriers.
 * `margin` is the strip between the white line and the barrier. `runoffs` move the barrier back
 * on one side ({from, to, side, extra}), `decks` are the stretches on a bridge ({from, to}) and
 * `tunnels` those under a roof ({from, to, name}). `apron` is a flat strip on the low side of a
 * banked track ({side, width}), and `lock` the share of the steering left at speed. A `verge`
 * is what lies past the kerbs where there is no paved run-off ('grass'), and a run-off may be of
 * `kind` 'gravel'.
 */
export function makeTrack({ points, length, margin, kerbs = [], places = [], runoffs = [], decks = [], tunnels = [], apron = null, lock = 1, verge = null }) {
  const count = points.length;
  const ds = length / count;
  const around = (i) => points[mod(i, count)];
  // the slope, and how fast it changes (negative over a crest), over a few metres
  const span = Math.max(1, Math.round(5 / ds));
  points.forEach((p, i) => { p.grade = (around(i + span).y - around(i - span).y) / (2 * span * ds); });
  points.forEach((p, i) => { p.crest = (around(i + span).grade - around(i - span).grade) / (2 * span * ds); });

  function frame(s) {
    const u = mod(s, length) / ds;
    const i = Math.floor(u) % count;
    const a = points[i], b = points[(i + 1) % count], t = u - Math.floor(u);
    // written out: with a full grid this runs thousands of times a frame
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      y: a.y + (b.y - a.y) * t,
      w: a.w + (b.w - a.w) * t,
      psi: a.psi + wrapAngle(b.psi - a.psi) * t,
      kappa: a.kappa + (b.kappa - a.kappa) * t,
      bank: a.bank + (b.bank - a.bank) * t,
      grade: a.grade + (b.grade - a.grade) * t,
      crest: a.crest + (b.crest - a.crest) * t,
    };
  }

  // How far (f, off) is up the banking from the foot of it, which only an apron has.
  const up = (f, off) => f.w - margin + LIP - apron.side * off;

  // The road is a flat plane tilted across the track, its lower edge at the road's height. With
  // an apron the tilt stops at the lip, and the ground beyond is level.
  function height(f, off) {
    if (!apron) return f.y + off * Math.tan(f.bank) + f.w * Math.tan(Math.abs(f.bank));
    const x = up(f, off);
    const rise = x >= BEND ? x : x <= -BEND ? 0 : (x + BEND) ** 2 / (4 * BEND);
    return f.y + rise * Math.abs(Math.tan(f.bank));
  }

  /** The banking under a point across the road: none out on the apron. */
  const bankAt = (f, off) => (apron ? Math.atan(Math.tan(f.bank) * clamp((up(f, off) + BEND) / (2 * BEND), 0, 1)) : f.bank);

  function point(s, off = 0) {
    const f = frame(s);
    const [rx, rz] = rightOf(f.psi);
    return { x: f.x + rx * off, y: height(f, off), z: f.z + rz * off, psi: f.psi };
  }

  // the middle of the road again, packed tight for the search below
  const xs = Float64Array.from(points, (p) => p.x), zs = Float64Array.from(points, (p) => p.z);

  // Where (x, z) is on the track. `hint` is the last sample index, to search only nearby.
  function locate(x, z, hint) {
    const reach = Math.ceil(60 / ds);
    const from = hint === undefined ? 0 : hint - reach;
    const to = hint === undefined ? count - 1 : hint + reach;
    let best = 0, bestD = Infinity;
    for (let k = from; k <= to; k++) {
      // as mod(k, count), one step at most out of range either way, without two %
      const i = k < 0 ? k + count : k >= count ? k - count : k;
      const dx = x - xs[i], dz = z - zs[i], d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    // How far (x, z) is ahead of a sample, along its heading. It changes sign where (x, z) is
    // abreast of the track, and finding that place between two samples moves smoothly, where
    // projecting onto a single sample's heading would jump in the bends.
    const ahead = (i) => {
      const a = points[i < 0 ? i + count : i >= count ? i - count : i]; // as mod(i, count)
      const [fx, fz] = forwardOf(a.psi);
      return (x - a.x) * fx + (z - a.z) * fz;
    };
    const i = ahead(best) < 0 ? best - 1 : best;
    const here = ahead(i), next = ahead(i + 1);
    const s = mod((i + (here > next ? clamp(here / (here - next), 0, 1) : 0)) * ds, length);
    const f = frame(s);
    const [rx, rz] = rightOf(f.psi);
    return { i: best, s, off: (x - f.x) * rx + (z - f.z) * rz, frame: f };
  }

  const within = (k, s) => mod(s - k.from, length) < k.to - k.from;

  /** How far a kerb lifts a wheel at (s, off) above the road, in metres. */
  function kerbHeight(s, off, f = frame(s)) {
    const u = (Math.abs(off) - (f.w - margin - KERB.inner)) / KERB.width;
    if (u <= 0 || u >= 1) return 0;
    for (const k of kerbs) {
      if (Math.sign(off) !== k.side || !within(k, s)) continue;
      const into = mod(s - k.from, length);
      const ends = clamp(Math.min(into, k.to - k.from - into) / 2, 0, 1); // eases in and out
      return ends * kerbProfile(u, s);
    }
    return 0;
  }

  /** Metres the barrier stands back beyond `w` on `side` (1 right, -1 left) at `s`. */
  function run(s, side) {
    let extra = apron?.side === side ? apron.width : 0;
    for (const r of runoffs) {
      if (r.side !== side) continue;
      const into = mod(s - r.from + RUNOFF_EASE, length), span = mod(r.to - r.from, length) + 2 * RUNOFF_EASE;
      if (into < span) extra = Math.max(extra, r.extra * ramp(Math.min(into, span - into), 0, RUNOFF_EASE));
    }
    return extra;
  }

  /** What is under a wheel at (s, off): the road, or on a track with a verge, grass or gravel. */
  function surface(s, off) {
    if (!verge) return 'road';
    const out = Math.abs(off) - (frame(s).w - margin); // metres past the white line
    if (out <= KERB.width - KERB.inner) return 'road';
    const trap = runoffs.find((r) => r.side === Math.sign(off) && within(r, s));
    if (!trap) return 'grass';
    if (trap.kind !== 'gravel') return 'road'; // a paved run-off
    return out > 2.5 ? 'gravel' : 'grass';
  }

  const onDeck = (s) => decks.some((d) => mod(s - d.from, length) < mod(d.to - d.from, length));
  const inTunnel = (s) => tunnels.some((t) => mod(s - t.from, length) < mod(t.to - t.from, length));

  const indexAt = (s) => Math.floor(mod(s, length) / ds) % count;

  /** The street the car is on, for tracks that have names. */
  function place(s) {
    let name = places.length ? places[places.length - 1].name : '';
    for (const p of places) if (p.s <= mod(s, length)) name = p.name;
    return name;
  }

  return { length, ds, margin, kerbs, places, runoffs, decks, tunnels, apron, lock, verge, frame, height, bankAt, point, locate, kerbHeight, run, surface, onDeck, inTunnel, indexAt, place };
}

/**
 * A level loop of left-handers from its curvature and banking along the lap (`s` metres from the
 * line), with a flat apron on the inside, centred on the origin.
 */
function loop({ length, curve, bankAt, width, margin, apron, lock }) {
  const count = Math.round(length);
  const ds = length / count;
  const points = [];
  let x = 0, z = 0, psi = 0;
  for (let i = 0; i < count; i++) {
    const s = i * ds;
    points.push({ x, z, y: 0, w: width / 2 + margin, psi: wrapAngle(psi), kappa: curve(s), bank: bankAt(s) });
    const turned = curve(s + ds / 2) * ds;
    x += Math.sin(psi + turned / 2) * ds;
    z += Math.cos(psi + turned / 2) * ds;
    psi += turned;
  }
  // close the few centimetres of rounding error, then centre the loop on the origin
  points.forEach((p, i) => { p.x -= (x * i) / count; p.z -= (z * i) / count; });
  const mid = (key) => (Math.min(...points.map((p) => p[key])) + Math.max(...points.map((p) => p[key]))) / 2;
  const cx = mid('x'), cz = mid('z');
  points.forEach((p) => { p.x -= cx; p.z -= cz; });
  const track = makeTrack({ points, length, margin, apron: { side: -1, width: apron }, lock });
  track.turned = true; // drawn on its side, the front stretch along the bottom (outline.js)
  return track;
}

/**
 * The first track, in the American style: a tri-oval of 2.5 miles with two long left-handers
 * banked 31°, a dogleg banked 18° on the front stretch, 3° on the straights, no kerbs, and a flat
 * apron inside the double yellow line. Bends ease in and out, so the steering and the banking
 * arrive gradually. The lap starts at the point of the dogleg.
 */
export function makeOval({
  radius = 290, dogleg = 36, leg = 442, ease = 150, doglegEase = 90,
  turnBank = 31, doglegBank = 18, straightBank = 3, width = 15, margin = 1.6,
  apron = 9, lock = 0.7,
} = {}) {
  const kink = dogleg * DEG * radius + doglegEase; // the dogleg with its easing
  const turn = ((360 - dogleg) / 2) * DEG * radius + ease; // each end turns the rest of the way
  // the curvature of a bend `long` metres long with `over` metres of easing, `u` metres into it
  const bend = (u, long, over) => clamp(Math.min(u, long - u) / over, 0, 1) / radius;

  // Both halves of the lap mirror each other, so everything is measured `u` metres from the line.
  const curve = (u) => {
    if (u < kink / 2) return bend(u + kink / 2, kink, doglegEase);
    const t = u - kink / 2 - leg; // metres into the turn
    return t > 0 && t < turn ? bend(t, turn, ease) : 0;
  };
  // The back straight is as long as it takes to close the loop: drive half the lap to find out.
  let back = 0;
  for (let u = 0, psi = 0; u < kink / 2 + leg + turn; u += 0.25) {
    const turned = curve(u + 0.125) * 0.25;
    back += 2 * Math.cos(psi + turned / 2) * 0.25;
    psi += turned;
  }
  const length = kink + 2 * (leg + turn) + back;
  const fromLine = (s) => Math.min(s, length - s);

  const bankAt = (s) => {
    const u = fromLine(s), t = u - kink / 2 - leg;
    const turning = ramp(t, -80, ease) * (1 - ramp(t, turn - ease, turn + 80));
    const kinked = 1 - ramp(u, kink / 2 - doglegEase, kink / 2 + 60);
    return (straightBank + (turnBank - straightBank) * turning + (doglegBank - straightBank) * kinked) * DEG;
  };

  const track = loop({ length, curve: (s) => curve(fromLine(s)), bankAt, width, margin, apron, lock });
  track.front = { from: length - kink / 2 - leg, to: kink / 2 + leg }; // where the grandstands are
  return track;
}

/**
 * An oval you have to brake for: a front stretch of `front` metres, then `turns`, each
 * {angle, radius, ease, bank} (degrees and metres, the easing at both ends) with a straight after
 * it. The last two straights are as long as it takes to close the loop. `line` is how far along the
 * front stretch the lap starts, and `stands` is which straights have grandstands (0 the front).
 */
function makeSpeedway({ front, turns, line, width, apron, straightBank = 1, lead = 40, stands = [0], look, margin = 1.6, lock = 1 }) {
  const arcs = turns.map(({ angle, radius, ease, bank }) => ({ radius, ease, bank, long: angle * DEG * radius + ease }));
  const bend = (arc, u) => clamp(Math.min(u, arc.long - u) / arc.ease, 0, 1) / arc.radius;
  // drive the turns with no road between them: what is left over is for the last two straights
  let psi = 0, x = 0, z = front;
  const ways = arcs.map((arc) => {
    for (let u = 0; u < arc.long; u += 0.25) {
      const step = Math.min(0.25, arc.long - u), turned = bend(arc, u + step / 2) * step;
      x += Math.sin(psi + turned / 2) * step;
      z += Math.cos(psi + turned / 2) * step;
      psi += turned;
    }
    return forwardOf(psi);
  });
  let straights;
  if (arcs.length === 2) straights = [front, -z / ways[0][1]]; // straight back, parallel to the front
  else {
    const [[ax, az], [bx, bz]] = ways, det = ax * bz - bx * az;
    straights = [front, (bx * z - x * bz) / det, (x * az - ax * z) / det];
  }
  const starts = []; // where each turn begins
  let length = -line;
  arcs.forEach((arc, i) => { starts.push(length += straights[i]); length += arc.long; });
  length += line;

  const curve = (s) => arcs.reduce((sum, arc, i) => (s > starts[i] && s < starts[i] + arc.long ? bend(arc, s - starts[i]) : sum), 0);
  const bankAt = (s) => arcs.reduce((sum, arc, i) => {
    const t = s - starts[i];
    return sum + (arc.bank - straightBank) * ramp(t, -lead, arc.ease) * (1 - ramp(t, arc.long - arc.ease, arc.long + lead));
  }, straightBank) * DEG;

  const track = loop({ length, curve, bankAt, width, margin, apron, lock });
  const stretch = (i) => ({ from: i ? starts[i - 1] + arcs[i - 1].long : length - line, to: starts[i] });
  track.front = stretch(0);
  track.stands = stands.map(stretch);
  track.look = look;
  return track;
}

/** Oval 02, after Martinsville: a short, flat paperclip. Two straights and two tight turns. */
export const makePaperclip = () => makeSpeedway({
  front: 210, line: 120, width: 16, apron: 5, lead: 35, stands: [0, 1], look: 'paperclip',
  turns: [{ angle: 180, radius: 58, ease: 48, bank: 12 }, { angle: 180, radius: 58, ease: 48, bank: 12 }],
});

/** Oval 03, after Pocono: a triangle, its three turns all different. */
export const makeTriangle = () => makeSpeedway({
  front: 1010, line: 560, width: 18, apron: 9, straightBank: 2, lead: 70, look: 'triangle',
  turns: [
    { angle: 148, radius: 205, ease: 110, bank: 14 },
    { angle: 83, radius: 225, ease: 110, bank: 8 },
    { angle: 129, radius: 250, ease: 120, bank: 6 },
  ],
});

const OVALS = { oval: makeOval, oval2: makePaperclip, oval3: makeTriangle };
/** The track of a menu entry (tracks.js): from its map `data`, or without any, one of the ovals. */
export const buildTrack = (id, data) => (data ? makeStreetTrack(data) : OVALS[id]());

/**
 * A circuit from map data (drive/public/data/*.json): points of [x, y, z, halfWidth, bank]
 * about 2 m apart, `halfWidth` to the barriers and `bank` left out where the road is flat, and
 * street names by point index. Kerbs go where the corners are. A `margin` (white line to
 * barrier), a `verge` and a `kerbRadius` (corners up to it have kerbs) come with a circuit that
 * is not a street.
 */
export function makeStreetTrack({ track: { points: raw }, places = [], runoffs = [], bridges = [], tunnels = [], margin: wide = 1.2, verge = null, kerbRadius = 70, runUp }, { margin = wide } = {}) {
  // even spacing: walk the line and take a sample every step
  const n = raw.length;
  const along = [0];
  for (let i = 0; i < n; i++) {
    const a = raw[i], b = raw[(i + 1) % n];
    along.push(along[i] + Math.hypot(b[0] - a[0], b[2] - a[2]));
  }
  const length = along[n];
  const count = Math.round(length / 2);
  const ds = length / count;
  const points = [];
  for (let k = 0, i = 0; k < count; k++) {
    const s = k * ds;
    while (along[i + 1] < s) i++;
    const a = raw[i], b = raw[(i + 1) % n], t = (s - along[i]) / (along[i + 1] - along[i] || 1);
    const mix = (j) => a[j] + (b[j] - a[j]) * t;
    points.push({ x: mix(0), y: mix(1), z: mix(2), w: mix(3), bank: a.length > 4 ? mix(4) : 0 });
  }

  // heading and curvature over a few samples, to take out the rounding in the data
  const at = (i) => points[mod(i, count)];
  points.forEach((p, i) => { p.psi = Math.atan2(at(i + 2).x - at(i - 2).x, at(i + 2).z - at(i - 2).z); });
  points.forEach((p, i) => { p.kappa = wrapAngle(at(i + 2).psi - at(i - 2).psi) / (4 * ds); });

  const track = makeTrack({
    points,
    length,
    margin,
    kerbs: cornerKerbs(points, ds, length, kerbRadius),
    places: places.map(([name, i]) => ({ name, s: along[i] })),
    runoffs: runoffs.map(([a, b, side, extra, kind]) => ({ from: along[a], to: along[b], side, extra, kind })),
    decks: bridges.map(([a, b]) => ({ from: along[a], to: along[b] })),
    tunnels: tunnels.map(([a, b, name]) => ({ from: along[a], to: along[b], name })),
    verge,
  });
  track.corners = cornersOf(points, ds);
  if (runUp) track.runUp = runUp; // physics.js: the longest flying start there is room for
  return track;
}

/** Runs of real turning: where they start and end, which way, and how tight. */
export function cornersOf(points, ds, tight = 1 / 60) {
  const count = points.length;
  const turning = points.map((p) => (Math.abs(p.kappa) > tight ? Math.sign(p.kappa) : 0));
  const first = turning.indexOf(0);
  const corners = [];
  for (let k = 0; k < count;) {
    const i = (first + k) % count, way = turning[i];
    let run = 1;
    while (k + run < count && turning[(first + k + run) % count] === way) run++;
    if (way && run * ds >= 6) {
      let sharpest = 0, angle = 0;
      for (let j = 0; j < run; j++) {
        const kappa = Math.abs(points[(i + j) % count].kappa);
        sharpest = Math.max(sharpest, kappa);
        angle += kappa * ds;
      }
      corners.push({ from: i * ds, to: (i + run) * ds, way, radius: 1 / sharpest, angle });
    }
    k += run;
  }
  return corners;
}

// A kerb on the inside of every corner and one on the way out.
function cornerKerbs(points, ds, length, radius) {
  return cornersOf(points, ds, 1 / radius).flatMap(({ from, to, way }) => {
    const run = to - from;
    return [
      { side: -way, from: from + run * 0.15, to: to - run * 0.1 },
      { side: way, from: to - Math.min(8, run * 0.3), to: to + 22 },
    ].map((k) => ({ ...k, from: mod(k.from, length), to: mod(k.from, length) + (k.to - k.from) }));
  });
}
