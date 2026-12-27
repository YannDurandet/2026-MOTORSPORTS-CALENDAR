// A replay of what was driven: every car thirty times a second, and the cameras at the side of
// the track that show it. No three.js (drive/test.mjs).
import { clamp, wrapAngle, rightOf } from './track.js';

export const EVERY = 1 / 30;
export const KEEP = 600; // s of driving held, the oldest going first
const JUMP = 12; // m between two frames that means a car was put back, not driven

// what is kept of a car, in this order: these, the body on its springs, four wheels and the rest
const CAR = ['x', 'z', 'psi', 'vx', 'vz', 'steer', 's', 'off', 'slide', 'spin'];
const BODY = ['heave', 'pitch', 'roll'];
const WHEEL = CAR.length + BODY.length;
const [THROTTLE, BRAKE, KERB, STRUCK, LAP] = [0, 1, 2, 3, 4].map((n) => WHEEL + 4 + n);
const WIDTH = LAP + 1;

/** The tape of one stint or race. `length` is the track's, for counting laps. */
export function createTape(length) {
  let frames = [], next = 0, marks = [], hits = [], laps = [], last = [];
  // lag: seconds taken out by rewinds, so that the tape's time runs on; end: where a rewind has got to
  let lag = 0, end = null;
  const tape = {
    get from() { return frames[0]?.t ?? 0; },
    get to() { return frames.at(-1)?.t ?? 0; },
    /** When the first car, yours, crossed the line. */
    get marks() { return marks; },
    clear() {
      frames = [];
      marks = [];
      hits = [];
      laps = [];
      last = [];
      next = 0;
      lag = 0;
      end = null;
    },
    /** A rewind, called for each step of it: forgets the last `seconds`, and what is taped next
     *  follows straight on. */
    cut(seconds) {
      end = (end ?? tape.to) - seconds;
      while (frames.length && frames.at(-1).t > end + 1e-6) frames.pop();
      marks = marks.filter((m) => m <= end);
      hits = [];
    },
    /** Call every physics step; `pedals[k]` are what car `k` is holding. */
    step(time, cars, pedals) {
      if (end !== null) {
        if (frames.length) lag = time - end - EVERY;
        next = 0;
        end = null;
      }
      const t = time - lag;
      cars.forEach((car, k) => {
        // a hit lasts one step and the sparks take it away: keep the hardest until it is written
        hits[k] = Math.max(hits[k] ?? 0, car.struck ?? 0, car.hit ?? 0);
        if (last[k] !== undefined) {
          const moved = car.s - last[k];
          if (moved < -length / 2) {
            laps[k]++;
            if (k === 0) marks.push(t);
          } else if (moved > length / 2) laps[k]--;
        } else laps[k] = 0;
        last[k] = car.s;
      });
      if (t + 1e-6 < next) return;
      next = t + EVERY - 1e-6;
      const data = new Float32Array(cars.length * WIDTH);
      cars.forEach((car, k) => {
        const at = k * WIDTH;
        CAR.forEach((key, i) => { data[at + i] = car[key]; });
        BODY.forEach((key, i) => { data[at + CAR.length + i] = car.ride[key]; });
        data.set(car.ride.wheels, at + WHEEL);
        data[at + THROTTLE] = pedals[k]?.throttle ?? 0;
        data[at + BRAKE] = pedals[k]?.brake ?? 0;
        data[at + KERB] = car.kerb ? 1 : 0;
        data[at + STRUCK] = hits[k];
        data[at + LAP] = laps[k];
        hits[k] = 0;
      });
      frames.push({ t, data });
      // dropped in handfuls: taking one from the front of a long list moves all the rest
      if (t - frames[0].t > KEEP + 20) {
        let drop = 0;
        while (t - frames[drop].t > KEEP) drop++;
        frames = frames.slice(drop);
        marks = marks.filter((m) => m >= frames[0].t);
      }
    },
    /** Writes car `k` as it was at `t` into `car` (and `pedals`). Returns its lap. */
    put(t, k, car, pedals) {
      let lo = 0, hi = frames.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].t <= t) lo = mid;
        else hi = mid;
      }
      const a = frames[lo], b = frames[hi], at = k * WIDTH;
      let u = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
      if (Math.hypot(b.data[at] - a.data[at], b.data[at + 1] - a.data[at + 1]) > JUMP) u = u < 1 ? 0 : 1;
      const mix = (i) => a.data[at + i] + (b.data[at + i] - a.data[at + i]) * u;
      const near = u < 0.5 ? a.data : b.data;
      CAR.forEach((key, i) => { car[key] = mix(i); });
      car.psi = a.data[at + 2] + wrapAngle(b.data[at + 2] - a.data[at + 2]) * u;
      car.s = near[at + 6]; // it starts again from nothing at the line: not to be mixed
      BODY.forEach((key, i) => { car.ride[key] = mix(CAR.length + i); });
      for (let w = 0; w < 4; w++) car.ride.wheels[w] = mix(WHEEL + w);
      car.kerb = near[at + KERB] > 0;
      car.struck = near[at + STRUCK];
      pedals.throttle = near[at + THROTTLE];
      pedals.brake = near[at + BRAKE];
      return near[at + LAP];
    },
  };
  return tape;
}

/* ---- the cameras at the side of the track ---- */

const UP = 4.7;        // m above the road: over the top of the catch fence
const TUNNEL_UP = 2.4;

// `trees` are [x, y, z, height, radius]: whether (x, y, z) is in a crown, or `spare` m from one
function inTrees(trees) {
  const SIZE = 20, cells = new Map();
  for (const tree of trees) {
    const key = `${Math.floor(tree[0] / SIZE)},${Math.floor(tree[2] / SIZE)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(tree);
  }
  return (x, y, z, spare = 0) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const [tx, ty, tz, height, radius] of cells.get(`${Math.floor(x / SIZE) + i},${Math.floor(z / SIZE) + j}`) ?? []) {
        if (y > ty + height - 2 * radius - spare && y < ty + height + spare && Math.hypot(x - tx, z - tz) < radius + spare) return true;
      }
    }
    return false;
  };
}

/** The four pedestals of the Pont d'Iéna (paris.js draws them), a man and his horse on each. */
export function ienaCorners({ a: [ax, az], b: [bx, bz], half }) {
  const length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
  return [-4, length + 4].flatMap((t) => [-1, 1].map((side) => {
    const off = side * (half + 3.4);
    return { t, at: [ax + ux * t - uz * off, az + uz * t + ux * off] };
  }));
}

/** What a camera has to see round, besides the ground: a map's trees, and the few big things by
 * the road, each as [x, y, z, height, radius]. */
export function solids(data) {
  return [...(data?.trees ?? []), ...(data?.landmarks ?? []).flatMap((l) => l.sakura
    ?? (l.kind === 'iena' ? ienaCorners(l).map(({ at: [x, z] }) => [x, l.y, z, 6.7, 3.35]) : []))];
}

// a place for a camera at `s`, on the outside of what comes before it
function standAt(track, s, from, index) {
  let turn = 0;
  for (let d = from; d < s + 30; d += 6) turn += track.frame(d).kappa * 6;
  // psi grows turning left, so the outside of a left-hander is its right, where `off` is positive
  const side = Math.abs(turn) > 0.15 ? Math.sign(turn) : index % 2 ? -1 : 1;
  const f = track.frame(s);
  const off = side * (f.w + track.run(s, side) - 0.9);
  const p = track.point(s, off);
  const road = track.height(f, clamp(off, -f.w, f.w));
  return { s, x: p.x, y: road + (track.inTunnel(s) ? TUNNEL_UP : UP), z: p.z };
}

// whether the camera has the road in sight all the way from `from` to `to`: the line to it
// must stay between the barriers, above the road where the road rises between them, and out of
// the trees, and the camera itself must not sit in one
function sees(track, spot, from, to, wooded) {
  if (wooded(spot.x, spot.y, spot.z, 1.5)) return false;
  const road = [];
  for (let s = from - 8; s <= Math.max(to, spot.s) + 8; s += 4) {
    const f = track.frame(s);
    road.push({ f, s, rx: -Math.cos(f.psi), rz: Math.sin(f.psi) });
  }
  for (let s = from; s <= to; s += 10) {
    const aim = track.point(s, 0);
    const span = Math.hypot(aim.x - spot.x, aim.z - spot.z);
    for (let d = 5; d < span - 3; d += 5) {
      const u = d / span;
      const x = spot.x + (aim.x - spot.x) * u, z = spot.z + (aim.z - spot.z) * u;
      let near = null, best = Infinity;
      for (const r of road) {
        const q = (x - r.f.x) ** 2 + (z - r.f.z) ** 2;
        if (q < best) [best, near] = [q, r];
      }
      const off = (x - near.f.x) * near.rx + (z - near.f.z) * near.rz;
      if (Math.abs(off) > near.f.w + track.run(near.s, Math.sign(off)) - 0.3) return false; // and clear of its fence
      const sight = spot.y + (aim.y + 0.8 - spot.y) * u;
      if (track.height(near.f, clamp(off, -near.f.w, near.f.w)) > sight - 0.2 || wooded(x, sight, z)) return false;
    }
  }
  return true;
}

/**
 * Where the cameras stand round a track, as `{s, x, y, z, from, to}`: each shows the stretch
 * from `from` to `to`, and between them they show all of the lap. `trees` are what it must see
 * round.
 */
export function cameraSpots(track, { reach = 220, least = 40, past = 30, trees = [] } = {}) {
  const spots = [], wooded = inTrees(trees);
  for (let from = 0; from < track.length - 1;) {
    let spot = null, d = reach;
    for (; d >= least && !spot; d -= 20) {
      const tried = standAt(track, from + d, from, spots.length);
      if (sees(track, tried, from, from + d + past, wooded)) spot = tried;
    }
    // twisty streets: a camera closer in, for a shorter stretch, may still see all of it
    for (let d = least - 8; d >= 16 && !spot; d -= 8) {
      const tried = standAt(track, from + d, from, spots.length);
      if (sees(track, tried, from, from + d + past, wooded)) spot = tried;
    }
    // nowhere sees it all: stand close and make the best of it, out of the trees if it can
    for (let d = least; d <= 2 * least && !spot; d += 8) {
      const tried = standAt(track, from + d, from, spots.length);
      if (!wooded(tried.x, tried.y, tried.z, 1.5)) spot = { ...tried, blind: true };
    }
    spot ??= { ...standAt(track, from + least, from, spots.length), blind: true };
    let to = Math.min(track.length, spot.s + past);
    if (track.length - to < 40) to = track.length; // not a camera for the last few metres
    spots.push({ ...spot, from, to });
    from = to;
  }
  return spots;
}

/** Which of them shows a car at `s`. */
export function spotAt(spots, s) {
  let lo = 0, hi = spots.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (spots[mid].from <= s) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The director's choice for the stretch the `k`th camera has: mostly it, now and then another. */
export const shotFor = (k) => (k % 7 === 3 ? 'onboard' : k % 7 === 6 ? 'heli' : 'trackside');

/** The angle of view (degrees, top to bottom) that keeps a car `distance` m away a good size. */
export function zoomFor(distance, aspect) {
  const across = 17; // m of road the picture is wide, where the car is
  return clamp((2 * Math.atan(across / 2 / Math.max(aspect, 0.55) / Math.max(distance, 1)) * 180) / Math.PI, 4, 55);
}
