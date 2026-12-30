// Circuit de l'Europe, Sotteville-sous-le-Val: Yann's local kart track, on the menu next to the
// others. The lap is OpenStreetMap's `highway=raceway` way 201662702 (`sport=karting`), kept in
// drive/tracks/sotteville.geojson. `node drive/tools/build-sotteville.mjs` writes
// drive/public/data/sotteville.json (the building itself lives in tools/build-kart.mjs, which
// builds every kart track on the menu from its outline in drive/tracks/), and drive/test.mjs
// rebuilds it to check the file is current. The same run gives the same file every time.
//
// The way as OSM draws it is 1144 m round and runs clockwise on a north-up map (OSM tags no
// direction on it; the circuit's published length is about 1157 m at 8 m wide, run clockwise).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lineAt, kartTrack, KARTS, sotteville } from './build-kart.mjs';

export { sotteville };
/** The lap from drive/tracks/sotteville.geojson, in metres (x east, z south) about the way's middle. */
export function line() {
  return lineAt(KARTS[0].geojson, KARTS[0].reverse);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { data, length } = sotteville();
  writeFileSync(new URL('../public/data/sotteville.json', import.meta.url), `${JSON.stringify(data)}\n`);
  console.log(`wrote sotteville.json: the track is ${Math.round(length)} m`);
}
