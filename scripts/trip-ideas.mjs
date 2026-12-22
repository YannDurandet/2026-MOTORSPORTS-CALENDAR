#!/usr/bin/env node
/**
 * trip-ideas.mjs — races close enough in place and time to make a road trip.
 *
 *   npm run trip:ideas                          the current season, upcoming only
 *   npm run trip:ideas -- 2027 9 450            season, most days apart, most km apart
 *
 * Prints pairs of events of different series at different tracks, close
 * in days and in a straight line, strongest first (series tier from
 * seriesContent.json, then distance). Races on the same day are skipped. Pairs whose two races are already
 * in one article of data/blog/ are left out. Chain pairs by hand: Imola +
 * Mugello and Mugello + Monaco make one trip.
 */
import { readdirSync } from 'fs';
import { resolve } from 'path';
import { hasEventPage, pageSlugs } from '../src/lib/eventSlugs.js';
import { ROOT, readJson, readText, walkCalendar, defaultYear, parseArgs, isMain } from './lib.mjs';

/** Every event page: { path, year, ev, track } (track null when tracks.json has none). */
export function eventPages() {
  const bySvg = new Map();
  for (const t of readJson('data/tracks.json')) {
    for (const svg of [t.browserSvg, ...(t.calendarSvgs ?? []), ...(t.layouts ?? []).flatMap(l => l.calendarSvgs ?? [])]) {
      if (svg && !bySvg.has(svg)) bySvg.set(svg, t);
    }
  }
  const pages = [...walkCalendar(readJson('data/calendar.json'))].filter(({ ev }) => hasEventPage(ev));
  const slugs = pageSlugs(pages);
  return pages.map(({ ev, year }, i) => ({ path: `/events/${year}/${slugs[i]}`, year, ev, track: bySvg.get(ev.track) ?? null }));
}

const rad = Math.PI / 180;
export function kmBetween(a, b) {
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const dayOf = (p) => Date.parse(p.ev.date.slice(0, 10)) / 864e5;

if (isMain(import.meta.url)) {
  const { args } = parseArgs(process.argv.slice(2));
  const year = Number(args[0] ?? defaultYear);
  const maxDays = Number(args[1] ?? 9), maxKm = Number(args[2] ?? 450);
  const tier = new Map(readJson('data/seriesContent.json').map(s => [s.slug, s.tier ?? 9]));
  const articles = readdirSync(resolve(ROOT, 'data/blog')).filter(f => f.endsWith('.md')).map(f => readText(`data/blog/${f}`));
  const written = (a, b) => articles.some(t => t.includes(`"${a.path.slice(8)}"`) && t.includes(`"${b.path.slice(8)}"`));

  const pages = eventPages()
    .filter(p => p.year === year && p.track && Date.parse(p.ev.date) > Date.now())
    .sort((a, b) => a.ev.date.localeCompare(b.ev.date));
  const pairs = [];
  for (const [i, a] of pages.entries()) {
    for (const b of pages.slice(i + 1)) {
      const days = dayOf(b) - dayOf(a);
      if (days < 1 || days > maxDays || a.track === b.track || a.ev.series === b.ev.series || written(a, b)) continue;
      const km = Math.round(kmBetween(a.track, b.track));
      if (km <= maxKm) pairs.push({ a, b, days, km, score: (tier.get(a.ev.series) ?? 9) + (tier.get(b.ev.series) ?? 9) });
    }
  }
  pairs.sort((x, y) => x.score - y.score || x.km - y.km);
  for (const { a, b, days, km } of pairs) {
    console.log(`${String(km).padStart(4)} km  ${days} d  ${a.ev.date.slice(0, 10)} ${a.path.slice(8)}  +  ${b.ev.date.slice(0, 10)} ${b.path.slice(8)}`);
  }
  console.error(`${pairs.length} pairs in ${year}, up to ${maxDays} days and ${maxKm} km apart`);
}
