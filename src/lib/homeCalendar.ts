/**
 * The home calendar's months, split into the ones the page carries and the
 * ones it loads afterwards. Months wholly behind the build's clock go to
 * /home-past (src/pages/home-past.astro), which main.js fetches once the page
 * has loaded: they sit closed under "View Past Events", and were half of the
 * HTML.
 */
import calendarData from '../../data/calendar.json';
import { MONTHS_LONG } from './format';
import { DEFAULT_CALENDAR_YEAR, monthYear, weekAnchor } from './season';

export function homeCalendar(now = Date.now()) {
  // Week-card ids, over the whole calendar: a week split across two months has
  // two cards, and the two can land on either side of the split.
  const used = new Set<string>();
  const months = (calendarData as any[]).map(month => {
    const year = monthYear(month);
    const weeks = month.weeks.map((week: any) => {
      const num = week.label.match(/WEEK (\d+)/)?.[1];
      // Ids are link targets (search, newsletter, shared links): later seasons are prefixed.
      const baseId = num ? weekAnchor(year, num) : undefined;
      // The first card keeps "week-09" (what search and the newsletter link to);
      // the second card of a split week gets "week-09-b". check-data allows no third.
      const cardId = baseId && used.has(baseId) ? `${baseId}-b` : baseId;
      if (cardId) used.add(cardId);
      return { ...week, cardId };
    });
    return { name: month.month as string, year, weeks };
  });

  // A day's grace: somewhere it is still the last day of the month.
  const cutoff = new Date(now - 864e5);
  const isPast = ({ name, year }: { name: string; year: number }) => {
    // The same rule as isPastMonth() in src/client/calendarDates.js.
    const now = cutoff.getUTCFullYear();
    if (year < DEFAULT_CALENDAR_YEAR || year < now) return true;
    const month = MONTHS_LONG.findIndex(m => name.toUpperCase().startsWith(m.toUpperCase()));
    return year === now && month < cutoff.getUTCMonth();
  };

  return { past: months.filter(isPast), shown: months.filter(m => !isPast(m)) };
}
