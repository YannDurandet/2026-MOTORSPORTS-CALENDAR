// =============================================================================
// workers/newsletterIssues.ts — what goes in the two weekly emails.
//
//   results   Tuesday: last weekend's winners, each with a short paragraph
//             (from the weekly results article, /data/recap.json).
//   schedule  Thursday: this weekend's races and session times.
//
// Pure functions of the data and the date: no network, no secrets, so an issue
// can be built and looked at locally. newsletter.ts fetches and sends.
// =============================================================================

import { monthYear, weekAnchor } from '../src/lib/season';
import { MONTHS_SHORT } from '../src/lib/format';
import { escapeHtml as esc } from '../src/lib/html';
import { emailShell, button, footerLinkStyle, C, BODY, MONO } from '../src/lib/emailShell';
import { DEFAULT_ZONE } from '../src/lib/subscriberZones';
// The same data files the site builds from, so an email can't disagree with it.
import seriesContent from '../data/seriesContent.json';
import seriesColors from '../data/seriesColors.json';

const SITE = 'https://dord.racing';
/** Replaced per recipient by newsletter.ts. */
export const UNSUB = '{{UNSUB}}';
export const ZONE_LINK = '{{ZONE}}';

export type Kind = 'results' | 'schedule';

export interface Issue {
  /** Sent-log key: a second run of the same issue only fills the gaps. */
  key: string;
  subject: string;
  html: string;
  text: string;
}

interface Result {
  race_label?: string; winner?: string; winners?: string[]; co_driver?: string;
  team?: string; manufacturer?: string;
}

interface CalendarEvent {
  series: string; tag: string; title: string; time: string; track: string;
  date?: string; start?: string; end?: string;
  venue?: { name: string; country?: string };
  sessions?: { day: string; label: string; time: string }[];
  results?: Result[];
}

export type Calendar = { month: string; year?: number; weeks: { label: string; events: CalendarEvent[] }[] }[];

export interface Track {
  slug: string; name: string; country: string;
  calendarSvgs?: string[]; browserSvg?: string;
  layouts?: { calendarSvgs: string[] }[];
}

/** /data/recap.json: the latest weekly results article (src/pages/data/recap.json.ts). */
export interface RecapFeed {
  season: number; week: number; span: string; published: string;
  headline: string; intro?: string; path: string;
  items: {
    series: string; title: string; slug: string; date: string;
    results?: Result[]; podium?: string[]; podiumLabel?: string; summary: string;
  }[];
}

// ── Series ───────────────────────────────────────────────────────────────────

// Short badge names (email only); the colours come from data/seriesColors.json.
const SERIES_ABBR: Record<string, string> = {
  f1: 'F1', f1a: 'F1A', fe: 'FE', sf: 'SF', wec: 'WEC', imsa: 'IMSA', wrc: 'WRC',
  erc: 'ERC', indycar: 'INDYCAR', nascar: 'NASCAR', motogp: 'MOTOGP', wsbk: 'WSBK',
  dtm: 'DTM', btcc: 'BTCC', supercars: 'SUPERCARS', elms: 'ELMS', gtwce: 'GTWCE',
  gtwca: 'GTWCA', nls: 'NLS', igtc: 'IGTC', tcr: 'TCR', h24eu: '24H',
  psc: 'PSC', bgt: 'BGT', eurx: 'ERX', 'asian-le-mans': 'ALMS', oneoff: 'ONE-OFF',
};

const SERIES_PRIORITY = [
  'f1','wec','motogp','indycar','imsa','nascar','wsbk',
  'fe','f1a','sf','dtm','btcc','supercars','wrc','erc',
  'gtwce','gtwca','igtc','elms','nls','asian-le-mans','tcr','h24eu','psc','bgt','eurx','oneoff',
];

const rank = (slug: string) => { const i = SERIES_PRIORITY.indexOf(slug); return i < 0 ? SERIES_PRIORITY.length : i; };
// `bg` paints the tag and can be a gradient; `solid` is its first stop, for mail
// clients without gradients (Outlook). `edge` is the brand colour for borders.
const colours = (slug: string) => {
  const { bg, fg, edge } = (seriesColors as Record<string, { bg: string; fg: string; edge: string }>)[slug]
    ?? { bg: C.chip, fg: C.strong, edge: C.chip };
  const first = (paint: string) => paint.match(/#[0-9a-f]{3,8}/i)?.[0] ?? paint;
  return { bg, fg, edge: first(edge), solid: first(bg) };
};
const abbr = (slug: string) =>
  SERIES_ABBR[slug] ?? (seriesContent as { slug: string; name: string }[]).find(s => s.slug === slug)?.name ?? slug.toUpperCase();

/** The issue with its time zone link taken out. */
export const withoutZoneLink = (issue: Issue): Issue => ({
  ...issue,
  html: issue.html.replace(/ <a href="\{\{ZONE\}\}"[^>]*>[^<]*<\/a>/, ''),
  text: issue.text.replace(/ [^.\n]*: \{\{ZONE\}\}/, ''),
});

// ── Dates ────────────────────────────────────────────────────────────────────

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const midnight = (d: Date) => new Date(`${isoDay(d)}T00:00:00Z`);
const dayLabel = (d: Date) => `${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}`.toUpperCase();

function weekendOf(now: Date): { fri: Date; sun: Date } {
  const dow = now.getUTCDay();
  const toFri = dow === 0 ? -2 : 5 - dow;
  const fri = new Date(midnight(now).getTime() + toFri * DAY);
  return { fri, sun: new Date(fri.getTime() + 2 * DAY) };
}

const weekNumberOf = (label: string) => Number(label.match(/WEEK\s+(\d+)/)?.[1] ?? NaN);

interface Dated { ev: CalendarEvent; year: number; label: string }

function allEvents(calendar: Calendar): Dated[] {
  return calendar.flatMap(month => month.weeks.flatMap(week =>
    week.events.map(ev => ({ ev, year: monthYear(month), label: week.label }))));
}

type Bucket = 'multi' | 'thu' | 'fri' | 'sat' | 'sun' | 'mon';
const BUCKETS: [Bucket, string][] = [
  ['multi', 'All weekend'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'], ['mon', 'Monday'],
];

// Building a formatter is slow and an issue converts many times: one per zone.
const formats = new Map<string, Intl.DateTimeFormat>();
function wallClock(ts: number, zone: string) {
  let format = formats.get(zone);
  if (!format) formats.set(zone, format = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }));
  const p = Object.fromEntries(format.formatToParts(ts).map(x => [x.type, x.value]));
  return {
    weekday: p.weekday.toUpperCase().slice(0, 3),
    time: `${p.hour}:${p.minute}`,
    date: Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)),
    utc: Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)),
  };
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** The instant of a Paris clock time on the event's day, or on the nearest `day` to it. */
function parisInstant(eventIso: string, day: string | undefined, hhmm: string): number {
  let date = wallClock(Date.parse(eventIso), DEFAULT_ZONE).date;
  if (day) {
    const ahead = (WEEKDAYS.indexOf(day) - new Date(date).getUTCDay() + 7) % 7;
    date += (ahead > 3 ? ahead - 7 : ahead) * DAY;
  }
  const [h, m] = hhmm.split(':').map(Number);
  const guess = date + (h * 60 + m) * 60_000;
  return guess - (wallClock(guess, DEFAULT_ZONE).utc - guess);
}

/**
 * The event's day in the reader's zone; 'multi' for one that spans the weekend.
 * With no published time, `date` holds a placeholder clock, so its Paris day stands.
 */
function bucketOf(ev: CalendarEvent, zone: string): Bucket {
  if (/&rsaquo;|›|\s>\s/.test(ev.time ?? '')) return 'multi';   // "THU > SUN", "SAT 15:10 › SUN 03:10"
  const timed = /\d:\d\d/.test(ev.time ?? '') && !/TBC/.test(ev.time ?? '');
  const at = wallClock(Date.parse(ev.date!), timed ? zone : DEFAULT_ZONE);
  // Paris readers: a race just after midnight is still Sunday's.
  if (at.weekday === 'MON' && at.time < '06:00' && (!timed || zone === DEFAULT_ZONE)) return 'sun';
  const bucket = at.weekday.toLowerCase() as Bucket;
  return BUCKETS.some(([b]) => b === bucket) ? bucket : 'multi';
}

// ── Shared blocks ────────────────────────────────────────────────────────────

const tag = (slug: string) => {
  const { bg, fg, solid } = colours(slug);
  return `<span style="display:inline-block;background-color:${solid};background:${bg};color:${fg};${MONO}font-size:10px;font-weight:700;` +
    `letter-spacing:0.08em;padding:3px 7px;border-radius:3px;white-space:nowrap;">${esc(abbr(slug))}</span>`;
};

/** A card with the series colour down its left edge, as on the site. */
const card = (slug: string, inner: string) => `
      <tr><td style="padding:0 0 10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.card};border:1px solid ${C.line};border-radius:12px;">
          <tr><td style="padding:14px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr><td style="border-left:3px solid ${colours(slug).edge};padding:0 0 0 14px;">${inner}</td></tr>
            </table>
          </td></tr>
        </table>
      </td></tr>`;

const heading = (text: string) => `
      <tr><td style="padding:18px 4px 10px;">
        <p style="margin:0;${MONO}font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${C.meta};">${text}</p>
      </td></tr>`;

const lead = (title: string, body: string) => `
      <tr><td style="padding:24px 4px 0;">
        <p style="margin:0 0 8px;${BODY}font-size:20px;font-weight:700;line-height:1.35;color:${C.strong};">${title}</p>
        <p style="margin:0;${BODY}font-size:14px;line-height:1.6;color:${C.muted};">${body}</p>
      </td></tr>`;

const cta = (href: string, label: string) => `
      <tr><td align="center" style="padding:16px 0 28px;">${button(href, label)}</td></tr>`;

const unsubLink = `<a href="${UNSUB}" style="${footerLinkStyle}">Unsubscribe</a>`;

// ── Thursday: this weekend ───────────────────────────────────────────────────

interface Session { day?: string; label?: string; time: string }

/** Session rows when the calendar has them, else the row's time line. */
function sessionsOf(ev: CalendarEvent): Session[] {
  if (ev.sessions?.length) return ev.sessions;
  return (ev.time ?? '')
    .replace(/<[^>]+>/g, '').replace(/&rsaquo;/g, '›').replace(/&amp;/g, '&')
    .split(/\s*[•·]\s*/)
    .map(part => {
      // "RACE: 14:00" has a label; "SAT 19:40 › SUN 19:40" has none.
      const m = part.match(/^(.+?):\s+(.+)$/);
      return m ? { label: m[1], time: m[2] } : { time: part.trim() };
    })
    .filter(s => s.time);
}

/** The same session as the reader's clock shows it. */
function inZone(ev: CalendarEvent, s: Session, zone: string): Session {
  if (zone === DEFAULT_ZONE) return s;
  let day = s.day;
  const time = s.time.replace(/(?:\b(MON|TUE|WED|THU|FRI|SAT|SUN)\s+)?(\d{1,2}:\d{2})/g, (_, inText, hhmm) => {
    const paris = inText ?? s.day;
    const ts = parisInstant(ev.date!, paris, hhmm);
    const there = wallClock(ts, zone);
    // A known day (named, or the race's own) is shown as the reader's day.
    if (paris || /^race$/i.test(s.label ?? '')) {
      if (s.day) { day = there.weekday; return there.time; }
      return `${there.weekday} ${there.time}`;
    }
    // A qualifying or sprint with no day in the calendar: give the clock time
    // only. If the clocks change that weekend, even that depends on the day.
    return wallClock(ts - DAY, zone).time === there.time ? there.time : `${hhmm} Paris`;
  });
  return { ...s, day, time };
}

const sessionText = (s: Session) => [s.day, s.label, s.time].filter(Boolean).join(' ');

const chip = (s: Session) =>
  `<span style="display:inline-block;margin:6px 6px 0 0;padding:4px 8px;border-radius:4px;background:${C.chip};${MONO}font-size:11px;color:${C.muted};white-space:nowrap;">` +
  `${s.day || s.label ? `${esc([s.day, s.label].filter(Boolean).join(' '))}&nbsp; ` : ''}<b style="color:${C.strong};">${esc(s.time)}</b></span>`;

function trackOf(tracks: Track[], svg: string): Track | undefined {
  return tracks.find(t =>
    t.browserSvg === svg || t.calendarSvgs?.includes(svg) || t.layouts?.some(l => l.calendarSvgs.includes(svg)));
}

const isCircuitSvg = (fn: string) => !!fn && !fn.endsWith('-wrc.svg') && fn !== 'tbc.svg' && fn !== 'tbd.svg';

export function scheduleIssue(calendar: Calendar, tracks: Track[], now: Date, zone = DEFAULT_ZONE): Issue | null {
  const { fri, sun } = weekendOf(now);
  const from = midnight(now).getTime();
  const to = sun.getTime() + DAY + 6 * 3600_000;   // Sunday night in the Americas

  const rows = allEvents(calendar).flatMap(({ ev, label }) => {
    const ts = Date.parse(ev.date ?? '');
    const starts = ts >= from && ts < to;
    // A rally that started last week and is still running.
    const running = !starts && !!ev.end && ts < from && ev.end >= isoDay(fri);
    if (!starts && !running) return [];
    const track = trackOf(tracks, ev.track);
    return [{
      ev, label, bucket: running ? 'multi' as const : bucketOf(ev, zone),
      sessions: sessionsOf(ev).map(s => inZone(ev, s, zone)),
      circuit: track?.name ?? ev.venue?.name ?? '',
      country: track?.country ?? ev.venue?.country ?? '',
    }];
  }).sort((a, b) => rank(a.ev.series) - rank(b.ev.series));
  if (!rows.length) return null;

  const week = Math.max(...rows.map(r => weekNumberOf(r.label)).filter(n => !Number.isNaN(n)));
  const anchorRow = rows.find(r => weekNumberOf(r.label) === week)!;
  const calendarUrl = `${SITE}/#${weekAnchor(fri.getUTCFullYear(), anchorRow.label.match(/WEEK\s+(\d+)/)![1])}`;
  const dates = `${dayLabel(fri)} – ${dayLabel(sun)}`;
  const count = `${rows.length} ${rows.length === 1 ? 'event' : 'events'} on track`;
  const top = rows.slice(0, 3).map(r => r.ev.title).join(', ');

  const sections = BUCKETS.map(([bucket, name]) => {
    const inDay = rows.filter(r => r.bucket === bucket);
    if (!inDay.length) return '';
    return heading(name) + inDay.map(({ ev, circuit, country, sessions }) => {
      const map = isCircuitSvg(ev.track)
        ? `<td width="64" style="width:64px;vertical-align:middle;padding-left:10px;"><img src="${SITE}/assets/tracks/email/${ev.track.replace('.svg', '')}.png" width="64" height="64" alt="" border="0" style="display:block;opacity:0.85;"></td>`
        : '';
      const where = [circuit === ev.title ? '' : circuit, country].filter(Boolean).join(' · ');
      return card(ev.series, `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="vertical-align:top;">
            ${tag(ev.series)}
            <p style="margin:8px 0 0;${BODY}font-size:16px;font-weight:700;line-height:1.3;color:${C.text};">${esc(ev.title)}</p>
            ${where ? `<p style="margin:2px 0 0;${BODY}font-size:12px;color:${C.meta};">${esc(where)}</p>` : ''}
            <div>${sessions.map(chip).join('')}</div>
          </td>${map}
        </tr></table>`);
    }).join('');
  }).join('');

  const paris = zone === DEFAULT_ZONE;
  const times = paris ? 'Times are Paris time (CET/CEST).' : `Times are in ${zone.split('/').pop()!.replace(/_/g, ' ')} time.`;
  const change = paris ? 'Get them in yours' : 'Change';

  const html = emailShell({
    title: `This weekend: week ${week}`,
    preheader: esc(top),
    header: 'weekend',
    footerLink: unsubLink,
    rows: lead(`Week ${week} · ${dates}`, `${count}. ${esc(times)} <a href="${ZONE_LINK}" style="color:${C.link};">${change}</a>`)
      + sections + cta(calendarUrl, 'Open the calendar'),
  });

  const text = [
    `THIS WEEKEND · Week ${week} · ${dates}`,
    `${times} ${change}: ${ZONE_LINK}`,
    ...BUCKETS.flatMap(([bucket, name]) => {
      const inDay = rows.filter(r => r.bucket === bucket);
      return inDay.length ? ['', name.toUpperCase(), ...inDay.map(({ ev, sessions }) =>
        `[${abbr(ev.series)}] ${ev.title} — ${sessions.map(sessionText).join(' · ')}`)] : [];
    }),
    '', `Calendar: ${calendarUrl}`, '', `Unsubscribe: ${UNSUB}`,
  ].join('\n');

  const rest = rows.length - 1;
  return {
    key: `schedule-${isoDay(fri)}`,
    subject: `This weekend: ${rows[0].ev.title}${rest ? ` + ${rest} more` : ''}`,
    html, text,
  };
}

// ── Tuesday: results ─────────────────────────────────────────────────────────

/** The subject line's winner: the main race, never a sprint. None when races are equals. */
function headlineFor({ title, results }: ResultRow): string {
  const main = results.length === 1 ? results[0] : results.find(r => /^(feature )?race$/i.test(r.race_label ?? ''));
  return main ? `${winnerOf(main).names} wins the ${title}` : `Results: ${title} and more`;
}

const winnerOf = (r: Result) => ({
  label: r.race_label ? `${r.race_label} winner` : 'Winner',
  names: [r.winners ? r.winners.join(' · ') : r.winner, r.co_driver].filter(Boolean).join(' & '),
  team: r.manufacturer ?? r.team ?? '',
});

interface ResultRow {
  series: string; title: string; date: string; href: string;
  results: Result[]; podium: string[]; podiumLabel?: string; summary: string;
}

export function resultsIssue(calendar: Calendar, recap: RecapFeed | null, now: Date): Issue | null {
  // This week's article, when there is one. An older one is last week's news.
  const age = recap ? now.getTime() - Date.parse(recap.published) : NaN;
  const article = recap && age > -DAY && age < 6 * DAY ? recap : null;

  const rows: ResultRow[] = article
    ? article.items.map(i => ({
        series: i.series, title: i.title, date: i.date,
        href: `${SITE}${article.path}#${i.slug}`,
        results: i.results ?? [], podium: i.podium ?? [], podiumLabel: i.podiumLabel, summary: i.summary,
      }))
    // No article: the calendar's winners on their own.
    : allEvents(calendar)
        .filter(({ ev }) => {
          const ts = Date.parse(ev.date ?? '');
          return !!ev.results?.length && ts <= now.getTime() && ts > now.getTime() - 7 * DAY;
        })
        .sort((a, b) => rank(a.ev.series) - rank(b.ev.series))
        .map(({ ev }) => ({
          series: ev.series, title: ev.title, date: ev.date!, href: '',
          results: ev.results!, podium: [], summary: '',
        }));
  if (!rows.length) return null;

  const url = article ? `${SITE}${article.path}` : `${SITE}/results`;
  const headline = article?.headline ?? headlineFor(rows[0]);
  const intro = article?.intro ?? 'Last weekend’s winners, series by series.';

  const cards = rows.map(row => card(row.series, `
        ${tag(row.series)}<span style="${MONO}font-size:11px;color:${C.meta};padding-left:10px;">${dayLabel(new Date(row.date))}</span>
        <p style="margin:10px 0 8px;${MONO}font-size:18px;font-weight:700;text-transform:uppercase;line-height:1.3;color:${C.strong};">${esc(row.title)}</p>
        ${row.results.map(winnerOf).map(w => `
        <p style="margin:0 0 4px;${BODY}font-size:14px;line-height:1.45;color:${C.text};"><span style="${MONO}font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:${C.meta};">${esc(w.label)}</span>&nbsp; <b style="color:${C.strong};">${esc(w.names)}</b>${w.team ? ` <span style="color:${C.meta};">${esc(w.team)}</span>` : ''}</p>`).join('')}
        ${row.podium.length > 1 ? `<p style="margin:0;${MONO}font-size:12px;color:${C.muted};">${row.podiumLabel ? `${esc(row.podiumLabel)}:&nbsp; ` : ''}${row.podium.slice(1).map((p, i) => `<span style="color:${C.meta};">P${i + 2}</span> ${esc(p)}`).join('&nbsp;&nbsp; ')}</p>` : ''}
        ${row.summary ? `<p style="margin:12px 0 0;${BODY}font-size:14px;line-height:1.65;color:${C.soft};">${esc(row.summary)}</p>` : ''}
        ${row.href ? `<p style="margin:10px 0 0;${MONO}font-size:12px;"><a href="${row.href}" style="color:${C.link};text-decoration:none;">Full story →</a></p>` : ''}
      `)).join('');

  const span = article ? `Week ${article.week} · ${article.span}` : 'Last weekend';
  const html = emailShell({
    title: esc(headline),
    preheader: esc(intro),
    header: 'wrap',
    footerLink: unsubLink,
    rows: lead(esc(headline), esc(intro)) + heading(esc(span)) + cards
      + cta(url, article ? 'Read the full wrap' : 'All results'),
  });

  const text = [
    `WEEKEND WRAP · ${span}`, '', headline, intro,
    ...rows.flatMap(row => [
      '', `[${abbr(row.series)}] ${row.title}`,
      ...row.results.map(winnerOf).map(w => `${w.label}: ${w.names}${w.team ? ` (${w.team})` : ''}`),
      ...(row.podium.length > 1 ? [(row.podiumLabel ? `${row.podiumLabel}: ` : '') + row.podium.slice(1).map((p, i) => `P${i + 2} ${p}`).join(' · ')] : []),
      ...(row.summary ? [row.summary] : []),
    ]),
    '', `Full wrap: ${url}`, '', `Unsubscribe: ${UNSUB}`,
  ].join('\n');

  const monday = new Date(midnight(now).getTime() - ((now.getUTCDay() + 6) % 7) * DAY);
  return { key: `results-${isoDay(monday)}`, subject: `Weekend wrap: ${headline}`, html, text };
}
