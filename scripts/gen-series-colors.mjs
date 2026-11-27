#!/usr/bin/env node
/**
 * gen-series-colors.mjs — generates data/seriesColors.json, the single source
 * of series badge/edge colours for CODE consumers (ADR-0005).
 *
 * The design source stays the CSS: `.t-{slug}` rules in src/styles/global.css
 * (background + optional color) and `.ev-{slug}` rules (--edge), with
 * var() references resolved against src/styles/tokens.css. The OG share-image
 * renderer (src/lib/og.ts) and the newsletter worker (workers/newsletter.ts)
 * both import the generated JSON, so a badge colour is edited in exactly one
 * place (the CSS) and can never drift between the site, the cards and the
 * email.
 *
 * A `.t-{slug}` rule without a `color` inherits the base `.tag` colour
 * (var(--on-series-dark)), so the generator uses that as the fallback — the
 * same value the site actually renders.
 *
 * `npm run check` runs this with --check and fails when the committed
 * data/seriesColors.json differs from what the CSS would produce.
 *
 * Usage: npm run gen:series-colors
 *        npm run gen:series-colors -- --check   (verify only, exit 1 if stale)
 */

import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { ROOT, readText, parseArgs } from './lib.mjs';

const CHECK_ONLY = parseArgs().has('--check');
const OUT = 'data/seriesColors.json';

// ── Tokens + var() resolution (same semantics as the old og.ts parser) ──────
const tokensCss = readText('src/styles/tokens.css');
const tokens = {};
for (const m of tokensCss.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) tokens[m[1]] ??= m[2].trim();

function resolveVars(v, depth = 0) {
  if (depth > 8) return v;
  return v.replace(/var\((--[a-z0-9-]+)(?:\s*,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_, name, fb) =>
    resolveVars(tokens[name] ?? fb ?? 'transparent', depth + 1));
}

// ── Series rules from global.css ─────────────────────────────────────────────
const globalCss = readText('src/styles/global.css');

const colors = {};
for (const m of globalCss.matchAll(/\n\.t-([a-z0-9-]+)\s*\{([^}]*)\}/g)) {
  const slug = m[1];
  const rule = m[2];
  const bg = resolveVars(rule.match(/background:\s*([^;]+);/)?.[1] ?? `var(--${slug})`);
  // No `color` in the rule → the base .tag colour (var(--on-series-dark)).
  const fg = resolveVars(rule.match(/color:\s*([^;]+);/)?.[1] ?? 'var(--on-series-dark)');
  const edgeRule = globalCss.match(new RegExp(`\\n\\.ev-${slug}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  const edge = resolveVars(edgeRule.match(/--edge:\s*([^;]+);/)?.[1] ?? bg);
  colors[slug] = { bg, fg, edge };
}

const sorted = Object.fromEntries(Object.entries(colors).sort(([a], [b]) => a.localeCompare(b)));
const content = JSON.stringify(sorted, null, 2) + '\n';

// ── Write or verify ──────────────────────────────────────────────────────────
let current = null;
try { current = readText(OUT); } catch { /* not written yet */ }

if (CHECK_ONLY) {
  if (current !== content) {
    console.error(`\n❌  ${OUT} is out of date with src/styles/{tokens,global}.css.`);
    console.error('    Run `npm run gen:series-colors` and commit the result.\n');
    process.exit(1);
  }
  console.log(`✓ ${OUT} is up to date (${Object.keys(sorted).length} series)`);
} else {
  writeFileSync(resolve(ROOT, OUT), content);
  console.log(`✓ wrote ${OUT} (${Object.keys(sorted).length} series)`);
}
