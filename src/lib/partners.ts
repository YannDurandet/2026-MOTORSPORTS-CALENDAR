/**
 * Sponsor and partner slots, from data/partners.json. Empty by default: with
 * no entry, the components render nothing at all (no markup, no space kept),
 * so the slots cost nothing until a deal is signed.
 *
 * data/partners.json:
 * {
 *   "sponsor": null | {
 *     "name": "Acme Sim",                    // shown, and used in aria-labels
 *     "url": "https://acme.example/",        // UTM tags are added (see below)
 *     "headline": "Direct-drive wheels built for endurance racing",
 *     "cta": "Shop Acme",                    // optional, defaults to "Visit {name}"
 *     "logo": "/assets/partners/acme.webp",  // optional; give logoWidth/logoHeight with it
 *     "logoWidth": 120, "logoHeight": 32,
 *     "start": "2027-01-01", "end": "2027-12-31"   // shown only between these days (build date)
 *   },
 *   "watch":   [ Partner ],   // "Where to watch" links on event rows (VPN partners…)
 *   "tickets": [ Partner ]    // "Tickets" links on event rows (Motorsport Tickets, P1 Travel…)
 * }
 * Partner = {
 *   "id": "nordvpn",                         // placement tag suffix
 *   "name": "NordVPN",
 *   "label": "Watch abroad",                 // the button text
 *   "url": "https://partner.example/?aff=123&sub={placement}",
 *   "series": ["f1", "motogp"] | "all",
 *   "start"?: "2027-01-01", "end"?: "2027-12-31"
 * }
 *
 * `{placement}` in a partner URL becomes the placement tag, following the
 * affiliate convention in src/lib/affiliates.ts: "home-{eventSlug}-{id}" on
 * the home calendar. Sponsor links get utm_source=dord, utm_medium=sponsor,
 * utm_campaign=founding-{season}, utm_content={placement}.
 *
 * Pages are prerendered and rebuilt daily, so start/end take effect on the
 * next build. Before turning any of this on, update section 6 of
 * src/pages/legal/privacy.astro (it lists every partner the site links to).
 */
import partners from '../../data/partners.json';

export type Sponsor = {
  name: string;
  url: string;
  headline: string;
  cta?: string;
  logo?: string;
  logoWidth?: number;
  logoHeight?: number;
  start?: string;
  end?: string;
};

export type Partner = {
  id: string;
  name: string;
  label: string;
  url: string;
  series: string[] | 'all';
  start?: string;
  end?: string;
};

type PartnersFile = { sponsor: Sponsor | null; watch: Partner[]; tickets: Partner[] };
const DATA = partners as unknown as PartnersFile;

/** True when today (build time, UTC) is within [start, end]. */
function live(p: { start?: string; end?: string }, now = new Date()): boolean {
  const today = now.toISOString().slice(0, 10);
  return (!p.start || p.start <= today) && (!p.end || today <= p.end);
}

/** The founding sponsor, when one is configured and its dates cover today. */
export function activeSponsor(now?: Date): Sponsor | null {
  const s = DATA.sponsor;
  return s && live(s, now) ? s : null;
}

/** The sponsor's URL with UTM tags for one placement ("home", "f1-calendar"…). */
export function sponsorHref(s: Sponsor, season: number, placement: string): string {
  const u = new URL(s.url);
  u.searchParams.set('utm_source', 'dord');
  u.searchParams.set('utm_medium', 'sponsor');
  u.searchParams.set('utm_campaign', `founding-${season}`);
  u.searchParams.set('utm_content', placement);
  return u.toString();
}

export type PartnerLink = { kind: 'watch' | 'tickets'; id: string; name: string; label: string; href: string };

const covers = (p: Partner, series: string) => p.series === 'all' || p.series.includes(series);

/** Watch and ticket partner links for one event; empty when none applies. */
export function partnerLinks(series: string, placementPrefix: string, now?: Date): PartnerLink[] {
  const pick = (kind: 'watch' | 'tickets') => (DATA[kind] ?? [])
    .filter(p => covers(p, series) && live(p, now))
    .map(p => ({
      kind,
      id: p.id,
      name: p.name,
      label: p.label,
      href: p.url.replaceAll('{placement}', encodeURIComponent(`${placementPrefix}-${p.id}`)),
    }));
  return [...pick('watch'), ...pick('tickets')];
}

/** True when any partner slot has something to show (lets pages skip work). */
export const HAS_PARTNERS = (DATA.watch?.length ?? 0) + (DATA.tickets?.length ?? 0) > 0;
