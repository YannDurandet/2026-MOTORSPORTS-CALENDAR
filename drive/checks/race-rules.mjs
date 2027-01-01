// Race rules. `node drive/checks/race-rules.mjs`, runs in seconds.
//   1. in a race the panel's BEST is this race's quickest lap, so it is never slower than LAST
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mainJs = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');

/* ---- 1. BEST in a race ---- */
// main.js needs a page, so this checks its wiring as written (as test.mjs does)
assert.match(mainJs, /const quickest = race \? race\.you\.best : best;/, 'BEST in a race is not the race\'s own best lap');
assert.match(mainJs, /running\.you\.best === null \|\| lap < running\.you\.best\)\) running\.you\.best = lap/, 'your race laps no longer set your best');
console.log('1. BEST: the race\'s quickest lap in a race, the record otherwise');
