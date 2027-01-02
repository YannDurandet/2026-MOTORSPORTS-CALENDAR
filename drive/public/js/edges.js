// Lines drawn beside the road (its edge, a kerb, a barrier) through bends tighter than they are far
// out. Such a line folds over itself on the inside: it runs on past the corner, turns back and
// crosses itself. Here it stops at the crossing instead, and things are spaced along the line itself
// rather than along the middle of the road. No three.js (drive/test.mjs).
import { rightOf, forwardOf } from './track.js';

const STEP = 1; // m between the places looked at
const REACH = 150; // m of lap either side of a fold to look for where it crosses itself
const WIDEST = 40; // m: a bend gentler than this folds nothing we draw

/** Where segment ab meets cd, or null. */
function meet(a, b, c, d) {
  const rx = b.x - a.x, rz = b.z - a.z, sx = d.x - c.x, sz = d.z - c.z;
  const det = rx * sz - rz * sx;
  if (Math.abs(det) < 1e-12) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / det, u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u, x: a.x + rx * t, z: a.z + rz * t } : null;
}

export function edgesOf(track) {
  const { length } = track;
  const count = Math.round(length / STEP), ds = length / count;
  const wrap = (s) => ((s % length) + length) % length;
  const raw = (s, off) => {
    const f = track.frame(s), o = off(s), [rx, rz] = rightOf(f.psi);
    return { s, x: f.x + rx * o, z: f.z + rz * o, y: track.height(f, o) };
  };

  // the stretches with a bend tight enough to fold something, as [from, to] in steps
  const zones = [];
  for (let i = 0; i < count; i++) {
    if (Math.abs(track.frame(i * ds).kappa) < 1 / WIDEST) continue;
    const last = zones.at(-1);
    if (last && i - last[1] <= 20) last[1] = i;
    else zones.push([i, i]);
  }

  /** The folds in the line `off(s)` metres out: {from, long, x, z, y0, y1}, all that lap at one place. */
  function foldsOf(off) {
    const folds = [];
    for (const [first, last] of zones) {
      // in a bend, does the line ever go backwards?
      const back = (p, q) => {
        const [fx, fz] = forwardOf(track.frame((p.s + q.s) / 2).psi);
        return (q.x - p.x) * fx + (q.z - p.z) * fz < 0;
      };
      let any = false, before = raw((first - 10) * ds, off);
      for (let i = first - 9; i <= last + 10 && !any; i++) {
        const next = raw(i * ds, off);
        any = back(before, next);
        before = next;
      }
      if (!any) continue;
      const pad = Math.min(Math.round(REACH / ds), Math.floor((count - (last - first)) / 2) - 1);
      const line = []; // what is left of the line; a fold taken out leaves the crossing, twice
      for (let i = first - pad; i <= last + pad; i++) line.push(raw(i * ds, off));
      const end = (last + 10) * ds;
      let folded = 0;
      for (let i = 1; i < line.length && line[i - 1].s < end; i++) {
        if (line[i - 1].s < (first - 10) * ds || line[i].cut || !back(line[i - 1], line[i])) continue;
        let j = i; // it goes backwards from i - 1 to j
        while (j + 1 < line.length && back(line[j], line[j + 1])) j++;
        // the shortest loop round that
        let best = null;
        for (let a = i - 2; a >= 0; a--) { // of the parts that go forwards, or it meets itself where it was just cut
          if (best && j - a >= best.size) break;
          for (let b = j; b + 1 < line.length && !(best && b - a >= best.size); b++) {
            const hit = meet(line[a], line[a + 1], line[b], line[b + 1]);
            if (hit) best = { ...hit, a, b, size: b - a };
          }
        }
        const between = (p, q, k, at) => ({ ...at, s: p.s + (q.s - p.s) * k, y: p.y + (q.y - p.y) * k });
        let { a, b } = best ?? {}, into, out;
        if (best) {
          into = between(line[a], line[a + 1], best.t, { x: best.x, z: best.z });
          out = between(line[b], line[b + 1], best.u, { x: best.x, z: best.z });
        } else { // it turns back without crossing itself: pinched together, as far as it overlaps
          const mid = { x: (line[i - 1].x + line[j].x) / 2, z: (line[i - 1].z + line[j].z) / 2 };
          a = Math.max(0, i - 2);
          while (a > 0 && back(line[a], { ...mid, s: line[a].s })) a--;
          b = j;
          while (b < line.length - 2 && back({ ...mid, s: line[b + 1].s }, line[b + 1])) b++;
          into = { ...line[a + 1], ...mid };
          out = { ...line[b], ...mid };
        }
        line.splice(a + 1, b - a, into, { ...out, cut: true });
        if (++folded > 60) break; // never seen: better a fold left in than a page that hangs
        i = Math.max(0, a - 1);
      }
      line.forEach((q, i) => {
        if (q.cut) folds.push({ from: wrap(line[i - 1].s), long: q.s - line[i - 1].s, x: q.x, z: q.z, y0: line[i - 1].y, y1: q.y });
      });
    }
    return folds;
  }

  const known = new WeakMap(); // a line's folds, by its function
  /** The line `off(s)` metres right of the centreline, at `s`, as [x, y, z]. */
  function at(s, off) {
    let folds = known.get(off);
    if (!folds) known.set(off, folds = foldsOf(off));
    for (const f of folds) {
      const into = wrap(s - f.from);
      if (into < f.long) return [f.x, f.y0 + ((f.y1 - f.y0) * into) / f.long, f.z];
    }
    const p = raw(s, off);
    return [p.x, p.y, p.z];
  }

  /** `metres(s)`: how far along the line itself `s` is, from where the lap starts. */
  function ruler(off) {
    const along = new Float64Array(count + 1);
    let a = at(0, off);
    for (let i = 1; i <= count; i++) {
      const b = at(i * ds, off);
      along[i] = along[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]);
      a = b;
    }
    return (s) => {
      const laps = Math.floor(s / length), u = (s - laps * length) / ds, i = Math.min(count - 1, Math.floor(u));
      return laps * along[count] + along[i] + (along[i + 1] - along[i]) * (u - i);
    };
  }

  /** The places from `from` to `to` that are `gap` metres apart along the line `metres` measures. */
  function spaced(metres, from, to, gap) {
    const out = [from];
    let next = metres(from) + gap;
    for (let s = from; s < to;) {
      const t = Math.min(to, s + ds), m0 = metres(s), m1 = metres(t);
      for (; next <= m1 && m1 > m0; next += gap) out.push(s + ((next - m0) / (m1 - m0)) * (t - s));
      s = t;
    }
    return out;
  }

  return { at, ruler, spaced };
}
