// Queue round 3, job 8 — racing line. `node drive/checks/job8.mjs`, runs in seconds.
//   1. brakeAt judges from the speed you will have at the braking point (the car's accel is
//      projected), and world.js paintLine measures and passes it
//   2. for every corner that needs brakes, on Auckland Domain (kart) and two chicane tracks
//      (prototype), red (h >= 0.85) appears before the corner — more so while still accelerating
//   3. at sunset the racing line's red stays red: a track palette's road-line colour can no longer
//      clobber the line's go/stop (New York), and golden() leaves the line alone
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { racingLine, brakeAt } from '../public/js/line.js';
import { specOf } from '../public/js/cars.js';
import { PALETTES, golden } from '../public/js/theme.js';
import { TRACKS } from '../public/js/tracks.js';

const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const worldJs = readFileSync(new URL('../public/js/world.js', import.meta.url), 'utf8');
const load = (f) => makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url))));

/* ---- 1. the wiring: accel is projected in brakeAt, measured in paintLine ---- */
{
  assert.match(mainJs, /if \(typeof p\.line === 'string'\) \{ p\.roadLine = p\.line; p\.line = PALETTES\[by\]\.line; \}/, 'a track palette’s road-line colour still clobbers the racing line’s go/stop');
  assert.match(worldJs, /lambert\(\(p\) => p\.roadLine \?\? '#ffffff'/, 'the road’s edge line no longer reads the clobbered key');
  assert.match(worldJs, /accel = clamp\(accel \* 0\.6 \+ \(\(v0 - vPrev\) \/ \(\(now - tPrev\) \/ 1000\)\) \* 0\.4, -40, 40\)/, 'paintLine does not measure the car’s acceleration');
  assert.match(worldJs, /brakeAt\(ideal, track, P, s0, v0, i \* ds, grip, accel\)/, 'the measured acceleration is not passed to brakeAt');
  const brakeAtSrc = readFileSync(new URL('../public/js/line.js', import.meta.url), 'utf8');
  assert.match(brakeAtSrc, /export function brakeAt\(ideal, track, P, fromS, v0, s, grip = 1, a = 0\)/, 'brakeAt takes no acceleration');
  assert.match(brakeAtSrc, /const vAt2 = d > 0 \? Math\.max\(v \* v, v0 \* v0 \+ 2 \* a \* d\) : v0 \* v0;/, 'brakeAt does not judge from the speed you will have');
  console.log('1. brakeAt projects the speed at the braking point (a from paintLine); paletteFor keeps the racing line’s colours apart from a track’s road-line colour');
}

/* ---- 2. red appears before the braking point, on every corner that needs brakes ---- */
// max distance before the zone’s corner at which red (h >= 0.85) shows
function redLead(track, line, P, p, ds, vf, a) {
  const ze = p.i * ds + p.metres;
  let maxD = 0;
  for (let d = 1; d < 600; d += 1) if (brakeAt(line, track, P, ze - d, vf, ze, 1, a).h >= 0.85) maxD = d;
  return maxD;
}
for (const [file, cls] of [['domain', 'kart'], ['sanfrancisco', 'prototype'], ['london', 'prototype']]) {
  const track = load(file);
  const line = racingLine(track, { cls });
  const P = specOf({ cls });
  const ds = track.length / line.n;
  assert.ok(line.points.length >= 3, `${file}: no braking zones found`);
  let chicaneNotes = [], better = 0;
  for (let k = 0; k < line.points.length; k++) {
    const p = line.points[k];
    const atPace = redLead(track, line, P, p, ds, p.from, 0); // on the line’s pace
    const pullingOld = redLead(track, line, P, p, ds, p.from * 0.8, 0); // 80% of it, foot down before
    const pullingNew = redLead(track, line, P, p, ds, p.from * 0.8, 4); // ...with the fix
    assert.ok(atPace > 10, `${file} zone@${(p.i * ds).toFixed(0)}: red only ${atPace.toFixed(0)} m before the corner at the line’s pace`);
    assert.ok(pullingNew >= pullingOld, `${file} zone@${(p.i * ds).toFixed(0)}: the fix sets red back while accelerating (${pullingOld.toFixed(0)} -> ${pullingNew.toFixed(0)} m)`);
    if (pullingNew > pullingOld) better++;
    const next = line.points[k + 1];
    if (next && next.i * ds - (p.i * ds + p.metres) < 150) chicaneNotes.push(`zone@${(p.i * ds).toFixed(0)}->${(next.i * ds).toFixed(0)} (${p.from.toFixed(0)}->${next.to.toFixed(0)} m/s, lead ${atPace.toFixed(0)} m)`);
  }
  assert.ok(better >= Math.ceil(line.points.length / 2), `${file}: the projection shows red earlier on only ${better}/${line.points.length} zones`);
  console.log(`2. ${file} ${cls}: ${line.points.length} braking zones, red lead at pace min ${Math.min(...line.points.map((p) => redLead(track, line, P, p, ds, p.from, 0))).toFixed(0)} m; while accelerating the fix shows red earlier on ${better}/${line.points.length}${chicaneNotes.length ? '; chicanes: ' + chicaneNotes.join(', ') : ''}`);
}

/* ---- 3. sunset: the red stays red ---- */
{
  // the merge paletteFor now does, for a track whose palette has a road-line colour (New York)
  const own = TRACKS.newyork?.palette?.light;
  assert.ok(own && typeof own.line === 'string', 'New York’s palette no longer has a road-line colour to test with');
  const merged = { ...PALETTES.light, ...own };
  if (typeof merged.line === 'string') { merged.roadLine = merged.line; merged.line = PALETTES.light.line; }
  assert.equal(typeof merged.line, 'object', 'the racing line’s go/stop are still clobbered');
  const g = golden(merged);
  assert.deepEqual(g.line, PALETTES.light.line, 'golden() does not leave the racing line alone');
  assert.equal(g.line.stop, '#ff2a3a', 'the red is not the theme’s red at sunset');
  assert.equal(merged.roadLine, own.line, 'the road’s edge line colour is lost');
  console.log(`3. at sunset on New York the racing line keeps stop=${g.line.stop} (road edge line kept as roadLine=${merged.roadLine})`);
}

console.log('job 8 ok');
