#!/usr/bin/env node
/**
 * check-recaps.mjs — validates the weekly results articles in data/recaps/.
 *
 * Each file data/recaps/{season}/week-{n}.json is one /results/{season}/week-{n}
 * page (src/lib/recaps.ts). Facts (winners, teams) come from calendar.json, so
 * this checks that every item points at a real event of that week (or of the
 * earlier week named in its own "week") that has a result, that a podium's P1
 * agrees with the calendar's winner, and that every story names its sources.
 */
import { readdirSync, existsSync } from 'fs';
import { resolve } from 'path';
import { ROOT, readJson, walkCalendar, collector, ISO_DATE_RE, HTTPS_RE, isMain } from './lib.mjs';

const DIR = 'data/recaps';
const weekNum = (label) => Number(label?.match(/WEEK\s+(\d+)/)?.[1]);

export function checkRecaps(cal = readJson('data/calendar.json')) {
  const c = collector();
  const root = resolve(ROOT, DIR);
  if (!existsSync(root)) return c;

  for (const seasonDir of readdirSync(root)) {
    for (const file of readdirSync(resolve(root, seasonDir))) {
      const rel = `${DIR}/${seasonDir}/${file}`;
      const m = file.match(/^week-(\d+)\.json$/);
      if (!/^\d{4}$/.test(seasonDir) || !m) { c.tick(`[recaps] ${rel}: name files data/recaps/{season}/week-{n}.json`); continue; }
      let r;
      try { r = readJson(rel); } catch (e) { c.tick(`[recaps] ${rel}: ${e.message}`); continue; }
      const where = `[recaps] ${rel}`;
      c.tick(r.season !== Number(seasonDir) || r.week !== Number(m[1]) ? `${where}: "season"/"week" must match the file name` : null);
      c.tick(!ISO_DATE_RE.test(r.published ?? '') ? `${where}: "published" must be YYYY-MM-DD` : null);
      c.tick(!r.headline?.trim() || r.headline.length > 120 ? `${where}: "headline" is required (≤ 120 characters)` : null);
      if (!Array.isArray(r.items) || !r.items.length) { c.tick(`${where}: "items" must be a non-empty array`); continue; }

      const seen = new Set();
      for (const item of r.items) {
        const id = `${item.series}/${item.title}`;
        const w = `${where} ${id}`;
        if (seen.has(id)) { c.tick(`${w}: listed twice`); continue; }
        seen.add(id);
        if (item.week !== undefined && !(Number.isInteger(item.week) && item.week < r.week)) { c.tick(`${w}: "week" is only for an event from an earlier week than ${r.week}`); continue; }
        const filed = item.week ?? r.week;
        const hits = [...walkCalendar(cal)].filter(({ ev, week, year }) =>
          year === r.season && weekNum(week.label) === filed && ev.series === item.series && ev.title === item.title);
        if (hits.length !== 1) { c.tick(`${w}: ${hits.length ? 'matches several events' : `no such event in week ${filed} of ${r.season}`}`); continue; }
        const { ev } = hits[0];
        c.tick(!ev.results?.length ? `${w}: the event has no result in calendar.json yet (npm run results:apply first)` : null);
        c.tick(!item.story?.trim() ? `${w}: "story" is required` : null);
        c.tick(!item.short?.trim() || item.short.length > 300 ? `${w}: "short" (the Tuesday email's summary) is required, ≤ 300 characters` : null);
        c.tick(!Array.isArray(item.sources) || !item.sources.length || !item.sources.every(s => HTTPS_RE.test(s))
          ? `${w}: "sources" must be a non-empty list of https URLs` : null);
        if (item.podium !== undefined) {
          const ok = Array.isArray(item.podium) && item.podium.length >= 1 && item.podium.length <= 3 && item.podium.every(p => typeof p === 'string' && p.trim());
          c.tick(!ok ? `${w}: "podium" must list 1 to 3 names` : null);
          const labelled = item.podiumLabel !== undefined ? ev.results?.find(x => x.race_label === item.podiumLabel) : undefined;
          c.tick(item.podiumLabel !== undefined && !labelled ? `${w}: "podiumLabel" "${item.podiumLabel}" is not a race_label of the event's results` : null);
          const only = labelled ?? (ev.results?.length === 1 ? ev.results[0] : null);
          if (ok && only?.winner) c.tick(item.podium[0] !== only.winner ? `${w}: podium P1 "${item.podium[0]}" is not the calendar's winner "${only.winner}"` : null);
        }
      }
    }
  }
  return c;
}

if (isMain(import.meta.url)) {
  const c = checkRecaps();
  if (c.fail.length) {
    console.error(`❌ check-recaps: ${c.fail.length} problem(s)`);
    c.fail.forEach(f => console.error('  • ' + f));
    process.exit(1);
  }
  console.log(`✓ check-recaps — ${c.checked} checks passed`);
}
