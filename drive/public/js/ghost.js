// Recording a lap and reading it back, for the ghost car. A lap is {time, samples}, a sample
// being [seconds into the lap, x, z, heading], twenty a second. No three.js (drive/test.mjs).
import { wrapAngle } from './track.js';

const EVERY = 0.05;

export function createRecorder() {
  let samples = [], next = 0;
  const add = (t, x, z, psi) => {
    samples.push([t, x, z, psi]);
    next = (Math.floor(t / EVERY + 1e-6) + 1) * EVERY;
  };
  return {
    /** Call every physics step; it keeps what it needs. */
    step(t, x, z, psi) {
      if (t >= next) add(t, x, z, psi);
    },
    /** Closes the lap at the line and starts the next, `over` seconds in. */
    finish(time, over, x, z, psi) {
      add(time, x, z, psi);
      const lap = { time, samples };
      samples = [];
      add(over, x, z, psi);
      return lap;
    },
    reset() {
      samples = [];
      next = 0;
    },
  };
}

/** Where the car was `t` seconds into the lap, or null before it starts and after it ends. */
export function poseAt({ time, samples }, t) {
  if (t < 0 || t > time || !samples.length) return null;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const u = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
  return { x: a[1] + (b[1] - a[1]) * u, z: a[2] + (b[2] - a[2]) * u, psi: a[3] + wrapAngle(b[3] - a[3]) * u };
}

/** A lap as a string for the browser to keep, and back again (null if it is not one). */
export const packLap = ({ time, samples }) => JSON.stringify({ time, samples: samples.map(([t, x, z, psi]) => [+t.toFixed(3), +x.toFixed(2), +z.toFixed(2), +psi.toFixed(3)]) });
export function unpackLap(text) {
  try {
    const lap = JSON.parse(text);
    return lap?.time > 0 && Array.isArray(lap.samples) && lap.samples.length > 1 && lap.samples.every((row) => Array.isArray(row) && row.length === 4 && row.every(Number.isFinite)) ? lap : null;
  } catch {
    return null;
  }
}
