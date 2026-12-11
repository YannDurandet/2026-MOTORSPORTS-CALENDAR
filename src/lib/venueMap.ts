// Venue plans from OpenStreetMap: data/venues/{slug}.json, written by
// `npm run venues:fetch` (scripts/fetch-venues.mjs). Coordinates are metres
// from the track's lat/lng (x east, y south), so they draw straight into an
// SVG and the track's world-map pin sits at 0,0. © OpenStreetMap
// contributors, ODbL: anything that draws them must credit OSM.

export type Pt = [number, number];
export type VenueCircuit = {
  name: string | null;
  /** The OSM circuit relation; null when the venue has none and its raceways stand in. */
  osm: number | null;
  lengthKm: number;
  lap: Pt[][];
  pit: Pt[][];
  start: Pt[];
  corners: { name: string; at: Pt }[];
};
export type Venue = {
  slug: string;
  name: string;
  fetched: string;
  attribution: string;
  license: string;
  origin: [number, number];
  box: [number, number, number, number];
  circuits: VenueCircuit[];
  track: Pt[][];
  pitLanes: Pt[][];
  start: Pt[];
  grandstands: { name: string | null; ring: Pt[] }[];
  runoff: Pt[][];
  buildings: Pt[][];
  parking: Pt[][];
  /** Sea (closed along the venue box), lakes, rivers, harbours. */
  water: Pt[][];
  /** Islands drawn back over the water. */
  land: Pt[][];
};

const files = import.meta.glob('/data/venues/*.json', { import: 'default', eager: true }) as Record<string, Venue>;
const bySlug = new Map(Object.values(files).map((v) => [v.slug, v]));

export const venueFor = (slug: string): Venue | undefined => bySlug.get(slug);
export const venueSlugs = (): string[] => [...bySlug.keys()];

/** SVG path data for polylines (open) or rings (closed). */
export const linePath = (lines: Pt[][]) => lines.map((l) => `M${l.map((p) => p.join(' ')).join('L')}`).join('');
export const ringPath = (rings: Pt[][]) => rings.map((r) => `M${r.map((p) => p.join(' ')).join('L')}Z`).join('');

/** The circuit to open on: the one whose lap is closest to the track's own length. */
export function defaultCircuit(v: Venue, lengthKm?: number | null): number {
  if (!v.circuits.length) return -1;
  if (!lengthKm) return v.circuits.reduce((best, c, i) => (c.lengthKm > v.circuits[best].lengthKm ? i : best), 0);
  return v.circuits.reduce((best, c, i) =>
    Math.abs(c.lengthKm - lengthKm) < Math.abs(v.circuits[best].lengthKm - lengthKm) ? i : best, 0);
}

export function centroid(ring: Pt[]): Pt {
  const n = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.length - 1 : ring.length;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += ring[i][0]; y += ring[i][1]; }
  return [Math.round(x / n), Math.round(y / n)];
}

/** A start/finish line across the lap at `p`: the lap segment nearest to it gives the direction. */
export function startLine(p: Pt, lap: Pt[][], half = 14): { a: Pt; b: Pt } | null {
  let best = Infinity, dir: Pt = [1, 0], at: Pt = p;
  for (const l of lap) {
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], [bx, by] = l[i];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
      const q: Pt = [ax + t * dx, ay + t * dy];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best) { best = d; at = q; const len = Math.hypot(dx, dy) || 1; dir = [dx / len, dy / len]; }
    }
  }
  if (best > 60) return null;
  const nx = -dir[1] * half, ny = dir[0] * half;
  const r = (v: number) => Math.round(v * 10) / 10;
  return { a: [r(at[0] + nx), r(at[1] + ny)], b: [r(at[0] - nx), r(at[1] - ny)] };
}

/**
 * The circuit the world map can draw in place of the stylised SVG: the one
 * nearest the track's length, and only when it is within 15% of it. OSM's
 * lap can be one loop of a bigger venue (Le Mans' Bugatti circuit, the
 * Nürburgring GP loop) or a whole raceway network (ovals with infield
 * courses); then the stylised drawing is the better picture. -1 when none fits.
 */
export function worldMapCircuit(v: Venue | undefined, lengthKm?: number | null): number {
  if (!v?.circuits.length) return -1;
  const i = defaultCircuit(v, lengthKm);
  if (!lengthKm) return i;
  return Math.abs(v.circuits[i].lengthKm - lengthKm) / lengthKm <= 0.15 ? i : -1;
}
