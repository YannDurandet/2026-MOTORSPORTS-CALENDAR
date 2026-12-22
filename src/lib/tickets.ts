/**
 * Where to buy tickets for an event.
 *
 * Official sellers are listed per series. The circuit's own site comes from
 * tracks.json. No reseller is listed: Motorsport Tickets, the one we used to
 * link, stopped trading in July 2026.
 */
type TicketLink = { name: string; url: string; note: string };

const OFFICIAL: Record<string, { name: string; url: string }> = {
  f1:     { name: 'F1 Ticket Store', url: 'https://tickets.formula1.com/en' },
  f1a:    { name: 'F1 Ticket Store', url: 'https://tickets.formula1.com/en' },
  psc:    { name: 'F1 Ticket Store', url: 'https://tickets.formula1.com/en' },
  motogp: { name: 'MotoGP Tickets', url: 'https://tickets.motogp.com/en/' },
};

export function ticketLinks(opts: {
  series: string;
  title: string;
  circuitName?: string;
  circuitUrl?: string;
}): TicketLink[] {
  const out: TicketLink[] = [];
  const official = /le mans/i.test(opts.title) && opts.series === 'wec'
    ? { name: '24 Hours of Le Mans ticketing', url: 'https://www.24h-lemans.com/en/tickets' }
    : OFFICIAL[opts.series];
  if (official) out.push({ ...official, note: 'Official seller' });
  if (opts.circuitUrl) out.push({ name: opts.circuitName ?? 'Circuit website', url: opts.circuitUrl, note: 'Circuit box office' });
  return out;
}
