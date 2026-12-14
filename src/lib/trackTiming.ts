// Sectors, timing line, speed trap and starting grid drawn over a venue plan.
// OSM maps none of these, so they are our own data: data/trackTiming.json,
// read off the FIA's F1 circuit maps (positions in the venue plan's metres).
// Here they are snapped onto the OSM lap, the lap is put in driving order,
// and the grid is laid out behind the start line.
import timing from '../../data/trackTiming.json';
import type { Pt, Venue } from './venueMap';

type Raw = { circuit: string | null; event: string; control: Pt; sectors: [Pt, Pt] | null; sectorKm?: [number, number, number]; speedTrap?: Pt };
const TRACKS = timing.tracks as unknown as Record<string, Raw>;
export const TIMING_SOURCE = timing.source;

export type Timing = {
  circuit: number;
  /** The three sectors as polylines, in driving order. */
  sectors: [Pt[], Pt[], Pt[]];
  /** Lines across the track: timing line, end of S1, end of S2. */
  lines: { a: Pt; b: Pt; at: Pt; label: string }[];
  speedTrap: { a: Pt; b: Pt; at: Pt } | null;
  /** One box per grid slot (corner points), pole first. */
  grid: Pt[][];
};

const GRID_SLOTS = 22;
const SLOT_GAP = 8; // metres between staggered slots (16 m per row)
const HALF_WIDTH = 14; // half the width drawn for a line across the track

/** Joins a lap's OSM ways into one ring, from the longest; stray pieces are left out. */
function chain(lines: Pt[][]): Pt[] {
  const left = lines.map((l) => [...l]).sort((a, b) => b.length - a.length);
  const ring = left.shift() ?? [];
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  while (left.length && d(ring[0], ring[ring.length - 1]) > 0.5) {
    const end = ring[ring.length - 1];
    let best = 0, flip = false, dist = Infinity;
    left.forEach((l, i) => {
      const a = d(end, l[0]), b = d(end, l[l.length - 1]);
      if (a < dist) { dist = a; best = i; flip = false; }
      if (b < dist) { dist = b; best = i; flip = true; }
    });
    if (dist > 30) break;
    const next = left.splice(best, 1)[0];
    if (flip) next.reverse();
    ring.push(...(d(end, next[0]) < 0.5 ? next.slice(1) : next));
  }
  if (ring.length > 2 && d(ring[0], ring[ring.length - 1]) > 0.5) ring.push(ring[0]);
  return ring;
}

/** Positive when the ring runs clockwise on screen (y points south). */
const signedArea = (r: Pt[]) => r.reduce((s, p, i) => (i ? s + r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : s), 0);

type Snap = { i: number; t: number; at: Pt; dir: Pt; s: number };
function cumulative(r: Pt[]): number[] {
  const c = [0];
  for (let i = 1; i < r.length; i++) c.push(c[i - 1] + Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]));
  return c;
}
function snap(r: Pt[], cum: number[], p: Pt): Snap & { d: number } {
  let best: Snap & { d: number } = { i: 1, t: 0, at: r[0], dir: [1, 0], s: 0, d: Infinity };
  for (let i = 1; i < r.length; i++) {
    const [ax, ay] = r[i - 1], [bx, by] = r[i];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2));
    const q: Pt = [ax + t * dx, ay + t * dy];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.d) {
      const len = Math.sqrt(len2);
      best = { i, t, at: q, dir: [dx / len, dy / len], s: cum[i - 1] + t * len, d };
    }
  }
  return best;
}
/** The point `s` metres along the ring (wrapping), with its direction. */
function along(r: Pt[], cum: number[], s: number): { at: Pt; dir: Pt } {
  const L = cum[cum.length - 1];
  s = ((s % L) + L) % L;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const [ax, ay] = r[i - 1], [bx, by] = r[i];
  const len = cum[i] - cum[i - 1] || 1, t = (s - cum[i - 1]) / len;
  return { at: [ax + t * (bx - ax), ay + t * (by - ay)], dir: [(bx - ax) / len, (by - ay) / len] };
}
/** The ring between two distances, in driving order. */
function slice(r: Pt[], cum: number[], s0: number, s1: number): Pt[] {
  const L = cum[cum.length - 1];
  if (s1 <= s0) s1 += L;
  const out: Pt[] = [along(r, cum, s0).at];
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < r.length; i++) {
      const s = cum[i] + k * L;
      if (s > s0 && s < s1) out.push(r[i]);
    }
  }
  out.push(along(r, cum, s1).at);
  return out;
}
const r1 = (v: number) => Math.round(v * 10) / 10;
const rp = (p: Pt): Pt => [r1(p[0]), r1(p[1])];
const across = (at: Pt, dir: Pt, half = HALF_WIDTH) => ({
  a: rp([at[0] - dir[1] * half, at[1] + dir[0] * half]),
  b: rp([at[0] + dir[1] * half, at[1] - dir[0] * half]),
  at: rp(at),
});

/**
 * The timing overlay for a venue, or null when we have none for it.
 * `direction` is the track's (clockwise / counterclockwise) and `pole` the
 * FIA pole side (Left / Right of the driving direction).
 */
export function timingFor(v: Venue, direction?: string, pole?: string): Timing | null {
  const raw = TRACKS[v.slug];
  if (!raw) return null;
  const ci = v.circuits.findIndex((c) => c.name === raw.circuit);
  if (ci < 0) return null;
  const c = v.circuits[ci];
  let r = chain(c.lap);
  const cw = signedArea(r) > 0;
  if (direction === 'clockwise' ? !cw : direction === 'counterclockwise' ? cw : false) r = r.reverse();
  const cum = cumulative(r);
  const ctl = snap(r, cum, raw.control);
  const L = cum[cum.length - 1];
  const fwd = (a: number, b: number) => (((b - a) % L) + L) % L;
  let s1: { s: number; at: Pt; dir: Pt }, s2: { s: number; at: Pt; dir: Pt };
  if (raw.sectorKm) {
    // The FIA's sector lengths, scaled to the OSM lap. A lap more than 8% off
    // their total is not the F1 lap (OSM joined in a pit lane or link road).
    const total = raw.sectorKm[0] + raw.sectorKm[1] + raw.sectorKm[2];
    if (Math.abs(L / 1000 - total) / total > 0.08) return null;
    const k = L / (total * 1000);
    const at = (m: number) => ({ s: ctl.s + m * k, ...along(r, cum, ctl.s + m * k) });
    s1 = at(raw.sectorKm[0] * 1000);
    s2 = at((raw.sectorKm[0] + raw.sectorKm[1]) * 1000);
  } else if (raw.sectors) {
    [s1, s2] = raw.sectors.map((p) => snap(r, cum, p));
  } else return null;
  // Wrong order means the lap direction is wrong: draw nothing rather than mislabel.
  if (!(fwd(ctl.s, s1.s) < fwd(ctl.s, s2.s))) return null;

  // Grid: from the OSM start line when it is near the timing line, else the timing line.
  const osmStart = [...c.start, ...v.start].map((p) => snap(r, cum, p)).filter((p) => p.d < 30 && Math.min(fwd(p.s, ctl.s), fwd(ctl.s, p.s)) < 400)[0];
  const startS = osmStart?.s ?? ctl.s;
  const side = pole === 'Left' ? -1 : 1; // right of the driving direction is (-dy, dx) on screen
  const grid: Pt[][] = [];
  // No pole side from the FIA, no grid: the stagger would be a guess.
  for (let k = 0; pole && k < GRID_SLOTS; k++) {
    const { at, dir } = along(r, cum, startS - 3 - k * SLOT_GAP);
    const off = (k % 2 === 0 ? side : -side) * 3.2;
    const cx = at[0] - dir[1] * off, cy = at[1] + dir[0] * off;
    const hl = 2.6, hw = 1;
    const fx = dir[0] * hl, fy = dir[1] * hl, sx = -dir[1] * hw, sy = dir[0] * hw;
    grid.push([rp([cx + fx + sx, cy + fy + sy]), rp([cx + fx - sx, cy + fy - sy]), rp([cx - fx - sx, cy - fy - sy]), rp([cx - fx + sx, cy - fy + sy])]);
  }

  const trap = raw.speedTrap ? snap(r, cum, raw.speedTrap) : null;
  return {
    circuit: ci,
    sectors: [slice(r, cum, ctl.s, s1.s % L).map(rp), slice(r, cum, s1.s % L, s2.s % L).map(rp), slice(r, cum, s2.s % L, ctl.s).map(rp)],
    lines: [
      { ...across(ctl.at, ctl.dir), label: 'Finish' },
      { ...across(s1.at, s1.dir), label: 'S1' },
      { ...across(s2.at, s2.dir), label: 'S2' },
    ],
    speedTrap: trap && trap.d < 80 ? across(trap.at, trap.dir) : null,
    grid,
  };
}
