#!/usr/bin/env node
/**
 * check-blog.mjs — validates the articles in data/blog/ (/blog/{slug}).
 *
 * The front matter must be complete, every stop must be an event page of the
 * calendar at a track we have (the route map needs its position), stops must be
 * in date order, links to event pages in the text must exist, and the article
 * must name its https sources.
 */
import { existsSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { ROOT, readJson, readText, collector, ISO_DATE_RE, HTTPS_RE, isMain } from './lib.mjs';
import { eventPages } from './trip-ideas.mjs';

const DIR = 'data/blog';

export function checkBlog() {
  const c = collector();
  const pages = new Map(eventPages().map(p => [p.path, p]));
  for (const file of readdirSync(resolve(ROOT, DIR))) {
    const where = `[blog] ${DIR}/${file}`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(file)) { c.tick(`${where}: name files {slug}.md, lower case with dashes`); continue; }
    const text = readText(`${DIR}/${file}`).replace(/\r\n/g, '\n');
    const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    let fm;
    try { fm = parse(m?.[1] ?? ''); } catch (e) { c.tick(`${where}: ${e.message}`); continue; }
    if (!fm) { c.tick(`${where}: no front matter`); continue; }

    for (const [key, max] of [['title', 60], ['subtitle', 100], ['description', 160]]) {
      c.tick(typeof fm[key] !== 'string' || !fm[key].trim() || fm[key].length > max ? `${where}: "${key}" is required (≤ ${max} characters)` : null);
    }
    c.tick(['', '-640w'].some(v => !existsSync(resolve(ROOT, `public/assets/blog/${fm.image}${v}.webp`))) || !fm.imageCredit?.trim()
      ? `${where}: "image" needs public/assets/blog/{image}.webp and {image}-640w.webp, and an "imageCredit"` : null);
    c.tick(!ISO_DATE_RE.test(fm.published ?? '') ? `${where}: "published" must be a quoted YYYY-MM-DD` : null);
    c.tick(fm.updated !== undefined && !ISO_DATE_RE.test(fm.updated) ? `${where}: "updated" must be a quoted YYYY-MM-DD` : null);
    c.tick(!Array.isArray(fm.sources) || !fm.sources.length || !fm.sources.every(s => HTTPS_RE.test(s)) ? `${where}: "sources" must be a list of https URLs` : null);
    c.tick(!m[2].trim() ? `${where}: the article is empty` : null);
    for (const [, path] of m[2].matchAll(/\]\((\/events\/\d{4}\/[^)#]+)/g)) c.tick(!pages.has(path) ? `${where}: links to ${path}, which doesn't exist` : null);

    for (const [, src] of m[2].matchAll(/<img src="([^"]+)"/g)) c.tick(!existsSync(resolve(ROOT, `public${src}`)) ? `${where}: missing image public${src}` : null);
    c.tick((m[2].match(/<img /g) ?? []).length !== (m[2].match(/<figcaption>[^\n]*Photo: /g) ?? []).length ? `${where}: every photo needs a <figcaption> with "Photo: " and its credit` : null);
    if (!Array.isArray(fm.stops) || fm.stops.length < 2) { c.tick(`${where}: "stops" needs at least two events`); continue; }
    let last = '';
    for (const s of fm.stops) {
      const page = pages.get(`/events/${s.event}`);
      const w = `${where} stop "${s.event}"`;
      if (!page) { c.tick(`${w}: no such event page`); continue; }
      c.tick(!page.track ? `${w}: the event has no track in tracks.json` : null);
      c.tick(page.ev.date < last ? `${w}: stops must be in date order` : null);
      last = page.ev.date;
      c.tick(!s.name?.trim() || !s.stay?.trim() || !s.ticket?.trim() ? `${w}: "name", "stay" and "ticket" are required` : null);
      const sides = ['above', 'below', 'left', 'right', undefined];
      const badVia = (s.via ?? []).some(p => !Array.isArray(p.at) || Math.abs(p.at[0]) > 90 || Math.abs(p.at[1]) > 180 || p.at.length !== 2 || !p.at.every(Number.isFinite) || !sides.includes(p.label));
      c.tick(badVia || !sides.includes(s.label) ? `${w}: "via" points need at: [lat, lng], and "label" is above, below, left or right` : null);
      c.tick(!HTTPS_RE.test(s.ticketUrl ?? '') ? `${w}: "ticketUrl" must be an https URL` : null);
    }
  }
  return c;
}

if (isMain(import.meta.url)) {
  const c = checkBlog();
  if (c.fail.length) {
    console.error(`❌ check-blog: ${c.fail.length} problem(s)`);
    c.fail.forEach(f => console.error('  • ' + f));
    process.exit(1);
  }
  console.log(`✓ check-blog — ${c.checked} checks passed`);
}
