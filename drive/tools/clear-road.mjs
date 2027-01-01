// Takes the landmark pieces that stand on the road out of the map data: `node drive/tools/clear-road.mjs`
// (add `--check` to only count them). The map builders drop whole buildings the road cuts
// through, but not the pieces a landmark is made of; those were left across the road, or punched
// hollow by world.js. Run it after rebuilding a city's map.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load } from './pace.mjs';
import { TRACKS } from '../public/js/tracks.js';

const HEADROOM = 4.5; // m: a piece that starts higher than this over the road may stay

const inside = (x, z, ring) => {
  let within = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], zi = ring[i + 1], xj = ring[j], zj = ring[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) within = !within;
  }
  return within;
};
const corners = (ring) => Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i], ring[2 * i + 1]]);
const overlap = (a, b) => corners(a).some(([x, z]) => inside(x, z, b)) || corners(b).some(([x, z]) => inside(x, z, a));

/** The road between the barriers, every metre or so: [x, y, z]. */
function roadOf(track) {
  const road = [];
  for (let s = 0; s < track.length; s += 1) {
    const f = track.frame(s), left = f.w + track.run(s, -1), right = f.w + track.run(s, 1);
    for (let off = -left + 0.1; off <= right - 0.05; off += 0.7) {
      const p = track.point(s, off);
      road.push([p.x, track.height(f, off), p.z]);
    }
  }
  return road;
}

/** Which of `parts` ({r, y0, y1}) have to go: those in the road, and what they alone held up. */
export function inTheRoad(parts, road) {
  const gone = new Set();
  for (const part of parts) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of corners(part.r)) [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)];
    if (road.some(([x, y, z]) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && part.y0 < y + HEADROOM && part.y1 > y + 0.3 && inside(x, z, part.r))) gone.add(part);
  }
  for (let more = true; more;) {
    more = false;
    for (const part of parts) {
      if (gone.has(part)) continue;
      const on = parts.filter((below) => below !== part && below.y0 < part.y0 - 0.5 && below.y1 >= part.y0 - 1 && overlap(part.r, below.r));
      if (on.length && on.every((below) => gone.has(below))) {
        gone.add(part);
        more = true;
      }
    }
  }
  return gone;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  for (const [id, { data: path }] of Object.entries(TRACKS)) {
    if (!path) continue;
    const file = new URL(`../public/${path}`, import.meta.url), text = readFileSync(file, 'utf8'), data = JSON.parse(text);
    const sets = (data.landmarks ?? []).filter((l) => l.kind === 'parts');
    if (!sets.length) continue;
    const road = roadOf(load(id));
    let count = 0;
    for (const set of sets) {
      const gone = inTheRoad(set.parts, road);
      count += gone.size;
      set.parts = set.parts.filter((part) => !gone.has(part));
    }
    if (count) console.log(id, count, check ? 'pieces in the road' : 'pieces taken out');
    if (count && !check) writeFileSync(file, JSON.stringify(data) + (text.endsWith('\n') ? '\n' : ''));
  }
}
