/**
 * Affiliate link helpers: Travelpayouts (travel) and Awin (race tickets).
 *
 * Both switches are read when the site is BUILT, not when a page is served:
 * pages are prerendered, and import.meta.env.PUBLIC_* is replaced at build
 * time. The build runs in GitHub Actions, so a switch is a repository variable
 * (GitHub → Settings → Secrets and variables → Actions → Variables) passed to
 * `npm run build` by .github/workflows/deploy.yml, then a redeploy. A value set
 * in the Cloudflare dashboard is never read.
 *
 * - Travelpayouts is ON unless PUBLIC_TRAVELPAYOUTS_ENABLED is "false" (the
 *   kill switch). Its programmes below are approved for project 598959.
 * - Awin is OFF unless PUBLIC_AFFILIATE_LINKS_ENABLED is "true". It only
 *   carries Motorsport Tickets now; the earlier Awin applications were declined
 *   and Motorsport Tickets has to be re-applied for.
 *
 * Switched off, every builder returns the plain destination URL, so the links
 * stay useful to visitors.
 */

// ── Travelpayouts ─────────────────────────────────────────────────────────────

/** Partner ID ("marker") and the DORD project ("trs") in Travelpayouts. */
const TP_MARKER = '803849';
const TP_PROJECT = '598959';

/**
 * Programmes joined in Travelpayouts. `p` and `campaign_id` come from a link
 * made in the dashboard (Tools → Links, "Full link"). Add a brand here only
 * once it shows under "Available" for the Dord project: Booking.com,
 * GetYourGuide, Viator and DiscoverCars are locked until Travelpayouts reviews
 * the site's traffic.
 */
export const TP_PROGRAMS = {
  KLOOK:           { p: 4110, campaign: 137 },
  TIQETS:          { p: 2074, campaign: 89 },
  ECONOMYBOOKINGS: { p: 2018, campaign: 10 },
  KIWITAXI:        { p: 647,  campaign: 1 },
  AIRALO:          { p: 8310, campaign: 541 },
} as const;

export type TpProgram = (typeof TP_PROGRAMS)[keyof typeof TP_PROGRAMS];

export const TRAVELPAYOUTS_ENABLED =
  import.meta.env.PUBLIC_TRAVELPAYOUTS_ENABLED !== 'false';

/** rel for a Travelpayouts link: sponsored only while tracking is live. */
export const TP_REL = TRAVELPAYOUTS_ENABLED
  ? 'sponsored noopener noreferrer'
  : 'noopener noreferrer';

/**
 * Builds a Travelpayouts tracking link (tp.media/r) for a brand page.
 *
 * @param destinationUrl  The brand page to send the visitor to.
 * @param program         Entry of TP_PROGRAMS.
 * @param subId           Placement tag shown in Travelpayouts reports. Same
 *                        convention as Awin's clickref: "track-{slug}-{brand}",
 *                        "event-{slug}-{brand}".
 */
export function buildTpLink(
  destinationUrl: string,
  program: TpProgram,
  subId?: string,
): string {
  if (!TRAVELPAYOUTS_ENABLED) return destinationUrl;
  const params = new URLSearchParams({
    campaign_id: String(program.campaign),
    marker: TP_MARKER,
    p: String(program.p),
    trs: TP_PROJECT,
    u: destinationUrl,
  });
  if (subId) params.set('sub_id', subId);
  return `https://tp.media/r?${params.toString()}`;
}

// ── Awin ──────────────────────────────────────────────────────────────────────

const AWIN_AFFILIATE_ID = '2961799';

/** Awin merchant / programme IDs. */
export const MERCHANTS = {
  /** Official F1, MotoGP, WEC / Le Mans ticket reseller. Application to re-submit. */
  MOTORSPORT_TICKETS: 21865,
} as const;

export const AFFILIATE_ENABLED =
  import.meta.env.PUBLIC_AFFILIATE_LINKS_ENABLED === 'true';

/** rel for an Awin link: sponsored only while tracking is live. */
export const PARTNER_REL = AFFILIATE_ENABLED
  ? 'sponsored noopener noreferrer'
  : 'noopener noreferrer';

/**
 * Builds an Awin deep link for the given destination URL.
 *
 * When Awin is switched off (AFFILIATE_ENABLED=false), the plain
 * `destinationUrl` is returned unchanged so the section degrades gracefully.
 *
 * @param destinationUrl  The merchant page to send the user to.
 * @param merchantId      Awin publisher programme ID (see MERCHANTS above).
 * @param clickref        Short placement tag for per-page tracking in Awin
 *                        reporting. Convention: "event-{slug}-mst".
 */
export function buildAwinLink(
  destinationUrl: string,
  merchantId: number,
  clickref?: string,
): string {
  if (!AFFILIATE_ENABLED) return destinationUrl;

  let url =
    `https://www.awin1.com/cread.php` +
    `?awinmid=${merchantId}` +
    `&awinaffid=${AWIN_AFFILIATE_ID}`;

  if (clickref) {
    url += `&clickref=${encodeURIComponent(clickref)}`;
  }

  url += `&ued=${encodeURIComponent(destinationUrl)}`;
  return url;
}

// ── Accommodation targeting ────────────────────────────────────────────────────

/**
 * Derives a hotel-search destination from a track's `logistics.accommodation_hub`.
 *
 * The hub is deliberately NOT the venue city on many tracks — fans base in
 * Haarlem for Zandvoort, Milton Keynes for Silverstone, Nagoya for Suzuka — so
 * searching the hub converts far better than searching the circuit's town.
 *
 * The field is prose ("Haarlem — 20 minutes by train and far better value…"),
 * so we take the first named place and drop the explanatory clause. Anything
 * that doesn't look like a place name (too long, too many words, or a phrase
 * like "On-site camping is the norm") falls back to `fallbackCity`, which is
 * always safe.
 *
 * @param hub          logistics.accommodation_hub, if present.
 * @param fallbackCity venue.city — used whenever extraction is not confident.
 */
export function accommodationQuery(
  hub: string | undefined | null,
  fallbackCity: string,
): string {
  if (!hub) return fallbackCity;

  const head = hub
    .replace(/\([^)]*\)/g, ' ')        // drop parentheticals: "(Eixample or Gràcia)"
    .split(/[—–;]|\s-\s/)[0]           // drop the explanatory clause after the dash
    .split(/\s+(?:or|and)\s+/i)[0]     // first named place only
    .split(',')[0]
    .replace(/\s+for\b[\s\S]*$/i, '')  // "Concord and Kannapolis for proximity"
    .replace(/\s+/g, ' ')
    .trim()
    // Trailing filler that weakens a hotel search. Runs after whitespace is
    // normalised so the `$` anchors actually bite. Deliberately does NOT strip
    // a bare "city"/"town" — that would turn "Kansas City" into "Kansas".
    .replace(/^\S+'s\s+/, '')          // "Goiânia's Setor Bueno" → "Setor Bueno"
    .replace(/\s+(?:city|town)\s+cent(?:re|er)$/i, '')
    .replace(/\s+(?:cent(?:re|er)|village|itself)$/i, '')
    .trim();

  const words = head ? head.split(' ') : [];
  if (!head || words.length > 4 || head.length > 34) return fallbackCity;
  // "On-site camping is the norm", "The on-site hotel overlooks the circuit"
  if (/^(on[- ]site|the)$/i.test(words[0])) return fallbackCity;

  return head;
}
