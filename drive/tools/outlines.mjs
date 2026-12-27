// The shape of each track on its menu card, north up, in a 100 × 100 box:
// `node drive/tools/outlines.mjs` writes drive/public/data/outlines.json. drive/test.mjs checks it.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeOval, makeStreetTrack } from '../public/js/track.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';
import { shape } from '../public/js/outline.js';

const file = (path) => new URL(`../public/${path}`, import.meta.url);

/** `{ km, d, start }` for a track: its length, its outline as an SVG path, where the line is. */
export function outline(track) {
  const { d, start } = shape(track, { square: true });
  return { km: Math.round(track.length / 100) / 10, d, start };
}

export function outlines() {
  const all = {};
  for (const id of onMenu()) {
    const { data } = TRACKS[id];
    all[id] = outline(data ? makeStreetTrack(JSON.parse(readFileSync(file(data)))) : makeOval());
  }
  return all;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(file('data/outlines.json'), `${JSON.stringify(outlines())}\n`);
  console.log('wrote drive/public/data/outlines.json for', onMenu().join(', '));
}
