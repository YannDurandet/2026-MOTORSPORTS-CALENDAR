import type { APIRoute } from 'astro';
import tracksRaw from '../../../data/tracks.json';
import seriesContent from '../../../data/seriesContent.json';
import calendarRaw from '../../../data/calendar.json';
import { monthYear, weekAnchor } from '../../lib/season';
import { jsonResponse } from '../../lib/http';
import { ALL_EVENTS, trackSlugForSvg } from '../../lib/events';
import type { SearchItem } from '../../lib/search';

export const GET: APIRoute = () => {
  const tracks = (tracksRaw as any[]).map(t => ({
    t: 'track',
    slug: t.slug,
    name: t.name,
    city: t.city,
    country: t.country,
  }));

  const series = (seriesContent as any[]).map(s => ({
    t: 'series',
    slug: s.slug,
    name: s.name,
    tagline: s.tagline,
  }));

  // Build event index from calendar data
  const trackBySlug = new Map((tracksRaw as any[]).map(t => [t.slug, t]));
  const seriesName = new Map((seriesContent as any[]).map(s => [s.slug, s.name]));
  const pagePath = new Map(ALL_EVENTS.map(e => [`${e.year}|${e.series}|${e.title}|${e.date}`, e.path]));
  const events: SearchItem[] = [];
  for (const month of calendarRaw as any[]) {
    const year: number = monthYear(month);
    for (const week of month.weeks ?? []) {
      const weekNum = week.label?.match(/WEEK (\d+)/)?.[1];
      if (!weekNum) continue;
      for (const ev of week.events ?? []) {
        const track = trackBySlug.get(trackSlugForSvg(ev.track));
        const place = track ?? ev.venue;
        const date = String(ev.date ?? '').slice(0, 10);
        events.push({
          t: 'event',
          name: ev.title,
          tag: ev.tag,
          series: ev.series,
          full: seriesName.get(ev.series) ?? '',
          place: place ? `${place.name} ${place.city} ${place.country}` : '',
          date,
          end: ev.end ?? date,
          // Same anchors as index.astro: weekAnchor() in lib/season.ts.
          href: pagePath.get(`${year}|${ev.series}|${ev.title}|${ev.date}`) ?? `/#${weekAnchor(year, weekNum)}`,
        });
      }
    }
  }

  // Series first, then tracks, then events
  return jsonResponse([...series, ...tracks, ...events]);
};
