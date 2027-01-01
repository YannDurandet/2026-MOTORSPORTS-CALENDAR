// Grass is slippery, and the phone's driving help gets a lazy driver round. node drive/checks/feel.mjs
import assert from 'node:assert/strict';
import { createCar, stepCar, createLapTimer } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { assist } from '../public/js/pilot.js';
import { load } from '../tools/pace.mjs';

const DT = 1 / 120, ring = load('ring');
const half = (s) => ring.frame(s).w - ring.margin;

// 30 m/s, brake for one second: how much comes off; then flat out on full lock: does it go round
const on = (off) => {
  const car = createCar(ring, 100, off);
  [car.vx, car.vz] = [Math.sin(car.psi) * 30, Math.cos(car.psi) * 30];
  return car;
};
const braked = (off) => {
  const car = on(off);
  for (let i = 0; i < 120; i++) stepCar(car, { throttle: 0, brake: 1, steer: 0 }, ring, DT);
  return 30 - Math.hypot(car.vx, car.vz);
};
const swung = (off, input) => {
  const car = on(off), was = car.psi;
  for (let i = 0; i < 90; i++) stepCar(car, input, ring, DT);
  return { turned: Math.abs(car.psi - was), spun: car.spin > 0 };
};
const [road, grass] = [braked(0), braked(half(100) + 3)];
assert.ok(grass < road * 0.75, `braking on grass takes off ${grass.toFixed(1)} m/s, on the road ${road.toFixed(1)}`);
assert.equal(swung(half(100) + 3, { throttle: 0, brake: 0, steer: 0 }).spun, false, 'straight and off the pedals it does not spin');

// a driver who only holds the accelerator, with and without the help
const lap = (id, helped) => {
  const track = load(id), line = racingLine(track, { cls: 'prototype' }), car = createCar(track, track.length - 14, 0, 'prototype');
  const timer = createLapTimer(track.length, car.s);
  let hits = 0, was = false;
  for (let t = 0; t < 400; t += DT) {
    const keys = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
    stepCar(car, helped && Math.hypot(car.vx, car.vz) >= 6 ? assist(keys, car, track, line) : keys, track, DT);
    if (car.hit > 0 && !was) hits++;
    was = car.hit > 0;
    const done = timer.update(car.s, t, DT);
    if (done) return { time: done, hits };
  }
  return { time: null, hits };
};
const out = {};
for (const id of ['oval', 'ring', 'lisbon', 'nice', 'london', 'rio', 'paris', 'tokyo']) {
  const helped = lap(id, true);
  out[id] = `${helped.time?.toFixed(1)} s, ${helped.hits} hits`;
  assert.ok(helped.time, `${id}: the help does not get round`);
  assert.ok(helped.hits <= 2, `${id}: ${helped.hits} times into the barrier with the help on`);
}
// hands off at speed on the straight, away from the racing line: it leaves you where you are
{
  const line = racingLine(ring, { cls: 'prototype' }), s = 100;
  const off = line.near(s).off > 0 ? -3 : 3, car = createCar(ring, s, off, 'prototype');
  [car.vx, car.vz] = [Math.sin(car.psi) * 30, Math.cos(car.psi) * 30];
  for (let i = 0; i < 180; i++) stepCar(car, assist({ throttle: 1, brake: 0, steer: 0 }, car, ring, line), ring, DT);
  assert.ok(Math.abs(car.off - off) < 1.5, `the help moved the car from ${off} m to ${car.off.toFixed(1)} m across the road`);
}
console.log('ok: braking on grass', grass.toFixed(1), 'vs road', road.toFixed(1), 'm/s a second; hands off with the help:', out);
