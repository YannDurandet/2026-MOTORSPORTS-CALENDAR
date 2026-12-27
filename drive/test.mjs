// Drives the oval without a browser and checks the basics: `node drive/test.mjs`.
import assert from 'node:assert/strict';
import { makeOval, wrapAngle, clamp } from './public/js/track.js';
import { CAR, createCar, placeCar, stepCar, createLapTimer } from './public/js/physics.js';

const DT = 1 / 120;

// Keeps to the middle of the road, flat out.
function autopilot(car, track) {
  const look = 12 + Math.hypot(car.vx, car.vz) * 0.25;
  const aim = track.point(car.s + look, 0);
  const off = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - car.psi);
  return { throttle: 1, brake: 0, steer: clamp(off * 5, -1, 1) };
}

function run(track, seconds) {
  const car = createCar(track, track.length - 14);
  const timer = createLapTimer(track.length, car.s);
  const out = { laps: [], top: 0, hits: 0, wide: 0, slowest: Infinity };
  for (let t = 0; t < seconds; t += DT) {
    stepCar(car, autopilot(car, track), track, DT);
    assert.ok([car.x, car.z, car.psi, car.vx, car.vz].every(Number.isFinite), `bad number at ${t.toFixed(1)}s`);
    const lap = timer.update(car.s, t, DT);
    if (lap) out.laps.push(lap);
    const speed = Math.hypot(car.vx, car.vz);
    out.top = Math.max(out.top, speed);
    if (car.hit > 1) out.hits++;
    out.wide = Math.max(out.wide, Math.abs(car.off));
    if (t > 10) out.slowest = Math.min(out.slowest, speed);
  }
  return out;
}

const oval = makeOval();

// The loop closes.
const gap = Math.hypot(oval.point(0).x - oval.point(oval.length - 0.001).x, oval.point(0).z - oval.point(oval.length - 0.001).z);
assert.ok(gap < 0.01, `oval does not close: ${gap} m`);
const banks = [0, oval.length / 4].map((s) => Math.round((oval.frame(s).bank * 180) / Math.PI));
assert.deepEqual(banks, [4, 24], `banking on the straight and in the turn: ${banks}`);

const banked = run(oval, 100);
console.log('banked', { length: Math.round(oval.length), laps: banked.laps.map((l) => +l.toFixed(2)), topKmh: Math.round(banked.top * 3.6), slowestKmh: Math.round(banked.slowest * 3.6), hits: banked.hits, widest: +banked.wide.toFixed(2) });
assert.ok(banked.laps.length >= 3, 'laps were not counted');
assert.ok(banked.laps.every((l) => l > 15 && l < 32), 'lap times are off');
assert.ok(banked.top * 3.6 > 280, 'too slow on the straight');
assert.equal(banked.hits, 0, 'the middle of the road should not reach a barrier');

// Banking has to earn its keep: flat, the same corners can't be taken flat out.
const flat = run(makeOval({ turnBank: 0, straightBank: 0 }), 100);
console.log('flat', { laps: flat.laps.map((l) => +l.toFixed(2)), slowestKmh: Math.round(flat.slowest * 3.6), hits: flat.hits });
assert.ok(flat.hits > 0 || flat.laps[1] > banked.laps[1] + 2, 'banking makes no difference');

// Barriers hold: full speed straight at each side, at several places.
for (let s = 0; s < oval.length; s += 97) {
  for (const sign of [-1, 1]) {
    const car = createCar(oval, s);
    car.psi = wrapAngle(car.psi - sign * 1.1);
    car.vx = Math.sin(car.psi) * 80;
    car.vz = Math.cos(car.psi) * 80;
    for (let i = 0; i < 240; i++) {
      stepCar(car, { throttle: 1, brake: 0, steer: 0 }, oval, DT);
      assert.ok(Math.abs(car.off) <= oval.edge - CAR.radius + 0.05, `through the barrier at s=${s}: off=${car.off}`);
    }
  }
}

// Put down just past the line, the clock waits for the line instead of counting from long ago.
const late = createLapTimer(oval.length, 200);
assert.equal(late.update(200.001, 5, DT), null);
assert.equal(late.start, null, `a lap started away from the line: ${late.start}`);

// From a stop: brake reverses, throttle drives off, a parked car stays put.
const car = createCar(oval, 100);
for (let i = 0; i < 120; i++) stepCar(car, { throttle: 0, brake: 0, steer: 0 }, oval, DT);
assert.ok(Math.hypot(car.vx, car.vz) < 0.05, 'a parked car should not creep');
for (let i = 0; i < 240; i++) stepCar(car, { throttle: 0, brake: 1, steer: 0 }, oval, DT);
assert.ok(car.s < 99, 'brake at a standstill should reverse');
placeCar(car, oval, 100);
for (let i = 0; i < 264; i++) stepCar(car, { throttle: 1, brake: 0, steer: 0 }, oval, DT);
console.log('0 to speed after 2.2s:', Math.round(Math.hypot(car.vx, car.vz) * 3.6), 'km/h');

console.log('ok');
