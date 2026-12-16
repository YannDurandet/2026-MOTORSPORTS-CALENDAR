/**
 * The world map drawn at build time: Natural Earth countries (world-atlas,
 * 1:50m, public domain) projected to SVG paths, plus a projection for pins.
 *
 * Used by src/components/WorldMap.astro (/map and the series pages). Nothing
 * here runs in the browser: the page ships plain SVG, so the map shows without
 * JS and follows the site's tokens.
 *
 * The geometry is simplified once per build (topojson-simplify) to keep the
 * inline SVG near 140 KB (about 45 KB gzipped). Antarctica is left out.
 */
import { geoNaturalEarth1, geoPath, geoBounds, type GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import countries50m from 'world-atlas/countries-50m.json';
import { isoCountry } from './countries';

export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 500;

/** Share of the 1:50m points kept. 0.08 keeps Monaco, Bahrain and Singapore drawn. */
const KEEP = 0.08;

/** Natural Earth names the runtime's region names don't match, → ISO alpha-2. */
const NE_ALIASES: Record<string, string> = {
  'United States of America': 'US',
  'Macao': 'MO',
  'Turkey': 'TR',
  'Czechia': 'CZ',
  'Dem. Rep. Congo': 'CD',
  'Congo': 'CG',
  'Bosnia and Herz.': 'BA',
  'Dominican Rep.': 'DO',
  'Central African Rep.': 'CF',
  'Eq. Guinea': 'GQ',
  'S. Sudan': 'SS',
  'Hong Kong': 'HK',
};

export type MapPin = {
  /** Unique key (track slug). */
  key: string;
  name: string;
  href: string;
  /** ISO alpha-2 of the country, as mapCountryCode() gives it. */
  country: string;
  lat: number;
  lng: number;
  /** Second line in the panel and the tooltip ("Silverstone · 3 events in 2027"). */
  detail?: string;
  /** Text inside the pin (round numbers on series maps). */
  label?: string;
  /** Drawn quieter: no event this season. */
  muted?: boolean;
  /** Track drawing (a file in public/assets/tracks/maps/) shown in place of the
   *  dot once the map is zoomed in, and in the preview. */
  svg?: string;
  /** Short name shown on hover and under the drawn track ("Silverstone"). */
  short?: string;
  /** Lap length of the drawn layout, in km: sets the drawing's size on the map. */
  lengthKm?: number;
  /** The panel preview a click on the pin opens. */
  preview?: MapPreview;
};

export type MapPreview = {
  /** "Silverstone, United Kingdom" */
  place: string;
  layouts?: string[];
  /** Heading over `events` ("Next events", "Rounds"). */
  eventsLabel: string;
  events: { title: string; href: string; when: string }[];
  /** Shown when `events` is empty. */
  noEvents?: string;
  link: { href: string; label: string };
};

/** A panel row with no pin of its own (a rally round): its country is highlighted. */
export type MapEntry = {
  key: string; name: string; href: string; country: string; detail?: string; label?: string;
  /** A rally's special stages, drawn on the map once zoomed in (built by rallyLayer() in src/lib/rallyStages.ts). */
  stages?: MapStages;
};

/** Special stages in map units: the box they fill, and one path (or point) per stage. */
export type MapStages = {
  box: [number, number, number, number];
  stages: { label: string; title: string; day: number; d?: string; at: [number, number] }[];
};

export type MapCountry = {
  /** ISO 3166-1 alpha-2 when known, else the Natural Earth id. */
  code: string;
  /** File key of the detailed outline (/map-detail/{key}.json): the name, slugified. */
  key: string;
  name: string;
  d: string;
  /** Projected bounding box [x0, y0, x1, y1], for zooming to the country. */
  box: [number, number, number, number];
};

type Built = { countries: MapCountry[]; projection: GeoProjection; details: Map<string, string> };
let built: Built | null = null;

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
// Codes the runtime still names but that aren't today's country code: without
// this, "Germany" resolves to DD, "France" to FX and "United Kingdom" to UK.
const RETIRED = new Set(['AN', 'BU', 'CS', 'DD', 'EU', 'EZ', 'FX', 'NT', 'QO', 'SU', 'TP', 'UK', 'UN', 'YD', 'YU', 'ZR']);
const codeByRegionName = (() => {
  const m = new Map<string, string>();
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    if (RETIRED.has(code)) continue;
    try { const n = regionNames.of(code); if (n && n !== code) m.set(n, code); } catch { /* not a region */ }
  }
  return m;
})();

function build(): Built {
  const topo = presimplify(countries50m as any);
  const simple = simplify(topo, quantile(topo, KEEP));
  const fc = feature(simple, (simple as any).objects.countries) as any;
  const projection = geoNaturalEarth1().fitExtent([[4, 4], [MAP_WIDTH - 4, MAP_HEIGHT - 4]], { type: 'Sphere' });
  const path = geoPath(projection).digits(1);
  // Full 1:50m detail, fetched by the browser per country once the map is zoomed in.
  const fullPath = geoPath(projection).digits(2);
  const full = feature(countries50m as any, (countries50m as any).objects.countries) as any;
  const details = new Map<string, string>();
  for (const f of full.features) {
    const name: string = f.properties?.name ?? '';
    if (name === 'Antarctica') continue;
    const d = fullPath(f);
    if (d) details.set(keyOf(name), d);
  }

  const countries: MapCountry[] = [];
  for (const f of fc.features) {
    const name: string = f.properties?.name ?? '';
    if (name === 'Antarctica') continue;
    const d = path(f);
    if (!d) continue;
    const [[x0, y0], [x1, y1]] = path.bounds(f);
    // Countries that cross the antimeridian (Russia, Fiji, the USA's Aleutians)
    // get a box from their geographic bounds' main body instead of the whole width.
    const [[lng0], [lng1]] = geoBounds(f);
    const wraps = lng0 > lng1;
    countries.push({
      key: keyOf(name),
      code: NE_ALIASES[name] ?? codeByRegionName.get(name) ?? String(f.id),
      name,
      d,
      box: wraps ? mainlandBox(f, path) : [r(x0), r(y0), r(x1), r(y1)],
    });
  }
  return { countries, projection, details };
}

/** Bounding box of the largest polygon of a feature. */
function mainlandBox(f: any, path: ReturnType<typeof geoPath>): [number, number, number, number] {
  if (f.geometry.type !== 'MultiPolygon') {
    const [[x0, y0], [x1, y1]] = path.bounds(f);
    return [r(x0), r(y0), r(x1), r(y1)];
  }
  let best: [number, number, number, number] = [0, 0, 0, 0];
  let bestArea = -1;
  for (const coords of f.geometry.coordinates) {
    const poly = { type: 'Feature', geometry: { type: 'Polygon', coordinates: coords } } as any;
    const area = path.area(poly);
    if (area > bestArea) {
      bestArea = area;
      const [[x0, y0], [x1, y1]] = path.bounds(poly);
      best = [r(x0), r(y0), r(x1), r(y1)];
    }
  }
  return best;
}

const r = (n: number) => Math.round(n * 10) / 10;

const keyOf = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Detailed outline paths by country key, for the /map-detail/{key}.json files. */
export function mapCountryDetails(): Map<string, string> {
  built ??= build();
  return built.details;
}

/** Every country of the map, projected. Built once per build. */
export function mapCountries(): MapCountry[] {
  built ??= build();
  return built.countries;
}

/** [x, y] in the map's viewBox for a longitude/latitude. */
export function projectPoint(lng: number, lat: number): [number, number] {
  built ??= build();
  const p = built.projection([lng, lat]);
  return p ? [r(p[0]), r(p[1])] : [0, 0];
}

/** Map units per kilometre around a point (geometric mean of the east and
 *  north scales, so a drawing keeps its proportions). */
export function unitsPerKm(lng: number, lat: number): number {
  const [x0, y0] = rawPoint(lng, lat);
  const [x1] = rawPoint(lng + 0.01, lat);
  const [, y2] = rawPoint(lng, lat + 0.01);
  const kmEast = 1.11195 * Math.cos(lat * Math.PI / 180);
  const kmNorth = 1.11195;
  const ux = Math.abs(x1 - x0) / kmEast, uy = Math.abs(y2 - y0) / kmNorth;
  return Number(Math.sqrt(ux * uy).toPrecision(5));
}

/** [x, y] in the map's viewBox, unrounded: for drawings at road scale (rally stages). */
export function projectRaw(lng: number, lat: number): [number, number] {
  return rawPoint(lng, lat);
}

function rawPoint(lng: number, lat: number): [number, number] {
  built ??= build();
  return built.projection([lng, lat]) ?? [0, 0];
}

/** The map's country code for a country as the data spells it ("UK", "USA", "Türkiye"). */
export function mapCountryCode(country: string): string {
  return String(isoCountry(country));
}
