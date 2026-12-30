// What the medals are measured against: the pilot's best flying lap of each track on the menu,
// in each car, dry and wet. `node drive/tools/medals.mjs` writes drive/public/data/medals.json; drive/test.mjs
// checks it, so run it again after any change to the physics, the cars or a track.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeOval, makeStreetTrack } from '../public/js/track.js';
import { createPaceLap } from '../public/js/pacelap.js';
import { CARS } from '../public/js/cars.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const file = (path) => new URL(`../public/${path}`, import.meta.url);

/** The pilot's lap (pacelap.js): its time, to a hundredth. */
export const flyingLap = (track, cls) => Math.round(createPaceLap(track, cls).run().time * 100) / 100;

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
