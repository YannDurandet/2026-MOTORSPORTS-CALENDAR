// Race rules. `node drive/checks/race-rules.mjs`, runs in seconds.
//   1. in a race the panel's BEST is this race's quickest lap, so it is never slower than LAST
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeOval } from '../public/js/track.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { pilot } from '../public/js/pilot.js';
import { createRace, calibrate, MIXES } from '../public/js/race.js';

const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');

/* ---- 1. BEST in a race ---- */
// main.js needs a page, so this checks its wiring as written (as test.mjs does)
assert.match(mainJs, /const quickest = race \? race\.you\.best : best;/, 'BEST in a race is not the race\'s own best lap');
assert.match(mainJs, /running\.you\.best === null \|\| lap < running\.you\.best\)\) running\.you\.best = lap/, 'your race laps no longer set your best');
console.log('1. BEST: the race\'s quickest lap in a race, the record otherwise');

/* ---- 2. the flag: once the winner is home, every car finishes at its next line crossing ---- */
const oval = makeOval(), line = racingLine(oval, { cls: 'gt' }), DT = 1 / 120;
let seed = 5;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const player = createCar(oval, 0, 0, 'gt');
const race = createRace(oval, line, { player, best: null, random, pacing: calibrate(oval, line), laps: 4, cars: 9, grid: 9, skill: 'pro' });
const you = race.you;
for (let t = 0; t < 900 && race.entries.some((e) => e.finished === null); t += DT) {
  stepCar(player, pilot(player, oval, line, { limit: 28 }), oval, DT); // you, crawling: lapped
  const lap = you.timer.update(player.s, t, DT);
  if (lap && (you.best === null || lap < you.best)) you.best = lap;
  race.step(DT, t);
}
const order = race.standings(), winner = order[0];
assert.ok(race.entries.every((e) => e.finished !== null), 'a car never took the flag');
assert.equal(winner.done, 4);
for (const e of race.entries) assert.ok(e.finished - winner.finished < 1.6 * e.best, `${e.name} ran on after the flag`);
assert.ok(you.done < 4, 'the crawling car was not flagged short');
assert.equal(order.at(-1), you, 'the lapped car is not last');
for (let i = 1; i < order.length; i++) {
  const a = order[i - 1], b = order[i];
  assert.ok(a.done > b.done || (a.done === b.done && a.finished <= b.finished), 'order is not laps, then time');
  assert.ok(race.expected(a, 900) <= race.expected(b, 900), `the results sort ${b.name} over ${a.name}`);
}
assert.equal(Math.floor(race.gap(winner, you) / winner.best), 4 - you.done, 'laps down do not add up');
console.log(`2. flag: ${race.entries.length} cars home, winner ${winner.done} laps, you ${you.done}`);

/* ---- 3. two classes: half the field each, you counted in yours ---- */
for (const cls of ['prototype', 'gt']) {
  for (const cars of [9, 40]) {
    const you = createCar(oval, 0, 0, cls);
    const grid = createRace(oval, racingLine(oval, { cls }), { player: you, random, laps: 2, cars, grid: 'random', mix: MIXES['prototype+gt'], lines: {} });
    const protos = grid.entries.filter((e) => e.car.cls === 'prototype').length;
    assert.equal(protos, Math.ceil(cars / 2), `${cls} in ${cars}: ${protos} prototypes`);
    assert.equal(grid.entries.length, cars);
  }
}
console.log('3. grid: half each, from either car of the pair');
