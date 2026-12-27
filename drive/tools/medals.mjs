// What the medals are measured against: the pilot's best flying lap of each track on the menu,
// in each car, dry and wet. `node drive/tools/medals.mjs` writes drive/public/data/medals.json; drive/test.mjs
// checks it, so run it again after any change to the physics, the cars or a track.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeOval, makeStreetTrack } from '../public/js/track.js';
import { createCar, stepCar, createLapTimer } from '../public/js/physics.js';
import { racingLine } from '../public/js/line.js';
import { pilot } from '../public/js/pilot.js';
import { CARS } from '../public/js/cars.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const DT = 1 / 120;
const file = (path) => new URL(`../public/${path}`, import.meta.url);

/** The better of two laps at full pace from a rolling start: its time, to a hundredth. */
export function flyingLap(track, cls) {
  const line = racingLine(track, { cls }), car = createCar(track, track.length - 14, 0, cls);
  const timer = createLapTimer(track.length, car.s);
  let laps = 0, best = Infinity;
  for (let t = 0; t < 900 && laps < 2; t += DT) {
    stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
    const lap = timer.update(car.s, t, DT);
    if (lap) [laps, best] = [laps + 1, Math.min(best, lap)];
  }
  if (!Number.isFinite(best)) throw new Error(`the pilot cannot get a ${cls} round`);
  return Math.round(best * 100) / 100;
}

export function medals(ids = onMenu()) {
  const cars = (track) => Object.fromEntries(Object.keys(CARS).map((cls) => [cls, flyingLap(track, cls)]));
  return Object.fromEntries(ids.map((id) => {
    const { data } = TRACKS[id];
    const track = data ? makeStreetTrack(JSON.parse(readFileSync(file(data)))) : makeOval();
    const dry = cars(track);
    track.wet = true;
    return [id, { ...dry, wet: cars(track) }];
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(file('data/medals.json'), `${JSON.stringify(medals())}\n`);
  console.log('wrote drive/public/data/medals.json for', onMenu().join(', '));
}
