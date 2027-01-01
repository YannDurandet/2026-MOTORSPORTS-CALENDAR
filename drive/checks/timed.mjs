// A timed race: the time and a lap more. `node drive/checks/timed.mjs`
import assert from 'node:assert/strict';
import { makeOval } from '../public/js/track.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { pilot } from '../public/js/pilot.js';
import { createRace, calibrate } from '../public/js/race.js';

const track = makeOval(), line = racingLine(track, { cls: 'gt' }), STEP = 1 / 120;
let seed = 5;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const player = createCar(track, 0, 0, 'gt');
const minutes = 5, race = createRace(track, line, { player, best: null, random, pacing: calibrate(track, line), minutes, cars: 9, grid: 9, skill: 'pro' });
assert.equal(race.laps, Infinity);
let time = 0, called = null;
for (; time < 900; time += STEP) {
  stepCar(player, pilot(player, track, line, { limit: 45 }), track, STEP);
  if (race.you.timer.update(player.s, time, STEP)) race.crossed(race.you, time);
  race.step(STEP, time);
  if (called === null && race.laps !== Infinity) {
    called = time;
    assert.ok(time >= minutes * 60, 'not before the time is up');
    assert.ok(race.entries.every((e) => e.finished === null), 'nobody is flagged as it is called');
  }
  if (race.entries.every((e) => e.finished !== null)) break;
}
const order = race.standings();
assert.ok(called !== null, 'the last lap is called');
assert.equal(order[0].done, race.laps, 'the winner does the called lap');
assert.ok(order[0].finished > called, 'one more lap after the call');
assert.ok(order.every((e) => e.finished !== null && e.done <= race.laps), 'everyone is flagged');
console.log(`ok: ${minutes} min race, flag after ${race.laps} laps at ${order[0].finished.toFixed(0)} s (called at ${called.toFixed(0)} s)`);
