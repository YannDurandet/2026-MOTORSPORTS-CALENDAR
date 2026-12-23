#!/usr/bin/env node
/**
 * check-home-size.mjs — the home page's HTML stays under 60 KB gzipped.
 * Runs after every `npm run build` (postbuild), so a change that pushes it back
 * over fails CI and Cloudflare's build. It was 101 KB (December 2026).
 *
 * Over the budget? Don't raise it first: put what a visitor doesn't see on
 * arrival somewhere else (see src/pages/home-past.astro), or stop repeating
 * markup on every event row.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './lib.mjs';

const LIMIT = 60_000;
const file = join(ROOT, 'dist/client/index.html');
if (!existsSync(file)) {
  console.error('✗ dist/client/index.html not found: run `npm run build`');
  process.exit(1);
}
const size = gzipSync(readFileSync(file)).length;
const kb = n => `${(n / 1000).toFixed(1)} KB`;
if (size > LIMIT) {
  console.error(`✗ Home page HTML is ${kb(size)} gzipped, over the ${kb(LIMIT)} budget (scripts/check-home-size.mjs)`);
  process.exit(1);
}
console.log(`✓ Home page HTML: ${kb(size)} gzipped (budget ${kb(LIMIT)})`);
