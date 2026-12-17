/**
 * The world map of one series season: a numbered pin per circuit (rounds at
 * the same track share a pin), and rounds with no coordinates (rally bases,
 * a venue with no track entry yet) as panel rows whose country lights up.
 * Rendered by WorldMap.astro on /series/{slug} and /series/{slug}/{season}.
 */
import tracksData from '../../data/tracks.json';
import { rallyFor, rallyLayer } from './rallyStages';
import { seasonRounds } from './seriesSeasons';
import { venueFor } from './venues';
import { mapCountryCode, type MapEntry, type MapPin } from './worldMap';
import { countryName } from './countries';
import { fmtDate } from './format';
import { layoutOfSvg } from './trackSpecs';

const trackBySlug = new Map<string, any>((tracksData as any[]).map(t => [t.slug, t]));

export function seasonMapPoints(series: string, season: number, base: string): { pins: MapPin[]; entries: MapEntry[] } {
  const pins = new Map<string, MapPin>();
  const entries: MapEntry[] = [];
  seasonRounds(series, season).forEach((ev, i) => {
    const round = String(i + 1);
    const t = ev.trackSlug ? trackBySlug.get(ev.trackSlug) : null;
    if (t && typeof t.lat === 'number' && typeof t.lng === 'number') {
      const pin = pins.get(t.slug);
      const item = { title: `R${round} · ${ev.title}`, href: `${base}${ev.path}`, when: `${fmtDate(ev.date.slice(0, 10))}, ${ev.year}` };
      if (pin) {
        pin.label += `, ${round}`;
        pin.detail += ` · ${ev.shortName ?? ev.title}`;
        pin.preview!.events.push(item);
        pin.preview!.eventsLabel = 'Rounds';
        return;
      }
      const code = mapCountryCode(t.country);
      pins.set(t.slug, {
        key: t.slug,
        name: t.name,
        href: `${base}${ev.path}`,
        country: code,
        lat: t.lat,
        lng: t.lng,
        label: round,
        detail: ev.shortName ?? ev.title,
        svg: ev.trackSvg,
        lengthKm: (layoutOfSvg(t, ev.trackSvg)?.length ?? t.length) ?? undefined,
        short: t.city,
        preview: {
          place: `${t.city}, ${countryName(code)}`,
          eventsLabel: 'Round',
          events: [item],
          link: { href: `${base}/tracks/${t.slug}`, label: 'Track page' },
        },
      });
      return;
    }
    const v = venueFor(ev);
    if (!v) return;
    entries.push({
      key: `${ev.slug}`,
      name: ev.title,
      href: `${base}${ev.path}`,
      country: mapCountryCode(v.country),
      label: round,
      detail: v.city,
      stages: (() => { const r = rallyFor(ev.year, ev.slug); return r ? rallyLayer(r) : undefined; })(),
    });
  });
  return { pins: [...pins.values()], entries };
}
