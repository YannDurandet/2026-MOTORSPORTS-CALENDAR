// The start. `node drive/checks/start.mjs`, about a minute.
// Forty cars off the line at Nice: cars in the start's two columns take the bends at the speed of
// the road they are on, not the racing line's, so the first corners are no longer a car park.
import assert from 'node:assert/strict';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { createRace, calibrate } from '../public/js/race.js';
import { load, seeded } from '../tools/pace.mjs';

const track = load('nice'), line = racingLine(track, { cls: 'prototype' }), pacing = calibrate(track, line), DT = 1 / 120;
const stopped = new Set();
let runs = 0;
for (const seed of [5, 11, 23]) {
  const player = createCar(track, 0, 0, 'prototype');
  const race = createRace(track, line, { player, random: seeded(seed), pacing, laps: 3, cars: 40, grid: 40 });
  for (let t = 0; t < 60; t += DT) {
    stepCar(player, race.auto(race.you, DT, t), track, DT);
    race.you.timer.update(player.s, t, DT);
    race.step(DT, t);
    for (const e of race.entries) if (!e.you && t > 8 && Math.hypot(e.car.vx, e.car.vz) < 5) stopped.add(`${seed} ${e.name}`);
  }
  runs++;
}
console.log('start at Nice: rivals brought to a stop per race', (stopped.size / runs).toFixed(1));
assert.ok(stopped.size / runs < 10, 'the field piles up at the start again');
