/**
 * /ical/preseason.ics — every pre-season test and launch event from
 * data/preseason.json (all seasons), as all-day events. Linked from the
 * testing & car launch tracker. Prerendered like the series feeds.
 */
import type { APIRoute } from 'astro';
import { escapeIcal, foldLine } from '../../lib/ics';
import { PRESEASON_SEASONS, preseasonItems, preseasonVenue, trackerPath } from '../../lib/preseason';

const ymd = (iso: string) => iso.replaceAll('-', '');
function dayAfter(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export const GET: APIRoute = () => {
  const stamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DORD Racing//Motorsport Calendar//EN',
    'X-WR-CALNAME:Pre-season testing & launches — DORD',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const season of PRESEASON_SEASONS) {
    const url = `https://dord.racing${trackerPath(season)}`;
    for (const it of preseasonItems(season)) {
      const v = preseasonVenue(it);
      const location = v ? [v.name, v.city, v.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') : '';
      lines.push(
        'BEGIN:VEVENT',
        foldLine(`UID:preseason-${season}-${it.id}@dord.racing`),
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd(it.start)}`,
        `DTEND;VALUE=DATE:${ymd(dayAfter(it.end))}`,
        foldLine(`SUMMARY:${escapeIcal(it.title)}`),
        ...(location ? [foldLine(`LOCATION:${escapeIcal(location)}`)] : []),
        foldLine(`URL:${url}#${it.id}`),
        foldLine(`DESCRIPTION:${escapeIcal([it.note, `Source: ${it.source.url}`, url].filter(Boolean).join('\n'))}`),
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return new Response(lines.join('\r\n'), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
};
