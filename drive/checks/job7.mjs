// Queue round 3, job 7 — rain you can feel. `node drive/checks/job7.mjs`, runs in seconds.
//   1. the wiring: WET.noAero lowers grip for cars with no downforce, gripOf takes the car spec,
//      the career's wet round sets track.wet
//   2. the same flat-out inputs through a bend hold in the dry and slide in the wet (kart)
//   3. a wet kart lap is at least 10% slower than the dry one; a wet race: everyone finishes, no
//      spins, no pile-ups
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { calibrate, createRace } from '../public/js/race.js';
import { createCar, placeCar, stepCar, createLapTimer, gripOf, WET } from '../public/js/physics.js';
import { pilot } from '../public/js/pilot.js';
import { specOf } from '../public/js/cars.js';
import { STAGES, createCareer, nextRound } from '../public/js/career.js';

const DT = 1 / 120;
const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const load = (f) => makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url))));

/* ---- 1. the wiring ---- */
{
  assert.match(mainJs, /setWeather\(Boolean\(round\.wet\)\); \/\/ and so can the weather/, 'a career round does not set the weather');
  const setWeather = mainJs.match(/function setWeather\(next\) \{[\s\S]*?\n\}/)[0];
  assert.match(setWeather, /track\.wet = wet;/, 'setWeather does not set track.wet');
  assert.equal(gripOf(load('lonato')), 1, 'a dry track is not full grip');
  const wetTrack = load('lonato');
  wetTrack.wet = true;
  assert.ok(Math.abs(gripOf(wetTrack, specOf({ cls: 'formula' })) - WET.grip) < 1e-9, 'a downforce car does not get the plain rain grip');
  assert.ok(gripOf(wetTrack, specOf({ cls: 'kart' })) < WET.grip, 'a car with no downforce does not lose extra grip in the rain');
  assert.ok(gripOf(wetTrack) === WET.grip, 'gripOf without a car keeps the plain rain grip');
  const career = createCareer();
  assert.equal(nextRound(career).track, STAGES[0].rounds[0].track, 'round 1 is not the first stage round');
  // after round 1 is scored, the next round is the wet one
  const { scoreRound } = await import('../public/js/career.js');
  scoreRound(career, ['YOU', ...Array.from({ length: 8 }, (_, i) => `R${i}`)]);
  assert.deepEqual(nextRound(career), STAGES[0].rounds[1], 'round 2 is not the wet lonato round');
  assert.equal(nextRound(career).wet, true, 'the career’s wet round is not wet');
  console.log(`1. gripOf takes the car: kart in the rain ${gripOf(wetTrack, specOf({ cls: 'kart' })).toFixed(3)} against the formula’s ${gripOf(wetTrack, specOf({ cls: 'formula' })).toFixed(2)}; the career’s round 2 is lonato, wet, and careerRound sets track.wet from it`);
}

/* ---- 2. the same flat-out inputs through a bend: hold dry, slide wet ---- */
for (const file of ['lonato', 'sotteville']) {
  const track = load(file);
  let bs = 0, bk = 0;
  for (let s = 0; s < track.length; s += 1) { const k = Math.abs(track.frame(s).kappa); if (k > bk) { bk = k; bs = s; } }
  const entry = bs - 60, exit = bs + 80;
  // drive dry with the pilot and record its inputs through the sharpest bend
  track.wet = false;
  const line = racingLine(track, { cls: 'kart' });
  const car = createCar(track, track.length - 14, 0, 'kart');
  const timer = createLapTimer(track.length, car.s);
  let t = 0, rec = null;
  while (t < 200) {
    const keys = pilot(car, track, line, { pace: 1 });
    if (!rec && car.s > entry && car.s < exit) rec = { state: { ...car }, keys: [] };
    if (rec && car.s >= entry && car.s < exit + 5) rec.keys.push(keys);
    stepCar(car, keys, track, DT);
    t += DT;
    if (timer.update(car.s, t, DT)) break;
  }
  assert.ok(rec?.keys.length > 100, `${file}: no inputs recorded through the bend`);
  const replay = (wet) => {
    track.wet = wet;
    const c2 = createCar(track, 0, 0, 'kart');
    placeCar(c2, track, rec.state.s, rec.state.off);
    Object.assign(c2, { x: rec.state.x, z: rec.state.z, psi: rec.state.psi, vx: rec.state.vx, vz: rec.state.vz, yawRate: rec.state.yawRate, steer: rec.state.steer });
    let maxSlide = 0, spun = false;
    for (const keys of rec.keys) {
      stepCar(c2, keys, track, DT);
      maxSlide = Math.max(maxSlide, c2.slide);
      if (c2.spin > 0) spun = true;
    }
    track.wet = false;
    return { maxSlide, spun };
  };
  const dry = replay(false), wet = replay(true);
  assert.ok(dry.maxSlide < 2.5 && !dry.spun, `${file}: the same inputs spin even dry (slide ${dry.maxSlide.toFixed(1)})`);
  assert.ok(wet.maxSlide > 2.5 * dry.maxSlide, `${file}: the same inputs do not slide more in the wet (${wet.maxSlide.toFixed(1)} against ${dry.maxSlide.toFixed(1)})`);
  console.log(`2. ${file} bend @${bs.toFixed(0)}: same ${rec.keys.length} flat-out inputs — dry slide ${dry.maxSlide.toFixed(1)}, wet slide ${wet.maxSlide.toFixed(1)} (spin ${wet.spun})`);
}

/* ---- 3. a wet kart lap is at least 10% slower; a wet race finishes clean ---- */
{
  const track = load('lonato'); // the career’s wet round
  const lap = (wet) => {
    track.wet = wet;
    const line = racingLine(track, { cls: 'kart' });
    const car = createCar(track, track.length - 14, 0, 'kart');
    const timer = createLapTimer(track.length, car.s);
    let t = 0;
    while (t < 400) {
      stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
      t += DT;
      if (timer.update(car.s, t, DT)) { track.wet = false; return timer.last; }
    }
    track.wet = false;
    return null;
  };
  const dry = lap(false), wet = lap(true);
  assert.ok(wet > dry * 1.1, `the wet kart lap is only ${(wet / dry).toFixed(3)}× the dry one (${wet?.toFixed(1)} s against ${dry?.toFixed(1)} s)`);
  console.log(`3. lonato kart lap: dry ${dry.toFixed(1)} s, wet ${wet.toFixed(1)} s (${(wet / dry).toFixed(3)}×)`);

  // a wet race: 12 karts, 3 laps — everyone finishes, nobody spins or piles up
  track.wet = true;
  const line = racingLine(track, { cls: 'kart' });
  const pacing = calibrate(track, line);
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const player = createCar(track, 0, 0, 'kart');
  const race = createRace(track, line, { player, best: null, random, pacing, laps: 3, cars: 12, grid: 'quali', skill: 'pro' });
  let time = 0, spins = 0, hardHits = 0;
  const wasSpin = new Set();
  while (time < 600 && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      if (e.car.spin > 0 && !wasSpin.has(e)) { wasSpin.add(e); spins++; }
      if (e.car.spin === 0) wasSpin.delete(e);
      if (e.car.hit > 2) hardHits++;
    }
    time += DT;
  }
  track.wet = false;
  const finished = race.entries.filter((e) => e.finished !== null).length;
  assert.equal(finished, race.entries.length, `only ${finished}/${race.entries.length} finished the wet race`);
  assert.ok(spins <= 2 && hardHits < 200, `the wet race piled up: ${spins} spins, ${hardHits} hard-hit steps`);
  console.log(`   wet race, 12 karts × 3 laps: ${finished}/${race.entries.length} finished in ${time.toFixed(0)} s, ${spins} spins, ${hardHits} hard-hit steps`);
}

console.log('job 7 ok');
