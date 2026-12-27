// A race: a grid behind the line, rivals driven by js/pilot.js who go round each other, cars that
// bump, and the running order with its gaps. No three.js (drive/test.mjs).
import { clamp, wrapAngle } from './track.js';
import { createCar, placeCar, stepCar, createLapTimer } from './physics.js';
import { racingLine } from './line.js';
import { pilot } from './pilot.js';

export const LAPS = 3;
// `lap`: what each rival aims for, against your best lap (or against the racing line's time)
export const RIVALS = [
  { name: 'KAI', lap: 0.99 },
  { name: 'MAR', lap: 1.0 },
  { name: 'SOL', lap: 1.008 },
  { name: 'REN', lap: 1.018 },
  { name: 'ODA', lap: 1.028 },
  { name: 'VIC', lap: 1.04 },
  { name: 'PIA', lap: 1.055 },
];
const MARK = 100; // m between timing points, for the gaps
const OFF_THE_LINE = 7; // s after the lights that everyone holds their side of the grid
const SIDEWAYS = 2.5; // m/s across the road: any quicker and they miss their corner
// three circles along a car, this far ahead of its middle, and how wide they are
const CIRCLES = [-1.8, 0, 1.8];
const WIDE = 1.0;
const BOUNCE = 0.2;

/** Seconds the racing line takes: what the rivals' pace is worked out from. */
export function lineTime(track, line) {
  let t = 0;
  for (let s = 0; s < track.length; s += 2) t += 2 / line.near(s).speed;
  return t;
}

// The share of the line's speeds that gives a lap of `seconds`: on the street tracks the pilot
// laps in about 0.965 line times divided by its pace.
const paceFor = (seconds, ideal) => clamp((0.965 * ideal) / seconds, 0.82, 1.015);

/** The lines to the left and right of the racing line, for going round people. */
export const passingLines = (track) => [-1, 1].map((side) => racingLine(track, { side }));

/**
 * `player` is your car, which is put on the grid with the others, and `best` your best lap, or
 * null: it sets how quick the rivals are, and where you start.
 */
export function createRace(track, line, { player, best = null, laps = LAPS, rivals = RIVALS, random = Math.random, lanes = passingLines(track) }) {
  const ideal = lineTime(track, line);
  const field = rivals.map((r) => {
    const aim = r.lap * (best ?? ideal * 1.035);
    return { ...r, you: false, aim, pace: paceFor(aim, ideal), react: 0.15 + random() * 0.25, blend: 0, pass: null, stuck: 0 };
  });
  // the grid is in the order of the laps: without a best lap of your own you start at the back
  const order = [...field, { name: 'YOU', you: true, aim: best ?? Infinity }].sort((a, b) => a.aim - b.aim);
  order.forEach((entry, i) => {
    const s = track.length - 10 - i * 7 - (i % 2) * 2;
    const room = track.frame(s).w - track.margin - 1.2;
    entry.slot = i + 1;
    entry.side = i % 2 ? 1 : -1;
    const off = clamp(entry.side * 3, -room, room);
    if (entry.you) {
      entry.car = player;
      placeCar(player, track, s, off);
    } else {
      entry.car = createCar(track, s, off);
      entry.blend = entry.side;
    }
    entry.timer = createLapTimer(track.length, entry.car.s);
    entry.finished = null;
    entry.best = null;
    entry.marks = [];
  });
  const you = order.find((e) => e.you);
  if (!rivals.length) you.slot = 1;

  // distance covered from the line, which is comparable between cars
  const covered = (entry) => entry.timer.progress;
  const speedOf = (entry) => Math.hypot(entry.car.vx, entry.car.vz);
  // metres from a to b along the lap, the short way round (positive: b is ahead)
  const gapAlong = (a, b) => {
    let d = b.car.s - a.car.s;
    if (d > track.length / 2) d -= track.length;
    if (d < -track.length / 2) d += track.length;
    return d;
  };

  // the path a rival takes: the racing line, eased towards one of the passing lines
  function path(entry) {
    const u = Math.abs(entry.blend);
    if (u < 0.001) return line;
    const lane = lanes[entry.blend < 0 ? 0 : 1];
    return {
      near(s) {
        const a = line.near(s), b = lane.near(s);
        const slower = Math.min(a.speed, b.speed);
        const speed = u > 0.999 ? b.speed : slower * 0.5 + (a.speed * (1 - u) + b.speed * u) * 0.5;
        return { off: a.off + (b.off - a.off) * u, speed };
      },
    };
  }

  // Which side a rival wants to be on, and how fast it may go, given who is near it.
  function mind(entry, time) {
    const speed = speedOf(entry);
    let want = 0, limit = Infinity, passing = null;
    for (const other of order) {
      if (other === entry) continue;
      const ahead = gapAlong(entry, other), across = other.car.off - entry.car.off;
      if (ahead < -4.5 || ahead > 8 + speed * 0.35) continue;
      if (ahead > 5 && Math.abs(across) < 3 && speedOf(other) < speed + 3) {
        // in the way: take the side they are not on, and do not run into them
        const side = entry.pass?.who === other ? entry.pass.side : other.car.off > 0 ? -1 : 1;
        want = side;
        passing = { who: other, side };
        if (Math.abs(across) < 2.3) limit = Math.min(limit, Math.max(12, speedOf(other) + (ahead - 7) * 0.9));
      } else if (ahead <= 5 && Math.abs(across) < 4) {
        // alongside: keep to your own side
        want = across > 0 ? -1 : 1;
      }
    }
    entry.pass = passing;
    if (time < OFF_THE_LINE) want = entry.side;
    return { want, limit };
  }

  // Two cars that overlap are pushed apart and trade the speed they were closing with.
  function bump(a, b) {
    const p = a.car, q = b.car;
    if (Math.abs(p.x - q.x) > 7 || Math.abs(p.z - q.z) > 7) return 0;
    let deepest = 0, nx = 0, nz = 0;
    for (const i of CIRCLES) {
      for (const j of CIRCLES) {
        const dx = q.x + Math.sin(q.psi) * j - p.x - Math.sin(p.psi) * i;
        const dz = q.z + Math.cos(q.psi) * j - p.z - Math.cos(p.psi) * i;
        const d = Math.hypot(dx, dz), over = 2 * WIDE - d;
        if (over > deepest && d > 0.01) [deepest, nx, nz] = [over, dx / d, dz / d];
      }
    }
    if (!deepest) return 0;
    p.x -= (nx * deepest) / 2;
    p.z -= (nz * deepest) / 2;
    q.x += (nx * deepest) / 2;
    q.z += (nz * deepest) / 2;
    const closing = (p.vx - q.vx) * nx + (p.vz - q.vz) * nz;
    if (closing <= 0) return 0;
    const push = ((1 + BOUNCE) * closing) / 2;
    p.vx -= nx * push;
    p.vz -= nz * push;
    q.vx += nx * push;
    q.vz += nz * push;
    return closing;
  }

  // lost or turned round: back onto the line, rolling
  function rescue(entry, dt, time) {
    const road = track.frame(entry.car.s).psi;
    const wrong = Math.abs(wrapAngle(entry.car.psi - road)) > 1.9;
    entry.stuck = time > 5 && (speedOf(entry) < 3 || wrong) ? entry.stuck + dt : 0;
    if (entry.stuck < 2) return;
    placeCar(entry.car, track, entry.car.s, line.near(entry.car.s).off);
    entry.car.vx = Math.sin(entry.car.psi) * 15;
    entry.car.vz = Math.cos(entry.car.psi) * 15;
    entry.blend = 0;
    entry.stuck = 0;
  }

  return {
    entries: order,
    you,
    laps,
    /** One physics step, `time` seconds after the lights. Your own car is stepped by the caller. */
    step(dt, time) {
      for (const entry of order) {
        if (entry.you) continue;
        const done = entry.finished !== null;
        const { want, limit } = mind(entry, time);
        // move across at a couple of metres a second, however far apart the two lines are
        const to = done ? 1 : want;
        const apart = Math.abs(lanes[(to || entry.blend) < 0 ? 0 : 1].near(entry.car.s + 30).off - line.near(entry.car.s + 30).off);
        const rate = Math.min(1.1, SIDEWAYS / Math.max(1, apart)) * dt;
        entry.blend += clamp(to - entry.blend, -rate, rate);
        const keys = time < entry.react
          ? { throttle: 0, brake: 0, steer: 0 }
          : pilot(entry.car, track, path(entry), { pace: done ? 0.7 : entry.pace, limit });
        stepCar(entry.car, keys, track, dt);
        entry.keys = keys; // for the brake light
        rescue(entry, dt, time);
      }
      let hit = 0;
      for (let i = 0; i < order.length; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const closing = bump(order[i], order[j]);
          if (order[i].you || order[j].you) hit = Math.max(hit, closing);
        }
      }
      for (const entry of order) {
        if (!entry.you) {
          const lap = entry.timer.update(entry.car.s, time, dt);
          if (lap && (entry.best === null || lap < entry.best)) entry.best = lap;
        }
        const mark = Math.floor(covered(entry) / MARK);
        if (mark >= 0 && entry.marks[mark] === undefined) entry.marks[mark] = time;
        if (entry.finished === null && entry.timer.laps >= laps) entry.finished = entry.timer.start;
      }
      return hit;
    },
    /** The running order, leader first. */
    standings() {
      return [...order].sort((a, b) => {
        if (a.finished !== null || b.finished !== null) return (a.finished ?? Infinity) - (b.finished ?? Infinity);
        return covered(b) - covered(a);
      });
    },
    /** Seconds `behind` is behind `ahead`, at the last timing point it passed (null if too early). */
    gap(ahead, behind) {
      if (ahead.finished !== null && behind.finished !== null) return behind.finished - ahead.finished;
      const mark = behind.marks.length - 1;
      return mark >= 0 && ahead.marks[mark] !== undefined ? behind.marks[mark] - ahead.marks[mark] : null;
    },
    /** A finishing time for a car still out, if it carries on at the pace it has had. */
    expected(entry, time) {
      if (entry.finished !== null) return entry.finished;
      const distance = laps * track.length;
      const done = Math.max(1, covered(entry));
      return time + ((distance - covered(entry)) * time) / done;
    },
  };
}
