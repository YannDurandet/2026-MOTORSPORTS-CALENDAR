// Queue round 3, job 1 — the quick ones. `node drive/checks/job1.mjs`, runs in seconds.
//   1. the qualifying timesheet's name and time each in a span (they merged in the grid's cells)
//   2. no rivals on the map or in the sound during your qualifying lap, back at the timesheet
//   3. dry weather has a clear daylight sky and haze in both themes (night stays night)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTES, rainy, moonlit } from '../public/js/theme.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');

/* ---- 1. the timesheet: name and time are separate grid cells ---- */
// main.js needs a page, so this checks its wiring as written (as test.mjs does)
{
  const fn = mainJs.match(/function endQualifying\(lap\) \{[\s\S]*?\n\}/)[0];
  assert.match(fn, /const cell = \(text\) => Object\.createElement\('span'\)|Object\.assign\(document\.createElement\('span'\), \{ textContent: text \}\)/, 'the name and time are not wrapped in spans');
  assert.match(fn, /li\.append\(String\(i \+ 1\), chip, cell\(entry\.name\), cell\(time == null \? '–' : format\(time\)\)\)/, 'the li does not append four cells: place, chip, name, time');
  assert.ok(!/li\.append\([^)]*entry\.name, time/.test(fn), 'a bare name text node is still appended beside the time');
  console.log('1. timesheet: name and time in spans, four grid cells');
}

/* ---- 2. qualifying lap: no rivals to the map or the sound until the timesheet ---- */
{
  assert.match(mainJs, /const alone = \(\) => Boolean\(quali && !quali\.sheet\);/, 'no alone() helper for the qualifying lap');
  const frame = mainJs.match(/const rivals = racing\(\)[^;]*;/)[0];
  assert.match(frame, /racing\(\) && !alone\(\)/, 'the frame still passes rivals to sound.update/fx.update while qualifying');
  const hud = mainJs.match(/if \(mode !== 'menu'\) \{\n(?:.*\n)*?    minimap\.update/)[0];
  assert.match(hud, /race && !alone\(\)/, 'the HUD still passes rivals to minimap.update while qualifying');
  // and the timesheet itself is the other way round: alone() is false once the sheet is up
  assert.match(mainJs, /quali = \{ lap, sheet: true \};/, 'the timesheet no longer exists');
  console.log('2. qualifying: sound and map get no rivals until the timesheet');
}

/* ---- 3. dry is daylight in both themes; night stays night ---- */
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const lum = (c) => { const [r, g, b] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round((v + (rgb(b)[i] - v) * t) * 255).toString(16).padStart(2, '0')).join('')}`;
// the sky dome's own gradient (world.js): horizon is `fog`, zenith is `sky`
const skyAt = (p, y) => { const t = Math.min(1, Math.max(0, y / 0.45)), s = t * t * (3 - 2 * t); return mix(p.fog, p.sky, s); }; // smoothstep(0,.45,y)
{
  // the two themes' dry skies are daylight: bright, and blue on top
  for (const theme of ['dark', 'light']) {
    const p = PALETTES[theme];
    assert.ok(lum(p.sky) > 0.3, `${theme} dry sky ${p.sky} is not daylight (lum ${lum(p.sky).toFixed(2)})`);
    assert.ok(lum(p.fog) > 0.4, `${theme} dry haze ${p.fog} is not daylight (lum ${lum(p.fog).toFixed(2)})`);
    assert.ok(rgb(p.sky)[2] > rgb(p.sky)[0], `${theme} dry sky is not blue`);
  }
  // every menu track: dry daylight in both themes, unless the track is night or dusk by design
  const designed = { 'tokyo.dark': 'night', 'newyork.dark': 'dusk' }; // their palettes say so in their headers
  for (const id of onMenu()) {
    for (const theme of ['dark', 'light']) {
      const p = { ...PALETTES[theme], ...TRACKS[id]?.palette?.[theme] };
      if (designed[`${id}.${theme}`]) continue;
      assert.ok(lum(p.sky) > 0.3, `${id} ${theme} dry sky ${p.sky} reads as night, not daylight (lum ${lum(p.sky).toFixed(2)})`);
      assert.ok(lum(p.fog) > 0.35, `${id} ${theme} dry haze ${p.fog} reads as night (lum ${lum(p.fog).toFixed(2)})`);
    }
  }
  // night stays night, on every track: moonlit's sky stays near black and keeps its stars
  for (const id of onMenu()) {
    const p = { ...PALETTES.dark, ...TRACKS[id]?.palette?.dark };
    const night = moonlit(p);
    assert.ok(lum(night.sky) < 0.05, `${id} night sky ${night.sky} is not night`);
    assert.equal(night.lamps, 1, `${id} night has no lamps/stars`);
  }
  // rain stays an overcast day: greyer than the dry sky, not black
  for (const theme of ['dark', 'light']) {
    const wet = rainy(PALETTES[theme], theme);
    assert.ok(lum(wet.sky) < lum(PALETTES[theme].sky) && lum(wet.sky) > 0.1, `${theme} wet sky ${wet.sky} is not an overcast day`);
  }
  // the sky dome on three tracks, as the shader draws it (no browser here: the gradient's numbers)
  for (const [id, theme] of [['domain', 'dark'], ['eifel', 'dark'], ['lisbon', 'light']]) {
    const p = { ...PALETTES[theme], ...TRACKS[id]?.palette?.[theme] };
    const at = [0, 0.15, 0.45, 1].map((y) => skyAt(p, y));
    console.log(`3. sky ${id} (${theme}): horizon ${at[0]} → ${at[1]} → ${at[2]} → zenith ${at[3]}  lum ${lum(p.sky).toFixed(2)}`);
    assert.ok(lum(at[3]) > 0.3, `${id} ${theme}: the zenith is not daylight`);
  }
  console.log('3. dry is daylight in both themes on every track but the night/dusk ones; night stays night');
}

console.log('job 1 ok');
