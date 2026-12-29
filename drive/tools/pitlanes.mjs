// The pit lane on every menu track that has room for one, beyond the barrier on the start straight
// (box 2b; the oval and DORD Ring already have theirs, and the kart tracks get theirs from
// tools/build-kart.mjs). Run after the build-*.py tools, which write public/data/*.json:
//
//   node drive/tools/pitlanes.mjs
//
// A lane goes in only where the whole corridor — from the wall between lane and road out to the
// lane's outer wall — is clear: no other stretch of road, no building, no tree, no landmark in it,
// and the ground level with the road there. Where there is no room the track keeps the old
// side-of-the-road stop; the run lists those tracks. The lap itself never moves.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeStreetTrack } from '../public/js/track.js';
import { mod, hypot, clamp } from '../public/js/circuit.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const file = (path) => new URL(`../public/${path}`, import.meta.url);

/** Is the corridor from `inner` to `inner + width` out on `side`, at `s`, clear? */
function corridorClearAt(ctx, s, side, width) {
  const { track, data, cells, ground, landmarks, CELL } = ctx;
  if (track.onDeck(s) || Math.abs(track.frame(s).kappa) > 1 / 120) return false; // not on a bridge, not round a bend
  const inner = track.frame(s).w + track.run(s, side);
  const mid = track.point(s, side * (inner + width / 2)); // the middle of the lane
  for (const l of landmarks) {
    if ((l.kind === 'grandstand' || l.kind === 'pits') && l.side === side
      && mod(s - l.from, track.length) < mod(l.to - l.from, track.length)) return false; // a stand stands in it
    if (l.x !== undefined && hypot(mid.x - l.x, mid.z - l.z) < 55) return false; // a landmark building
  }
  for (let out = inner + 1; out <= inner + width + 1; out += 2) {
    const p = track.point(s, side * out);
    const at = track.locate(p.x, p.z, track.indexAt(s));
    if (Math.abs(at.off) < out - 0.5) return false; // another stretch of road is closer than this one
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const v of cells.get(`${Math.floor(p.x / CELL) + i},${Math.floor(p.z / CELL) + j}`) ?? []) {
        if (v.seg && segDist(p.x, p.z, v.seg) < 1.5) return false; // a building in the corridor
        if (v.tree && hypot(p.x - v.tree[0], p.z - v.tree[1]) < v.tree[2] + 1.5) return false; // a tree in it
      }
    }
    if (ground) {
      const y = track.point(s, side * out).y, g = ground(p.x, p.z);
      if (g > y + 1.2 || g < y - 8) return false; // the ground would poke through the lane, or it floats
    }
  }
  return true;
}
const segDist = (px, pz, [ax, az, bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return hypot(px - (ax + dx * t), pz - (az + dz * t));
};

/** The lane for a track's data, or null where there is no room: the longest clear stretch of the
 *  start straight (or, if that has none, of any straight) that fits the gaps and a queue of boxes. */
export function pitlaneFor(data, minSpan = 240, width = 10) {
  const track = makeStreetTrack(data);
  if (track.pitlane) return track.pitlane; // already has one (ring)
  const CELL = 40, cells = new Map();
  const put = (x, z, v) => { const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; cells.set(k, [...(cells.get(k) ?? []), v]); };
  for (const [, , ring] of data.buildings ?? []) {
    for (let k = 0; k < ring.length; k += 2) put(ring[k], ring[k + 1], { seg: [ring[k], ring[k + 1], ring[(k + 2) % ring.length], ring[(k + 3) % ring.length]] });
  }
  for (const [x, , z, r] of data.trees ?? []) put(x, z, { tree: [x, z, r] });
  const g = data.ground;
  const ground = g ? (x, z) => {
    const c = Math.min(g.cols - 1.001, Math.max(0, (x - g.x0) / g.step));
    const r = Math.min(g.rows - 1.001, Math.max(0, (z - g.z0) / g.step));
    const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, at = (a, b) => g.y[b * g.cols + a] / 10;
    return u + v <= 1 ? at(i, j) + (at(i + 1, j) - at(i, j)) * u + (at(i, j + 1) - at(i, j)) * v
      : at(i + 1, j + 1) + (at(i + 1, j) - at(i + 1, j + 1)) * (1 - u) + (at(i, j + 1) - at(i, j + 1)) * (1 - v);
  } : null;
  const ctx = { track, data, cells, ground, landmarks: data.landmarks ?? [], CELL };

  // every stretch of gentle-enough road, and the runs of it that are clear on a side (the array is
  // doubled so a run that wraps round the line is one run)
  const STEP = 4, n = Math.ceil(track.length / STEP);
  const clearOn = (side) => {
    const clear = Array.from({ length: n }, (_, k) => !track.onDeck(k * STEP) && Math.abs(track.frame(k * STEP).kappa) < 1 / 120 && corridorClearAt(ctx, k * STEP, side, width));
    const ext = [...clear, ...clear];
    const runs = [];
    let start = -1;
    for (let k = 0; k < 2 * n; k++) {
      if (ext[k]) { if (start < 0) start = k; }
      else if (start >= 0) { runs.push([start * STEP, k * STEP]); start = -1; }
    }
    if (start >= 0) runs.push([start * STEP, 2 * n * STEP]);
    return runs.filter(([a, b]) => b - a >= minSpan + 30 && b - a < track.length);
  };
  for (const side of [1, -1]) {
    const runs = clearOn(side);
    if (!runs.length) continue;
    // prefer a run that covers the start line, else the longest
    const through = runs.find(([a, b]) => a <= n * STEP && b >= n * STEP);
    const run = through ?? runs.reduce((best, r) => ((r[1] - r[0]) > (best[1] - best[0]) ? r : best));
    const span = Math.min(460, run[1] - run[0] - 30);
    // near the line where the run allows it, otherwise at the run's near end
    const from = clamp(n * STEP - 80, run[0] + 15, run[1] - 15 - span);
    const to = from + span;
    const r1 = (v) => Math.round(mod(v, track.length) * 10) / 10;
    return {
      from: r1(from), to: r1(to), side, width,
      entry: [r1(from + 12), r1(from + 12 + Math.min(80, span * 0.35))],
      exit: [r1(to - 10 - Math.min(60, span * 0.25)), r1(to - 10)],
    };
  }
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const done = [], kept = [];
  for (const id of onMenu()) {
    if (id === 'oval' || TRACKS[id].kart) continue; // the oval builds its own; kart tracks come from build-kart.mjs
    const url = file(TRACKS[id].data);
    const data = JSON.parse(readFileSync(url));
    if (data.pitlane) { done.push(id); continue; }
    const lane = pitlaneFor(data);
    if (lane) {
      data.pitlane = lane;
      writeFileSync(url, `${JSON.stringify(data)}\n`);
      done.push(id);
    } else kept.push(id);
  }
  console.log('pit lanes added to:', done.join(', ') || '(none)');
  console.log('no room, they keep the side-of-the-road stop:', kept.join(', ') || '(none)');
}
