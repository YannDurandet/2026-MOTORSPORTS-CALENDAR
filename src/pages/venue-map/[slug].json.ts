import type { APIRoute, GetStaticPaths } from 'astro';
import { venueFor, venueSlugs } from '../../lib/venueMap';
import { jsonResponse } from '../../lib/http';

// The laps and pit lanes of a venue OSM maps (data/venues/{slug}.json), in
// metres from the track's pin. WorldMap.astro fetches one when the map is
// zoomed in far enough to draw that circuit at real size.
export const getStaticPaths: GetStaticPaths = () =>
  venueSlugs().filter((slug) => venueFor(slug)!.circuits.length).map((slug) => ({ params: { slug } }));

export const GET: APIRoute = ({ params }) => {
  const v = venueFor(params.slug!)!;
  return jsonResponse({
    attribution: v.attribution,
    circuits: v.circuits.map((c) => ({ name: c.name, lengthKm: c.lengthKm, lap: c.lap, pit: c.pit })),
  });
};
