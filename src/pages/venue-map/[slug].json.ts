import type { APIRoute, GetStaticPaths } from 'astro';
import { centroid, startLine, venueFor, venueSlugs, type Pt } from '../../lib/venueMap';
import { jsonResponse } from '../../lib/http';

// The plan of a venue OSM maps (data/venues/{slug}.json), in metres from the
// track's pin. WorldMap.astro fetches one when the map is zoomed in far enough
// to draw that circuit at real size, and draws the whole plan around the lap:
// water, car parks, gravel, buildings, grandstands, other raceways, then the
// lap, its pit lane, start line and corner names.
export const getStaticPaths: GetStaticPaths = () =>
  venueSlugs().filter((slug) => venueFor(slug)!.circuits.length).map((slug) => ({ params: { slug } }));

export const GET: APIRoute = ({ params }) => {
  const v = venueFor(params.slug!)!;
  const [x0, y0, x1, y1] = v.box;
  // Same label budget as the track page's plan (VenueMap.astro): names that
  // would overlap at the whole-venue zoom are dropped, first come first kept.
  const fs = Math.max(x1 - x0, y1 - y0) / 60;
  return jsonResponse({
    attribution: v.attribution,
    circuits: v.circuits.map((c) => {
      const kept: number[][] = [];
      const corners = c.corners.filter((k) => {
        const w = k.name.length * 0.62 * fs, h = fs * 1.3;
        const b = [k.at[0] - w / 2, k.at[1] - 1.6 * fs, k.at[0] + w / 2, k.at[1] - 1.6 * fs + h];
        if (kept.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false;
        kept.push(b);
        return true;
      });
      const start = [...c.start, ...v.start].map((p) => startLine(p, c.lap, 14)).find(Boolean) ?? null;
      return { name: c.name, lengthKm: c.lengthKm, lap: c.lap, pit: c.pit, start, corners };
    }),
    plan: {
      water: v.water,
      land: v.land,
      parking: v.parking,
      runoff: v.runoff,
      buildings: v.buildings,
      stands: v.grandstands.map((g) => ({ name: g.name, ring: g.ring, at: centroid(g.ring) as Pt })),
      track: v.track,
      pitLanes: v.pitLanes,
    },
  });
};
