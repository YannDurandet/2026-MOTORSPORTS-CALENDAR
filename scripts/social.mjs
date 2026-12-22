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
 *   npm run social -- --voice=bf_emma → another voice (--no-voice for a silent video)
 *   npm run social -- --gradients    → every gradient on one sheet, social/gradients.png
 *
 * Two posts a week, written to social/{monday}/ (not in git):
 *   results.png, results-reel.mp4             last week's winners   (skipped when no results are in)
 *   preview.png, preview-times.png,           what is on this week, and the big race's start time in
 *   preview-reel.mp4                          7 cities              (no times while they are TBC)
 *   captions.txt                              the words for both, for Instagram and for X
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
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import { ROOT, readJson, readText, walkCalendar, parseArgs, parisClock, stripHtml, utcDay } from './lib.mjs';
import { pageSlugs, hasEventPage } from '../src/lib/eventSlugs.js';
import { isMultiDay, parisDateStr } from '../src/lib/weekend.js';
import { venueTimeZone } from '../src/lib/timezones.ts';
import { isoCountry, countryName } from '../src/lib/countries.ts';
import { PALETTES, gradient, gradientFor } from './social-gradients.mjs';
import { findPhotos, download } from './social-photos.mjs';
import { speak } from './social-voice.mjs';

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
const VOICE = 'af_heart';
const SPOKEN_CITIES = ['London', 'New York'];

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

const out = resolve(ROOT, 'social', monday);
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
  if (!credit) { console.error(`${kind}-photo needs a credit: write who took it in social/${monday}/${kind}-photo.txt`); process.exit(1); }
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
async function post(name, { artEvent, photo, kicker, badge, title, sub, side, rows, footer, address = 'dord.racing' }) {
  const top = photo ? Math.min(940, Math.max(466, H - 108 - rows.length * (badge ? 78 : 128))) : rows.length <= 2 ? 940 : rows.length === 3 ? 820 : badge || rows.length <= 5 ? 560 : 466;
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
    .composite([{ input: await art(artEvent, photo, top), left: 0, top: 0 }, { input: Buffer.from(svg), left: 0, top: 0 }])
    .png().toFile(resolve(out, name));
  console.log(`  ✓ ${name}`);
}

const row = (ev, ...children) => box({ alignItems: 'center', minHeight: 100, padding: '6px 20px 6px 0', backgroundColor: COLOR.row, border: `2px solid ${COLOR.line}`, borderRadius: 16 },
  box({ width: 8, height: 60, margin: '0 20px 0 16px', borderRadius: 8, ...paint(paints[ev.series]?.edge ?? '#334455') }), ...children);

const place = (ev) => ev.venueInfo ? [ev.venueInfo.city, countryName(isoCountry(ev.venueInfo.country))].filter((v, i, a) => v && a.indexOf(v) === i).join(', ') : '';
const eventRow = (ev) => row(ev,
  col({ flex: 1, gap: 8 },
    box({ alignItems: 'center', gap: 14 }, tag(ev, 20), box({ fontSize: 22, color: COLOR.dim }, place(ev))),
    box({ fontWeight: 700, fontSize: ev.title.length > 30 ? 28 : 34, color: COLOR.white }, ev.title)),
  mono(26, COLOR.white, when(ev), { padding: '10px 16px', borderRadius: 10, backgroundColor: COLOR.chip }));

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
const cityRow = (ev) => (c) => {
  const other = dayIn(ev, c.zone) !== dayIn(ev, ev.zone);
  return box({ flex: 1, alignItems: 'center', padding: '0 24px', backgroundColor: COLOR.row, border: `2px solid ${COLOR.line}`, borderRadius: 16 },
    flag(c.flag, 40),
    box({ flex: 1, marginLeft: 20, fontWeight: 700, fontSize: 34, color: COLOR.white }, c.name),
    mono(26, other ? COLOR.nextDay : COLOR.dim, inZone(ev, c.zone, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''), { marginRight: 28 }),
    mono(38, COLOR.white, clock(ev, c), { width: 200, justifyContent: 'flex-end' }));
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
  return `${ev.pick ? `${ev.pick.why} ` : ''}It starts at ${listed(parts)}.`;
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

// ═══ Videos: 1080 × 1920, 10 to 20 seconds, a voice and no music ═════════════
// Hook → the rows arrive one by one → "dord.racing". Every part is drawn once,
// then slid and faded into place frame by frame and handed to ffmpeg. A voice
// reads one line over each of the three parts, and each part lasts as long as its line.

const FPS = 30, VH = 1920, BAND = 1060;
const canVideo = !has('--no-video') && spawnSync('ffmpeg', ['-version']).status === 0;

/** The three lines to read: yours from preview-voice.txt or results-voice.txt in the week's folder, else the ones given. */
function script(kind, lines) {
  const p = resolve(out, `${kind}-voice.txt`);
  if (!existsSync(p)) return lines;
  const own = readFileSync(p, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (own.length !== 3) { console.error(`${kind}-voice.txt needs three lines: over the question, over the list, over the address.`); process.exit(1); }
  return own;
}

/** Draws boxes to raw pixels. `y` is where the layer sits on the video. */
async function layer(y, height, tree, zoom = 1) {
  const size = { width: Math.round(W / zoom), height: Math.round(height / zoom) };
  const svg = await satori(col({ ...size, fontFamily: 'Inter' }, tree), { ...size, fonts });
  return { y, height, px: await sharp(Buffer.from(svg), { density: 72 * zoom }).resize(W, height, { fit: 'fill' }).ensureAlpha().raw().toBuffer() };
}

/** Lays a layer over the frame, `dy` pixels lower and `alpha` visible (0–1). */
function blend(frame, { y, height, px }, alpha, dy = 0) {
  if (alpha <= 0) return;
  const top = Math.round(y + dy);
  for (let row = Math.max(0, -top); row < height && top + row < VH; row++) {
    let from = row * W * 4, to = (top + row) * W * 3;
    for (let x = 0; x < W; x++, from += 4, to += 3) {
      if (!px[from + 3]) continue;
      const a = (px[from + 3] / 255) * alpha;
      for (let c = 0; c < 3; c++) frame[to + c] += (px[from + c] - frame[to + c]) * a;
    }
  }
}

async function reel(name, { artEvent, photo, hook, side, kicker, title, rows, rowHeight, zoom = 1, reveal = 'down', end, say }) {
  if (!canVideo) return false;
  const voice = has('--no-voice') ? null : await speak(say, option('voice') ?? VOICE).catch((e) => { console.error(e.message); process.exit(1); });
  const lasts = (i) => (voice ? voice.clips[i].length / voice.rate : 0);
  const tall = photo ? 760 : BAND, wide = photo ? 1500 : BAND * 2;   // wider than the video, so it can drift sideways
  const fadeFrom = tall * (photo ? 0.7 : 0.45);
  const { image, veil } = backdrop(artEvent, photo, wide, tall);
  const band = await image.removeAlpha().raw().toBuffer();
  const [br, bg, bb] = COLOR.bg.match(/\w\w/g).map((h) => parseInt(h, 16));
  const big = (text, size) => box({ fontFamily: 'Title', fontWeight: 900, fontSize: size, lineHeight: 1.1, color: COLOR.white, textTransform: 'uppercase' }, text);

  const logo = await layer(240, 60, box({ padding: `0 ${PAD}px`, justifyContent: 'space-between', alignItems: 'center' }, img(LOGO, 236, 56)));
  const hookLayer = await layer(photo ? 760 : 520, 1000, col({ padding: `0 ${PAD}px`, gap: 56 }, big(hook, 92), !photo && side && box({ alignSelf: 'center' }, side)));
  const head = await layer(420, 240, col({ height: 240, padding: `0 ${PAD}px`, justifyContent: 'flex-end', gap: 14 }, mono(30, COLOR.white, kicker, { letterSpacing: 2 }), big(title, titleSize(title) - 8)));
  const strips = await Promise.all(rows.map((r, i) => layer(690 + i * (rowHeight + 14), rowHeight, col({ padding: `0 ${PAD / zoom}px`, height: rowHeight / zoom }, r), zoom)));
  const endLayer = await layer(620, 700, col({ padding: `0 ${PAD}px`, gap: 36, alignItems: 'center', textAlign: 'center' },
    box({ fontSize: 46, lineHeight: 1.35, color: COLOR.soft, textAlign: 'center', justifyContent: 'center' }, end), big('dord.racing', 104), mono(30, COLOR.dim, 'FREE, NO SIGN-UP', { letterSpacing: 2 })));

  const light = 1 - veil;
  const HOOK = Math.max(1.9, lasts(0) + 0.45), STEP = rows.length > 5 ? 0.45 : 0.75, listAt = HOOK + 0.1;
  const endAt = listAt + Math.max(0.4 + rows.length * STEP + 2.4, lasts(1) + 0.7), total = endAt + Math.max(2.2, lasts(2) + 1);
  const sound = [];
  if (voice) {
    const samples = new Float32Array(Math.ceil(total * voice.rate));
    [0.15, listAt + 0.2, endAt + 0.2].forEach((at, i) => samples.set(voice.clips[i], Math.round(at * voice.rate)));
    const raw = resolve(tmpdir(), `dord-voice-${process.pid}.f32`);
    writeFileSync(raw, samples);
    // -16 LUFS is the usual loudness for speech online, and leaves room for a song under it.
    sound.push('-f', 'f32le', '-ar', String(voice.rate), '-ac', '1', '-i', raw, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '160k', '-t', String(total));
  }
  const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${VH}`, '-r', String(FPS), '-i', '-', ...sound,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', resolve(out, name)], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise((ok, no) => ffmpeg.on('close', (code) => (code ? no(new Error(`ffmpeg stopped (${code}) on ${name}`)) : ok())));

  for (let f = 0; f < total * FPS; f++) {
    const t = f / FPS, frame = Buffer.alloc(W * VH * 3);
    for (let i = 0; i < frame.length; i += 3) { frame[i] = br; frame[i + 1] = bg; frame[i + 2] = bb; }
    const lit = photo ? light * (1 - 0.6 * ease((t - HOOK) / 0.3)) : light;   // a photo steps back once the rows arrive
    const shift = Math.round((t / total) * (wide - W));
    for (let y = 0; y < tall; y++) {
      const keep = y < fadeFrom ? lit : lit * (1 - (y - fadeFrom) / (tall - fadeFrom));
      let from = (y * wide + shift) * 3, to = y * W * 3;
      for (let x = 0; x < W; x++, from += 3, to += 3) {
        frame[to] = br + (band[from] - br) * keep; frame[to + 1] = bg + (band[from + 1] - bg) * keep; frame[to + 2] = bb + (band[from + 2] - bb) * keep;
      }
    }
    blend(frame, logo, 1);
    // The hook is on screen from the first frame: that frame is also the cover.
    const hookOut = ease((t - HOOK) / 0.25);
    blend(frame, hookLayer, 1 - hookOut, -60 * hookOut);
    const listOut = ease((t - endAt) / 0.25);
    blend(frame, head, ease((t - listAt) / 0.3) * (1 - listOut));
    strips.forEach((strip, i) => {
      const turn = reveal === 'up' ? strips.length - 1 - i : i;
      const k = ease((t - listAt - 0.3 - turn * STEP) / 0.35);
      blend(frame, strip, k * (1 - listOut), 50 * (1 - k));
    });
    const e = ease((t - endAt - 0.15) / 0.35);
    blend(frame, endLayer, e, 40 * (1 - e));
    if (!ffmpeg.stdin.write(frame)) await new Promise((ok) => ffmpeg.stdin.once('drain', ok));
  }
  ffmpeg.stdin.end();
  await closed;
  if (voice) rmSync(resolve(tmpdir(), `dord-voice-${process.pid}.f32`));
  console.log(`  ✓ ${name}${voice ? `, saying:\n${say.map((l) => `      ${l}`).join('\n')}` : ', silent'}`);
  return true;
}

// ═══ Finding a photo ═════════════════════════════════════════════════════════

const kind = has('--results') ? 'results' : 'preview';
const subject = kind === 'results' ? winners[0] : headline ?? topOf(week)[0];
const stop = (why) => { console.error(why); process.exit(1); };
if (has('--find-photos') || option('find-photos')) {
  if (!subject) stop(`No race to find a photo for in the ${kind} post.`);
  const series = subject.series === 'oneoff' ? '' : subject.tag, venue = subject.venueInfo?.name ?? '';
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
    artEvent, photo: photos.results, hook: 'Who won this weekend?', kicker: range(lastMonday, lastSunday).toUpperCase(), title: 'Weekend winners',
    rows: winners.map(resultRow), ...(winners.length <= 3 ? { rowHeight: 270, zoom: 1.3 } : { rowHeight: 130 }), reveal: 'up', end: `${promise}:`,
    say: script('results', ['Who won this weekend?', winnersLine(), `${promise}, at dord dot racing.`]),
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
    rows: shown.map(eventRow),
    footer: more > 0 ? `+ ${more} more, in your time zone` : 'Start times in your time zone',
  });
  if (headline) {
    const ev = headline, title = ev.pick?.title ?? ev.title, question = `What time is the ${ev.title.replace(/^The /, '')} for you?`;
    const times = CITIES.map((c) => `${c.name}: ${clock(ev, c)} ${dayIn(ev, c.zone)}`);
    const others = shown.filter((o) => o !== ev).map((o) => `${named(o)}, ${when(o)}`);
    await post('preview-times.png', {
      artEvent: ev, photo: photos.preview, kicker: 'WHAT TIME IS IT FOR YOU?', badge: tag(ev, 26), title, sub: place(ev), side: map(ev, 300),
      rows: CITIES.map(cityRow(ev)), footer: 'Your city, and a live countdown',
    });
    const video = await reel('preview-reel.mp4', {
      artEvent: ev, photo: photos.preview, hook: question, side: map(ev, 520), kicker: 'YOUR START TIME', title: ev.title,
      rows: CITIES.map(cityRow(ev)), rowHeight: 112, end: 'Not your city? Find yours at',
      say: script('preview', [question, timesLine(ev), 'Not your city? Find yours at dord dot racing.']),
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
