#!/usr/bin/env node
/**
 * social.mjs — the week's Instagram and X posts, made from the calendar.
 *
 *   npm run social                   → the posts for this week
 *   npm run social -- 2027-01-25     → the posts for the week holding that day
 *   npm run social -- --no-video     → images and captions only (a few seconds)
 *   npm run social -- --find-photos  → free-to-use photos of the week's big race, on a numbered sheet
 *   npm run social -- --photo=3      → the posts with photo 3 behind them
 *   npm run social -- --gradient=neon → that gradient behind this week's posts
 *   npm run social -- --voice=af_heart → another voice (--no-voice for a silent video)
 *   npm run social -- --article=imola-mugello-monaco-2027 → the posts for a blog article (--article alone: the newest one)
 *   npm run social -- --dakar          → the Dakar Rally's opening posts (--dakar=stage-6.json: its standings, see social-dakar.mjs)
 *   npm run social -- --race=rolex24   → a long race explained, cars lapping its track (data/raceReels.json)
 *   npm run social -- --news=item.json → a post about one piece of news (the file's shape is at the top of social-news.mjs)
 *   npm run social -- --gradients    → every gradient on one sheet, social/gradients.png
 *
 * Two posts a week, written to social/{monday}/ (not in git):
 *   results.png, results-reel.mp4             last week's winners   (skipped when no results are in)
 *   preview.png, preview-times.png,           what is on this week, and the big race's start time in
 *   preview-reel.mp4                          7 cities              (no times while they are TBC)
 *   captions.txt                              the words for both, for Instagram and for X
 *
 * For an article (data/blog/), written to social/blog-{slug}/:
 *   article.png, article-reel.mp4, captions.txt
 *
 * Behind each post: the photo you picked for it (docs/social-posts.md), else the
 * race's Next Big Thing artwork, else a gradient from social-gradients.mjs.
 *
 * It only reads data/. It posts nothing and the website never loads it.
 * To change words, cities, hashtags or colours, edit the SETTINGS block.
 * satori turns the boxes into SVG and sharp saves the PNG, as for the site's
 * share cards (src/lib/og.ts). The videos need ffmpeg on the computer; without
 * it everything else is still made.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import { ROOT, readJson, readText, walkCalendar, parseArgs, parisClock, stripHtml, utcDay } from './lib.mjs';
import { pageSlugs, hasEventPage } from '../src/lib/eventSlugs.js';
import { isMultiDay, parisDateStr } from '../src/lib/weekend.js';
import { venueTimeZone } from '../src/lib/timezones.ts';
import { isoCountry, countryName } from '../src/lib/countries.ts';
import { PALETTES, gradient, gradientFor } from './social-gradients.mjs';
import { findPhotos, download, commonsPhoto } from './social-photos.mjs';
import { speak } from './social-voice.mjs';
import { film, PICTURE } from './social-video.mjs';
import { routeMap, travelled, pathOf } from './social-route.mjs';
import { dakar } from './social-dakar.mjs';
import { lapScenes } from './social-lap.mjs';
import { news, problems as newsProblems } from './social-news.mjs';

// ═══ SETTINGS: edit these freely ═════════════════════════════════════════════

/** Rows of the start-time post, west to east. clock: 12 = "1:40 PM", 24 = "19:40". */
const CITIES = [
  { name: 'Los Angeles', flag: 'US', zone: 'America/Los_Angeles', clock: 12 },
  { name: 'New York',    flag: 'US', zone: 'America/New_York',    clock: 12 },
  { name: 'London',      flag: 'GB', zone: 'Europe/London',       clock: 12 },
  { name: 'Paris',       flag: 'FR', zone: 'Europe/Paris',        clock: 24 },
  { name: 'Tokyo',       flag: 'JP', zone: 'Asia/Tokyo',          clock: 24 },
  { name: 'Sydney',      flag: 'AU', zone: 'Australia/Sydney',    clock: 12 },
  { name: 'Auckland',    flag: 'NZ', zone: 'Pacific/Auckland',    clock: 12 },
];

/** Who reads the videos out loud, and the cities they name after the race's own. */
const VOICE = 'bf_emma';
const SPOKEN_CITIES = ['London', 'New York'];

/** More cities, flying past at the end of the start-time video. */
const FLYBY = { Honolulu: 'Pacific/Honolulu', Vancouver: 'America/Vancouver', Denver: 'America/Denver', 'Mexico City': 'America/Mexico_City', 'São Paulo': 'America/Sao_Paulo',
  Lisbon: 'Europe/Lisbon', Johannesburg: 'Africa/Johannesburg', Helsinki: 'Europe/Helsinki', Dubai: 'Asia/Dubai', Mumbai: 'Asia/Kolkata', Bangkok: 'Asia/Bangkok', Singapore: 'Asia/Singapore', Perth: 'Australia/Perth', Brisbane: 'Australia/Brisbane' };

/** Biggest first: picks the headline race, and what stays when a week has too many. */
const SERIES_ORDER = ['f1', 'oneoff', 'motogp', 'wec', 'imsa', 'indycar', 'nascar', 'wrc', 'fe',
  'supercars', 'wsbk', 'igtc', 'dtm', 'gtwce', 'elms', 'f1a', 'sf', 'btcc'];

/** A series not listed here gets no hashtag. */
const HASHTAGS = {
  f1: '#F1', motogp: '#MotoGP', wec: '#WEC', imsa: '#IMSA', indycar: '#IndyCar', nascar: '#NASCAR',
  wrc: '#WRC', fe: '#FormulaE', supercars: '#Supercars', wsbk: '#WorldSBK', dtm: '#DTM',
  f1a: '#F1Academy', sf: '#SuperFormula', btcc: '#BTCC', elms: '#ELMS', erc: '#ERC',
};

const COLOR = { bg: '#070a10', row: '#0f141d', line: '#1e2632', white: '#ffffff', soft: '#c3ccd8', dim: '#8d99a8', chip: '#223044', nextDay: '#ffb454' };
const MAX_ROWS = 6;

// ═══ The calendar ════════════════════════════════════════════════════════════

const DAY = 86_400_000;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const plain = (html) => stripHtml(html).replace(/&rsaquo;/g, '>').replace(/&amp;/g, '&');
const rank = (ev) => { const i = SERIES_ORDER.indexOf(ev.series); return i < 0 ? 99 : i; };

const tracks = readJson('data/tracks.json');
const paints = readJson('data/seriesColors.json');
const picks = new Map(readJson('data/nextBigThing.json').map((p) => [p.event, p]));

const events = [...walkCalendar(readJson('data/calendar.json'))].map(({ ev, year }) => ({ ...ev, year }));
const paged = events.filter(hasEventPage);
const slugs = pageSlugs(paged.map((ev) => ({ year: ev.year, ev })));
paged.forEach((ev, i) => { ev.path = `${ev.year}/${slugs[i]}`; });

for (const ev of events) {
  const track = tracks.find((t) => [...(t.calendarSvgs ?? []), ...(t.layouts ?? []).flatMap((l) => l.calendarSvgs)].includes(ev.track));
  ev.venueInfo = track ? { ...track, trackSlug: track.slug } : ev.venue ?? null;
  ev.zone = venueTimeZone(ev.venueInfo && { trackSlug: track?.slug, country: countryName(isoCountry(ev.venueInfo.country)) })
    ?? venueTimeZone(ev.venueInfo && { trackSlug: track?.slug, country: ev.venueInfo.country }) ?? 'Europe/Paris';
  // The day at the circuit: a Sunday-night race in the US is already Monday in Paris.
  const raceDay = new Intl.DateTimeFormat('en-CA', { timeZone: ev.zone, dateStyle: 'short' }).format(new Date(ev.date));
  ev.first = ev.start ?? raceDay;
  ev.last = ev.end ?? raceDay;
  // Same rule as the site: a start time is official when `time` and `date` agree and nothing is TBC.
  ev.official = !/TBC/.test(ev.time) && plain(ev.time).includes(parisClock(ev.date).hhmm);
  ev.pick = picks.get(ev.path);
}

const inZone = (ev, timeZone, opts) => new Intl.DateTimeFormat('en-GB', { timeZone, ...opts }).format(new Date(ev.date));
const shortDate = (iso, opts = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(`${iso}T12:00:00Z`));

/** "25–31 Jan", "28 Dec – 3 Jan" */
function range(a, b) {
  if (a === b) return shortDate(a);
  return a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${shortDate(b)}` : `${shortDate(a)} – ${shortDate(b)}`;
}

/** When an event is on: its days for a rally or a 24-hour race, else race day at the circuit. */
function when(ev) {
  if (isMultiDay(plain(ev.time))) {
    if (ev.start && ev.end) return range(ev.start, ev.end);
    const days = plain(ev.time).match(/\b(MON|TUE|WED|THU|FRI|SAT|SUN)\b/g) ?? [];
    if (days.length > 1) return `${days[0]}–${days.at(-1)}`.replace(/[A-Z]{3}/g, (d) => d[0] + d.slice(1).toLowerCase());
  }
  // A TBC race carries a placeholder clock, which can land on the wrong side of midnight at the circuit.
  if (!ev.official && ev.end && inZone(ev, ev.zone, { dateStyle: 'short' }) !== shortDate(ev.end, { dateStyle: 'short' }))
    return shortDate(ev.end, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return inZone(ev, ev.zone, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

/** "Phillip Island Round (WSBK)" */
const named = (ev) => (ev.series === 'oneoff' ? ev.title : `${ev.title} (${ev.tag})`);

const { args: [dayArg], flags, has } = parseArgs();
const option = (name) => [...flags].find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3);
const forced = option('gradient');
if (forced !== undefined && !PALETTES[forced]) { console.error(`No gradient "${forced}". There are: ${Object.keys(PALETTES).join(', ')}`); process.exit(1); }
if (has('--gradients')) {
  const names = Object.keys(PALETTES), w = 480, h = 300;
  const cells = await Promise.all(names.map(async (name, i) => {
    const { data, info } = gradient(w, h, name);
    const label = Buffer.from(`<svg width="${w}" height="${h}"><text x="16" y="${h - 18}" font-family="sans-serif" font-size="24" font-weight="700" fill="#fff" stroke="#000" stroke-width="4" paint-order="stroke">${name}</text></svg>`);
    return { input: await sharp(data, { raw: info }).composite([{ input: label }]).png().toBuffer(), left: (i % 4) * w, top: Math.floor(i / 4) * h };
  }));
  mkdirSync(resolve(ROOT, 'social'), { recursive: true });
  await sharp({ create: { width: 4 * w, height: Math.ceil(names.length / 4) * h, channels: 3, background: '#000' } }).composite(cells).png().toFile(resolve(ROOT, 'social/gradients.png'));
  console.log('  ✓ social/gradients.png');
  process.exit(0);
}
if (dayArg && !/^\d{4}-\d{2}-\d{2}$/.test(dayArg)) { console.error('Give the day as 2027-01-25'); process.exit(1); }
const today = utcDay(dayArg ?? parisDateStr(Date.now()));
const mondayMs = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
const [monday, sunday, lastMonday, lastSunday] = [0, 6, -7, -1].map((d) => isoDay(mondayMs + d * DAY));

const byDate = (a, b) => Date.parse(a.date) - Date.parse(b.date);
const topOf = (list) => [...list].sort((a, b) => !!b.pick - !!a.pick || rank(a) - rank(b) || byDate(a, b));

const week = events.filter((ev) => ev.first <= sunday && ev.last >= monday);
const shown = topOf(week).slice(0, MAX_ROWS).sort(byDate);
const more = week.length - shown.length;
const headline = topOf(week.filter((ev) => ev.official && ev.path))[0];
const raced = events.filter((ev) => ev.results?.length && ev.last >= lastMonday && ev.last <= lastSunday);
const winners = topOf(raced).slice(0, MAX_ROWS);

/** The weekly article about these races (data/recaps), once it is written. */
const recap = (() => {
  for (const year of new Set(winners.map((ev) => ev.year))) {
    const dir = `data/recaps/${year}`;
    if (!existsSync(resolve(ROOT, dir))) continue;
    for (const name of readdirSync(resolve(ROOT, dir))) {
      const article = readJson(`${dir}/${name}`);
      if (article.items.some((i) => winners.some((ev) => i.series === ev.series && i.title === ev.title))) return article;
    }
  }
  return null;
})();

/** The blog article to post about, with the calendar's event for each stop. */
const article = await (async () => {
  if (!has('--article') && option('article') === undefined) return null;
  const { readBlogMeta } = await import('../src/lib/blogFiles.ts');
  const all = readBlogMeta().sort((a, b) => b.published.localeCompare(a.published));
  const meta = option('article') ? all.find((a) => a.slug === option('article')) : all[0];
  if (!meta) { console.error(`No such article. There are: ${all.map((a) => a.slug).join(', ')}`); process.exit(1); }
  const stops = meta.stops.map((s) => {
    const ev = events.find((e) => e.path === s.event);
    if (!ev?.venueInfo?.lat) { console.error(`${meta.slug}: no event with a track for "${s.event}"`); process.exit(1); }
    const { lat, lng } = ev.venueInfo;
    // Without published dates, a race weekend is the race day and the two days before it.
    return { ...s, ev, lat, lng, first: ev.start ?? isoDay(Date.parse(ev.last) - 2 * DAY), last: ev.last };
  });
  return { ...meta, stops, body: readText(`data/blog/${meta.slug}.md`).replace(/\r\n/g, '\n').replace(/^---[\s\S]*?\n---\n/, '') };
})();

const wantsDakar = has('--dakar') || option('dakar') !== undefined;
const raceId = option('race');
const race = raceId === undefined ? null : readJson('data/raceReels.json')[raceId];
if (raceId !== undefined && !race) { console.error(`No race reel "${raceId}". There are: ${Object.keys(readJson('data/raceReels.json')).join(', ')}`); process.exit(1); }
/** The news item to post about (--news=file.json), with its race from the calendar. */
const newsFile = option('news');
const newsItem = newsFile ? JSON.parse(readFileSync(newsFile, 'utf8')) : null;
const newsEvent = newsItem?.event ? events.find((e) => e.path === newsItem.event) : undefined;
const wrong = newsItem ? newsProblems(newsItem, newsEvent) : [];
if (wrong.length) { console.error(`Nothing made:\n  ${wrong.join('\n  ')}`); process.exit(1); }
const newsSlug = newsFile && `news-${basename(newsFile, '.json')}`;
const out = resolve(ROOT, 'social', article ? `blog-${article.slug}` : wantsDakar ? 'dakar' : newsSlug ?? (race ? `race-${raceId}` : monday));
mkdirSync(out, { recursive: true });

// ═══ Drawing ═════════════════════════════════════════════════════════════════

const file = (p) => readFileSync(resolve(ROOT, p));
const font = (name, weight, p) => ({ name, weight, style: 'normal', data: file(`node_modules/@fontsource/${p}-normal.woff`) });
const fonts = [
  font('Inter', 400, 'inter/files/inter-latin-400'), font('Inter', 700, 'inter/files/inter-latin-700'),
  font('Inter', 400, 'inter/files/inter-latin-ext-400'), font('Inter', 700, 'inter/files/inter-latin-ext-700'),
  font('Mono', 700, 'jetbrains-mono/files/jetbrains-mono-latin-700'),
  font('Title', 900, 'orbitron/files/orbitron-latin-900'),
];

const W = 1080, H = 1350, PAD = 64;
const box = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: children.flat().filter(Boolean) } });
const col = (style, ...children) => box({ flexDirection: 'column', ...style }, ...children);
const mono = (size, color, text, extra) => box({ fontFamily: 'Mono', fontWeight: 700, fontSize: size, color, whiteSpace: 'nowrap', ...extra }, text);
const img = (src, width, height, extra) => ({ type: 'img', props: { src, width, height, style: { width, height, ...extra } } });
const svgUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const paint = (value) => (value.includes('gradient') ? { backgroundImage: value } : { backgroundColor: value });

const LOGO = svgUri(readText('src/assets/dord-logo.svg'));
const flag = (country, size) => {
  const p = `public/assets/flags/${isoCountry(country ?? '')}.svg`;
  return existsSync(resolve(ROOT, p)) ? img(svgUri(readText(p)), size, size) : null;
};
function map(ev, size) {
  if (/^tb[cd]\.svg$|-wrc\.svg$/.test(ev.track)) return null;
  const svg = readText(`public/assets/tracks/maps/${ev.track}`)
    .replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<rect[^>]*fill-opacity[^>]*\/?>/g, '')
    .replace(/(\s)width="\d+"/, `$1width="${size}"`).replace(/(\s)height="\d+"/, `$1height="${size}"`);
  return img(svgUri(svg), size, size);
}
const tag = (ev, size = 24) => {
  const p = paints[ev.series] ?? { bg: '#334455', fg: '#fff' };
  return mono(size, p.fg, ev.tag, { padding: '5px 12px', borderRadius: 8, ...paint(p.bg) });
};
/**
 * The photo for a post: preview-photo.jpg or results-photo.jpg in the week's
 * folder, with a .txt of the same name. Line 1 is the credit, line 2 the link to
 * the original, line 3 the part to keep when it is cropped: top, middle or bottom.
 */
function photoFor(kind) {
  const p = ['jpg', 'jpeg', 'png', 'webp'].map((ext) => resolve(out, `${kind}-photo.${ext}`)).find(existsSync);
  if (!p) return null;
  const note = resolve(out, `${kind}-photo.txt`);
  const [credit, source, keep] = existsSync(note) ? readFileSync(note, 'utf8').split(/\r?\n/).map((l) => l.trim()) : [];
  if (!credit) { console.error(`${kind}-photo needs a credit: write who took it in ${resolve(out, `${kind}-photo.txt`)}`); process.exit(1); }
  return { path: p, position: { top: 'north', bottom: 'south' }[keep] ?? 'centre', credit: `📷 ${credit}, edited${source ? `: ${source}` : ''}` };
}
/** What sits behind a post, and how much to dim it so the white text stays readable. */
function backdrop(ev, photo, width, height) {
  if (photo) return { image: sharp(photo.path).rotate().resize(width, height, { position: photo.position }), veil: 0.15 };
  if (ev?.pick && !forced) return { image: sharp(file(`public/assets/next-big-thing/${ev.pick.image}--mobile.webp`)).resize(width, height), veil: 0.25 };
  const key = ev?.path ?? monday, { data, info } = gradient(width, height, forced ?? gradientFor(key), key);
  return { image: sharp(data, { raw: info }), veil: 0.25 };
}
/** The backdrop of an image post, fading into the background colour. A photo is shorter, so the title sits under the car. */
async function art(ev, photo, top) {
  const height = photo ? Math.round(top * 0.66) : top;
  const { image, veil } = backdrop(ev, photo, W, height);
  if (photo) return image.composite([{ input: Buffer.from(`<svg width="${W}" height="${height}"><defs><linearGradient id="f" x2="0" y2="1">
    <stop offset="0" stop-color="${COLOR.bg}" stop-opacity=".6"/><stop offset=".35" stop-color="${COLOR.bg}" stop-opacity="0"/><stop offset=".75" stop-color="${COLOR.bg}" stop-opacity="0"/><stop offset="1" stop-color="${COLOR.bg}"/>
    </linearGradient></defs><rect width="100%" height="100%" fill="url(#f)"/></svg>`) }]).png().toBuffer();
  const fade = `<svg width="${W}" height="${height}"><defs><linearGradient id="f" x2="0" y2="1">
    <stop offset="0" stop-color="${COLOR.bg}" stop-opacity="${veil}"/><stop offset=".55" stop-color="${COLOR.bg}" stop-opacity="${veil + 0.15}"/><stop offset="1" stop-color="${COLOR.bg}"/>
    </linearGradient></defs><rect width="100%" height="100%" fill="url(#f)"/></svg>`;
  return image.composite([{ input: Buffer.from(fade) }]).png().toBuffer();
}
const titleSize = (t) => (t.length <= 14 ? 84 : t.length <= 22 ? 70 : t.length <= 34 ? 58 : 48);

/** Every post is this frame: artwork and title on top, rows below, address at the bottom. */
async function post(name, { artEvent, photo, picture, kicker, badge, title, sub, side, rows, footer, address = 'dord.racing', top: height }) {
  const top = height ?? (picture ? 860 : photo ? Math.min(940, Math.max(466, H - 108 - rows.length * (badge ? 78 : 128))) : rows.length <= 2 ? 940 : rows.length === 3 ? 820 : badge || rows.length <= 5 ? 560 : 466);
  const tree = col({ width: W, height: H, fontFamily: 'Inter' },
    col({ boxSizing: 'border-box', height: top, flexShrink: 0, padding: `${PAD}px ${PAD}px 24px`, justifyContent: 'space-between' },
      box({ justifyContent: 'space-between', alignItems: 'center' }, img(LOGO, 212, 50), mono(26, COLOR.white, kicker, { letterSpacing: 2 })),
      box({ justifyContent: 'space-between', alignItems: 'flex-end' },
        col({ flex: 1 },
          badge && box({ marginBottom: 20 }, badge),
          box({ fontFamily: 'Title', fontWeight: 900, fontSize: titleSize(title), lineHeight: 1.08, color: COLOR.white, textTransform: 'uppercase' }, title),
          sub && box({ marginTop: 18, fontSize: 30, lineHeight: 1.3, color: COLOR.white }, sub)),
        side && !photo && box({ marginLeft: 32 }, side))),
    col({ flex: 1, padding: `8px ${PAD}px 0`, gap: 12 }, rows),
    box({ height: 100, flexShrink: 0, padding: `0 ${PAD}px`, alignItems: 'center', justifyContent: 'space-between' },
      box({ fontSize: 26, color: COLOR.soft }, footer), mono(28, COLOR.white, address)));
  const svg = await satori(tree, { width: W, height: H, fonts });
  await sharp({ create: { width: W, height: H, channels: 3, background: COLOR.bg } })
    .composite([{ input: picture ?? await art(artEvent, photo, top), left: 0, top: 0 }, { input: Buffer.from(svg), left: 0, top: 0 }])
    .png().toFile(resolve(out, name));
  console.log(`  ✓ ${name}`);
}

const row = (ev, ...children) => box({ alignItems: 'center', minHeight: 100, padding: '6px 20px 6px 0', backgroundColor: COLOR.row, border: `2px solid ${COLOR.line}`, borderRadius: 16 },
  box({ width: 8, height: 60, margin: '0 20px 0 16px', borderRadius: 8, ...paint(paints[ev.series]?.edge ?? '#334455') }), ...children);

const place = (ev) => ev.venueInfo ? [ev.venueInfo.city, countryName(isoCountry(ev.venueInfo.country))].filter((v, i, a) => v && a.indexOf(v) === i).join(', ') : '';
const eventRow = (ev, date = when(ev)) => row(ev,
  col({ flex: 1, gap: 8 },
    box({ alignItems: 'center', gap: 14 }, tag(ev, 20), box({ fontSize: 22, color: COLOR.dim }, place(ev))),
    box({ fontWeight: 700, fontSize: ev.title.length > 30 ? 28 : 34, color: COLOR.white }, ev.title)),
  mono(26, COLOR.white, date, { padding: '10px 16px', borderRadius: 10, backgroundColor: COLOR.chip }));

/** Second and third, once the weekly article is written. */
function podium(ev) {
  const item = recap?.items.find((i) => i.series === ev.series && i.title === ev.title);
  return item?.podium?.length === 3 ? `2nd ${item.podium[1]}   3rd ${item.podium[2]}` : null;
}

const mainResult = (ev) => ev.results.at(-1);
const winner = (r) => r.winner ?? r.winners.join(' / ');
const resultRow = (ev) => {
  const r = mainResult(ev), name = winner(r), others = winners.length <= 3 && podium(ev);
  return row(ev,
    col({ flex: 1, gap: others ? 12 : 8, padding: others ? '14px 0' : 0 },
      box({ alignItems: 'center', gap: 14 }, tag(ev, 20), box({ fontSize: 22, color: COLOR.dim }, ev.title)),
      box({ alignItems: 'center', gap: 14 }, flag(r.country, 34), box({ fontWeight: 700, fontSize: name.length > 32 ? 26 : 36, color: COLOR.white }, name)),
      others && box({ fontSize: 24, color: COLOR.soft, whiteSpace: 'pre' }, others)),
    r.team && box({ fontSize: 24, color: COLOR.soft, marginLeft: 16 }, r.team));
};

const clock = (ev, c) => new Intl.DateTimeFormat(c.clock === 12 ? 'en-US' : 'en-GB', { timeZone: c.zone, hour: c.clock === 12 ? 'numeric' : '2-digit', minute: '2-digit', hour12: c.clock === 12 }).format(new Date(ev.date)).replace(/\s/g, ' ');
const dayIn = (ev, zone) => inZone(ev, zone, { weekday: 'short' });
const hourAndMinute = (ev) => inZone(ev, ev.zone, { hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
const cityTimes = (ev) => CITIES.map((c) => `${c.name}: ${clock(ev, c)} ${dayIn(ev, c.zone)}`);
const cityRow = (ev, hideTime) => (c) => {
  const other = dayIn(ev, c.zone) !== dayIn(ev, ev.zone);
  return box({ flex: 1, alignItems: 'center', padding: '0 24px', backgroundColor: COLOR.row, border: `2px solid ${COLOR.line}`, borderRadius: 16 },
    flag(c.flag, 40),
    box({ flex: 1, marginLeft: 20, fontWeight: 700, fontSize: 34, color: COLOR.white }, c.name),
    mono(26, other ? COLOR.nextDay : COLOR.dim, inZone(ev, c.zone, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''), { marginRight: 28 }),
    mono(38, hideTime ? 'transparent' : COLOR.white, clock(ev, c), { width: 200, justifyContent: 'flex-end' }));
};

// ═══ What the voice says ═════════════════════════════════════════════════════

const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
/** "Kimi Antonelli", or "Buemi, Hartley and Hirakawa" for a crew. */
const crew = (r) => { const names = r.winners ?? [r.winner]; return names.length > 1 ? listed(names.map((n) => n.split(' ').slice(1).join(' ') || n)) : names[0]; };
/** The three biggest wins, biggest last, one per series. */
function winnersLine() {
  const top = winners.filter((ev, i) => winners.findIndex((o) => o.series === ev.series) === i || ev.series === 'oneoff').slice(0, 3).reverse();
  return top.map((ev) => `${ev.series === 'oneoff' ? ev.title : ev.tag}: ${crew(mainResult(ev))}.`).join(' ');
}
/** "Race of Champions starts at 7 PM on Saturday in Auckland, 6 AM in London and 1 AM in New York." */
function timesLine(ev) {
  const home = CITIES.find((c) => c.zone === ev.zone);
  const cities = [home, ...SPOKEN_CITIES.map((name) => CITIES.find((c) => c.name === name))].filter((c, i, a) => c && a.indexOf(c) === i);
  let day;
  const parts = cities.map((c) => {
    const time = clock(ev, { ...c, clock: 12 }).replace(':00', '').replace(/^12 PM$/, 'noon').replace(/^12 AM$/, 'midnight'), that = inZone(ev, c.zone, { weekday: 'long' }), said = that === day ? '' : ` on ${that}`;
    day = that;
    return `${time}${said} in ${c.name}`;
  });
  return `It starts at ${listed(parts)}.`;
}

// ═══ Captions ════════════════════════════════════════════════════════════════

const link = (path) => `https://dord.racing/${path}?utm_source=twitter&utm_medium=social`;
const hashtag = (ev) => (ev.series === 'oneoff' ? `#${ev.title.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').replace(/(?:^| +)(\w)/g, (_, c) => c.toUpperCase())}` : HASHTAGS[ev.series]);
const tags = (list) => [...new Set([...list.map(hashtag).filter(Boolean).slice(0, 4), '#motorsport'])].join(' ');
/** X counts any link as 23 characters and an emoji as 2. */
const xLength = (t) => [...t.replace(/https:\/\/\S+/g, 'x'.repeat(23))].reduce((n, c) => n + c.length, 0);
/** Drops list lines from the end until the post fits X's 280 characters. */
function fitX(top, lines, bottom) {
  const text = (n) => [top, lines.slice(0, n).join('\n'), bottom].filter(Boolean).join('\n\n');
  let n = lines.length;
  while (n > 1 && xLength(text(n)) > 280) n--;
  return text(n);
}
const captions = [];
const caption = (name, when, files, instagram, x, alt) => captions.push(
  `════ ${name} ════\nPost: ${when}\nFiles: ${files}\n\n── INSTAGRAM ──\n${instagram}\n\n── X (${xLength(x)}/280) ──\n${x}\n\n── ALT TEXT ──\n${alt}\n`);

// ═══ Videos: 1080 × 1920, 15 to 20 seconds, a voice and no music ═════════════

const canVideo = !has('--no-video') && spawnSync('ffmpeg', ['-version']).status === 0;
const kit = { box, col, mono, fonts, COLOR, logo: img(LOGO, 236, 56) };

/** The lines to read: yours from preview-voice.txt or results-voice.txt in the week's folder, else the ones given. */
function script(kind, lines) {
  const p = resolve(out, `${kind}-voice.txt`);
  if (!existsSync(p)) return lines;
  const own = readFileSync(p, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (own.length !== 3 && own.length !== 4) { console.error(`${kind}-voice.txt needs four lines: the question, the story, the list, the address. Leave the story out for three.`); process.exit(1); }
  const [hook, story, list, end] = own.length === 4 ? own : [own[0], null, own[1], own[2]];
  return { hook, story, list, end };
}

/** A row's lit-up twin, for when the voice reaches it. */
const lit = (tree) => ({ ...tree, props: { ...tree.props, style: { ...tree.props.style, backgroundColor: COLOR.chip, border: `2px solid ${COLOR.nextDay}` } } });
const headOf = (kicker, title) => col({ width: W, height: 240, padding: '0 60px', justifyContent: 'flex-end', gap: 14 }, mono(30, COLOR.white, kicker, { letterSpacing: 2 }),
  box({ fontFamily: 'Title', fontWeight: 900, fontSize: titleSize(title) - 8, lineHeight: 1.1, color: COLOR.white, textTransform: 'uppercase' }, title));

async function reel(name, { artEvent, photo, pictures, lines, ...rest }) {
  if (!canVideo) return false;
  const said = Object.values(lines).filter(Boolean);
  const voice = has('--no-voice') ? null : await speak(said, option('voice') ?? VOICE).catch((e) => { console.error(e.message); process.exit(1); });
  if (!pictures) {
    const { image } = backdrop(artEvent, photo, PICTURE.width, PICTURE.height);
    if (!photo && artEvent?.pick && !forced) image.blur(8);   // a banner stretched this tall turns grainy
    pictures = [await image.removeAlpha().raw().toBuffer()];
  }
  await film(resolve(out, name), { kit, pictures, bright: rest.cover ? 0.9 : photo ? 1 : 0.9, lines, voice, ...rest });
  console.log(`  ✓ ${name}${voice ? `, saying:\n${said.map((l) => `      ${l}`).join('\n')}` : ', silent'}`);
  return true;
}

/** A photo from Wikimedia Commons as the backdrop of a reel, saved in the folder. */
async function photoPixels({ page }) {
  const saved = resolve(out, `${page.split('File:')[1].replace(/[^\w.-]/g, '_')}`);
  if (!existsSync(saved)) await sharp(await commonsPhoto(page)).rotate().jpeg({ quality: 92 }).toFile(saved);
  return sharp(saved).resize(PICTURE.width, PICTURE.height).removeAlpha().raw().toBuffer();
}

/** The start-time rows of a reel, one city each, the time rolling into place. */
function startRows(ev) {
  const spin = [-7, 5, -3, 8, -1, 0].map((h) => (c) => clock({ ...ev, date: Date.parse(ev.date) + h * 3_700_000 }, c));
  return CITIES.map((c) => ({ plain: cityRow(ev)(c), lit: lit(cityRow(ev)(c)), empty: cityRow(ev, true)(c), roll: spin.map((time) => time(c)), name: c.name }));
}

// ═══ The Dakar Rally ═════════════════════════════════════════════════════════

/** A route as a picture, every stop numbered and named. With `reached`, only the way to that stop is lit, and only it stands out. */
async function routePicture(stops, width, height, fit, reached = stops.length - 1) {
  const still = await routeMap(stops, width, height, fit), whole = reached === stops.length - 1;
  const beside = (at, side = 'below', room, size, text, color) => {
    const wide = text.length * size * 0.6 + 20, high = size + 14, [x, y] = at;
    const left = side === 'left' ? x - room - wide : side === 'right' ? x + room : x - wide / 2, topAt = side === 'above' ? y - room - high : side === 'below' ? y + room : y - high / 2;
    return mono(size, color, text, { position: 'absolute', left, top: topAt, width: wide, height: high, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: 'rgba(7,10,16,.8)' });
  };
  const marks = await satori(box({ position: 'relative', width, height },
    still.towns.map((p) => beside(p.at, p.label, 12, 18, p.name, COLOR.soft)),
    still.pins.map((p, i) => beside(p.at, p.label, 28, whole || i === reached ? 26 : 20, p.name, whole || i === reached ? COLOR.white : COLOR.soft)),
    still.pins.map((p, i) => box({ position: 'absolute', left: p.at[0] - 22, top: p.at[1] - 22, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: i <= reached ? COLOR.nextDay : COLOR.dim, border: '3px solid #fff', fontFamily: 'Mono', fontWeight: 700, fontSize: 22, color: COLOR.bg }, String(i + 1)))),
  { width, height, fonts });
  const same = (p) => p, way = (legs, color) => `<path d="${legs.map((l) => pathOf(travelled(l, 1), same)).join('')}" fill="none" stroke="${color}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`;
  const ways = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${way(still.legs.slice(reached), COLOR.dim)}${way(still.legs.slice(0, reached), COLOR.nextDay)}</svg>`;
  return sharp(still.px, { raw: { width, height, channels: 3 } }).composite([{ input: Buffer.from(ways) }, { input: Buffer.from(marks) }]).png().toBuffer();
}

if (wantsDakar) {
  const words = `captions-${(option('dakar') ?? 'launch').split(/[\\/]/).at(-1).replace(/\.json$/, '')}.txt`;
  await dakar(option('dakar'), { config: readJson('data/dakar.json'), ROOT, box, col, mono, flag, COLOR, W, post, reel, script, headOf, lit, caption, fitX, link, routePicture, routeMap, photoPixels })
    .catch((e) => { console.error(e.message); process.exit(1); });
  writeFileSync(resolve(out, words), captions.join('\n\n'));
  console.log(`  ✓ ${words}`);
  process.exit(0);
}

// ═══ A blog article ══════════════════════════════════════════════════════════

if (article) {
  const { title, subtitle, description, stops, body, slug } = article;
  console.log(`Posts for "${title}", in social/blog-${slug}/`);
  const dates = (s) => range(s.first, s.last), whole = range(stops[0].first, stops.at(-1).last), year = stops.at(-1).last.slice(0, 4);

  // The article's own photos, in a larger copy when they come from Wikimedia Commons. Kept in the folder: swap one and run it again.
  const pictures = [], credits = [];
  for (const [, src, caption] of body.matchAll(/<img src="([^"]+)"[\s\S]*?<figcaption>([\s\S]*?)<\/figcaption>/g)) {
    const saved = resolve(out, `photo-${pictures.length + 1}.jpg`), page = caption.match(/https:\/\/commons\.wikimedia\.org\/wiki\/File:[^"]+/)?.[0];
    if (!existsSync(saved) && page) await commonsPhoto(page).then((large) => sharp(large).rotate().jpeg({ quality: 92 }).toFile(saved)).catch((e) => console.log(`  – using the article's smaller copy of ${src}: ${e.message}`));
    pictures.push(await sharp(existsSync(saved) ? saved : resolve(ROOT, `public${src}`)).resize(PICTURE.width, PICTURE.height).removeAlpha().raw().toBuffer());
    credits.push(`📷 ${plain(caption.split('Photo: ')[1] ?? '').replace(/(, cropped)?\.?\s*$/, '')}, edited${page ? `: ${page}` : ''}`);
  }
  if (!pictures.length) pictures.push(gradient(PICTURE.width, PICTURE.height, forced ?? gradientFor(slug), slug).data);

  // Image: the finished route over the title and the stops.
  const picture = await routePicture(stops, W, 680, { x: 0.13, y: 0.27, w: 0.66, h: 0.5 });
  await post('article.png', {
    picture, kicker: `${whole} ${year}`.toUpperCase(), title, sub: subtitle, address: 'dord.racing/blog',
    rows: stops.map((s) => eventRow(s.ev, dates(s))), footer: 'The full route, day by day',
  });

  const from = (s, before) => `${before} ${s.name} for ${s.ev.series === 'oneoff' ? s.ev.title : s.ev.tag}.`;
  const card = (s, i) => col({ flex: 1, justifyContent: 'center', gap: 16, padding: '0 34px', backgroundColor: COLOR.row, border: `3px solid ${COLOR.nextDay}`, borderRadius: 24 },
    box({ alignItems: 'center', justifyContent: 'space-between' }, tag(s.ev, 30), mono(32, COLOR.white, dates(s), { padding: '10px 18px', borderRadius: 12, backgroundColor: COLOR.chip })),
    box({ fontFamily: 'Title', fontWeight: 900, fontSize: s.name.length > 14 ? 52 : 68, color: COLOR.white, textTransform: 'uppercase' }, `${i + 1}. ${s.name}`),
    box({ fontSize: 32, color: COLOR.soft }, `Sleep in ${s.stay}`));
  const video = await reel('article-reel.mp4', {
    pictures, cover: { kicker: `ROAD TRIP · ${whole} ${year}`.toUpperCase(), title }, flyby: [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1]).filter((h) => h.length <= 34),
    route: { map: await routeMap(stops, 2376, 4224, { x: 0.12, y: 0.2, w: 0.68, h: 0.36 }), cards: stops.map(card) },
    // An article can bring its own words, in `reel:` in its front matter.
    lines: script('article', {
      hook: `${title}. ${subtitle}.`, story: description.match(/^.*?[.!?](?= |$)/)?.[0] ?? description,
      list: stops.map((s, i) => from(s, !i ? 'Start at' : i === stops.length - 1 ? 'Finish at' : 'Then')).join(' '),
      end: 'The full route, day by day, at dord dot racing.', ...article.reel,
    }),
  });
  const lines = stops.map((s, i) => `${i + 1}. ${s.name}, ${s.ev.series === 'oneoff' ? s.ev.title : s.ev.tag}: ${dates(s)}`);
  caption(title.toUpperCase(), 'once the article is live on the site', `${video ? 'article-reel.mp4 on Instagram, ' : ''}article.png on X`,
    `${title} 🏁\n\n${description}\n\n${lines.join('\n')}\n\nThe full route is on the blog: link in bio.\n\n${tags(stops.map((s) => s.ev))}${credits.length ? `\n\n${credits.join('\n')}` : ''}`,
    fitX(`${title} 🏁\n${subtitle}`, lines, `The full route: ${link(`blog/${slug}`)}`),
    `Route map: ${stops.map((s) => `${s.name}, ${dates(s)}`).join('; ')}.`);
  writeFileSync(resolve(out, 'captions.txt'), captions.join('\n\n'));
  console.log('  ✓ captions.txt');
  process.exit(0);
}

// ═══ A long race, explained ═══════════════════════════════════════════════════

if (race) {
  const ev = events.find((e) => e.path === race.event);
  if (!ev?.official) { console.error(`No official start time for "${race.event}" in the calendar`); process.exit(1); }
  console.log(`Posts for ${ev.title}, in social/race-${raceId}/`);
  const [hour, minute] = hourAndMinute(ev);
  const day = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: ev.zone, weekday: 'short', day: 'numeric', month: 'short' }).format(ms).replace(',', '').toUpperCase();
  const video = await reel(`${raceId}-reel.mp4`, {
    pictures: await Promise.all(race.photos.map(photoPixels)), cover: { kicker: race.kicker, title: race.lines.hook.replace(/\.$/, '') },
    extra: lapScenes({ lap: race.lap, drawing: readText(`public/assets/tracks/maps/${race.lap.track}`), start: hour * 60 + minute, days: [day(Date.parse(ev.date)), day(Date.parse(ev.date) + DAY)] }),
    head: headOf('YOUR START TIME', ev.title), rows: startRows(ev), rowHeight: 112, flyby: race.flyby,
    // The voice reads them in this order.
    lines: { hook: race.lines.hook, story: race.lines.story, traffic: race.lines.traffic, night: race.lines.night, list: timesLine(ev), end: race.lines.end },
  });
  const credits = [...new Set(race.photos.map((p) => `📷 ${p.credit}, edited: ${p.page}`))].join('\n');
  const times = CITIES.map((c) => `${c.name}: ${clock(ev, c)} ${dayIn(ev, c.zone)}`);
  caption(ev.title.toUpperCase(), race.post, video ? `${raceId}-reel.mp4 on Instagram and X` : 'no video made',
    `${race.caption}\n\n${times.join('\n')}\n\n${tags([ev])} #Rolex24\n\n${credits}`,
    // The licence wants the credit wherever the photos show, so X gets it too.
    fitX(race.x, [], `Your start time: ${link(`events/${ev.path}`)}\n\n📷 ${[...new Set(race.photos.map((p) => p.credit))].join('; ')}, edited: ${race.photos.map((p) => p.page).join(' ')}`),
    `${race.lines.hook} ${race.lines.story} ${race.lines.traffic} ${race.lines.night}`);
  writeFileSync(resolve(out, 'captions.txt'), captions.join('\n\n'));
  console.log('  ✓ captions.txt');
  process.exit(0);
}

// ═══ Finding a photo ═════════════════════════════════════════════════════════

const kind = newsItem ? 'news' : has('--results') ? 'results' : 'preview';
const subject = newsItem ? newsEvent : kind === 'results' ? winners[0] : headline ?? topOf(week)[0];
const stop = (why) => { console.error(why); process.exit(1); };
if (has('--find-photos') || option('find-photos')) {
  if (!subject && !option('find-photos')) stop(`No race to find a photo for in the ${kind} post. Try your own words: "--find-photos=formula e car"`);
  const series = !subject || subject.series === 'oneoff' ? '' : subject.tag, venue = subject?.venueInfo?.name ?? '';
  const searches = option('find-photos') ? [option('find-photos')]
    : [subject.title, `${venue} ${series} race`, `${series || subject.title} race car`].map((q) => q.replace(/[^\p{L}\p{N} ]/gu, ' '));
  console.log(`Looking for free photos: ${searches.join(' / ')}`);
  const list = await findPhotos(searches).catch((e) => stop(e.message));
  if (!list.length) stop('Nothing free to use. Try your own words: npm run social -- "--find-photos=formula e car"');
  const w = 480, h = 380, esc = (t) => t.replace(/[<&>]/g, (c) => `&#${c.charCodeAt(0)};`), cells = [];
  for (const [i, photo] of list.entries()) {
    const thumb = await download(photo.thumb).catch((e) => stop(e.message));
    const label = `<svg width="${w}" height="${h}"><rect width="56" height="44" fill="#000"/><text x="14" y="32" font-family="sans-serif" font-size="26" font-weight="700" fill="#fff">${i + 1}</text>
      <text x="8" y="342" font-family="sans-serif" font-size="17" fill="#fff">${esc(photo.name.slice(0, 50))}</text><text x="8" y="366" font-family="sans-serif" font-size="15" fill="#9ab">${esc([photo.year, photo.licence, photo.author.slice(0, 34)].filter(Boolean).join(' · '))}</text></svg>`;
    const cell = await sharp({ create: { width: w, height: h, channels: 3, background: '#111' } })
      .composite([{ input: await sharp(thumb).resize(w - 6, 318).toBuffer(), left: 0, top: 0 }, { input: Buffer.from(label), left: 0, top: 0 }]).png().toBuffer();
    cells.push({ input: cell, left: (i % 3) * w, top: Math.floor(i / 3) * h });
  }
  await sharp({ create: { width: 3 * w, height: Math.ceil(list.length / 3) * h, channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 88 }).toFile(resolve(out, `${kind}-choices.jpg`));
  writeFileSync(resolve(out, `${kind}-choices.json`), JSON.stringify(list, null, 2));
  console.log(`  ✓ ${kind}-choices.jpg: pick a number, then run the same command with --photo=NUMBER`);
  process.exit(0);
}
if (option('photo')) {
  const choices = resolve(out, `${kind}-choices.json`);
  if (!existsSync(choices)) stop('Run it with --find-photos first.');
  const photo = JSON.parse(readFileSync(choices, 'utf8'))[Number(option('photo')) - 1] ?? stop(`There is no photo ${option('photo')} on the sheet.`);
  await sharp(await download(photo.full).catch((e) => stop(e.message))).rotate().jpeg({ quality: 92 }).toFile(resolve(out, `${kind}-photo.jpg`));
  writeFileSync(resolve(out, `${kind}-photo.txt`), `${photo.author}, ${photo.licence}\n${photo.page}\n${option('keep') ?? 'middle'}\n`);
  console.log(`  ✓ ${kind}-photo.jpg, by ${photo.author} (${photo.licence})`);
}

// ═══ A piece of news ═════════════════════════════════════════════════════════

if (newsItem) {
  console.log(`Posts for "${newsItem.headline}", in social/${newsSlug}/`);
  await news(newsItem, { ev: newsEvent, photo: photoFor('news'), box, COLOR, post, reel, script, headOf, lit, caption, fitX, link, tag, tags, place, map, eventRow, cities: CITIES, cityRow, startRows, times: cityTimes, timesLine, when, hourAndMinute });
  writeFileSync(resolve(out, 'captions.txt'), captions.join('\n\n'));
  console.log('  ✓ captions.txt');
  process.exit(0);
}

// ═══ The two posts ═══════════════════════════════════════════════════════════

console.log(`Posts for ${range(monday, sunday)}, in social/${monday}/`);

const photos = { results: photoFor('results'), preview: photoFor('preview') };
const credit = (photo) => (photo ? `\n\n${photo.credit}` : '');

if (winners.length) {
  const lines = winners.map((ev) => `${winner(mainResult(ev))} · ${named(ev)}`);
  const artEvent = winners.find((ev) => ev.pick);
  const page = recap ? `results/${recap.season}/week-${recap.week}` : 'results';
  const promise = recap ? 'How they won it, race by race' : 'Every winner, every series';
  await post('results.png', {
    artEvent, photo: photos.results, kicker: range(lastMonday, lastSunday).toUpperCase(), title: 'Who won this weekend', sub: recap?.headline,
    rows: winners.map(resultRow), footer: promise, address: 'dord.racing/results',
  });
  const video = await reel('results-reel.mp4', {
    artEvent, photo: photos.results, head: headOf(range(lastMonday, lastSunday).toUpperCase(), 'Weekend winners'),
    rows: winners.map((ev) => ({ plain: resultRow(ev), lit: lit(resultRow(ev)), name: crew(mainResult(ev)).split(' ').at(-1), hide: true })),
    ...(winners.length <= 3 ? { rowHeight: winners.some(podium) ? 270 : 190, zoom: 1.3 } : { rowHeight: 130 }),
    lines: script('results', { hook: 'Who won this weekend?', list: winnersLine(), end: `${promise}, at dord dot racing.` }),
  });
  caption('RESULTS', 'Monday or Tuesday', `${video ? 'results-reel.mp4 on Instagram, ' : ''}results.png on X`,
    `${recap ? `${recap.headline} 🏁\n\n${recap.intro}` : 'Who won this weekend 🏁'}\n\n${lines.join('\n')}\n\n${promise}: link in bio.\n\n${tags(winners)}${credit(photos.results)}`,
    fitX(recap ? `${recap.headline} 🏁` : 'Who won this weekend 🏁', lines, `${promise}: ${link(page)}${credit(photos.results)}`),
    `Winners, ${range(lastMonday, lastSunday)}. ${lines.join('. ')}.`);
} else console.log(`  – no results post: none in the calendar for ${range(lastMonday, lastSunday)}`);

if (week.length) {
  const lines = shown.map((ev) => `${when(ev)}: ${named(ev)}`);
  await post('preview.png', {
    artEvent: headline ?? topOf(week)[0], photo: photos.preview, kicker: range(monday, sunday).toUpperCase(), title: 'This week in motorsport', sub: headline?.pick?.why,
    rows: shown.map((ev) => eventRow(ev)),
    footer: more > 0 ? `+ ${more} more, in your time zone` : 'Start times in your time zone',
  });
  if (headline) {
    const ev = headline, title = ev.pick?.title ?? ev.title, question = `What time is the ${ev.title.replace(/^The /, '')} for you?`;
    const times = cityTimes(ev);
    const others = shown.filter((o) => o !== ev).map((o) => `${named(o)}, ${when(o)}`);
    await post('preview-times.png', {
      artEvent: ev, photo: photos.preview, kicker: 'WHAT TIME IS IT FOR YOU?', badge: tag(ev, 26), title, sub: place(ev), side: map(ev, 300),
      rows: CITIES.map(cityRow(ev)), footer: 'Your city, and a live countdown',
    });
    const video = await reel('preview-reel.mp4', {
      artEvent: ev, photo: photos.preview, head: headOf('YOUR START TIME', ev.title), drawing: map(ev, 520),
      clock: hourAndMinute(ev),
      rows: startRows(ev), rowHeight: 112,
      flyby: Object.entries(FLYBY).map(([city, zone]) => `${city} ${clock(ev, { zone, clock: 12 })}`),
      lines: script('preview', { hook: question, story: ev.pick?.why, list: timesLine(ev), end: 'Not your city? Find yours at dord dot racing.' }),
    });
    caption('PREVIEW', 'Thursday', `${video ? 'preview-reel.mp4 on Instagram, ' : ''}preview.png and preview-times.png on X`,
      `${ev.title}, ${inZone(ev, ev.zone, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}. What time is that for you?\n\n${ev.pick ? `${ev.pick.why}\n\n` : ''}${times.join('\n')}\n\n${others.length ? `Also this week: ${others.join(' · ')}.\n\n` : ''}Not your city? Every race in your time zone: link in bio.\n\n${tags(topOf(shown))}${credit(photos.preview)}`,
      fitX(`${ev.title}: what time is it for you?`, times.map((t) => t.replace(': ', ' ')), `Your city: ${link(`events/${ev.path}`)}${credit(photos.preview)}`),
      `This week in motorsport, ${range(monday, sunday)}. ${lines.join('. ')}. Start time of ${ev.title}: ${times.join(', ')}.`);
  } else {
    console.log('  – no start-time image or video: no official start time this week yet');
    caption('PREVIEW', 'Thursday', 'preview.png',
      `This week in motorsport 👇\n\n${lines.join('\n')}${more > 0 ? `\n+ ${more} more on the site` : ''}\n\nEvery start time in your own time zone: link in bio.\n\n${tags(topOf(shown))}${credit(photos.preview)}`,
      fitX('This week in motorsport 👇', lines, `All of it in your time zone: ${link('')}${credit(photos.preview)}`),
      `This week in motorsport, ${range(monday, sunday)}. ${lines.join('. ')}.`);
  }
} else console.log('  – no preview post: nothing on this week');

writeFileSync(resolve(out, 'captions.txt'), captions.join('\n\n'));
console.log('  ✓ captions.txt');
if (!canVideo && !has('--no-video')) console.log('No videos: ffmpeg is not installed (see docs/social-posts.md).');
