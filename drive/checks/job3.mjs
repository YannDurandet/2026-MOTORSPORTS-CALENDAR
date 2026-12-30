// Queue round 3, job 3 — turn one. `node drive/checks/job3.mjs`, runs in seconds.
// 40 cars on Lisbon, Nice and Sotteville, first 30 s: spins and wall hits close to zero,
// nobody stopped, and a flat-out driver from P40 gains at most about 10 places.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack, wrapAngle, clamp } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { calibrate, createRace } from '../public/js/race.js';
import { createCar, stepCar } from '../public/js/physics.js';

const DT = 1 / 120;
const load = (f) => makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url))));

// Keeps to the middle of the road, but never brakes: a flat-out driver (as test.mjs's quickOvalStart)
function flatOut(car, track) {
  const speed = Math.hypot(car.vx, car.vz);
  let limit = 90;
  for (let d = 0; d < 260; d += 4) {
    const turn = Math.abs(track.frame(car.s + d).kappa);
    if (turn > 0.004) limit = Math.min(limit, Math.sqrt(12 / turn + 2 * 14 * d));
  }
  const look = 7 + speed * 0.22;
  const aim = track.point(car.s + look, 0);
  const off = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - car.psi);
  return { throttle: 1, brake: 0, steer: clamp(off * 5, -1, 1) };
}

for (const [name, file, cls] of [['lisbon', 'lisbon', 'gt'], ['nice', 'nice', 'gt'], ['sotteville', 'sotteville', 'kart']]) {
  const track = load(file);
  const line = racingLine(track, { cls });
  const pacing = calibrate(track, line);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const player = createCar(track, 0, 0, cls);
  const race = createRace(track, line, { player, best: null, random, pacing, laps: 3, cars: 40, grid: 40, skill: 'pro' });
  assert.equal(race.you.slot, 40, 'the flat-out driver starts P40');
  let time = 0, hits = 0, spins = 0, rivalHits = 0, rivalSpins = 0;
  const lastHit = {}, spinning = new Set(), stopped = new Map();
  let placeAt30 = null;
  while (time < 30) {
    stepCar(player, flatOut(player, track), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      const rival = !e.you;
      if (e.car.hit > 2 && !(time - (lastHit[e.name] ?? -9) < 0.5)) { hits++; if (rival) rivalHits++; lastHit[e.name] = time; }
      if (e.car.spin > 0 && !spinning.has(e)) { spins++; if (rival) rivalSpins++; }
      if (e.car.spin > 0) spinning.add(e); else spinning.delete(e);
      const v = Math.hypot(e.car.vx, e.car.vz);
      stopped.set(e, v < 3 ? (stopped.get(e) ?? 0) + DT : 0);
    }
    time += DT;
    if (Math.abs(time - 30) < DT / 2) placeAt30 = race.standings().findIndex((e) => e.you) + 1;
  }
  const everStopped = [...stopped.entries()].some(([e, s]) => s > 2 && !e.you);
  console.log(`${name}: 40 cars, first 30 s — wall hits ${hits} (rivals ${rivalHits}), spins ${spins} (rivals ${rivalSpins}), stopped ${everStopped ? 'YES' : 'no'}, flat-out P40 -> P${placeAt30} (gained ${40 - placeAt30})`);
  assert.ok(rivalHits <= 6, `${name}: ${rivalHits} rival wall hits in the first 30 s`);
  assert.ok(rivalSpins <= 6, `${name}: ${rivalSpins} rival spins in the first 30 s`);
  assert.ok(!everStopped, `${name}: a rival stopped in the first 30 s`);
  assert.ok(placeAt30 >= 30, `the flat-out driver from P40 gained ${40 - placeAt30} places (P${placeAt30}), more than about 10`);
}

console.log('job 3 ok');
