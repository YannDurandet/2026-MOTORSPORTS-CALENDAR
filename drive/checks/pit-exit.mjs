// A 40-car oval race with its pit stops (switched off in the game for now, race.js STOPS): no car comes back at a standstill, and the straight after
// the line does not pile up. `node drive/checks/pit-exit.mjs`, about a minute.
import assert from 'node:assert/strict';
import { makeOval } from '../public/js/track.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { createRace, calibrate, MIXES } from '../public/js/race.js';

const oval = makeOval(), line = racingLine(oval, { cls: 'prototype' }), DT = 1 / 120;
let seed = 5;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const player = createCar(oval, 0, 0, 'prototype');
const mix = Object.values(MIXES).find((pair) => pair.includes('gt'));
const race = createRace(oval, line, { player, best: null, random, pacing: calibrate(oval, line), laps: 16, cars: 40, grid: 20, skill: 'pro', mix, stops: true });
const pitting = new Set(), was = new Set();
let stops = 0, slowest = Infinity, trouble = 0;
for (let t = 0; t < 2000 && race.entries.some((e) => e.finished === null); t += DT) {
  stepCar(player, race.auto(race.you, DT, t), oval, DT);
  if (race.you.timer.update(player.s, t, DT)) race.crossed(race.you, t);
  race.step(DT, t);
  for (const entry of race.entries) {
    const speed = Math.hypot(entry.car.vx, entry.car.vz);
    if (entry.pitting) pitting.add(entry);
    else if (pitting.delete(entry) && entry.finished === null) {
      stops++;
      slowest = Math.min(slowest, speed);
    }
    // a car newly spun or crawling in the 300 m after the line, from the fourth lap on
    const bad = !entry.pitting && entry.finished === null && entry.timer.laps >= 4 && entry.car.s < 300 && (entry.car.spin > 0 || speed < 25);
    if (bad && !was.has(entry)) trouble++;
    if (bad) was.add(entry);
    else was.delete(entry);
  }
}
assert.ok(stops >= 30, `only ${stops} stops`);
assert.ok(slowest > 30, `a car came back from its stop at ${slowest.toFixed(0)} m/s`);
assert.ok(trouble < 30, `${trouble} cars in trouble just after the line`);
console.log(`ok: ${stops} stops, the slowest rejoin ${slowest.toFixed(0)} m/s, ${trouble} in trouble after the line`);
