// Grass is slippery, and the phone's driving help gets a lazy driver round. node drive/checks/feel.mjs
import assert from 'node:assert/strict';
import { createCar, stepCar, createLapTimer } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { pilot, assist } from '../public/js/pilot.js';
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
    stepCar(car, helped && Math.hypot(car.vx, car.vz) >= 6 ? assist(keys, pilot(car, track, line, { pace: 0.92 })) : keys, track, DT);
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
console.log('ok: braking on grass', grass.toFixed(1), 'vs road', road.toFixed(1), 'm/s a second; hands off with the help:', out);
