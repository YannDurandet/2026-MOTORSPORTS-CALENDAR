// Drives both tracks without a browser and checks the basics: `node drive/test.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeOval, makeStreetTrack, wrapAngle, clamp, KERB } from './public/js/track.js';
import { CAR, createCar, placeCar, stepCar, createLapTimer } from './public/js/physics.js';

const DT = 1 / 120;

// Keeps to the middle of the road, braking for what is coming.
function autopilot(car, track) {
  const speed = Math.hypot(car.vx, car.vz);
  let limit = 90;
  for (let d = 0; d < 260; d += 4) {
    const turn = Math.abs(track.frame(car.s + d).kappa);
    if (turn > 0.004) limit = Math.min(limit, Math.sqrt(12 / turn + 2 * 14 * d));
  }
  const look = 7 + speed * 0.22;
  const aim = track.point(car.s + look, 0);
  const off = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - car.psi);
  return { throttle: speed < limit ? 1 : 0, brake: speed > limit + 1 ? 1 : 0, steer: clamp(off * 5, -1, 1) };
}

function run(track, seconds, drive = autopilot) {
  const car = createCar(track, track.length - 14);
  const timer = createLapTimer(track.length, car.s);
  const out = { laps: [], top: 0, hits: 0, wide: 0, slowest: Infinity, kerbs: 0, heave: 0 };
  for (let t = 0; t < seconds; t += DT) {
    stepCar(car, drive(car, track), track, DT);
    assert.ok([car.x, car.z, car.psi, car.vx, car.vz, car.ride.heave, car.ride.roll].every(Number.isFinite), `bad number at ${t.toFixed(1)}s`);
    const lap = timer.update(car.s, t, DT);
    if (lap) out.laps.push(lap);
    const speed = Math.hypot(car.vx, car.vz);
    out.top = Math.max(out.top, speed);
    if (car.hit > 1) out.hits++;
    if (car.kerb) out.kerbs++;
    out.heave = Math.max(out.heave, Math.abs(car.ride.heave));
    out.wide = Math.max(out.wide, Math.abs(car.off));
    if (t > 10) out.slowest = Math.min(out.slowest, speed);
  }
  return out;
}

const flatOut = (car, track) => ({ ...autopilot(car, track), throttle: 1, brake: 0 });
const summary = (r, track) => ({
  length: Math.round(track.length), laps: r.laps.map((l) => +l.toFixed(2)), topKmh: Math.round(r.top * 3.6),
  slowestKmh: Math.round(r.slowest * 3.6), hits: r.hits, widest: +r.wide.toFixed(2), kerbSteps: r.kerbs,
});
function closes(track) {
  const a = track.point(0), b = track.point(track.length - 0.001);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01, 'the loop does not close');
}
// Full speed straight at each side, at places all round the lap.
function barriersHold(track, every) {
  for (let s = 0; s < track.length; s += every) {
    for (const sign of [-1, 1]) {
      const car = createCar(track, s);
      car.psi = wrapAngle(car.psi - sign * 1.1);
      car.vx = Math.sin(car.psi) * 80;
      car.vz = Math.cos(car.psi) * 80;
      for (let i = 0; i < 240; i++) {
        stepCar(car, { throttle: 1, brake: 0, steer: 0 }, track, DT);
        const room = track.frame(car.s).w - CAR.radius;
        assert.ok(Math.abs(car.off) <= room + 0.15, `through the barrier at s=${s}: off=${car.off}, room=${room}`);
      }
    }
  }
}

/* ---- the oval ---- */

const oval = makeOval();
closes(oval);
const banks = [0, oval.length / 4].map((s) => Math.round((oval.frame(s).bank * 180) / Math.PI));
assert.deepEqual(banks, [4, 24], `banking on the straight and in the turn: ${banks}`);

const banked = run(oval, 100, flatOut);
console.log('oval', summary(banked, oval));
assert.ok(banked.laps.length >= 3, 'laps were not counted');
assert.ok(banked.laps.every((l) => l > 15 && l < 32), 'lap times are off');
assert.ok(banked.top * 3.6 > 280, 'too slow on the straight');
assert.equal(banked.hits, 0, 'the middle of the road should not reach a barrier');

// Banking has to earn its keep: flat, the same corners can't be taken flat out.
const flat = run(makeOval({ turnBank: 0, straightBank: 0 }), 100, flatOut);
console.log('oval without banking', { laps: flat.laps.map((l) => +l.toFixed(2)), hits: flat.hits });
assert.ok(flat.hits > 0 || flat.laps[1] > banked.laps[1] + 2, 'banking makes no difference');
barriersHold(oval, 97);

/* ---- Auckland ---- */

const auckland = makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/auckland.json', import.meta.url))));
closes(auckland);
assert.ok(Math.abs(auckland.length - 6008) < 150, `Auckland is ${Math.round(auckland.length)} m`);
const lap = run(auckland, 330);
console.log('auckland', summary(lap, auckland), { corners: auckland.corners.length, kerbs: auckland.kerbs.length });
assert.ok(lap.laps.length >= 1, 'no lap of Auckland in 330 s');
assert.ok(lap.laps.every((l) => l > 90 && l < 200), 'Auckland lap time is off');
assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
barriersHold(auckland, 131);

// Kerbs lift the wheels that are on them, and only those.
const k = auckland.kerbs[0];
const s = k.from + (k.to - k.from) / 2;
const half = auckland.frame(s).w - auckland.margin;
assert.ok(auckland.kerbHeight(s, k.side * (half + 0.3)) > KERB.height / 2, 'no kerb where there should be one');
assert.equal(auckland.kerbHeight(s, k.side * (half - 2)), 0, 'the road is not a kerb');
const rider = createCar(auckland, s, k.side * (half - 0.4));
let lifted = 0;
for (let i = 0; i < 120; i++) {
  stepCar(rider, { throttle: 0.3, brake: 0, steer: 0 }, auckland, DT);
  lifted = Math.max(lifted, Math.abs(rider.ride.roll));
}
assert.ok(lifted > 0.005, `two wheels on a kerb should lean the car: ${lifted}`);

/* ---- from a stop ---- */

// Brake reverses, throttle drives off, a parked car stays put, even on a hill.
let steepest = 0, hill = 0;
for (let at = 0; at < auckland.length; at += 10) {
  if (auckland.frame(at).grade > steepest) [steepest, hill] = [auckland.frame(at).grade, at];
}
for (const [track, at] of [[oval, 100], [auckland, hill]]) {
  const car = createCar(track, at);
  for (let i = 0; i < 120; i++) stepCar(car, { throttle: 0, brake: 0, steer: 0 }, track, DT);
  assert.ok(Math.hypot(car.vx, car.vz) < 0.05, 'a parked car should not creep');
  for (let i = 0; i < 240; i++) stepCar(car, { throttle: 0, brake: 1, steer: 0 }, track, DT);
  assert.ok(car.s < at - 1, 'brake at a standstill should reverse');
  placeCar(car, track, at);
  for (let i = 0; i < 264; i++) stepCar(car, { throttle: 1, brake: 0, steer: 0 }, track, DT);
  console.log(`0 to speed after 2.2 s${track === oval ? '' : ` up ${(steepest * 100).toFixed(0)}%`}:`, Math.round(Math.hypot(car.vx, car.vz) * 3.6), 'km/h');
}

// Put down just past the line, the clock waits for the line instead of counting from long ago.
const late = createLapTimer(oval.length, 200);
assert.equal(late.update(200.001, 5, DT), null);
assert.equal(late.start, null, `a lap started away from the line: ${late.start}`);

console.log('ok');
