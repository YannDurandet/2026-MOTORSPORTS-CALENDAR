// Circuit de l'Europe, Sotteville-sous-le-Val: Yann's local kart track, on the menu next to the
// others. The lap is OpenStreetMap's `highway=raceway` way 201662702 (`sport=karting`), kept in
// drive/tracks/sotteville.geojson, and it is built here exactly the way the "Kart track" choice on
// the drawing board builds a drawing (`trace` with `kart: true` in draw.js): an 8 m road, small
// verges, hairpins kept, trees and grandstand scaled down. `node drive/tools/build-sotteville.mjs`
// writes drive/public/data/sotteville.json, and drive/test.mjs rebuilds it to check the file is
// current. The same run gives the same file every time.
//
// The way as OSM draws it is 1144 m round and runs clockwise on a north-up map (OSM tags no
// direction on it; the circuit's published length is about 1157 m at 8 m wide, run clockwise).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hypot } from '../public/js/circuit.js';
import { trace } from '../public/js/draw.js';

const R = 6371000; // m, the Earth's radius for the flat-earth metres below

/** The lap from drive/tracks/sotteville.geojson, in metres (x east, z south) about the way's middle. */
export function line() {
  const geo = JSON.parse(readFileSync(new URL('../tracks/sotteville.geojson', import.meta.url)));
  const lap = geo.features.find((f) => f.properties.kind === 'lap');
  if (!lap) throw new Error('no lap in tracks/sotteville.geojson');
  const coords = lap.geometry.coordinates;
  const open = coords[0][0] === coords.at(-1)[0] && coords[0][1] === coords.at(-1)[1] ? coords.slice(0, -1) : coords;
  const lat0 = open.reduce((sum, c) => sum + c[1], 0) / open.length;
  const lon0 = open.reduce((sum, c) => sum + c[0], 0) / open.length;
  const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), kz = (Math.PI / 180) * R;
  return open.map(([lon, lat]) => [(lon - lon0) * kx, -(lat - lat0) * kz]);
}

/** The track's data, as trace() builds a kart track, named and credited for the menu. */
export function sotteville() {
  const raw = line();
  const made = trace(raw, { kart: true });
  if (made.error) throw new Error(made.error);
  return { data: { ...made.data, id: 'sotteville', name: 'Circuit de l\'Europe', credit: '© OpenStreetMap contributors' }, length: made.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { data, length } = sotteville();
  writeFileSync(new URL('../public/data/sotteville.json', import.meta.url), `${JSON.stringify(data)}\n`);
  const raw = line();
  const around = raw.reduce((sum, p, i) => sum + hypot(raw[(i + 1) % raw.length][0] - p[0], raw[(i + 1) % raw.length][1] - p[1]), 0);
  let area = 0;
  for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; area += a[0] * b[1] - b[0] * a[1]; }
  // x east, z south: a positive area runs clockwise on a north-up map
  console.log(`wrote sotteville.json: the OSM way is ${Math.round(around)} m round, ${area > 0 ? 'clockwise' : 'counterclockwise'} as drawn; the track is ${Math.round(length)} m`);
}
