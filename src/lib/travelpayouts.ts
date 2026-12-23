/**
 * Travelpayouts programmes and tracking links. Browser-safe: no environment
 * reads, because src/client/partnerLinks.ts builds the link on the visitor's
 * click. The on/off switch is in ./affiliates.ts.
 */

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

export type TpProgramKey = keyof typeof TP_PROGRAMS;

/**
 * Builds a Travelpayouts tracking link (tp.media/r) for a brand page.
 *
 * Don't write it into a page's HTML: crawlers follow it and are counted as
 * clicks. Give the link data-tp and let src/client/partnerLinks.ts build it.
 *
 * @param destinationUrl  The brand page to send the visitor to.
 * @param program         Key of TP_PROGRAMS.
 * @param subId           Placement tag shown in Travelpayouts reports. Same
 *                        convention as Awin's clickref: "track-{slug}-{brand}",
 *                        "event-{slug}-{brand}".
 */
export function buildTpLink(
  destinationUrl: string,
  program: TpProgramKey,
  subId?: string,
): string {
  const { p, campaign } = TP_PROGRAMS[program];
  const params = new URLSearchParams({
    campaign_id: String(campaign),
    marker: TP_MARKER,
    p: String(p),
    trs: TP_PROJECT,
    u: destinationUrl,
  });
  if (subId) params.set('sub_id', subId);
  return `https://tp.media/r?${params.toString()}`;
}
