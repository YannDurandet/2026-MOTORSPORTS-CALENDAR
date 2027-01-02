#!/usr/bin/env node
/**
 * recap-brief.mjs — the skeleton of a weekly results article.
 *
 *   npm run -s recap:brief                       → the latest finished week that has no article yet
 *   npm run -s recap:brief -- 2026 49            → that week
 *
 * Prints JSON to fill in and save as data/recaps/{season}/week-{n}.json: one
 * item per event of the week, with the calendar's result alongside (_result)
 * for reference. Events still missing a result are listed on stderr: add them
 * with `npm run results:apply` first, or drop the item. Remove the `_` keys
 * before saving. `npm run check` validates the file.
 */
import { existsSync } from 'fs';
import { resolve } from 'path';
import { ROOT, readJson, walkCalendar, parseArgs } from './lib.mjs';

// A race counts as finished 4 h after its start (`date`): enough for a Sunday
// US race to be in the Monday-evening (Auckland) run. 24-hour races start Saturday.
const GRACE_HOURS = Number(process.env.RECAP_GRACE_HOURS ?? 4);
const weekNum = (label) => Number(label?.match(/WEEK\s+(\d+)/)?.[1]);
const { args: [yearArg, weekArg] } = parseArgs();

const cal = readJson('data/calendar.json');
const cutoff = Date.now() - GRACE_HOURS * 3600_000;

// Weeks in calendar order: { year, week, label, events }
const weeks = [];
for (const { year, week, ev } of walkCalendar(cal)) {
  const n = weekNum(week.label);
  let w = weeks.find(x => x.year === year && x.week === n);
  if (!w) weeks.push(w = { year, week: n, label: week.label, events: [] });
  w.events.push(ev);
}
const done = (w) => w.events.length && w.events.every(ev => ev.date && new Date(ev.date).getTime() <= cutoff);
const has = (w) => existsSync(resolve(ROOT, `data/recaps/${w.year}/week-${w.week}.json`));

let target;
if (weekArg) {
  target = weeks.find(w => w.week === Number(weekArg) && w.year === Number(yearArg));
  if (!target) { console.error(`no week ${weekArg} in ${yearArg}`); process.exit(1); }
} else {
  target = weeks.filter(done).at(-1);
  if (!target) { console.error('no finished week in the calendar'); process.exit(1); }
  if (has(target)) { console.error(`✓ week ${target.week} of ${target.year} already has an article — nothing to write`); console.log('null'); process.exit(0); }
}

const missing = target.events.filter(ev => !ev.results?.length);
const skeleton = {
  season: target.year,
  week: target.week,
  published: new Date().toISOString().slice(0, 10),
  headline: '',
  intro: '',
  items: target.events.map(ev => ({
    series: ev.series,
    title: ev.title,
    _result: ev.results ?? 'MISSING: npm run results:apply first',
    podium: [],
    short: '',
    story: '',
    sources: [],
  })),
};
console.error(`${target.label} (${target.year}): ${target.events.length} event(s). Save as data/recaps/${target.year}/week-${target.week}.json`);
if (missing.length) console.error(`Missing results: ${missing.map(e => `${e.series}/${e.title}`).join(', ')}`);
console.log(JSON.stringify(skeleton, null, 2));
