// The bug hunt: every track on the menu, every car, dry and wet, a simulated one-lap race with
// nine cars (seeded, so the same run gives the same report). Reports per combination: cars that
// never finished, cars put back on the road, wall hits, spins, and any NaN or error.
// Run: node drive/tools/sweep.mjs [track] [car] [wet]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeOval, makeStreetTrack } from '../public/js/track.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { createRace, calibrate } from '../public/js/race.js';
import { CARS } from '../public/js/cars.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const DT = 1 / 120;
const only = process.argv.slice(2);
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

function loadTrack(key) {
  if (key === 'oval') return makeOval();
  return makeStreetTrack(JSON.parse(readFileSync(here(`../public/${TRACKS[key].data}`))));
}

function sweep(key, cls, wet) {
  const track = loadTrack(key);
  track.wet = wet;
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = racingLine(track, { cls });
  const pacing = calibrate(track, line);
  const player = createCar(track, 0, 0, cls);
  const race = createRace(track, line, { player, best: null, random, pacing, cars: 9, laps: 1 });
  race.you.pace = 0.95;
  const cap = track.length / 6 + 180; // s: nobody crawls slower than 6 m/s for long
  const was = new Map(), lastHit = {};
  const spinning = new Set();
  let time = 0, back = 0, hits = 0, spins = 0, bad = null;
  while (time < cap && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      const c = e.car;
      if (![c.x, c.z, c.vx, c.vz, c.s, c.off, c.psi].every(Number.isFinite)) { bad = `${e.name} went not-a-number at ${time.toFixed(1)} s`; break; }
      const at = was.get(e);
      if (at && Math.hypot(c.x - at[0], c.z - at[1]) > 3) back++; // put back on the road
      was.set(e, [c.x, c.z]);
      if (c.hit > 2 && !(time - (lastHit[e.name] ?? -9) < 0.5)) { hits++; lastHit[e.name] = time; }
      if (c.spin > 0 && !spinning.has(e)) spins++;
      if (c.spin > 0) spinning.add(e); else spinning.delete(e);
    }
    if (bad) break;
    time += DT;
  }
  const order = race.standings();
  const unfinished = order.filter((e) => e.finished === null).map((e) => e.name);
  const winner = order[0].finished ?? order[0].timer.start ?? null;
  const tags = [
    unfinished.length && `UNFINISHED ${unfinished.join(',')}`,
    bad && `ERROR ${bad}`,
    back && `RESCUED ${back}`,
  ].filter(Boolean);
  console.log(`${key.padEnd(13)} ${cls.padEnd(9)} ${wet ? 'wet ' : 'dry'}  ${order.length - unfinished.length}/${order.length} finished, wallHits ${hits}, spins ${spins}${back ? `, putBack ${back}` : ''}, winner ${winner === null ? '–' : winner.toFixed(1) + ' s'}${tags.length ? '   << ' + tags.join(' · ') : ''}`);
  return { unfinished: unfinished.length, bad, back, hits, spins };
}

const keys = only[0] ? [only[0]] : onMenu();
const cars = only[1] ? [only[1]] : Object.keys(CARS);
const weathers = only[2] ? [only[2] === 'wet'] : [false, true];
const problems = [];
for (const key of keys) {
  for (const cls of cars) {
    for (const wet of weathers) {
      const r = sweep(key, cls, wet);
      if (r.unfinished || r.bad || r.back) problems.push(`${key} ${cls} ${wet ? 'wet' : 'dry'}: ${r.bad ?? ''}${r.unfinished ? `${r.unfinished} unfinished ` : ''}${r.back ? `${r.back} put back` : ''}`.trim());
    }
  }
}
console.log(`\n${problems.length ? `${problems.length} combinations with a car that never finished, went not-a-number, or was put back on the road:` : 'no car failed to finish, went not-a-number, or was put back on the road anywhere.'}`);
for (const p of problems) console.log('  ' + p);
