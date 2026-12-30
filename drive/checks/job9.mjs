// Queue round 3, job 9 — Eifel. `node drive/checks/job9.mjs`, runs in seconds.
//   1. the build tool clamps the road to at least 11 m, gives grass run-off before the barrier
//      and kerbs on the corners; the track's rev is raised
//   2. the built data: road at least 11 m everywhere, grass verge with room before the barrier,
//      kerbs on the corners
//   3. a prototype has to brake for the real corners (braking zones, low speeds against top speed)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { racingLine } from '../public/js/line.js';
import { TRACKS } from '../public/js/tracks.js';

const tool = readFileSync(new URL('../tools/build-eifel.py', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../public/data/eifel.json', import.meta.url)));

/* ---- 1. the build tool ---- */
{
  assert.match(tool, /seg_w = np\.maximum\(\[float\(s\['width'\] or 8\.5\) for s in segs\], 11\.0\)/, 'the road width is not clamped to 11 m');
  assert.match(tool, /VERGE = 6\.0/, 'no grass run-off between the white line and the barrier');
  assert.match(tool, /'kerbRadius': 70,/, 'kerbs are not laid on the corners');
  assert.equal(TRACKS.eifel.rev, 2, 'the track’s rev is not raised');
  console.log('1. build-eifel.py: width clamped to 11 m, VERGE 6 m of grass, kerbRadius 70; eifel rev=2');
}

/* ---- 2. the built data ---- */
{
  const road = data.track.points.map((p) => 2 * (p[3] - data.margin)); // full width from the white lines
  assert.ok(Math.min(...road) >= 11, `the road is under 11 m somewhere (${Math.min(...road).toFixed(2)} m)`);
  assert.equal(data.verge, 'grass', 'no grass verge');
  assert.ok(data.margin >= 5, `only ${data.margin} m of grass before the barrier`);
  const track = makeStreetTrack(data);
  assert.ok(track.kerbs.length >= 100, `only ${track.kerbs.length} kerbs on the corners`);
  console.log(`2. eifel: road ${Math.min(...road).toFixed(1)}-${Math.max(...road).toFixed(1)} m, ${data.margin} m grass before the barrier, ${track.kerbs.length} kerbs on ${track.corners.length} corners, ${track.length.toFixed(0)} m lap`);
}

/* ---- 3. a prototype has to brake for the real corners ---- */
{
  const track = makeStreetTrack(data);
  const line = racingLine(track, { cls: 'prototype' });
  assert.ok(line.points.length >= 30, `the prototype brakes for only ${line.points.length} corners`);
  const min = Math.min(...line.speed);
  assert.ok(min < 0.35 * line.top, `the prototype’s slowest corner is ${min.toFixed(1)} m/s against top ${line.top.toFixed(0)} — it never has to brake`);
  console.log(`3. prototype on eifel: ${line.points.length} braking zones, slowest corner ${min.toFixed(1)} m/s (${(min / line.top * 100).toFixed(0)}% of top ${line.top.toFixed(0)} m/s)`);
}

console.log('job 9 ok');
