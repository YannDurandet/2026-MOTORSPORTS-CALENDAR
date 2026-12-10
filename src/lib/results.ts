/**
 * src/lib/results.ts
 * Data builders for the /results page. Country/flag helpers moved to
 * src/lib/countries.ts and the date label formatters to src/lib/format.ts
 * (governance round 5, ADR-0004).
 * Imported in Astro frontmatter only (build-time; no client bundle).
 */

import calendarData from '../../data/calendar.json';
import tracksData   from '../../data/tracks.json';
import { findEvent, trackSlugForSvg } from './events';
import { monthYear } from './season';
import { normalizeCountry } from './countries';

// ── Types ────────────────────────────────────────────────────────────────────

export type ResultEntry = {
  /** Event page path, when the event has one. */
  path?: string;
  series:        string;
  race_label?:   string;
  event:         string;
  venue:         string;       // track slug
  date:          string;       // YYYY-MM-DD
  winner?:       string;
  co_driver?:    string;
  manufacturer?: string;
  winners?:      string[];
  team?:         string;
  country?:      string;       // ISO 2-letter winner nationality
};

// ── Track lookup maps ─────────────────────────────────────────────────────────

/** track slug → ISO 2-letter country code */
export const venueCountry: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const track of tracksData as any[]) {
    if (track.slug && track.country) out[track.slug] = normalizeCountry(track.country);
  }
  return out;
})();

// ── Series display ────────────────────────────────────────────────────────────

/**
 * Short series badges on the /results page — a display context with a tighter
 * length budget than <title> tags, so its values differ on purpose from
 * seriesShort() in src/lib/seriesShort.ts (see ARCHITECTURE.md, "accepted
 * multi-context labels"). Not a duplicate: do not merge.
 */
export const seriesBadge: Record<string, string> = {
  f1: 'F1', f1a: 'F1 Academy', fe: 'Formula E', sf: 'Super Formula',
  wec: 'WEC', imsa: 'IMSA', wrc: 'WRC', erc: 'ERC',
  indycar: 'IndyCar', nascar: 'NASCAR', motogp: 'MotoGP', wsbk: 'WSBK',
  dtm: 'DTM', btcc: 'BTCC', supercars: 'Supercars', elms: 'ELMS',
  gtwce: 'GTWCE', gtwca: 'GTWCA', nls: 'NLS', igtc: 'IGTC',
  tcr: 'TCR', h24eu: '24H EU', psc: 'Porsche SC', bgt: 'British GT', eurx: 'Euro RX',
  'asian-le-mans': 'Asian LMS', oneoff: 'One-off',
};

// ── Weeks ─────────────────────────────────────────────────────────────────────

export function isoWeek(dateStr: string): number {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

// ── Core data builders ────────────────────────────────────────────────────────

/**
 * Flattened list of all result entries from calendar.json, newest first.
 * Each entry includes the track `venue` slug resolved from the event's SVG name.
 */
export function getFlatResults(): ResultEntry[] {
  const flat: ResultEntry[] = [];
  for (const month of calendarData as any[]) {
    for (const week of month.weeks) {
      for (const ev of week.events) {
        if (!ev.results?.length) continue;
        const venue = trackSlugForSvg(ev.track) ?? '';
        const path = findEvent(monthYear(month), ev.series, ev.title, week.label)?.path;
        for (const r of ev.results) {
          flat.push({ series: ev.series, event: ev.title, venue, path, ...r });
        }
      }
    }
  }
  flat.sort((a, b) => b.date.localeCompare(a.date));
  return flat;
}
