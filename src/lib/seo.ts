/**
 * Search results cut titles at roughly 60 characters. Templates pass their
 * candidates from most to least descriptive; the first that fits wins, and
 * the last one is trimmed if nothing does.
 */
const TITLE_MAX = 60;

export function fitTitle(candidates: string[], max = TITLE_MAX): string {
  for (const c of candidates) if (c.length <= max) return c;
  const last = candidates[candidates.length - 1] ?? '';
  return last.length <= max ? last : `${last.slice(0, max - 1).trimEnd()}…`;
}

/** fitTitle() for meta descriptions: search results cut them around 160 characters. */
export function fitDescription(candidates: string[]): string {
  return fitTitle(candidates, 160);
}

/**
 * BreadcrumbList JSON-LD — the one shape every page's breadcrumb uses
 * (governance round 7): Home is always the first item, the rest are passed
 * as [name, site-relative path] pairs. Feed the result to jsonForScript().
 */
export function breadcrumbJsonLd(...trail: [name: string, path: string][]): Record<string, unknown> {
  const items: [string, string][] = [['Home', 'https://dord.racing'], ...trail];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, item], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: item.startsWith('http') ? item : `https://dord.racing${item}`,
    })),
  };
}
