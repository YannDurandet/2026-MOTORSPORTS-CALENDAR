// The start. `node drive/checks/start.mjs`, about a minute a track, or one of them: `start.mjs lisbon`.
// Forty cars off the line at Nice: cars in the start's two columns take the bends at the speed of
// the road they are on, not the racing line's, so the first corners are no longer a car park.
// And at Lisbon a rival whose back steps out of a bend takes off some lock: kept on full lock one
// car went round at the exit and a dozen stopped behind it.
import assert from 'node:assert/strict';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { createRace, calibrate } from '../public/js/race.js';
import { load, seeded } from '../tools/pace.mjs';

const DT = 1 / 120;
// the most rivals brought to a stop per race: Lisbon was 8 on these three starts, now none
const MOST = { nice: 10, lisbon: 4 };
for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(MOST)) {
  const track = load(id), line = racingLine(track, { cls: 'prototype' }), pacing = calibrate(track, line);
  const stopped = new Set(), seeds = [5, 11, 23];
  for (const seed of seeds) {
    const player = createCar(track, 0, 0, 'prototype');
    const race = createRace(track, line, { player, random: seeded(seed), pacing, laps: 3, cars: 40, grid: 40 });
    for (let t = 0; t < 60; t += DT) {
      stepCar(player, race.auto(race.you, DT, t), track, DT);
      race.you.timer.update(player.s, t, DT);
      race.step(DT, t);
      for (const e of race.entries) if (!e.you && t > 8 && Math.hypot(e.car.vx, e.car.vz) < 5) stopped.add(`${seed} ${e.name}`);
    }
  }
  const each = stopped.size / seeds.length;
  console.log(`start at ${id}: rivals brought to a stop per race`, each.toFixed(1));
  assert.ok(each < MOST[id], `the field piles up at the start again at ${id}`);
}
