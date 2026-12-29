// The kart tracks on the menu, built from OpenStreetMap outlines kept in drive/tracks/. Each entry:
// the menu id, the circuit's name, where it is, the outline file, and `reverse` when the way as OSM
// draws it runs the other way round than the circuit is driven (OSM tags no direction). Build all
// of them with `node drive/tools/build-kart.mjs`, which writes drive/public/data/<id>.json; each
// is built exactly the way the "Kart track" choice on the drawing board builds a drawing (`trace`
// with `kart: true` in draw.js), named and credited for the menu. The same run gives the same
// file every time, and drive/test.mjs rebuilds them to check the files are current.
//
// The ways as OSM draws them, their lengths and directions (a positive area runs clockwise on a
// north-up map). Kart circuits are run clockwise (kartdirectory.racing and the venues' own pages),
// so a way drawn counterclockwise gets `reverse`. Where the venue publishes a length it is noted.
// - sotteville   way/201662702   1144 m  clockwise      (published ~1157 m at 8 m wide, clockwise)
// - lonato      way/75490872    1186 m  clockwise      (South Garda, published 1200 m)
// - lemans      way/190740876    1167 m  clockwise      (Circuit Alain Prost, "Pro" layout)
// - mariembourg way/94517023    1355 m  counterclockwise as drawn, reversed here (Karting des Fagnes,
//                published 1366 m)
// - hamptondowns way/773663880    767 m  counterclockwise as drawn, reversed here: the go-kart layouts
//                are run clockwise (kartdirectory.racing, hamptondowns.com); published 530 m sprint and
//                840 m "Le Mans" configurations — the OSM way is the full loop
// - trackhouse  way/646448325    1201 m  clockwise      (Trackhouse Motorplex, published 0.7 mile ≈ 1126 m)
// - orlando     way/376921904    1176 m  counterclockwise as drawn, reversed here (Orlando Kart Center)
// - newcastle   way/323567529    1615 m  counterclockwise as drawn, reversed here (New Castle, Indiana)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hypot } from '../public/js/circuit.js';
import { cutTail, ease, trace } from '../public/js/draw.js';

const R = 6371000; // m, the Earth's radius for the flat-earth metres below

/** The kart tracks on the menu, in menu order (the kart group sits at the end of the strip). */
export const KARTS = [
  { id: 'sotteville', name: 'Circuit de l\'Europe', place: 'Sotteville-sous-le-Val, France', geojson: 'tracks/sotteville.geojson' },
  { id: 'lonato', name: 'South Garda Karting', place: 'Lonato del Garda, Italy', geojson: 'tracks/lonato.geojson' },
  { id: 'lemans', name: 'Circuit Alain Prost', place: 'Le Mans, France', geojson: 'tracks/lemans.geojson' },
  { id: 'mariembourg', name: 'Karting des Fagnes', place: 'Mariembourg, Belgium', geojson: 'tracks/mariembourg.geojson', reverse: true },
  { id: 'hamptondowns', name: 'Hampton Downs Go Karts', place: 'Te Kauwhata, Waikato, New Zealand', geojson: 'tracks/hamptondowns.geojson', reverse: true },
  { id: 'trackhouse', name: 'Trackhouse Motorplex', place: 'Mooresville, North Carolina, USA', geojson: 'tracks/trackhouse.geojson' },
  { id: 'orlando', name: 'Orlando Kart Center', place: 'Orlando, Florida, USA', geojson: 'tracks/orlando.geojson', reverse: true },
  { id: 'newcastle', name: 'New Castle Motorsports Park', place: 'New Castle, Indiana, USA', geojson: 'tracks/newcastle.geojson', reverse: true },
];

/** The lap from a geojson outline in drive/tracks/, in metres (x east, z south) about the way's
 *  middle, reversed if the entry says the circuit runs the other way. */
export function lineAt(geojson, reverse = false) {
  const geo = JSON.parse(readFileSync(new URL(`../${geojson}`, import.meta.url)));
  const lap = geo.features.find((f) => f.properties.kind === 'lap');
  if (!lap) throw new Error(`no lap in ${geojson}`);
  const coords = lap.geometry.coordinates;
  const open = coords[0][0] === coords.at(-1)[0] && coords[0][1] === coords.at(-1)[1] ? coords.slice(0, -1) : coords;
  if (reverse) open.reverse();
  const lat0 = open.reduce((sum, c) => sum + c[1], 0) / open.length;
  const lon0 = open.reduce((sum, c) => sum + c[0], 0) / open.length;
  const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), kz = (Math.PI / 180) * R;
  return open.map(([lon, lat]) => [(lon - lon0) * kx, -(lat - lat0) * kz]);
}

// A real outline can pinch where the mapped way cuts a corner (the start/finish and pit end are
// the usual spots), and easing the line opens tight bends, which can pull two stretches even closer:
// closer together than the road plus its walls would draw over each other. So the outline is eased
// first (exactly as trace() eases it, kart settings), then such pairs are nudged apart a little at a
// time — the layout is unchanged. `minGap` is how far apart the centreline stretches end up, a little
// more than the 12.5 m trace() demands of a kart track (half-width 4 + verge 2.5 + half 4 + 2); pairs
// closer than 28 m along the lap are one bend, left alone (trace() ignores under 30 m).
function depinch(raw, minGap) {
  const pts = ease(cutTail(raw.map(([x, z]) => ({ x, z }))), 6, 1).map((p) => ({ x: p.x, z: p.z })); // kart: TIGHT 6, SMOOTH 1 in draw.js
  const n = pts.length;
  const s = [0]; // arclength of the loop, in m
  for (let i = 0; i < n; i++) s.push(s[i] + Math.hypot(pts[(i + 1) % n].x - pts[i].x, pts[(i + 1) % n].z - pts[i].z));
  const total = s[n];
  const along = (i, j) => {
    const d = Math.abs(s[i] - s[j]);
    return Math.min(d, total - d);
  };
  for (let pass = 0; pass < 20; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (along(i, j) < 28) continue;
        const a = pts[i], b = pts[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d >= minGap) continue;
        const push = Math.min(1.5, (minGap - d) / 2);
        const nx = (b.x - a.x) / (d || 1), nz = (b.z - a.z) / (d || 1);
        a.x -= nx * push; a.z -= nz * push;
        b.x += nx * push; b.z += nz * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return pts.map((p) => [p.x, p.z]);
}

/** The track's data, as trace() builds a kart track, named and credited for the menu. Where the
 *  outline pinches, more room is tried until trace() is happy — and, if it takes more than the
 *  least, until a pit lane fits on the start straight too (box 2b). */
export function kartTrack({ id, name, geojson, reverse }) {
  const raw = lineAt(geojson, reverse);
  let line = null; // the outline that builds, with a pit lane where any gap leaves room for one
  for (const minGap of [14, 16, 18, 20, 22, 24, 26, 28, 32]) {
    const candidate = depinch(raw, minGap);
    const probe = trace(candidate, { kart: true, scenery: false });
    if (probe.error) {
      if (probe.error.includes('run into each other')) continue; // still pinched: try more room
      line = candidate; // some other complaint: stop here, the full trace below reports it
      break;
    }
    if (probe.data.pitlane) { line = candidate; break; }
    line ??= candidate;
  }
  line ??= depinch(raw, 14);
  const made = trace(line, { kart: true });
  if (made.error) throw new Error(`${id}: ${made.error}`);
  return { data: { ...made.data, id, name, credit: '© OpenStreetMap contributors' }, length: made.length };
}

/** Circuit de l'Europe, Sotteville-sous-le-Val — kept for drive/test.mjs and build-sotteville.mjs. */
export function sotteville() {
  return kartTrack(KARTS[0]);
}

/** How far round the outline is, and which way it runs as drawn. */
function outline(geojson, reverse) {
  const raw = lineAt(geojson, reverse);
  const around = raw.reduce((sum, p, i) => sum + hypot(raw[(i + 1) % raw.length][0] - p[0], raw[(i + 1) % raw.length][1] - p[1]), 0);
  let area = 0;
  for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; area += a[0] * b[1] - b[0] * a[1]; }
  return { around, clockwise: area > 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const entry of KARTS) {
    const { data, length } = kartTrack(entry);
    writeFileSync(new URL(`../public/data/${entry.id}.json`, import.meta.url), `${JSON.stringify(data)}\n`);
    const { around, clockwise } = outline(entry.geojson, entry.reverse);
    console.log(`wrote ${entry.id}.json: the OSM way is ${Math.round(around)} m round, ${clockwise ? 'clockwise' : 'counterclockwise'} as driven; the track is ${Math.round(length)} m`);
  }
}
