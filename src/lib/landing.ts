/**
 * Season calendar landing pages: /{season}-{series}-calendar
 * (src/pages/[season]-[series]-calendar.astro), e.g. /2027-f1-calendar.
 *
 * They answer "{season} F1 calendar" / "{season} F1 schedule" searches with
 * one page per series and season: every round, race time once it is official,
 * pre-season dates, a one-click calendar feed and FAQ. Which series get one is
 * data/landingPages.json (`calendars`); a page exists for every season from
 * `firstSeason` on that has rounds in calendar.json, and like season pages it
 * is permanent: a past season keeps its URL.
 *
 * Unlike /series/{slug}/{season} (which may name the hub as canonical), a
 * landing page is its own canonical URL.
 */
import landing from '../../data/landingPages.json';
import { seasonRounds, seriesSeasons } from './seriesSeasons';
import { parseSessions, mainRaceTime } from './sessions';
import { formatIn, venueTimeZone, zoneAbbr } from './timezones';
import { venueFor } from './venues';
import type { CalendarEvent } from './events';

const CALENDAR_SERIES: readonly string[] = landing.calendars;

/** Every landing page to build: { series, season } pairs with rounds. */
export function landingCalendars(): { series: string; season: number }[] {
  const out: { series: string; season: number }[] = [];
  for (const series of CALENDAR_SERIES) {
    for (const season of seriesSeasons(series)) {
      if (season >= landing.firstSeason && seasonRounds(series, season).length) out.push({ series, season });
    }
  }
  return out;
}

/** "/2027-f1-calendar", or null when that series/season has no landing page. */
export function landingCalendarPath(series: string, season: number): string | null {
  if (!CALENDAR_SERIES.includes(series) || season < landing.firstSeason) return null;
  return seasonRounds(series, season).length ? `/${season}-${series}-calendar` : null;
}

export type RaceStart = {
  /** True once the series has published the race start: `date` is then exact. */
  official: boolean;
  /** "Sun 14 Mar", Paris. */
  parisDay: string;
  /** "16:00" Paris, when official. */
  parisTime: string | null;
  /** "18:00 AST" at the circuit, when official and the zone is known. */
  localTime: string | null;
};

/**
 * The main race's start. `date` always holds an instant (the countdown needs
 * one), but until a time is published it is a placeholder: the race time is
 * official only when the `time` string's race clock equals `date` in Paris
 * (the same rule as the share cards in src/integrations/og.ts).
 */
export function raceStart(ev: CalendarEvent): RaceStart {
  const race = mainRaceTime(parseSessions(ev.time));
  const paris = formatIn(ev.date, 'Europe/Paris');
  const official = !!race && race === paris.time && !/TBC/.test(ev.time);
  const zone = official ? venueTimeZone(venueFor(ev)) : null;
  const localTime = zone && zone !== 'Europe/Paris'
    ? `${formatIn(ev.date, zone).time} ${zoneAbbr(ev.date, zone)}`
    : null;
  return { official, parisDay: paris.day, parisTime: official ? paris.time : null, localTime };
}
