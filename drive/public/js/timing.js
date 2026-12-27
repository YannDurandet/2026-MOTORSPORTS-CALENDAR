// Timing a lap the way the broadcast does: three sectors of five parts each, coloured purple (the
// quickest you have ever been there), green (quicker than your best lap) or yellow, and a running
// gap to the lap the ghost drives. No three.js (drive/test.mjs).

export const SECTORS = 3;
export const PARTS = 5; // in each sector
export const SPLITS = SECTORS * PARTS;

/**
 * A recorded lap ({time, samples: [t, x, z, psi]}) as distance into the lap against time, so it
 * can be asked when it was anywhere on the track.
 */
export function profileOf(lap, track) {
  const d = [0], t = [0];
  let hint = 0, far = 0;
  for (const [time, x, z] of lap.samples) {
    const at = track.locate(x, z, hint);
    hint = at.i;
    // the first samples can sit a touch behind the line, and the last one just past it
    let s = at.s;
    if (s > track.length / 2 && far < track.length / 4) s -= track.length;
    if (s < track.length / 4 && far > (track.length * 3) / 4) s += track.length;
    if (s <= far || time >= lap.time) continue;
    far = Math.min(s, track.length);
    d.push(far);
    t.push(time);
  }
  d.push(track.length);
  t.push(lap.time);
  return { d, t };
}

/** When the lap of `profile` was `distance` metres in. */
export function timeAt({ d, t }, distance) {
  if (distance <= d[0]) return t[0];
  if (distance >= d.at(-1)) return t.at(-1);
  let lo = 0, hi = d.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (d[mid] <= distance) lo = mid;
    else hi = mid;
  }
  return t[lo] + ((t[hi] - t[lo]) * (distance - d[lo])) / (d[hi] - d[lo]);
}

/** The seconds a recorded lap spent in each part. */
export const partsOf = (profile, length) => Array.from({ length: SPLITS }, (_, i) => timeAt(profile, ((i + 1) * length) / SPLITS) - timeAt(profile, (i * length) / SPLITS));

/** The seconds of sector `k`, or null if any of its parts is missing. */
export function sectorOf(parts, k) {
  const five = parts.slice(k * PARTS, (k + 1) * PARTS);
  return five.length === PARTS && five.every((v) => v != null) ? five.reduce((a, b) => a + b, 0) : null;
}

/** Follows the lap being driven: feed it the distance into the lap and the lap time as they go. */
export function createSplitClock(length) {
  let next = 0, from = 0, lastD = 0, lastT = 0;
  return {
    reset() {
      next = 0;
      from = 0;
      lastD = 0;
      lastT = 0;
    },
    /** The parts just finished, as [index, seconds]. */
    step(distance, time) {
      const done = [];
      // the last part ends at the line, which the lap timer watches: see finish()
      while (next < SPLITS - 1 && distance >= ((next + 1) * length) / SPLITS) {
        const edge = ((next + 1) * length) / SPLITS;
        const at = distance > lastD ? lastT + ((edge - lastD) / (distance - lastD)) * (time - lastT) : time;
        done.push([next, at - from]);
        from = at;
        next++;
      }
      lastD = distance;
      lastT = time;
      return done;
    },
    /** The lap was completed in `time`: the last part, if all the others were seen. */
    finish(time) {
      return next === SPLITS - 1 ? [[next, time - from]] : [];
    },
  };
}

/** How a time compares with `ever`, the quickest there, and `best`, the best lap's. */
export function colourOf(seconds, ever, best) {
  if (ever == null) return 'done'; // nothing to compare with yet
  if (seconds < ever - 0.0005) return 'purple';
  if (best != null && seconds < best - 0.0005) return 'green';
  return 'yellow';
}
