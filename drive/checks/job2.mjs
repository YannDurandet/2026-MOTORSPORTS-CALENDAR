// Queue round 3, job 2 — rivals that can fight. `node drive/checks/job2.mjs`, runs in seconds.
//   1. the rivals' aim is the calibrated pilot lap (or your best if quicker), not the line's time
//   2. a simulated driver 4% quicker than the pilot wins career race 1 on Sotteville by under 5 s
//      over 3 laps, and by less in race 2 (the field adapts)
//   3. a win by a lot moves the saved pace, and the next race's field aims come down by it
//   4. wall hits do not go up (race-shaped sims on the walled tracks)
//   5. old careers and seasons (without the saved pace) still load
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack, clamp } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { calibrate, createRace, lineTime, adaptPace, PACE_MAX, SKILLS } from '../public/js/race.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { STAGES, createCareer, rulesOf, restoreCareer } from '../public/js/career.js';
import { createSeason, restore } from '../public/js/season.js';
import { onMenu } from '../public/js/tracks.js';
import { CARS } from '../public/js/cars.js';

const DT = 1 / 120;
const load = (f) => makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url))));
const sotteville = load('sotteville');

/** A race run in the sim: the player driven by the rivals' own rules at `playerPace`. */
function runRace(track, cls, { best, laps, skill, cars, off = 0, playerPace, grid = 'quali', seed = 7 }) {
  const line = racingLine(track, { cls });
  const pacing = calibrate(track, line);
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const player = createCar(track, 0, 0, cls);
  const race = createRace(track, line, { player, best, random, pacing, laps, cars, grid, skill, off });
  race.you.pace = playerPace;
  let time = 0, hits = 0, spins = 0;
  const lastHit = {}, spinning = new Set();
  while (time < 900 && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      if (e.car.hit > 2 && !(time - (lastHit[e.name] ?? -9) < 0.5)) { hits++; lastHit[e.name] = time; }
      if (e.car.spin > 0 && !spinning.has(e)) spins++;
      if (e.car.spin > 0) spinning.add(e); else spinning.delete(e);
    }
    time += DT;
  }
  const order = race.standings();
  const you = order.findIndex((e) => e.you) + 1;
  return {
    race, order, you, hits, spins, line, pacing,
    pilotLap: pacing.a + pacing.b,
    margin: order[1] ? order[1].finished - race.you.finished : null,
    gapPerLap: race.you.finished === null || !order.some((e) => !e.you && e.finished !== null)
      ? null
      : (Math.min(...race.entries.filter((e) => !e.you && e.finished !== null).map((e) => e.finished)) - race.you.finished) / laps,
  };
}

/* ---- 1. the aim is the pilot's lap (or your best), not the line's time ---- */
{
  const line = racingLine(sotteville, { cls: 'rental' });
  const pacing = calibrate(sotteville, line);
  const pilot = pacing.a + pacing.b;
  const r = runRace(sotteville, 'rental', { best: null, laps: 3, skill: 'rookie', cars: 9, playerPace: 1 });
  const fab = r.race.entries.find((e) => e.name === 'FAB');
  const expected = 0.993 * SKILLS.rookie * pilot;
  assert.ok(Math.abs(fab.aim - expected) < 0.6, `FAB aims ${fab.aim.toFixed(2)}, expected ~${expected.toFixed(2)} (share × skill × pilot lap ${pilot.toFixed(2)})`);
  assert.ok(fab.aim < lineTime(sotteville, line) * 0.993 * SKILLS.rookie, 'the aim is still on the line’s time, not the pilot’s lap');
  const quick = runRace(sotteville, 'rental', { best: pilot * 0.96, laps: 3, skill: 'rookie', cars: 9, playerPace: 1 });
  const fab2 = quick.race.entries.find((e) => e.name === 'FAB');
  assert.ok(Math.abs(fab2.aim - 0.993 * SKILLS.rookie * pilot * 0.96) < 0.6, 'a quicker best lap does not set the aim');
  console.log(`1. aim on the pilot lap: FAB aims ${fab.aim.toFixed(2)} (pilot ${pilot.toFixed(2)}, line time ${lineTime(sotteville, line).toFixed(2)}), or ${fab2.aim.toFixed(2)} with a best of 0.96×pilot`);
}

/* ---- 2. the check: a driver 4% quicker than the pilot, career races 1 and 2 on Sotteville ---- */
{
  const career = createCareer();
  const margins = [];
  for (let i = 0; i < 2; i++) {
    const round = STAGES[0].rounds[i];
    sotteville.wet = Boolean(round.wet);
    const line = racingLine(sotteville, { cls: 'rental' });
    const pacing = calibrate(sotteville, line);
    const best = (pacing.a + pacing.b) * 0.96; // 4% quicker than the pilot
    const rules = rulesOf(career, 'quali');
    const off = career.pace ?? 0; // main.js adds the saved pace to the rules as `off`
    const r = runRace(sotteville, 'rental', { best, laps: rules.laps, skill: rules.skill, cars: rules.cars, off, playerPace: 1.04, seed: 7 });
    assert.equal(r.you, 1, `race ${i + 1}: the quick driver should win (P${r.you})`);
    margins.push(r.margin);
    console.log(`2. career race ${i + 1} (${round.wet ? 'wet' : 'dry'}, ${rules.laps} laps, off=${off.toFixed(2)}): P${r.you}, win margin ${r.margin.toFixed(2)} s, hits ${r.hits}`);
    assert.ok(r.hits === 0, `race ${i + 1}: ${r.hits} wall hits on Sotteville`);
    adaptPace(career, r.gapPerLap); // as score() in main.js does
    sotteville.wet = false;
  }
  assert.ok(margins[0] < 5, `race 1 won by ${margins[0].toFixed(2)} s, not under 5 s`);
  assert.ok(margins[1] < margins[0], `race 2 won by ${margins[1].toFixed(2)} s, not less than race 1's ${margins[0].toFixed(2)} s`);
  assert.ok(career.pace > 0, 'the field’s pace was not moved after the win');
  console.log(`2. check: race 1 by ${margins[0].toFixed(2)} s (< 5), race 2 by ${margins[1].toFixed(2)} s (< race 1); saved pace ${career.pace.toFixed(2)} s/lap`);
}

/* ---- 3. a win by a lot moves the saved pace, and the next race's aims come down by it ---- */
{
  sotteville.wet = false;
  const line = racingLine(sotteville, { cls: 'rental' });
  const pacing = calibrate(sotteville, line);
  const best = (pacing.a + pacing.b) * 0.96;
  const r1 = runRace(sotteville, 'rental', { best, laps: 3, skill: 'rookie', cars: 9, off: 0, playerPace: 1.04, seed: 7 });
  const career = createCareer();
  // a win by 12 s over 3 laps, as score() in main.js reads it: 4 s a lap to the fastest rival
  adaptPace(career, 4);
  assert.ok(career.pace >= 3, `a win by a lot must move the pace clearly (got ${career.pace})`);
  const clamped = adaptPace(createCareer(), 100);
  assert.ok(clamped <= 6 && clamped >= 3, `the pace is clamped (got ${clamped})`);
  const r2 = runRace(sotteville, 'rental', { best, laps: 3, skill: 'rookie', cars: 9, off: career.pace, playerPace: 1.04, seed: 7 });
  const fab1 = r1.race.entries.find((e) => e.name === 'FAB');
  const fab2 = r2.race.entries.find((e) => e.name === 'FAB');
  console.log(`3. a 12 s win -> saved pace ${career.pace.toFixed(2)} s/lap; FAB aim ${fab1.aim.toFixed(2)} -> ${fab2.aim.toFixed(2)} (down ${(fab1.aim - fab2.aim).toFixed(2)}), pace ${fab1.pace.toFixed(3)} -> ${fab2.pace.toFixed(3)} (cap ${PACE_MAX})`);
  assert.ok(Math.abs((fab1.aim - fab2.aim) - career.pace) < 0.6, 'the next race’s aims did not come down by the saved pace');
  assert.ok(fab2.pace >= fab1.pace, 'the next race’s field is not asked to be quicker');
  // and a lost race eases the field back
  const eased = adaptPace(createCareer(), -4);
  assert.ok(eased <= -3, `a lost race must ease the field (got ${eased})`);
}

/* ---- 4. wall hits do not go up (race-shaped sims, no best lap: the field at the pilot’s lap) ---- */
{
  let worst = 0;
  for (const [file, cls, laps] of [['wellington', 'formula', 3], ['london', 'formula', 3], ['paris', 'gt', 3], ['domain', 'formula', 3], ['tokyo', 'formula', 3], ['ring', 'formula', 3]]) {
    const track = load(file);
    const r = runRace(track, cls, { best: null, laps, skill: 'pro', cars: 9, playerPace: 1.04, seed: 7 });
    worst = Math.max(worst, r.hits);
    console.log(`4. ${file} ${cls}: hits ${r.hits}, spins ${r.spins}, spread ${(r.order.at(-1).finished - r.order[0].finished).toFixed(1)} s`);
    assert.ok(r.hits < 20, `${file}: ${r.hits} wall hits (the race test allows 20)`);
    assert.ok(r.spins < 6, `${file}: ${r.spins} spins`);
  }
  console.log(`4. wall hits stay under the race test’s bound (worst ${worst})`);
}

/* ---- 5. saved careers and seasons still load, with or without the pace ---- */
{
  const old = createCareer();
  delete old.pace; // a career saved before the pace was kept
  const loaded = restoreCareer(JSON.stringify(old), { tracks: onMenu(), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: [9, 12, 16, 20, 30, 40] });
  assert.ok(loaded && loaded.pace === 0, 'an old career does not load with pace 0');
  const withPace = createCareer(); withPace.pace = 2.5; withPace.results[0].push(['YOU', 'FAB']);
  const loaded2 = restoreCareer(JSON.stringify(withPace), { tracks: onMenu(), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: [9, 12, 16, 20, 30, 40] });
  assert.ok(loaded2 && loaded2.pace === 2.5, 'a career’s saved pace does not load');
  const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
  assert.match(mainJs, /off: career\.pace \?\? 0/, 'the career’s pace does not reach the next race’s rules in main.js');
  assert.match(mainJs, /off: season\.pace \?\? 0/, 'the season’s pace does not reach the next race’s rules in main.js');
  const season = createSeason({ tracks: ['domain', 'london'], car: 'formula', skill: 'pro', laps: 3 });
  delete season.pace;
  assert.ok(restore(JSON.stringify(season), { tracks: onMenu(), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: [9, 12, 16, 20, 30, 40] })?.pace === 0, 'an old season does not load with pace 0');
  console.log('5. old careers and seasons load (pace 0); a saved pace reaches the next race’s rules');
}

console.log('job 2 ok');
