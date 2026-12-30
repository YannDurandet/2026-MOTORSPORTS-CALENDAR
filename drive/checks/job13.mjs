// Queue round 3, job 13 — cross-class races. `node drive/checks/job13.mjs`
// Each pair from MIXES races 10 laps with 40 cars: everyone must finish, the quicker class must
// lap the slower one, wall hits must stay near a single-class race, and every car must carry a
// place within its class as well as overall.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { TRACKS } from '../public/js/tracks.js';
import { racingLine } from '../public/js/line.js';
import { createRace, calibrate, lineTime, MIXES } from '../public/js/race.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { clamp } from '../public/js/track.js';

// ring is long enough that ten laps of class difference is more than a lap for the car pairs; the
// rental kart is so slow that its pair races on the short hamptondowns instead
const PAIR_TRACK = { 'kart+rental': 'hamptondowns' };
const DT = 1 / 120;
const LAPS = 10, CARS = 40;

function runRace(id, mix, seed = 7, clsOverride = null) {
  const track = makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/${TRACKS[id].data}`, import.meta.url))));
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cls = clsOverride ?? (mix ? mix[0] : 'formula'); // you take the quicker class
  const line = racingLine(track, { cls });
  const pacing = calibrate(track, line);
  const player = createCar(track, 0, 0, cls);
  // a pilot's lap of your own, so you grid with your class rather than behind the slower one
  const race = createRace(track, line, { player, best: pacing.a + pacing.b, random, pacing, laps: LAPS, cars: CARS, grid: 'quali', mix });
  race.you.pace = clamp(pacing.b / Math.max(1, lineTime(track, line) - pacing.a), 0.6, 1.04);
  const slow = mix ? mix[1] : cls;
  const slowLine = mix ? racingLine(track, { cls: slow }) : line;
  const cap = Math.max(900, 1.35 * LAPS * lineTime(track, slowLine)); // the slowest class sets the clock
  let time = 0, hits = 0, spins = 0;
  const lastHit = {}, spinning = new Set();
  while (time < cap && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      assert.ok([e.car.x, e.car.z, e.car.vx, e.car.vz].every(Number.isFinite), `bad number in the race at ${time.toFixed(1)} s`);
      if (e.car.hit > 2 && !(time - (lastHit[e.name] ?? -9) < 0.5)) { hits++; lastHit[e.name] = time; }
      if (e.car.spin > 0 && !spinning.has(e)) spins++;
      if (e.car.spin > 0) spinning.add(e); else spinning.delete(e);
    }
    time += DT;
  }
  return { race, hits, spins, slowLap: lineTime(track, slowLine) };
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

for (const [name, mix] of Object.entries(MIXES)) {
  const id = PAIR_TRACK[name] ?? 'ring';
  const { race, hits, spins, slowLap } = runRace(id, mix);
  const [fast, slow] = mix;
  const clsOf = (e) => e.cls ?? race.you.cls;
  assert.equal(race.entries.length, CARS, `${name}: not a 40-car field`);
  assert.ok(race.entries.every((e) => e.finished !== null), `${name}: someone never finished`);
  assert.ok(race.entries.every((e) => (e.car.cls) === clsOf(e)), `${name}: a rival is not driving its own class's car`);
  // the quicker class laps the slower: the middle of the quick class finishes a slow lap ahead of
  // the middle of the slow one
  const fastT = race.entries.filter((e) => clsOf(e) === fast).map((e) => e.finished);
  const slowT = race.entries.filter((e) => clsOf(e) === slow).map((e) => e.finished);
  const lapped = median(slowT) - median(fastT);
  assert.ok(lapped > 0.9 * slowLap, `${name}: the quicker class did not lap the slower (${lapped.toFixed(1)} s vs a ${slowLap.toFixed(1)} s lap)`);
  // the quicker class grids ahead: every fast-class rival's slot is ahead of every slow-class one
  // (you start where your pace puts you, so you are left out of this)
  const fastSlots = race.entries.filter((e) => !e.you && clsOf(e) === fast).map((e) => e.slot);
  const slowSlots = race.entries.filter((e) => !e.you && clsOf(e) === slow).map((e) => e.slot);
  assert.ok(Math.max(...fastSlots) < Math.min(...slowSlots), `${name}: the quicker class is not gridded ahead`);
  // positions per class and overall: class places run 1..n in finishing order within the class
  for (const cls of [fast, slow]) {
    const inClass = race.entries.filter((e) => clsOf(e) === cls).sort((a, b) => a.finished - b.finished);
    inClass.forEach((e, i) => assert.equal(e.classPlace, i + 1, `${name}: ${e.name}'s place in ${cls} is wrong`));
  }
  for (let i = 1; i < race.entries.length; i++) {
    const order = race.standings();
    assert.ok(order[i].finished >= order[i - 1].finished && order[i].place === i + 1, `${name}: the overall order is wrong`);
  }
  // wall hits near single-class races of the same size: the two classes on their own, added up
  const single = runRace(id, null, 7, fast).hits + runRace(id, null, 7, slow).hits;
  assert.ok(hits <= single + 8, `${name}: wall hits ${hits} against ${single} in single-class races`);
  console.log(`  ${name} on ${id}: ${CARS} cars, ${hits} wall hits (single-class ${single}), ${spins} spins, `
    + `quicker class laps the slower by ${lapped.toFixed(1)} s (a ${slowLap.toFixed(1)} s lap)`);
}
console.log('job 13 ok');
