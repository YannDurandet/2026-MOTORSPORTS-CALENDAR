// Queue round 3, job 4 — career and season tracks. `node drive/checks/job4.mjs`, runs in seconds.
//   1. both kart stages run different kart tracks every round, no car tracks
//   2. a season in a kart defaults to the kart tracks; in a car, to the others
//   3. a season made from a ticked list runs exactly that list
//   4. saved careers and seasons still load
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { calibrate, createRace } from '../public/js/race.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { TRACKS, onMenu, raceMenu, kartMenu } from '../public/js/tracks.js';
import { CARS } from '../public/js/cars.js';
import { STAGES, createCareer, restoreCareer, nextRound } from '../public/js/career.js';
import { createSeason, nextTrack, restore } from '../public/js/season.js';

const DT = 1 / 120;
const load = (f) => makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url))));
const ctx = { tracks: onMenu(), cars: Object.keys(CARS), skills: ['rookie', 'pro', 'legend'], fields: [9, 12, 16, 20, 30, 40] };

/* ---- 1. the kart stages' lists ---- */
{
  const kartRounds = [...STAGES[0].rounds, ...STAGES[1].rounds];
  assert.ok(kartRounds.length >= 5, `only ${kartRounds.length} kart rounds`);
  for (const round of kartRounds) {
    assert.ok(TRACKS[round.track]?.kart, `${round.track} is not a kart track`);
    assert.ok(!raceMenu().includes(round.track), `${round.track} is a car track`);
  }
  assert.equal(new Set(kartRounds.map((r) => r.track)).size, kartRounds.length, 'two kart rounds share a track');
  assert.equal(STAGES[0].rounds.filter((r) => r.wet).length, 1, 'stage 1 has one wet round');
  console.log('1. kart stages:', kartRounds.map((r) => `${r.track}${r.wet ? ' (wet)' : ''}`).join(', '));
}

/* ---- 2. the default tracks of a new season follow the car ---- */
{
  assert.ok(CARS.kart.kart && CARS.rental.kart && !CARS.formula.kart && !CARS.gt.kart, 'the kart flag is only on the karts');
  assert.ok(kartMenu().length >= 5 && kartMenu().every((id) => TRACKS[id].kart), 'kartMenu is the kart tracks');
  assert.ok(raceMenu().every((id) => !TRACKS[id].kart), 'raceMenu is the car tracks');
  assert.ok(onMenu().length === raceMenu().length + kartMenu().length, 'the menu is the two groups');
  console.log(`2. a kart season defaults to ${kartMenu().length} kart tracks, a car season to ${raceMenu().length} car tracks`);
}

/* ---- 3. a season made from a ticked list runs exactly that list ---- */
{
  const ticked = ['london', 'sotteville', 'nice', 'trackhouse']; // car tracks and kart tracks alike
  const season = createSeason({ tracks: ticked, car: 'kart', skill: 'pro', laps: 1, field: 9 });
  const seen = [];
  while (nextTrack(season)) {
    const where = nextTrack(season);
    seen.push(where);
    // a round runs on it: one lap with the season's car
    const track = load(TRACKS[where].data.replace('data/', '').replace('.json', ''));
    const line = racingLine(track, { cls: season.car });
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const player = createCar(track, 0, 0, season.car);
    const race = createRace(track, line, { player, best: null, random, pacing: calibrate(track, line), laps: 1, cars: 9, grid: 'quali', skill: season.skill });
    race.you.pace = 0.95;
    let time = 0;
    while (time < 900 && race.entries.some((e) => e.finished === null)) {
      stepCar(player, race.auto(race.you, DT, time), track, DT);
      race.you.timer.update(player.s, time, DT);
      race.step(DT, time);
      time += DT;
    }
    assert.ok(race.entries.every((e) => e.finished !== null), `the round on ${where} did not finish`);
    season.results.push(race.standings().map((e) => e.name));
  }
  assert.deepEqual(seen, ticked, 'the season did not run exactly the ticked list, in order');
  assert.equal(nextTrack(season), null, 'the season is over after the ticked list');
  console.log(`3. a season from a ticked list ran exactly: ${seen.join(', ')}`);
}

/* ---- 4. saved careers and seasons still load ---- */
{
  const fresh = createCareer();
  assert.deepEqual(restoreCareer(JSON.stringify(fresh), ctx), fresh, 'a fresh career loads');
  const old = createCareer();
  old.results[0] = [['YOU', 'FAB'], ['FAB', 'YOU']]; // two rounds of the old stage 1 (Sotteville) run
  const loaded = restoreCareer(JSON.stringify(old), ctx);
  assert.ok(loaded && loaded.at === 0 && loaded.results[0].length === 2, 'an old career (Sotteville rounds) loads');
  assert.ok(nextRound(loaded), 'and has a next round');
  const done = createCareer();
  done.at = STAGES.length - 1;
  for (let s = 0; s < STAGES.length; s++) for (let r = 0; r < STAGES[s].rounds.length; r++) done.results[s].push(['YOU']);
  assert.ok(restoreCareer(JSON.stringify(done), ctx), 'a finished career loads');
  const season = createSeason({ tracks: raceMenu().slice(0, 3), car: 'gt', skill: 'pro', laps: 3 });
  assert.ok(restore(JSON.stringify(season), ctx), 'an old season (car tracks) loads');
  const kartSeason = createSeason({ tracks: kartMenu().slice(0, 3), car: 'kart', skill: 'pro', laps: 3 });
  assert.ok(restore(JSON.stringify(kartSeason), ctx), 'a kart season loads');
  const mixed = createSeason({ tracks: ['london', 'sotteville'], car: 'kart', skill: 'pro', laps: 2 });
  assert.ok(restore(JSON.stringify(mixed), ctx), 'a ticked mixed list loads');
  console.log('4. old and new careers and seasons (car, kart and ticked lists) all load');
}

console.log('job 4 ok');
