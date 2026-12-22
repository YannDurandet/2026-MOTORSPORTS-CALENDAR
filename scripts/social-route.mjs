/**
 * social-route.mjs: the route of a road-trip article (data/blog/) as a dark map
 * for its reel and its image. The way follows the article's own `via` points.
 * Countries: Natural Earth 1:50m (world-atlas, public domain), as on the site.
 */
import { geoMercator, geoPath } from 'd3-geo';
import sharp from 'sharp';
import { feature } from 'topojson-client';
import { readJson } from './lib.mjs';

const SEA = ['#0a1f52', '#1646b8'], LAND = '#141c28', BORDER = '#3a4a63';

/** A smooth line through the points, as many small steps (Catmull-Rom). */
function smooth(points) {
  const line = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [a, b, c, d] = [points[i - 2] ?? points[i - 1], points[i - 1], points[i], points[i + 1] ?? points[i]];
    for (let s = 1; s <= 16; s++) {
      const t = s / 16;
      line.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t ** 2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
    }
  }
  return line;
}

/**
 * Draws the countries around the route on a width × height map, with the route in
 * the box `fit` (shares of the map: x, y, w, h).
 * Returns { width, height, px (RGB), pins, towns, legs }, all places in the map's pixels.
 */
export async function routeMap(stops, width, height, fit) {
  const route = stops.flatMap((s) => [...(s.via ?? []).map((v) => [v.at[1], v.at[0]]), [s.lng, s.lat]]);
  const middle = (Math.min(...route.map((p) => p[0])) + Math.max(...route.map((p) => p[0]))) / 2;
  const box = { x: fit.x * width, y: fit.y * height, w: fit.w * width, h: fit.h * height };
  const projection = geoMercator().rotate([-middle, 0]).fitExtent([[box.x, box.y], [box.x + box.w, box.y + box.h]], { type: 'MultiPoint', coordinates: route });
  // Never closer than about 420 km across: two neighbouring circuits still need a coast or a border to place them.
  const [lng, lat] = projection.invert([box.x + box.w / 2, box.y + box.h / 2]);
  const closest = (width * Math.cos((lat * Math.PI) / 180) * 6371) / 420;
  if (projection.scale() > closest) {
    projection.scale(closest);
    const [x, y] = projection([lng, lat]), [tx, ty] = projection.translate();
    projection.translate([tx + box.x + box.w / 2 - x, ty + box.y + box.h / 2 - y]);
  }
  projection.clipExtent([[-10, -10], [width + 10, height + 10]]);

  const world = readJson('node_modules/world-atlas/countries-50m.json');
  const land = geoPath(projection)(feature(world, world.objects.countries));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="s" x2=".6" y2="1"><stop stop-color="${SEA[0]}"/><stop offset="1" stop-color="${SEA[1]}"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#s)"/><path d="${land}" fill="${LAND}" stroke="${BORDER}" stroke-width="${width / 700}"/></svg>`;
  const pins = stops.map((s) => ({ name: s.name, label: s.label, at: projection([s.lng, s.lat]) }));
  const legs = stops.slice(1).map((s, i) => {
    const line = smooth([pins[i].at, ...(s.via ?? []).map((v) => projection([v.at[1], v.at[0]])), pins[i + 1].at]);
    const lengths = [0];
    for (let n = 1; n < line.length; n++) lengths.push(lengths[n - 1] + Math.hypot(line[n][0] - line[n - 1][0], line[n][1] - line[n - 1][1]));
    return { line, lengths };
  });
  const towns = stops.flatMap((s, i) => (s.via ?? []).filter((v) => v.town).map((v) => {
    const at = projection([v.at[1], v.at[0]]), { line, lengths } = legs[i - 1];
    const near = line.reduce((best, p, n) => (Math.hypot(p[0] - at[0], p[1] - at[1]) < Math.hypot(line[best][0] - at[0], line[best][1] - at[1]) ? n : best), 0);
    return { name: v.town, label: v.label, at, reached: i - 1 + lengths[near] / lengths.at(-1) };   // legs travelled when the line gets there
  }));
  return { width, height, px: await sharp(Buffer.from(svg), { unlimited: true }).removeAlpha().raw().toBuffer(), pins, towns, legs };
}

/** The part of a leg travelled at `share` (0–1), as points. */
export function travelled({ line, lengths }, share) {
  if (share >= 1) return line;
  const to = share * lengths.at(-1), n = lengths.findIndex((l) => l > to);
  if (n < 1) return [line[0]];
  const k = (to - lengths[n - 1]) / (lengths[n] - lengths[n - 1]);
  return [...line.slice(0, n), [0, 1].map((c) => line[n - 1][c] + (line[n][c] - line[n - 1][c]) * k)];
}

/** The way so far as an SVG path, each point moved by `place`. */
export const pathOf = (points, place) => points.map((p, i) => `${i ? 'L' : 'M'}${place(p).map((v) => v.toFixed(1)).join(' ')}`).join('');
