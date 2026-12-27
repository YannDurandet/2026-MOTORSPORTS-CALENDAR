// The shape of each track on its menu card, north up, in a 100 × 100 box:
// `node drive/tools/outlines.mjs` writes drive/public/data/outlines.json. drive/test.mjs checks it.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeOval, makeStreetTrack } from '../public/js/track.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const file = (path) => new URL(`../public/${path}`, import.meta.url);

/** `{ km, d, start }` for a track: its length, its outline as an SVG path, where the line is. */
export function outline(track) {
  const points = [];
  const n = 160;
  for (let i = 0; i < n; i++) {
    const f = track.frame((i / n) * track.length);
    points.push([f.x, f.z]); // x is east and z south, so north comes out at the top
  }
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const scale = 92 / Math.max(x1 - x0, z1 - z0);
  const fit = ([x, z]) => [4 + (92 - (x1 - x0) * scale) / 2 + (x - x0) * scale, 4 + (92 - (z1 - z0) * scale) / 2 + (z - z0) * scale]
    .map((v) => Math.round(v * 10) / 10);
  const [first, ...rest] = points.map(fit);
  return { km: Math.round(track.length / 100) / 10, d: `M${first}${rest.map((p) => `L${p}`).join('')}Z`, start: first };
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
