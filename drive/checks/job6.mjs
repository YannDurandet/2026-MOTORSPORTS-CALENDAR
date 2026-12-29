// Queue round 3, job 6 — qualifying like the F1 games. `node drive/checks/job6.mjs`, runs in seconds.
//   1. the wiring: a standing start 600 m back, the five lights while the car drives itself up to
//      speed, hand-over before the line, rivals' times drawn before the lap, a pole ghost
//   2. simulated: control arrives before the line at (almost) the speed a good lap carries, and
//      the lap is then timed from the line
//   3. the ghost's lap time equals pole, the lap closes, and your lap joins the pre-drawn times
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { createCar, placeCar, stepCar, createLapTimer } from '../public/js/physics.js';
import { pilot } from '../public/js/pilot.js';
import { qualifyingTimes } from '../public/js/race.js';
import { createPaceLap, stretched } from '../public/js/pacelap.js';
import { poseAt } from '../public/js/ghost.js';

const DT = 1 / 120;
const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const trackOf = (name) => makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url))));

/* ---- 1. the wiring in main.js ---- */
{
  const begin = mainJs.match(/if \(wantQuali\) \{[\s\S]*?\n    \}/)[0];
  assert.match(begin, /placeCar\(car, track, track\.length - 600,/, 'qualifying no longer starts standing 600 m back');
  assert.doesNotMatch(begin, /flyingStart/, 'qualifying still starts on a flying start');
  assert.match(begin, /raceday\.lights\(\);/, 'the five lights are not started for qualifying');
  assert.match(begin, /quali = \{ lap: null, sheet: false, auto: true, out: false, times: qualifyingTimes\(race\.entries, null, Math\.random\) \}/, 'the rivals’ times are not drawn before the lap');
  const drive = mainJs.match(/function qualiDrive\(dt\) \{[\s\S]*?\n\}/)[0];
  assert.match(drive, /if \(quali\.auto\) \{[\s\S]*?raceday\.wait\(dt\)/, 'the car does not wait on the lights itself');
  assert.match(drive, /pilot\(car, track, world\.line, \{ pace: 1 \}\)/, 'the car is not driven up to speed by the pilot');
  assert.match(drive, /timer\.start === null && \(\(quali\.out && Math\.hypot\(car\.vx, car\.vz\) >= 0\.9 \* v\) \|\| timer\.line - timer\.progress < 60\)\) quali\.auto = false;/, 'control is not handed over before the line at the line’s speed');
  const end = mainJs.match(/function endQualifying\(lap\) \{[\s\S]*?race\.grid\(times\);/)[0];
  assert.match(end, /quali\?\.times \?\? qualifyingTimes/, 'the timesheet does not reuse the times drawn before the lap');
  assert.doesNotMatch(mainJs, /qualifyingTimes\(race\.entries, lap, Math\.random\)/, 'the rivals’ times are still re-rolled after the lap');
  assert.match(mainJs, /function qualiGhost\(steps = 0\) \{[\s\S]*?stretched\(chased\.lap, pole\)/, 'no pole ghost');
  assert.match(mainJs, /racing\(\) \? \(quali && !quali\.sheet \? qualiGhost\(\) : null\)/, 'the ghost is not drawn while qualifying');
  assert.match(mainJs, /if \(quali && !quali\.sheet && ghostMode !== 'off'\) qualiGhost\(1500\);/, 'the pole ghost is not worked out over the first frames');
  console.log('1. main.js: standing start + lights + auto drive, hand-over before the line, times drawn before the lap, pole ghost wired');
}

/* ---- 2. simulated: the lights, then control before the line at the line’s speed ---- */
for (const [name, cls, outAt] of [['sotteville', 'rental', 5.4], ['sotteville', 'rental', 6.6], ['sotteville', 'formula', 6.6], ['nice', 'rental', 6.6], ['nice', 'formula', 6.6], ['lisbon', 'rental', 6.6]]) {
  const track = trackOf(name);
  const line = racingLine(track, { cls });
  const v = line.near(0).speed; // the speed a good lap carries over the line
  const car = createCar(track, 0, 0, cls);
  placeCar(car, track, track.length - 600, line.near(track.length - 600).off); // standing, 600 m back
  const timer = createLapTimer(track.length, car.s);
  let t = 0, handed = null;
  while (t < 120 && !handed) {
    stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT); // the car drives itself under the lights
    t += DT;
    timer.update(car.s, t, DT);
    const speed = Math.hypot(car.vx, car.vz);
    if (timer.start === null && ((t >= outAt && speed >= 0.9 * v) || timer.line - timer.progress < 60)) handed = { at: t, speed, left: timer.line - timer.progress };
  }
  assert.ok(handed, `${name}/${cls}: control never arrives`);
  assert.ok(timer.start === null && handed.left > 0, `${name}/${cls}: control arrived after the line (${handed.left.toFixed(0)} m left)`);
  assert.ok(handed.speed >= 0.85 * v, `${name}/${cls}: handed over at only ${(handed.speed / v).toFixed(2)}× the line’s speed`);
  // from there the lap is timed from the line, as before
  while (t < 600 && timer.last === null) {
    stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
    t += DT;
    timer.update(car.s, t, DT);
  }
  assert.ok(timer.last !== null, `${name}/${cls}: no timed lap after the hand-over`);
  console.log(`2. ${name} ${cls} (lights out at ${outAt}s): yours at t=${handed.at.toFixed(2)}s with ${(handed.speed / v).toFixed(2)}× line speed ${handed.left.toFixed(0)} m before the line, then a timed lap of ${timer.last.toFixed(3)} s`);
}

/* ---- 3. the ghost: the pilot’s lap stretched to pole, and your lap joining the drawn times ---- */
{
  const track = trackOf('sotteville');
  const line = racingLine(track, { cls: 'rental' });
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const you = { name: 'YOU', you: true, aim: 70 };
  const entries = [you, ...['FAB', 'OPU', 'SON', 'HAI', 'AST', 'SOL', 'TER', 'LUN'].map((name, i) => ({ name, aim: 68 + i * 0.4 }))];
  const times = qualifyingTimes(entries, null, random); // drawn before the lap, as begin() does
  assert.equal(times.at(-1).entry, you, 'you are not last before your lap is in');
  const pole = Math.min(...times.filter((t) => !t.entry.you && t.time != null).map((t) => t.time));
  const lap = createPaceLap(track, 'rental', line).run(); // the pilot’s lap, as qualiGhost drives it
  const ghost = stretched(lap, pole); // ...stretched to the pole time
  assert.equal(ghost.time, pole, 'the ghost’s lap time is not pole');
  assert.equal(ghost.samples.length, lap.samples.length, 'stretching lost samples');
  const at = (t) => poseAt(ghost, t);
  const gap = Math.hypot(at(0).x - at(pole).x, at(0).z - at(pole).z);
  assert.ok(gap < 30, `the ghost’s lap does not close (${gap.toFixed(1)} m between t=0 and t=pole)`);
  // endQualifying’s merge: your lap joins the drawn times, the rivals keep theirs
  const yours = 71.234;
  const merged = [...times.filter((t) => !t.entry.you), { entry: you, time: yours }].sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  assert.deepEqual(merged.filter((t) => !t.entry.you).map((t) => t.time), times.filter((t) => !t.entry.you).map((t) => t.time), 'the rivals’ drawn times changed');
  assert.equal(merged.find((t) => t.entry.you).time, yours, 'your lap did not join the timesheet');
  assert.ok(merged.findIndex((t) => t.entry.you) > 0, 'a 71.2 s lap should not be on pole over ~68 s rivals');
  console.log(`3. ghost lap time = pole (${pole.toFixed(3)} s, closes within ${gap.toFixed(1)} m); your ${yours.toFixed(3)} s joins the drawn times at P${merged.findIndex((t) => t.entry.you) + 1}`);
}

console.log('job 6 ok');
