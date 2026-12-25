#!/usr/bin/env node
/**
 * check-data.mjs — Data integrity checks.
 * Collects every failure before printing; exits 1 if any found.
 * Usage: npm run check
 */

import { existsSync, readdirSync } from 'fs';
import { resolve, basename } from 'path';
import { execFileSync } from 'child_process';
import { buildSeries } from './gen-series.mjs';
import { hasEventPage, pageSlugs } from '../src/lib/eventSlugs.js';
import {
  ROOT, readText, readJson, collector, walkCalendar,
  defaultYear, parisClock, utcDay,
  DAYS, HHMM_RE, DURATION_RE, ISO_DATE_RE, stripHtml,
  RALLY_SERIES, MULTI_DRIVER_SERIES, NO_TEAM_SERIES,
} from './lib.mjs';

const root = ROOT;

const c = collector();
const fail = c.fail;    // accumulated failure messages
const check = c.check;  // check(label, items, test): test(item, i) → failure msg | falsy

// ── Load data ────────────────────────────────────────────────────────────────

const calendar      = readJson('data/calendar.json');
const seriesJson    = readJson('data/series.json');
const tracksJson    = readJson('data/tracks.json');
const seriesContent = readJson('data/seriesContent.json');
const standingsJson = readJson('data/standings.json');
// Series colour vars are defined in tokens.css; .t-{slug} tag rules live in global.css.
const cssText       = ['src/styles/tokens.css', 'src/styles/global.css'].map(readText).join('\n');
const mainJsText    = readText('src/client/main.js');

// ── Helpers ──────────────────────────────────────────────────────────────────

// Every event needs these as non-empty strings. An event missing one is
// reported by name and left out of the later checks, which would otherwise
// stop on a TypeError (ev.date.slice, ev.title.toUpperCase…).
const REQUIRED_FIELDS = ['series', 'title', 'time', 'track', 'date'];

// Collect calendar events in document order, grouped by series
function collectCalEvents() {
  const all = [];
  for (const { month, week, ev } of walkCalendar(calendar)) {
    c.tick();
    const missing = REQUIRED_FIELDS.filter(k => typeof ev[k] !== 'string' || !ev[k].trim());
    if (missing.length) {
      fail.push(`[required-fields] ${ev.series ?? '(no series)'} "${ev.title ?? '(no title)'}" in "${week.label}" (${month.month}${month.year ? ' ' + month.year : ''}) has no ${missing.join(', ')}`);
      continue;
    }
    all.push({ ev, week, month });
  }
  return all;
}

const allEvents = collectCalEvents();
const allSeriesInCal = [...new Set(allEvents.map(({ ev }) => ev.series))];

// seriesContent slugs
const contentSlugs = new Set(seriesContent.map(s => s.slug));

// Anti-regression (ADR-0002): the per-series metadata table must NOT come back
// into client code — index.astro embeds data/seriesContent.json as #series-meta.
if (mainJsText.includes('const seriesMetadata')) {
  fail.push('[series-metadata] src/client/main.js defines a hardcoded seriesMetadata table again — read #series-meta instead (ADR-0002)');
}
c.tick();

// seriesLabels keys (main.js): a slug missing there falls back to the slug in
// upper case, but a chip label is still wanted for every calendar series.
let labelBlock = mainJsText.slice(mainJsText.indexOf('const seriesLabels = {'));
labelBlock = labelBlock.slice(0, labelBlock.indexOf('};') + 2);
const labelKeys = new Set([...labelBlock.matchAll(/(?:'([^']+)'|(\w[\w-]*))\s*:\s*'/g)].map(m => m[1] ?? m[2]));

// CSS helpers
function hasCssVar(slug) {
  return new RegExp(`--${slug}[^a-zA-Z0-9_-]`).test(cssText);
}
function hasCssTagRule(slug) {
  // Matches `.t-{slug}` or `.t-{slug} ` or `.t-{slug}{`
  return new RegExp(`\\.t-${slug.replace(/-/g, '\\-')}[\\s{,]`).test(cssText);
}

// ── (a) series.json regeneration deep-compare ────────────────────────────────
{
  // Regenerate in memory with the generator itself, so the two can't drift.
  const { series: generated, errors: genErrors } = buildSeries(calendar);
  for (const e of genErrors) { c.tick(); fail.push(`[series.json] ${e}`); }

  const committedKeys = Object.keys(seriesJson);
  const generatedKeys = Object.keys(generated);

  for (const k of [...new Set([...committedKeys, ...generatedKeys])]) {
    c.tick();
    const committed = seriesJson[k];
    const gen = generated[k];
    if (!committed) { fail.push(`[series.json stale] key "${k}" in generated but missing from committed file`); continue; }
    if (!gen)       { fail.push(`[series.json stale] key "${k}" in committed file but not found in calendar.json`); continue; }
    if (JSON.stringify(committed) !== JSON.stringify(gen)) {
      fail.push(`[series.json stale] "${k}" differs — run \`npm run gen:series\``);
    }
  }
}

// ── (b) series.json date validity + ascending order ──────────────────────────
for (const [slug, entries] of Object.entries(seriesJson)) {
  let prevTs = -Infinity;
  let prevName = '';
  for (const { name, date } of entries) {
    c.tick();
    const ts = new Date(date).getTime();
    if (isNaN(ts)) {
      fail.push(`[dates] "${slug}" → "${name}" has unparseable date: ${date}`);
      prevTs = -Infinity; prevName = name; continue;
    }
    if (ts < prevTs) {
      fail.push(`[dates] "${slug}" non-ascending: "${prevName}" > "${name}" (${date})`);
    }
    prevTs = ts; prevName = name;
  }
}

// ── (c) calendar ev.track exists on disk ─────────────────────────────────────
const svgDir = resolve(root, 'public/assets/tracks/maps');
check('track-svgs', allEvents, ({ ev }) => {
  if (!ev.track) return null;
  const file = resolve(svgDir, ev.track);
  if (!existsSync(file)) return `"${ev.track}" not found on disk (series: ${ev.series})`;
  return null;
});

// ── (d) tracks.json browserSvg + calendarSvgs exist ─────────────────────────
for (const track of tracksJson) {
  if (track.browserSvg) {
    c.tick();
    if (!existsSync(resolve(svgDir, track.browserSvg))) {
      fail.push(`[tracks.json] "${track.slug}" browserSvg "${track.browserSvg}" not found on disk`);
    }
  }
  for (const svg of track.calendarSvgs ?? []) {
    c.tick();
    if (!existsSync(resolve(svgDir, svg))) {
      fail.push(`[tracks.json] "${track.slug}" calendarSvgs entry "${svg}" not found on disk`);
    }
  }
  for (const layout of track.layouts ?? []) {
    for (const svg of layout.calendarSvgs ?? []) {
      c.tick();
      if (!existsSync(resolve(svgDir, svg))) {
        fail.push(`[tracks.json] "${track.slug}" layouts[${layout.id}] calendarSvgs entry "${svg}" not found on disk`);
      }
    }
  }
}

// ── (d1) every track has coordinates ────────────────────────────────────────
// The world map (/map, series pages) pins every track from lat/lng, and the
// Location card on track pages needs them too. Decimal degrees, WGS84.
for (const t of tracksJson) {
  c.tick();
  const ok = typeof t.lat === 'number' && typeof t.lng === 'number'
    && Math.abs(t.lat) <= 90 && Math.abs(t.lng) <= 180;
  if (!ok) fail.push(`[tracks.json] ${t.slug} has no valid lat/lng (decimal degrees): the world map can't pin it`);
}

// ── (d1a) hand placement of a track drawing on the world map ─────────────────
// `mapPlacement: { rotate, flip? }` turns (degrees clockwise) and mirrors the
// stylised SVG so it lies north-up like the real circuit, for tracks with no
// venue plan from OSM.
for (const t of tracksJson) {
  if (t.mapPlacement === undefined) continue;
  c.tick();
  const m = t.mapPlacement;
  const keys = Object.keys(m ?? {});
  if (!m || typeof m !== 'object' || keys.some((k) => !['rotate', 'flip'].includes(k))) fail.push(`[tracks.json] ${t.slug}.mapPlacement takes only rotate and flip`);
  else if (m.rotate !== undefined && !(typeof m.rotate === 'number' && m.rotate > -360 && m.rotate < 360)) fail.push(`[tracks.json] ${t.slug}.mapPlacement.rotate must be degrees between -360 and 360`);
  else if (m.flip !== undefined && typeof m.flip !== 'boolean') fail.push(`[tracks.json] ${t.slug}.mapPlacement.flip must be true or false`);
}

// ── (d1b) venue plans from OpenStreetMap ──────────────────────────────────────
// data/venues/{slug}.json (npm run venues:fetch) draws the track page's venue
// map and the world map's real-size circuit. Each file belongs to a track, is
// measured from that track's pin, and carries the OSM credit.
if (existsSync(resolve(ROOT, 'data/venues'))) {
  for (const f of readdirSync(resolve(ROOT, 'data/venues')).filter((n) => n.endsWith('.json'))) {
    c.tick();
    const v = readJson(`data/venues/${f}`);
    const t = tracksJson.find((x) => x.slug === v.slug);
    if (`${v.slug}.json` !== f) fail.push(`[venues] ${f}: slug "${v.slug}" does not match the file name`);
    else if (!t) fail.push(`[venues] ${f}: no track "${v.slug}" in tracks.json`);
    else if (v.origin?.[0] !== t.lat || v.origin?.[1] !== t.lng) fail.push(`[venues] ${f}: measured from ${v.origin}, but the track's pin is ${t.lat},${t.lng}: run npm run venues:fetch -- ${v.slug}`);
    if (!/OpenStreetMap/.test(v.attribution ?? '')) fail.push(`[venues] ${f}: no OpenStreetMap attribution (ODbL requires it)`);
  }
}

// ── (d1c) sectors and grid (data/trackTiming.json) ───────────────────────────
// Our own data over the OSM plans: each entry names a venue file and one of
// its circuits, and gives the timing line and two sector lines in its metres.
if (existsSync(resolve(ROOT, 'data/trackTiming.json'))) {
  const tt = readJson('data/trackTiming.json');
  const pt = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  for (const [slug, e] of Object.entries(tt.tracks ?? {})) {
    c.tick();
    const f = resolve(ROOT, `data/venues/${slug}.json`);
    if (!existsSync(f)) { fail.push(`[trackTiming] ${slug}: no data/venues/${slug}.json`); continue; }
    const v = readJson(`data/venues/${slug}.json`);
    if (!v.circuits.some((x) => x.name === e.circuit)) fail.push(`[trackTiming] ${slug}: no circuit "${e.circuit}" in its venue plan`);
    const sectorsOk = e.sectors == null || (Array.isArray(e.sectors) && e.sectors.length === 2 && e.sectors.every(pt));
    const kmOk = e.sectorKm == null || (Array.isArray(e.sectorKm) && e.sectorKm.length === 3 && e.sectorKm.every((n) => n > 0));
    if (!pt(e.control) || !sectorsOk || !kmOk || (e.sectors == null && e.sectorKm == null) || (e.speedTrap && !pt(e.speedTrap)))
      fail.push(`[trackTiming] ${slug}: needs control [x, y], and sectors (two [x, y]) or sectorKm (three lengths); speedTrap is [x, y]`);
  }
}

// ── (d2) FIA licence on tracks and layouts ───────────────────────────────────
// Grade is one of the FIA's published grades; pole, when present, is a side. A
// track with layouts carries `fia` on each layout, never on the track itself
// (the page swaps the licence with the layout buttons).
const FIA_GRADES = new Set(['1', '2', '3', '3E', '3R', '4', '6A', '6R', '6RW', 'FE']);
const FIA_POLES = new Set(['Left', 'Right']);
const checkFia = (where, fia) => {
  c.tick();
  if (typeof fia !== 'object' || fia === null || !FIA_GRADES.has(fia.grade)) {
    fail.push(`[tracks.json] ${where} fia.grade "${fia?.grade}" is not an FIA grade (${[...FIA_GRADES].join(', ')})`);
  }
  if ('pole' in (fia ?? {}) && !FIA_POLES.has(fia.pole)) {
    fail.push(`[tracks.json] ${where} fia.pole "${fia.pole}" must be Left or Right (omit it when the FIA gives none)`);
  }
};
// ── (d3) per-layout specs ────────────────────────────────────────────────────
// Length, turns and lap record belong to a layout. Every layout of a multi-layout
// track states its own (null = no reliable figure, the page hides the cell), so a
// layout can never silently show another one's numbers. The track's own fields
// mirror the default layout (the one that draws browserSvg), which other pages read.
const LAP_TIME = /^\d{1,2}:\d{2}\.\d{3}$/;
const checkRecord = (where, r) => {
  if (r === null || r === undefined) return;
  c.tick();
  if (typeof r !== 'object' || !LAP_TIME.test(r.time ?? '') || typeof r.driver !== 'string' || !r.driver) {
    fail.push(`[tracks.json] ${where} lapRecord needs { time: "m:ss.mmm", driver, series?, year? }`);
  }
};
const norm = v => JSON.stringify(v ?? null, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x);
for (const track of tracksJson) {
  checkRecord(`"${track.slug}"`, track.lapRecord);
  if (!track.layouts?.length) continue;
  for (const layout of track.layouts) {
    const where = `"${track.slug}" layouts[${layout.id}]`;
    for (const key of ['length', 'turns', 'lapRecord']) {
      c.tick();
      if (!(key in layout)) fail.push(`[tracks.json] ${where} must state its own ${key} (null if unknown): layouts differ`);
    }
    if (layout.length != null && !(layout.length > 0)) fail.push(`[tracks.json] ${where} length must be a number of km`);
    if (layout.turns != null && !Number.isInteger(layout.turns)) fail.push(`[tracks.json] ${where} turns must be an integer`);
    checkRecord(where, layout.lapRecord);
  }
  const def = track.layouts.filter(l => (l.calendarSvgs ?? []).includes(track.browserSvg));
  c.tick();
  if (def.length !== 1) {
    fail.push(`[tracks.json] "${track.slug}" browserSvg "${track.browserSvg}" must be drawn by exactly one layout (found ${def.length})`);
    continue;
  }
  for (const key of ['length', 'turns', 'lapRecord']) {
    if (norm(track[key]) !== norm(def[0][key])) {
      fail.push(`[tracks.json] "${track.slug}" ${key} must mirror its default layout "${def[0].id}" (the one drawing browserSvg)`);
    }
  }
}

for (const track of tracksJson) {
  if (track.fia) {
    if (track.layouts?.length) fail.push(`[tracks.json] "${track.slug}" has layouts: put fia on each layout, not on the track`);
    else checkFia(`"${track.slug}"`, track.fia);
  }
  for (const layout of track.layouts ?? []) {
    if (layout.fia) checkFia(`"${track.slug}" layouts[${layout.id}]`, layout.fia);
  }
}

// ── (e) every calendar series key is fully registered ────────────────────────
check('series-registration', allSeriesInCal, slug => {
  const msgs = [];
  if (!seriesJson[slug])     msgs.push('missing from series.json');
  if (!contentSlugs.has(slug)) msgs.push('missing from seriesContent.json');
  if (!labelKeys.has(slug))  msgs.push('missing from seriesLabels in main.js');
  if (!hasCssVar(slug))      msgs.push(`no --${slug} CSS variable`);
  if (!hasCssTagRule(slug))  msgs.push(`no .t-${slug} CSS rule`);
  return msgs.length ? `"${slug}": ${msgs.join(', ')}` : null;
});

// ── (f) email PNGs exist for every non-WRC, non-placeholder track ────────────
const emailDir = resolve(root, 'public/assets/tracks/email');
check('email-pngs', allEvents, ({ ev }) => {
  if (!ev.track) return null;
  // Skip WRC flag SVGs, placeholder SVGs
  if (ev.track.endsWith('-wrc.svg')) return null;
  if (ev.track === 'tbc.svg' || ev.track === 'tbd.svg') return null;
  const base = basename(ev.track, '.svg');
  const pngPath = resolve(emailDir, base + '.png');
  if (!existsSync(pngPath)) {
    return `"${base}.png" missing for track "${ev.track}" (series: ${ev.series})`;
  }
  return null;
});

// ── (g) result entries have valid YYYY-MM-DD dates ───────────────────────────
check('result-dates', allEvents, ({ ev, week }) => {
  if (!ev.results) return null;
  for (const r of ev.results) {
    if (!r.date) return `[${ev.series}] "${ev.title}" (${week.label}) result missing "date"`;
    if (!ISO_DATE_RE.test(r.date)) return `[${ev.series}] "${ev.title}" (${week.label}) result date "${r.date}" is not YYYY-MM-DD`;
  }
  return null;
});

// ── (g1) optional display fields: classes, sessions, support-race times ─────
// `time` stays the source for the chip and countdowns; `sessions` is the richer
// view of the same weekend, so its race must agree with it.
const plainTime = stripHtml;   // local alias: the event `time` string minus HTML tags
const parisParts = parisClock; // local alias: { day, hhmm } of an ISO instant in Paris
check('event-display-fields', allEvents, ({ ev, week }) => {
  const id = `[${ev.series}] "${ev.title}" (${week.label})`;
  if (ev.classes !== undefined) {
    if (!Array.isArray(ev.classes) || !ev.classes.length || ev.classes.some(c => typeof c !== 'string' || !c.trim())) {
      return `${id} "classes" must be a non-empty array of non-empty strings`;
    }
  }
  if (ev.lineup !== undefined) {
    const ok = Array.isArray(ev.lineup) && ev.lineup.length && ev.lineup.every(t =>
      t.team && Array.isArray(t.drivers) && t.drivers.length &&
      t.drivers.every(d => d.name && /^[A-Z]{2}$/.test(d.country)));
    if (!ok) return `${id} "lineup" must be [{ team, drivers: [{ name, country: "NZ" }] }]`;
  }
  for (const s of ev.sub ?? []) {
    if (s.time !== undefined && !HHMM_RE.test(s.time)) return `${id} sub "${s.label}" time "${s.time}" is not HH:MM`;
    if (s.day !== undefined && !DAYS.includes(s.day)) return `${id} sub "${s.label}" day "${s.day}" is not MON–SUN`;
    if (s.time && !s.day) return `${id} sub "${s.label}" has a time but no day`;
  }
  if (ev.sessions === undefined) return null;
  if (!Array.isArray(ev.sessions) || !ev.sessions.length) return `${id} "sessions" must be a non-empty array`;
  let prev = -1;
  for (const s of ev.sessions) {
    if (!DAYS.includes(s.day)) return `${id} session day "${s.day}" is not MON–SUN`;
    if (!s.label || typeof s.label !== 'string') return `${id} session on ${s.day} has no label`;
    if (!HHMM_RE.test(s.time ?? '')) return `${id} session "${s.label}" time "${s.time}" is not HH:MM`;
    if (s.duration !== undefined && !DURATION_RE.test(s.duration)) return `${id} session "${s.label}" duration "${s.duration}" is not like "2h40", "6h" or "45min"`;
    const idx = DAYS.indexOf(s.day);
    if (idx < prev) return `${id} sessions must be in weekday order (${s.day} "${s.label}" comes after a later day)`;
    prev = idx;
  }
  // The single RACE session must match both `time` and `date`.
  const races = ev.sessions.filter(s => /^RACE$/i.test(s.label));
  const timeRaces = [...plainTime(ev.time).matchAll(/RACE:?\s*(\d{2}:\d{2})/gi)].map(m => m[1]);
  if (races.length === 1 && timeRaces.length === 1 && races[0].time !== timeRaces[0]) {
    return `${id} sessions RACE ${races[0].time} disagrees with time "${plainTime(ev.time)}"`;
  }
  if (races.length === 1) {
    const p = parisParts(ev.date);
    if (p.hhmm === races[0].time && p.day !== races[0].day) {
      return `${id} sessions RACE is on ${races[0].day} but date falls on ${p.day}`;
    }
  }
  return null;
});

// ── (g2) every winner / standings country code has a flag file ──────────────
// An unknown code ("SW" for Sweden) renders a broken image on results pages.
const flagDir = resolve(root, 'public/assets/flags');
const hasFlag = (code) => existsSync(resolve(flagDir, `${code}.svg`));
check('result-flags', allEvents, ({ ev, week }) => {
  for (const r of ev.results ?? []) {
    if (r.country && !hasFlag(r.country)) return `[${ev.series}] "${ev.title}" (${week.label}) country "${r.country}" has no public/assets/flags/${r.country}.svg`;
  }
  return null;
});
for (const [slug, tables] of Object.entries(standingsJson)) {
  for (const [tab, table] of Object.entries(tables)) {
    for (const e of table.entries ?? []) {
      c.tick();
      if (e.country && !hasFlag(e.country)) fail.push(`[standings.json] ${slug}.${tab} "${e.name}" country "${e.country}" has no flag SVG`);
    }
  }
}

// ── (g2a) result rows have their series' shape ──────────────────────────────
// Code audit F-091: endurance rows list the crew in `winners` (an array);
// other series have one `winner`. Rally rows also need `co_driver` and a
// `manufacturer` (not `team`); every other series needs a `team`. A row with a
// `note` and no winner (an abandoned race) is allowed.
check('result-shape', allEvents, ({ ev, week }) => {
  const id = `[${ev.series}] "${ev.title}" (${week.label})`;
  const multi = MULTI_DRIVER_SERIES.has(ev.series);
  const rally = RALLY_SERIES.has(ev.series);
  for (const r of ev.results ?? []) {
    const at = `${id}${r.race_label ? ` ${r.race_label}` : ''}`;
    if (!r.winner && !r.winners && r.note) continue;
    if (multi) {
      if (r.winner !== undefined) return `${at}: endurance results list the crew in "winners" (an array), not "winner"`;
      if (!Array.isArray(r.winners) || !r.winners.length || !r.winners.every(n => typeof n === 'string' && n.trim())) return `${at}: "winners" must be a non-empty array of names`;
    } else {
      if (r.winners !== undefined) return `${at}: this series has one "winner", not "winners"`;
      if (typeof r.winner !== 'string' || !r.winner.trim()) return `${at}: no "winner"`;
    }
    if (rally) {
      if (!r.co_driver) return `${at}: rally results need "co_driver"`;
      if (r.team !== undefined) return `${at}: rally results use "manufacturer", not "team"`;
      if (!r.manufacturer) return `${at}: rally results need "manufacturer"`;
    } else if (!NO_TEAM_SERIES.has(ev.series)) {
      if (r.manufacturer !== undefined) return `${at}: "manufacturer" is for rally results; use "team"`;
      if (!r.team) return `${at}: no "team"`;
    }
  }
  return null;
});

// ── (g2b) `date` is Paris time and agrees with `time` ───────────────────────
// Code audit F-057/F-058: the row shows `time`, while countdowns, the live
// flag, feeds, series.json and the newsletter read `date`. `date` must carry
// the Paris offset of its own instant (not the circuit's, not +01:00 in
// summer), and its Paris clock must be one of the times `time` lists. TBC rows
// and rows with no clock time are skipped.
check('date-paris-time', allEvents, ({ ev, week }) => {
  const id = `[${ev.series}] "${ev.title}" (${week.label})`;
  const ms = Date.parse(ev.date);
  if (Number.isNaN(ms)) return `${id} date "${ev.date}" does not parse`;
  const { hhmm } = parisClock(ev.date);
  const [y, mo, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(ms).split('-').map(Number);
  const mins = Math.round((Date.UTC(y, mo - 1, d, +hhmm.slice(0, 2), +hhmm.slice(3)) - ms) / 60000);
  const want = `+0${mins / 60}:00`;
  if (!String(ev.date).endsWith(want)) return `${id} date "${ev.date}" is not written in Paris time (Paris is ${want} then; the instant is ${hhmm} Paris)`;
  const t = stripHtml(ev.time);
  const times = t.match(/\d{2}:\d{2}/g) ?? [];
  if (/TBC/.test(t) || !times.length) return null;
  if (!times.includes(hhmm)) return `${id} time "${t}" does not include ${hhmm}, the Paris clock of date ${ev.date}: change both together`;
  return null;
});

// ── (g3) _redirects: one rule per path ──────────────────────────────────────
// Cloudflare rejects the whole deploy on a duplicate path, and `wrangler dev`
// doesn't catch it. Astro's config `redirects` are appended to the same file,
// so they must stay empty.
{
  const lines = readText('public/_redirects').split('\n')
    .map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
  const seen = new Set();
  for (const l of lines) {
    c.tick();
    const src = l.split(/\s+/)[0];
    if (seen.has(src)) fail.push(`[public/_redirects] duplicate rule for ${src}`);
    seen.add(src);
  }
  c.tick();
  if (/^\s*redirects\s*:/m.test(readText('astro.config.mjs')))
    fail.push('[astro.config.mjs] has `redirects`: put them in public/_redirects instead (Astro appends them there and duplicates fail the deploy)');
}

// ── (g4) season consistency: year, week range, event URLs, F1 weekends ──────
// Every month carries its `year` (checked first: a month without one would
// silently follow DEFAULT_CALENDAR_YEAR in src/lib/season.ts and jump to the
// next season when the site rolls over). An event filed under the wrong month
// renders in the wrong year and converts its times with the wrong DST offset,
// and nothing else notices, so the invariants are enforced here.
// DEFAULT_CALENDAR_YEAR is imported from src/lib/season.ts via lib.mjs (above).
c.tick();
if (!defaultYear) {
  fail.push('[season] could not read DEFAULT_CALENDAR_YEAR from src/lib/season.ts');
} else {
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const DAY_MS = 864e5;
  const yearOf = (month) => month.year ?? defaultYear;
  check('month-year', calendar, (month) =>
    Number.isInteger(month.year) ? null
      : `${month.month} has no "year": add one (e.g. "year": ${defaultYear}) right after "month" in data/calendar.json`);

  // "WEEK 45 • NOV 06-08", "WEEK 09 • FEB 28 - MAR 01" or "WEEK 02 • JAN 10"
  // → UTC day numbers, rolling into the next year when the week crosses New Year.
  function weekSpan(label, year) {
    const m = /•\s*([A-Z]{3})\s+(\d{1,2})(?:\s*[-–]\s*(?:([A-Z]{3})\s+)?(\d{1,2}))?\s*$/.exec(label);
    if (!m || !MONTHS.includes(m[1])) return null;
    const startMonth = MONTHS.indexOf(m[1]);
    const endMonth = m[3] ? MONTHS.indexOf(m[3]) : startMonth;
    const endDay = Number(m[4] ?? m[2]);
    const start = Date.UTC(year, startMonth, Number(m[2]));
    let end = Date.UTC(year, endMonth, endDay);
    if (end < start) end = Date.UTC(year + 1, endMonth, endDay);
    return { start, end };
  }
  const yearFits = ({ ev, week, month }) => {
    const year = yearOf(month);
    const span = weekSpan(week.label, year);
    const evYear = Number(ev.date.slice(0, 4));
    return evYear === year || (span !== null && evYear === new Date(span.end).getUTCFullYear());
  };

  // (g4a) the event's date is in the year of the month it is filed under
  check('season-year', allEvents, (item) => {
    if (yearFits(item)) return null;
    const { ev, month } = item;
    return `[${ev.series}] "${ev.title}" is dated ${ev.date.slice(0, 10)} but filed under ${month.month} ${yearOf(month)}: move it to a month of its own year (later seasons are tagged "year")`;
  });

  // (g4b) the week label contains the event's date. `date` is Paris time, so a
  // late-evening US race lands a day after the weekend: allow one day either side.
  check('week-range', allEvents, (item) => {
    const { ev, week, month } = item;
    const id = `[${ev.series}] "${ev.title}"`;
    const span = weekSpan(week.label, yearOf(month));
    if (!span) return `${id} week label "${week.label}" is not like "WEEK 45 • NOV 06-08"`;
    if (!yearFits(item)) return null;   // already reported by season-year
    const t = utcDay(ev.date);
    if (t < span.start - DAY_MS || t > span.end + DAY_MS) {
      return `${id} is dated ${ev.date.slice(0, 10)} but sits in "${week.label}" (${month.month})`;
    }
    return null;
  });

  // (g4c) every event page gets a unique URL. The slugs come from
  // src/lib/eventSlugs.js, the module the site builds them with: a repeated
  // series+title in one year gets a month suffix, so a clash is the same title
  // twice in the same month, or two pinned slugs.
  {
    const pages = allEvents.filter(({ ev }) => hasEventPage(ev));
    const slugs = pageSlugs(pages.map(it => ({ year: yearOf(it.month), ev: it.ev })));
    const slugOf = new Map(pages.map((it, i) => [it, slugs[i]]));
    const owners = new Map();
    check('event-urls', pages, (it) => {
      const { ev } = it;
      const url = `/events/${yearOf(it.month)}/${slugOf.get(it)}`;
      const other = owners.get(url);
      owners.set(url, `[${ev.series}] "${ev.title}" (${ev.date.slice(0, 10)})`);
      return other
        ? `${url} is used by both ${other} and [${ev.series}] "${ev.title}" (${ev.date.slice(0, 10)}): pin one with "slug"`
        : null;
    });
  }

  // (g4c1) no event URL disappears. Slugs follow titles unless `slug` pins
  // them, and a second event with the same series and title adds a month
  // suffix, so an edit can silently move an indexed page. Compare with the
  // last commit: every URL it produced must still exist, or have a line in
  // public/_redirects. Skipped (with a note) where git or HEAD isn't available.
  {
    const urlsOf = (cal, defYear) => {
      const yearOfM = (month) => month.year ?? defYear;
      const pages = cal.flatMap(month => (month.weeks ?? []).flatMap(week =>
        (week.events ?? []).filter(hasEventPage).map(ev => ({ year: yearOfM(month), ev }))));
      return new Set(pageSlugs(pages).map((slug, i) => `/events/${pages[i].year}/${slug}`));
    };
    let headCal = null, headYear = defaultYear;
    try {
      const git = (p) => execFileSync('git', ['show', `HEAD:${p}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      headCal = JSON.parse(git('data/calendar.json'));
      headYear = Number(/DEFAULT_CALENDAR_YEAR\s*=\s*(\d{4})/.exec(git('src/lib/season.ts'))?.[1]) || defaultYear;
    } catch {
      console.log('  (event-urls-kept skipped: no git history to compare with)');
    }
    if (headCal) {
      const now = urlsOf(calendar, defaultYear);
      const redirected = new Set(readText('public/_redirects')
        .split('\n').map(l => l.trim().split(/\s+/)[0]).filter(p => p && !p.startsWith('#')));
      const lost = [...urlsOf(headCal, headYear)].filter(u => !now.has(u) && !redirected.has(u));
      c.tick();
      for (const u of lost) {
        fail.push(`[event-urls-kept] ${u} existed in the last commit and is gone: pin the old URL with "slug", or add a 301 for it to public/_redirects`);
      }
    }
  }

  // (g4c2) home-page week-card ids stay unique. A week split across two months
  // ("WEEK 09 • FEB 27 - MAR 01", "WEEK 09 • MAR 01") has two cards: index.astro
  // gives the second "-b", so a third card for the same week would repeat an id.
  {
    const cards = new Map();
    const weeks = calendar.flatMap(month => (month.weeks ?? []).map(week => ({ month, week })));
    check('week-ids', weeks, ({ month, week }) => {
      const n = /WEEK (\d+)/.exec(week.label)?.[1];
      if (!n) return null;
      const key = `${yearOf(month)}/${n}`;
      const seen = (cards.get(key) ?? 0) + 1;
      cards.set(key, seen);
      return seen > 2 ? `week ${n} of ${yearOf(month)} has ${seen} cards (third: "${week.label}"), so a card id would repeat` : null;
    });
  }

  // (g4d) every F1 round carries its own weekend (start/end), and it matches the date
  check('f1-weekends', allEvents.filter(({ ev }) => ev.series === 'f1'), ({ ev, week }) => {
    const id = `[f1] "${ev.title}" (${week.label})`;
    if (!ev.start || !ev.end) return `${id} is missing "start"/"end" (set for every F1 round)`;
    if (!ISO_DATE_RE.test(ev.start) || !ISO_DATE_RE.test(ev.end)) return `${id} start "${ev.start}" / end "${ev.end}" must be YYYY-MM-DD`;
    if (ev.start > ev.end) return `${id} start ${ev.start} is after end ${ev.end}`;
    if (utcDay(ev.end) - utcDay(ev.start) > 6 * DAY_MS) return `${id} weekend ${ev.start} to ${ev.end} is longer than a week`;
    const t = utcDay(ev.date);
    if (t < utcDay(ev.start) - DAY_MS || t > utcDay(ev.end) + DAY_MS) {
      return `${id} is dated ${ev.date.slice(0, 10)} but its weekend is ${ev.start} to ${ev.end}`;
    }
    return null;
  });
}

// ── (h) standings.json structure ─────────────────────────────────────────────
const validSeriesSlugs = new Set([...Object.keys(seriesJson), 'asian-le-mans']);

for (const [slug, tables] of Object.entries(standingsJson)) {
  c.tick();
  if (!validSeriesSlugs.has(slug) && !seriesContent.some(s => s.slug === slug)) {
    fail.push(`[standings.json] unknown series slug "${slug}"`);
  }

  for (const [tableKey, table] of Object.entries(tables)) {
    const prefix = `[standings.json] ${slug}.${tableKey}`;

    c.tick();
    if (!table.label) fail.push(`${prefix}: missing "label"`);

    c.tick();
    if (!table.updatedAt || !ISO_DATE_RE.test(table.updatedAt)) {
      fail.push(`${prefix}: "updatedAt" must be YYYY-MM-DD (got "${table.updatedAt}")`);
    }

    c.tick();
    if (typeof table.roundsComplete !== 'number' || table.roundsComplete < 0) {
      fail.push(`${prefix}: "roundsComplete" must be a non-negative number`);
    }

    c.tick();
    if (typeof table.totalRounds !== 'number' || table.totalRounds < 1) {
      fail.push(`${prefix}: "totalRounds" must be a positive number`);
    }

    if (!Array.isArray(table.entries) || table.entries.length === 0) {
      c.tick();
      fail.push(`${prefix}: "entries" must be a non-empty array`);
      continue;
    }

    check(`standings ${slug}.${tableKey} entries`, table.entries, (entry, i) => {
      const msgs = [];
      if (typeof entry.pos !== 'number')     msgs.push(`entry[${i}] missing numeric "pos"`);
      if (!entry.name)                        msgs.push(`entry[${i}] missing "name"`);
      if (typeof entry.points !== 'number')  msgs.push(`entry[${i}] missing numeric "points"`);
      if (i > 0 && entry.pos !== table.entries[i - 1].pos + 1) {
        msgs.push(`entry[${i}] pos ${entry.pos} is not sequential (expected ${table.entries[i - 1].pos + 1})`);
      }
      return msgs.join('; ') || null;
    });
  }
}

// ── teams table names its season ─────────────────────────────────────────────
// A series hub can show a later season than the hand-typed entry list (the hub
// moves on after the finale, src/lib/seriesSeasons.ts), so the table's heading
// reads the season from the data, not from the page.
check('teamsSeason', seriesContent.filter(s => s.teamsHeaders), (s) =>
  Number.isInteger(s.teamsSeason) ? null
    : `${s.slug} has a teams table but no integer "teamsSeason" (the season the entry list is for)`);

// ── Next Big Thing banner picks ──────────────────────────────────────────────
// data/nextBigThing.json names events by "{year}/{slug}". The banner drops a
// pick that matches no event page, so a renamed event would vanish silently:
// check that each one resolves and that both background images exist.
{
  const picks = readJson('data/nextBigThing.json');
  const pages = allEvents.filter(({ ev }) => hasEventPage(ev));
  const slugs = pageSlugs(pages.map(it => ({ year: (it.month.year ?? defaultYear), ev: it.ev })));
  const urls = new Set(pages.map((it, i) => `${(it.month.year ?? defaultYear)}/${slugs[i]}`));
  check('next-big-thing', picks, (p) => {
    if (typeof p.event !== 'string' || !urls.has(p.event)) return `nextBigThing.json: "${p.event}" is not an event page (expected "{year}/{slug}")`;
    if (typeof p.why !== 'string' || !p.why.trim()) return `nextBigThing.json: "${p.event}" has no "why"`;
    const missing = ['large', 'mobile'].map(v => `public/assets/next-big-thing/${p.image}--${v}.webp`)
      .filter(f => !existsSync(resolve(root, f)));
    return missing.length ? `nextBigThing.json: "${p.event}" has no ${missing.join(', ')}` : null;
  });
}

// ── Pre-season tracker, landing calendars, partner slots ─────────────────────
// data/preseason.json feeds the testing & car launch tracker: only announced
// dates, each with a source. data/landingPages.json names the series that get
// a /{season}-{series}-calendar page. data/partners.json holds the sponsor and
// partner slots (empty until a deal is signed); see src/lib/partners.ts.
{
  const isoDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  const seriesSlugs = new Set(seriesContent.map(s => s.slug));
  const trackSlugs = new Set(tracksJson.map(t => t.slug));
  const pre = readJson('data/preseason.json');
  const KINDS = new Set(['test', 'shakedown', 'launch']);
  for (const [season, d] of Object.entries(pre)) {
    c.tick(/^\d{4}$/.test(season) ? null : `preseason.json: key "${season}" is not a season`);
    c.tick(isoDay(d.checked) ? null : `preseason.json ${season}: "checked" must be YYYY-MM-DD`);
    const ids = new Set();
    check('preseason', d.items ?? [], (it) => {
      const where = `preseason.json ${season} "${it.id}"`;
      if (!it.id || ids.has(it.id)) return `${where}: missing or duplicate id`;
      ids.add(it.id);
      if (!seriesSlugs.has(it.series)) return `${where}: unknown series "${it.series}"`;
      if (!KINDS.has(it.kind)) return `${where}: kind must be test, shakedown or launch`;
      if (!it.title) return `${where}: no title`;
      if (!isoDay(it.start) || !isoDay(it.end) || it.end < it.start) return `${where}: start/end must be YYYY-MM-DD with end ≥ start`;
      if (!it.trackSlug && !it.venue) return `${where}: needs trackSlug or venue`;
      if (it.trackSlug && !trackSlugs.has(it.trackSlug)) return `${where}: trackSlug "${it.trackSlug}" is not in tracks.json`;
      if (!it.source?.name || !/^https:\/\//.test(it.source?.url ?? '')) return `${where}: needs source { name, url } (official dates only)`;
      return null;
    });
    check('preseason', d.carLaunches?.teams ?? [], (t) => {
      if (!t.team) return `preseason.json ${season}: a car-launch row has no team`;
      if (t.launch && !isoDay(t.launch)) return `preseason.json ${season} ${t.team}: launch must be YYYY-MM-DD`;
      if (t.launch && !t.source?.url) return `preseason.json ${season} ${t.team}: an announced launch needs its source`;
      return null;
    });
  }
  const landing = readJson('data/landingPages.json');
  c.tick(Number.isInteger(landing.firstSeason) ? null : 'landingPages.json: firstSeason must be a year');
  check('landing', landing.calendars ?? [], (s) => seriesSlugs.has(s) ? null : `landingPages.json: unknown series "${s}"`);
  const partners = readJson('data/partners.json');
  if (partners.sponsor) {
    const s = partners.sponsor;
    c.tick(s.name && s.headline && /^https:\/\//.test(s.url ?? '') ? null : 'partners.json: sponsor needs name, headline and an https url');
    c.tick(!s.logo || existsSync(resolve(root, 'public' + s.logo)) ? null : `partners.json: sponsor logo ${s.logo} not found under public/`);
  }
  for (const kind of ['watch', 'tickets']) {
    check('partners', partners[kind] ?? [], (p) => {
      if (!p.id || !p.name || !p.label) return `partners.json ${kind}: each partner needs id, name and label`;
      if (!/^https:\/\//.test(p.url ?? '')) return `partners.json ${kind} "${p.id}": url must be https`;
      if (p.series !== 'all' && !(Array.isArray(p.series) && p.series.every(x => seriesSlugs.has(x)))) return `partners.json ${kind} "${p.id}": series must be "all" or known slugs`;
      return null;
    });
  }
}

// ── Report ───────────────────────────────────────────────────────────────────

if (fail.length) {
  console.error(`\n❌  check-data: ${fail.length} failure(s) found:\n`);
  for (const msg of fail) console.error('  • ' + msg);
  console.error('');
  process.exit(1);
}

console.log(`✓ check-data: all ${c.checked} checks passed`);
