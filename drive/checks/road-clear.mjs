// Nothing stands on the road. `node drive/checks/road-clear.mjs`, about a minute.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = execFileSync(process.execPath, [fileURLToPath(new URL('../tools/clear-road.mjs', import.meta.url)), '--check'], { encoding: 'utf8' });
assert.equal(out, '', `landmark pieces stand on the road again:\n${out}run node drive/tools/clear-road.mjs`);
console.log('road: no landmark piece stands on it');
