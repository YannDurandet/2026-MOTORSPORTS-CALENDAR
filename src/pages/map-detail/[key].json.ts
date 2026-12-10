import type { APIRoute, GetStaticPaths } from 'astro';
import { mapCountryDetails } from '../../lib/worldMap';
import { jsonResponse } from '../../lib/http';

// One file per country: its full 1:50m outline, in the world map's viewBox
// units. WorldMap.astro fetches the ones in view once the map is zoomed in,
// so the page itself only carries the simplified outlines.
export const getStaticPaths: GetStaticPaths = () =>
  [...mapCountryDetails()].map(([key, d]) => ({ params: { key }, props: { d } }));

export const GET: APIRoute = ({ props }) => jsonResponse({ d: props.d });
