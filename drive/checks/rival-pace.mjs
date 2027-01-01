// Rival pace. `node drive/checks/rival-pace.mjs`, runs in seconds.
// On Pro and Legend the rivals drive a quicker car than yours, and it shows in the lap.
import assert from 'node:assert/strict';
import { createCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { createRace, calibrate, BOOST } from '../public/js/race.js';
import { load, seeded } from '../tools/pace.mjs';

const track = load('oval'), line = racingLine(track, { cls: 'gt' }), pacing = calibrate(track, line);
for (const skill of Object.keys(BOOST)) {
  const race = createRace(track, line, { player: createCar(track, 0, 0, 'gt'), random: seeded(5), pacing, cars: 9, laps: 3, skill });
  assert.equal(race.you.car.boost ?? 1, 1, 'your car was given a boost');
  for (const e of race.entries) if (!e.you) assert.equal(e.car.boost, BOOST[skill], `${e.name} on ${skill}`);
}
assert.ok(BOOST.rookie === 1 && BOOST.pro > 1 && BOOST.legend > BOOST.pro);
console.log('rival pace: boost', BOOST);
