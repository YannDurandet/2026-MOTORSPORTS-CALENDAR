/**
 * Pre-season dates: official tests, shakedowns and launch events, plus the
 * F1 car-launch list. Data: data/preseason.json, keyed by season.
 *
 * Rendered by the testing & car launch tracker
 * (/{season}-f1-testing-car-launches), the "Before the season" block of the
 * calendar landing pages, the tracker's share card and /ical/preseason.ics.
 *
 * Only dates a series or team has announced go in, each with its `source`.
 * A team's car launch stays TBC (no `launch`) until the team names a date.
 * `npm run check` validates the file (check-data.mjs, "preseason").
 */
import preseason from '../../data/preseason.json';
import { venueFor } from './venues';
import type { Venue } from './venues';

export type PreseasonKind = 'test' | 'shakedown' | 'launch';

export type PreseasonItem = {
  id: string;
  series: string;
  kind: PreseasonKind;
  title: string;
  note?: string;
  /** ISO dates, inclusive. */
  start: string;
  end: string;
  trackSlug?: string;
  venue?: { name: string; city: string; country: string };
  /** "{year}/{slug}" of the event page, when the calendar has one. */
  event?: string;
  source: { name: string; url: string };
};

export type CarLaunch = {
  team: string;
  /** ISO date once the team has announced it. */
  launch?: string;
  /** What the team announced: "Livery reveal", "Car launch, Silverstone"… */
  what?: string;
  source?: { name: string; url: string };
};

type SeasonData = {
  checked: string;
  items: PreseasonItem[];
  carLaunches?: { series: string; teams: CarLaunch[] };
};

const DATA = preseason as unknown as Record<string, SeasonData>;

/** Seasons that have a tracker page, oldest first. */
export const PRESEASON_SEASONS: number[] = Object.keys(DATA).map(Number).sort((a, b) => a - b);

export function preseasonFor(season: number): SeasonData | null {
  return DATA[String(season)] ?? null;
}

/** Items of one series for a season, in date order. */
export function preseasonItems(season: number, series?: string): PreseasonItem[] {
  const items = preseasonFor(season)?.items ?? [];
  return items.filter(i => !series || i.series === series).sort((a, b) => a.start.localeCompare(b.start));
}

/** Where an item happens: the track (with its page) or the named venue. */
export function preseasonVenue(item: PreseasonItem): Venue | null {
  if (item.trackSlug) return venueFor({ trackSlug: item.trackSlug, trackSvg: '', venue: undefined });
  return item.venue ? { ...item.venue } : null;
}

export const KIND_LABEL: Record<PreseasonKind, string> = {
  test: 'TEST',
  shakedown: 'SHAKEDOWN',
  launch: 'LAUNCH',
};

/** "/{season}-f1-testing-car-launches", or null when there's no data for it. */
export function trackerPath(season: number): string | null {
  return DATA[String(season)] ? `/${season}-f1-testing-car-launches` : null;
}

