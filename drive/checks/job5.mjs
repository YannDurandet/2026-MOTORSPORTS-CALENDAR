// Queue round 3, job 5 — quitting keeps your result. `node drive/checks/job5.mjs`, runs in seconds.
//   1. main.js scores at the flag (scoredAt), not only at the result screen 2.5 s later
//   2. finish, quit at once, reload: the career result is there, counted once
//   3. a missed stage keeps its table on show (career.missed) until the next race starts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { calibrate, createRace } from '../public/js/race.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { STAGES, createCareer, restoreCareer, nextRound, scoreOnce, scoreRound } from '../public/js/career.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';
import { CARS } from '../public/js/cars.js';
import { SKILLS } from '../public/js/race.js';

const DT = 1 / 120;
const ctx = { tracks: onMenu(), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: [9, 12, 16, 20, 30, 40] };
const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');

/* ---- 1. the wiring: scored at the flag, guarded so it counts once ---- */
{
  assert.match(mainJs, /let scoredAt = null;/, 'no scoredAt state');
  assert.match(mainJs, /scoredAt = null;\n    winners = \[\]/, 'scoredAt is not reset when a race starts');
  assert.match(mainJs, /running\.you\.finished !== null && scoredAt === null\) \{[\s\S]*?score\(raceday\.result\(raceTime\)\);/, 'the result is not scored at the flag');
  assert.match(mainJs, /adaptPace\(inCareer \? career : season,/, 'the field’s pace is not adapted at the flag');
  console.log('1. main.js scores the result the moment you cross the line (scoredAt), and adapts then');
}

/* ---- 2. finish, quit at once, reload: the result is there, counted once ---- */
{
  const track = makeStreetTrack(JSON.parse(readFileSync(new URL('../public/data/sotteville.json', import.meta.url))));
  const line = racingLine(track, { cls: 'rental' });
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const player = createCar(track, 0, 0, 'rental');
  const race = createRace(track, line, { player, best: null, random, pacing: calibrate(track, line), laps: 3, cars: 9, grid: 'quali', skill: 'rookie' });
  race.you.pace = 0.95;
  let time = 0;
  while (time < 900 && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    time += DT;
  }
  assert.ok(race.you.finished !== null, 'the player did not finish');
  const order = race.standings().map((e) => e.name);
  const career = createCareer();
  // the flag: score at once (as main.js does), then "quit" — no result screen, just a reload
  const first = scoreOnce(career, race, order);
  assert.equal(career.results[0].length, 1, 'the result was not scored at the flag');
  const reloaded = restoreCareer(JSON.stringify(career), ctx);
  assert.ok(reloaded && reloaded.results[0].length === 1, 'after a reload the result is gone');
  assert.deepEqual(reloaded.results[0][0], order, 'the stored order is not the race’s');
  const again = scoreOnce(reloaded, race, order); // the result screen asks again later
  assert.equal(again, first, 'the result is counted more than once');
  assert.equal(reloaded.results[0].length, 1, 'a second scoring added a round');
  console.log(`2. flag, quit, reload: stage 1 has its round (${order.slice(0, 3).join(' ')}…), counted once; next round ${nextRound(reloaded).track}`);
}

/* ---- 3. a missed stage keeps its table until the next race starts ---- */
{
  const career = createCareer();
  const order = (youAt) => ['FAB', 'OPU', 'SON', 'HAI', 'AST', 'SOL', 'TER', 'LUN'].toSpliced(youAt, 0, 'YOU');
  scoreRound(career, order(8)); // P9: round 1 missed? no — stage 1 needs three rounds; run them all badly
  scoreRound(career, order(8));
  const missed = scoreRound(career, order(8)); // P9 three times: stage missed
  assert.equal(missed.what, 'again', 'the stage was not missed');
  assert.ok(career.missed && career.missed.stage === 0 && career.missed.results.length === 3, 'the missed stage kept no table');
  assert.deepEqual(career.results[0], [], 'the stage did not start over');
  assert.equal(nextRound(career).track, STAGES[0].rounds[0].track, 'the next round is not the stage’s first');
  const reloaded = restoreCareer(JSON.stringify(career), ctx);
  assert.ok(reloaded?.missed?.results?.length === 3, 'the missed table does not survive a reload');
  delete reloaded.missed; // the next race starts
  assert.ok(restoreCareer(JSON.stringify(reloaded), ctx), 'clearing the missed table breaks the save');
  assert.match(mainJs, /career\?\.missed \? standings\(\{ results: career\.missed\.results \}\)/, 'showCareer does not show the missed table');
  assert.match(mainJs, /if \(career\.missed\) \{ delete career\.missed; keepCareer\(\); \}/, 'the next race does not clear the missed table');
  console.log(`3. a missed stage keeps its table (career.missed, ${career.missed.results.length} rounds) and starts over; cleared when the next race starts`);
}

console.log('job 5 ok');
