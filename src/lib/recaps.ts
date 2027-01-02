/**
 * src/lib/recaps.ts
 * The weekly results articles ("weekend wraps") at /results/{season}/week-{n}.
 *
 * One file per week in data/recaps/{season}/week-{n}.json holds only what the
 * calendar can't: the headline, an intro, and per event the podium, a short
 * story and its sources. Winners, teams, venues and event links come from the
 * event's own row in calendar.json (`results`), so the article, the event page
 * and the /results table never disagree. `season` is the calendar year of the
 * week's month block, `week` the number in its "WEEK n • …" label.
 *
 * Written weekly by the scheduled task (see docs/queues/weekly-recap.md);
 * validated by `npm run check` (scripts/check-recaps.mjs).
 * Imported in Astro frontmatter only (build-time).
 */

import { ALL_EVENTS, type CalendarEvent } from './events';

export type RecapItemData = {
  series: string;
  title: string;
  podium?: string[];
  /** One or two sentences for the Tuesday email. */
  short: string;
  /** The `race_label` the podium belongs to, when the event has several ("Cars"). */
  podiumLabel?: string;
  /** Only for an event filed under an earlier week (the Dakar): that week's number. */
  week?: number;
  story: string;
  sources: string[];
};

export type RecapData = {
  season: number;
  week: number;
  published: string;
  headline: string;
  intro?: string;
  items: RecapItemData[];
};

export type RecapItem = RecapItemData & { event: CalendarEvent };

export type Recap = Omit<RecapData, 'items'> & {
  /** "/results/2026/week-49" */
  path: string;
  /** "DEC 03-06", the date part of the calendar's week label. */
  span: string;
  items: RecapItem[];
};

const files = import.meta.glob<RecapData>('../../data/recaps/*/*.json', { eager: true, import: 'default' });

const weekNum = (label: string) => Number(label.match(/WEEK\s+(\d+)/)?.[1]);

function build(data: RecapData): Recap {
  const items = data.items.map(item => {
    const event = ALL_EVENTS.find(e =>
      e.year === data.season && e.series === item.series && e.title === item.title &&
      weekNum(e.weekLabel) === (item.week ?? data.week));
    if (!event) throw new Error(`recap ${data.season}/week-${data.week}: no event ${item.series}/${item.title} in week ${item.week ?? data.week}`);
    return { ...item, event };
  });
  // The dates shown are this week's, even when an older event leads the article.
  const label = (items.find(i => i.week === undefined) ?? items[0])?.event.weekLabel ?? '';
  return {
    ...data,
    items,
    span: label.split('•')[1]?.trim() ?? '',
    path: `/results/${data.season}/week-${data.week}`,
  };
}

/** Every weekly article, newest first. */
export const RECAPS: Recap[] = Object.values(files)
  .map(build)
  .sort((a, b) => b.season - a.season || b.week - a.week);

export function findRecap(season: number, week: number): Recap | undefined {
  return RECAPS.find(r => r.season === season && r.week === week);
}

/** The winners line of an item, from the event's results in calendar.json. */
export function winnersOf(event: CalendarEvent): { label?: string; names: string; team?: string; country?: string }[] {
  return (event.results ?? []).map(r => ({
    label: r.race_label,
    names: [r.winners ? r.winners.join(' · ') : r.winner, r.co_driver].filter(Boolean).join(' & '),
    team: r.manufacturer ?? r.team,
    country: r.country,
  }));
}
