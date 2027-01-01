// How quick the rivals are: `node drive/tools/pace.mjs [track ...] [--cls=prototype] [--solo]`.
// Per track: the racing line's own time, the autopilot's flying lap, and a race's rival laps.
import { readFileSync } from 'node:fs';
import { makeOval, makeStreetTrack } from '../public/js/track.js';
import { createCar, stepCar } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { pilot } from '../public/js/pilot.js';
import { createRace, calibrate, lineTime, MIXES } from '../public/js/race.js';
import { TRACKS } from '../public/js/tracks.js';
import { flyingLap } from './medals.mjs';

const DT = 1 / 120;
export const load = (id) => (TRACKS[id].data ? makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/${TRACKS[id].data}`, import.meta.url)))) : makeOval());

export const seeded = (seed = 5) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A race with the autopilot in your seat: every car's laps, and what the start cost. */
export function race(track, { cls = 'prototype', laps = 3, cars = 20, skill = 'legend', mix = 'prototype+gt', grid = cars, seed = 5 } = {}) {
  const line = racingLine(track, { cls }), player = createCar(track, 0, 0, cls);
  const field = createRace(track, line, { player, best: null, random: seeded(seed), pacing: calibrate(track, line), laps, cars, grid, skill, mix: mix ? MIXES[mix] : null });
  const you = field.you;
  for (let t = 0; t < 4000 && field.entries.some((e) => e.finished === null); t += DT) {
    stepCar(player, pilot(player, track, line, {}), track, DT);
    const lap = you.timer.update(player.s, t, DT);
    if (lap && (you.best === null || lap < you.best)) you.best = lap;
    field.step(DT, t);
  }
  return field;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const args = process.argv.slice(2), ids = args.filter((a) => !a.startsWith('--'));
  const cls = args.find((a) => a.startsWith('--cls='))?.slice(6) ?? 'prototype';
  for (const id of ids.length ? ids : ['oval', 'lisbon', 'nice', 'ring']) {
    const track = load(id), line = racingLine(track, { cls });
    const out = { line: +lineTime(track, line).toFixed(1), pilot: flyingLap(track, cls) };
    if (!args.includes('--solo')) {
      const field = race(track, { cls, mix: cls === 'prototype' ? 'prototype+gt' : null });
      const mine = field.standings().filter((e) => !e.you && e.car.cls === cls);
      out.raceBest = +Math.min(...mine.map((e) => e.best)).toFixed(1);
      out.leaderAvg = +(mine[0].finished / mine[0].done).toFixed(1);
      out.medianAvg = +(mine[mine.length >> 1].finished / mine[mine.length >> 1].done).toFixed(1);
    }
    console.log(id, cls, out);
  }
}
