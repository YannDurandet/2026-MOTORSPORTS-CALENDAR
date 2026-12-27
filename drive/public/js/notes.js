/**
 * The co-driver: pace notes read off the road itself, so every track has them, drawn ones too.
 * A note is a corner worth calling: how tight it is (1 the slowest to 6 nearly flat), which way,
 * and what else to know about it. No three.js: the tests run it.
 */
const mod = (a, n) => ((a % n) + n) % n;
const STEP = 2; // m between the samples read
const GRADES = [17, 28, 45, 70, 120, 210]; // m: the widest radius that still earns 1, 2 … 6
const JOIN = 8; // m of straight that does not part two halves of one corner
const INTO = 35; // m between two corners close enough to be called together
const CREST = -0.0022; // how fast the slope falls away before it is worth saying

export function paceNotes(track) {
  const count = Math.max(8, Math.round(track.length / STEP)), ds = track.length / count;
  const frames = Array.from({ length: count }, (_, i) => track.frame(i * ds));
  // the curvature over a few samples: one kinked sample is not a corner
  const bend = frames.map((_, i) => (frames[mod(i - 1, count)].kappa + frames[i].kappa * 2 + frames[mod(i + 1, count)].kappa) / 4);
  const way = bend.map((k) => (Math.abs(k) > 1 / GRADES.at(-1) ? Math.sign(k) : 0));
  const straight = way.indexOf(0);
  if (straight < 0) return []; // all one long turn: nothing to call

  // runs of turning one way, and those a short straight apart joined up
  const runs = [];
  for (let k = 1; k <= count; k++) {
    const i = straight + k, turn = way[mod(i, count)];
    if (!turn) continue;
    const last = runs.at(-1);
    if (last && last.way === turn && (i - last.end) * ds <= JOIN) last.end = i + 1;
    else runs.push({ way: turn, start: i, end: i + 1 });
  }

  const notes = [];
  for (const { way: turn, start, end } of runs) {
    const size = end - start;
    let angle = 0, sharpest = 0;
    const sizes = [];
    for (let j = start; j < end; j++) {
      const k = Math.abs(bend[mod(j, count)]);
      angle += k * ds;
      sharpest = Math.max(sharpest, k);
      sizes.push(k);
    }
    const radius = 1 / sharpest, run = size * ds;
    if (angle < 0.22 || (angle < 0.4 && radius > GRADES[3])) continue; // a kink: flat out
    let grade = GRADES.findIndex((r) => radius <= r) + 1;
    if (angle < 0.6 && grade < 6) grade++; // tight but over at once: faster than it sounds
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    const half = Math.floor(sizes.length / 2);
    const change = run > 36 ? mean(sizes.slice(half)) / mean(sizes.slice(0, half)) : 1;
    let crest = false;
    for (let j = start - Math.round(30 / ds); j < end; j++) if (frames[mod(j, count)].crest < CREST) { crest = true; break; }
    const from = mod(start * ds, track.length);
    notes.push({
      from, to: from + run, way: turn, grade, angle, radius,
      shape: radius < 34 && angle > 2.3 ? 'hairpin' : radius < 34 && angle > 1.3 && angle < 1.9 ? 'square' : null,
      long: run > 90 && angle > 1.2,
      tightens: change > 1.45,
      opens: change < 0.69,
      crest,
      tunnel: track.inTunnel(from) && !track.inTunnel(from - 25),
      bridge: track.onDeck(from) && !track.onDeck(from - 25),
    });
  }
  notes.sort((a, b) => a.from - b.from);
  notes.forEach((note, i) => {
    const next = notes[(i + 1) % notes.length];
    note.gap = notes.length > 1 ? mod(next.from - note.to, track.length) : track.length - (note.to - note.from);
    note.into = note.gap <= INTO && notes.length > 1;
  });
  return notes;
}

/** "Left 3 long", "Hairpin right": what the co-driver says of one corner. */
export function callOf(note) {
  const side = note.way > 0 ? 'left' : 'right';
  const name = note.shape === 'hairpin' ? `Hairpin ${side}` : note.shape === 'square' ? `Square ${side}` : `${side[0].toUpperCase()}${side.slice(1)} ${note.grade}`;
  return [name, note.long && 'long', note.tightens && 'tightens', note.opens && 'opens', note.crest && 'over crest', note.tunnel && 'into tunnel', note.bridge && 'over bridge']
    .filter(Boolean).join(' ');
}

/** Follows a car round: which note is coming, how far off, and when to say it. */
export function createCoDriver(notes, length) {
  const said = new Set();
  // the next corner not yet left behind
  const nextFrom = (s) => {
    let best = -1, ahead = Infinity;
    notes.forEach((note, i) => {
      const d = mod(note.to - s, length);
      if (d < ahead) { ahead = d; best = i; }
    });
    return best;
  };
  return {
    notes,
    reset() {
      said.clear();
    },
    /** Each frame: `{note, then, away, call}` for a car at `s`; `call` is something new to say. */
    step(s, speed) {
      const i = nextFrom(s);
      if (i < 0) return null;
      // well behind: said again next time round (not when a spin or a wall only throws you back)
      for (const j of said) if (mod(notes[j].from - s, length) > length / 2 && j !== i) said.delete(j);
      const note = notes[i], inside = mod(s - note.from, length) < note.to - note.from;
      const away = inside ? 0 : mod(note.from - s, length);
      const then = notes.length > 1 ? notes[(i + 1) % notes.length] : null;
      let call = null;
      // early enough to hear it and still brake
      if (!said.has(i) && away <= 45 + speed * 2.4) {
        const words = [callOf(note)];
        said.add(i);
        // corners that run into each other go in one breath, three at the most
        let j = i;
        for (let n = 0; n < 2 && notes[j].into && notes.length > 1; n++) {
          j = (j + 1) % notes.length;
          if (said.has(j)) break;
          said.add(j);
          words.push('into', callOf(notes[j]));
        }
        const gap = notes[j].gap;
        if (gap > 90) words.push(`, ${Math.round(gap / 10) * 10}`);
        call = words.join(' ').replace(' ,', ',');
      }
      return { note, then, away, call };
    },
  };
}

/** The picture of a corner: an arrow that bends as far as the corner is tight. SVG path, 48 × 48. */
export function arrowOf(note) {
  const bend = note.shape === 'hairpin' ? 170 : note.shape === 'square' ? 90 : [0, 140, 110, 85, 62, 42, 26][note.grade];
  const a = (bend * Math.PI) / 180, r = note.shape === 'square' ? 4 : 9;
  // drawn as a left-hander, then turned over for a right
  const x0 = 24 + Math.min(12, (r * (1 - Math.cos(a)) + 12 * Math.sin(a)) / 2), y0 = 27;
  const cx = x0 - r, ex = cx + r * Math.cos(a), ey = y0 - r * Math.sin(a);
  const dx = -Math.sin(a), dy = -Math.cos(a);
  const tx = ex + dx * 10, ty = ey + dy * 10;
  const barb = (turn) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return [tx - (dx * c - dy * s) * 7, ty - (dx * s + dy * c) * 7];
  };
  const [p, q] = [barb(0.62), barb(-0.62)];
  const X = (x) => (note.way > 0 ? x : 48 - x).toFixed(1), Y = (y) => y.toFixed(1);
  const sweep = note.way > 0 ? 0 : 1;
  return `M${X(x0)} 45L${X(x0)} ${y0}A${r} ${r} 0 0 ${sweep} ${X(ex)} ${Y(ey)}L${X(tx)} ${Y(ty)}M${X(p[0])} ${Y(p[1])}L${X(tx)} ${Y(ty)}L${X(q[0])} ${Y(q[1])}`;
}
