/**
 * Matching and ordering for the global search (BaseLayout.astro), over the
 * items of /data/search.json.
 *
 *  - accents don't matter: "nurburgring" finds the Nürburgring, "sao paulo" São Paulo;
 *  - every word of the query has to appear, in any order ("f1 monaco");
 *  - better matches come first (see rank());
 *  - races still to come are listed before the ones already run.
 */

export type SearchItem =
  | { t: 'series'; slug: string; name: string; tagline: string }
  | { t: 'track'; slug: string; name: string; city: string; country: string }
  | {
      t: 'event';
      name: string;
      tag: string;
      series: string;
      /** Series full name. */
      full: string;
      /** Circuit, town and country, when known. */
      place: string;
      /** Race day and last day of the weekend (YYYY-MM-DD). */
      date: string;
      end: string;
      /** Event page, or the week card on the home page when it has none. */
      href: string;
    };

/** Lower case, without accents. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss');
}

function haystackOf(item: SearchItem): string {
  if (item.t === 'track') return fold(`${item.name} ${item.city} ${item.country}`);
  if (item.t === 'series') return fold(`${item.name} ${item.slug} ${item.tagline}`);
  return fold(`${item.name} ${item.tag} ${item.series} ${item.full} ${item.place} ${item.date.slice(0, 4)}`);
}

/**
 * Lower is better; null when a word of the query is missing. Whole words beat
 * word beginnings ("spa": Spa before Spain), which beat matches inside a word;
 * within each, an item whose own name or place has the words beats one that
 * only matches through its series ("le mans": the race before the Asian Le Mans
 * Series rounds in Jerez).
 */
function rank(item: SearchItem, words: string[]): number | null {
  const haystack = haystackOf(item);
  const own = item.t === 'event' ? fold(`${item.name} ${item.place} ${item.date.slice(0, 4)}`) : haystack;
  let worst = 0;
  for (const word of words) {
    if (!haystack.includes(word)) return null;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const whole = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u');
    const start = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}`, 'u');
    worst = Math.max(worst, whole.test(haystack) ? 0 : start.test(haystack) ? 1 : 2);
  }
  return worst * 2 + (words.every(w => own.includes(w)) ? 0 : 1);
}

/** `today` is YYYY-MM-DD. */
export function searchItems(items: SearchItem[], query: string, today: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matched = words.length
    ? items.flatMap(item => {
        const score = rank(item, words);
        return score === null ? [] : [{ item, score }];
      })
    : [];
  const of = <T extends SearchItem['t']>(t: T) =>
    matched.filter(m => m.item.t === t) as { item: Extract<SearchItem, { t: T }>; score: number }[];
  const byScore = <T>(list: { item: T; score: number }[]) => list.sort((a, b) => a.score - b.score).map(m => m.item);

  const events = of('event').sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const aPast = a.item.end < today;
    const bPast = b.item.end < today;
    if (aPast !== bPast) return aPast ? 1 : -1;
    // Upcoming: soonest first. Past: latest first.
    return aPast ? b.item.date.localeCompare(a.item.date) : a.item.date.localeCompare(b.item.date);
  });

  return {
    series: byScore(of('series')).slice(0, 8),
    tracks: byScore(of('track')).slice(0, 8),
    events: events.map(m => m.item).slice(0, 10),
  };
}
