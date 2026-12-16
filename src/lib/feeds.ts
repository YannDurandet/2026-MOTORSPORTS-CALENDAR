/**
 * Calendar feed URLs: one place that knows how a series feed is subscribed to
 * from Apple/iCal, Google and Outlook, or downloaded as a file.
 *
 * - One series (or "all"): the static feed /ical/{slug}.ics.
 * - Several series: the on-demand personal feed /api/ical?series=a,b,c
 *   (src/pages/api/ical.ts), which merges them into one calendar.
 *
 * Used by /calendars, the season calendar landing pages and the
 * CalendarSubscribe component (whose browser script rebuilds the same URLs;
 * keep the two in step).
 */

const HOST = 'dord.racing';

export type FeedUrls = {
  /** https URL of the feed: "Other apps" and the download link. */
  https: string;
  /** webcal:// URL: Apple Calendar and most desktop apps subscribe on click. */
  webcal: string;
  google: string;
  outlook: string;
};

/** The site-relative path of the feed for one series, "all", or several series. */
export function feedPath(slugs: string | string[]): string {
  const list = (Array.isArray(slugs) ? slugs : [slugs]).filter(Boolean);
  if (list.length === 1) return `/ical/${list[0]}.ics`;
  if (list.length === 0) return '/ical/all.ics';
  return `/api/ical?series=${[...new Set(list)].sort().join(',')}`;
}

export function feedUrls(slugs: string | string[], name = 'DORD'): FeedUrls {
  const path = feedPath(slugs);
  const https = `https://${HOST}${path}`;
  const webcal = `webcal://${HOST}${path}`;
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(name)}`,
  };
}
