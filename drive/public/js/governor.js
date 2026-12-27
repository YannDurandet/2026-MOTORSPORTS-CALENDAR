// Keeps the picture smooth on a slower machine: when frames come late for a while it draws fewer
// pixels, and when they have been on time for a good while it tries more again. No three.js.
const SLOW = 1 / 48, FAST = 1 / 57; // s a frame: late, and on time on a 60 Hz screen
const LOOK = 2; // s of frames to judge at a time

export function createGovernor({ least = 0.55, step = 0.12 } = {}) {
  let scale = 1, time = 0, frames = 0;
  let before = null; // s a frame before the last step down, to see whether it helped
  let hold = 0, wait = 60; // s left in which pixels are known not to be what is slow, and how long next time
  let calm = 0, patience = 20, tried = false; // s on time, how many it takes to try more, and whether it just did

  return {
    /** The share of the usual width and height to draw at. */
    get scale() { return scale; },
    /** Takes the seconds since the last frame; true when `scale` has changed. */
    frame(dt) {
      if (!(dt > 0) || dt > 0.25) return false; // the tab was away, or something was loading
      time += dt;
      frames++;
      if (time < LOOK) return false;
      const mean = time / frames, judged = time;
      time = frames = 0;
      if (before !== null) {
        const helped = mean < before * 0.92;
        before = null;
        if (!helped) { // a screen held to 30 frames a second, say: put it back and leave it
          scale = Math.min(1, scale + step);
          hold = wait;
          wait *= 2;
          return true;
        }
      }
      hold -= judged;
      if (mean > SLOW && hold <= 0 && scale > least) {
        before = mean;
        scale = Math.max(least, scale - step);
        if (tried) patience *= 2; // more was too much: wait longer before asking again
        tried = false;
        calm = 0;
        return true;
      }
      if (mean < FAST && scale < 1) {
        calm += judged;
        if (calm >= patience) {
          scale = Math.min(1, scale + step);
          calm = 0;
          tried = true;
          return true;
        }
      } else calm = 0;
      return false;
    },
    /** Forgets what is half measured, after a break: a menu, a new track. */
    rest() {
      time = frames = 0;
      before = null;
    },
  };
}
