// The last twenty seconds of your own driving, kept so that a mistake can be taken back: hold the
// button and the car goes back the way it came, let go and drive on from there. No three.js.
export const REWIND = {
  keep: 20,       // s of driving kept
  every: 1 / 60,  // s between the moments kept
  rate: 2,        // s gone back for each second the button is held
};

const copy = ({ ride, ...car }) => ({ ...car, ride: { ...ride, wheels: [...ride.wheels] } });

export function createRewind() {
  let frames = [], t = 0; // t: seconds driven, which go back with you
  return {
    clear() {
      frames = [];
      t = 0;
    },
    /** After every step you drive. `lap` is the seconds since the line, or null before it. */
    record(dt, car, timer, lap) {
      t += dt;
      if (frames.length && t - frames.at(-1).t < REWIND.every - 1e-6) return;
      const { at, progress, line, laps, last } = timer;
      frames.push({ t, car: copy(car), timer: { at, progress, line, laps, last }, lap });
      if (t - frames[0].t > REWIND.keep) frames.shift();
    },
    /** One step of `dt` with the button held: the car and the lap timer go back to where they were.
     *  `now` is the game's clock, which runs on. Returns the seconds of driving taken back by this
     *  step (none once at the oldest moment kept), or null if nothing has been kept yet. */
    back(dt, car, timer, now) {
      if (!frames.length) return null;
      const was = t;
      t = Math.max(frames[0].t, t - dt * REWIND.rate);
      while (frames.length > 1 && frames.at(-1).t > t + 1e-9) frames.pop();
      const frame = frames.at(-1), { ride, ...rest } = copy(frame.car);
      // the same objects, as others hold on to them; no sparks from a wall already hit
      Object.assign(car, rest, { struck: 0 });
      Object.assign(car.ride, ride);
      Object.assign(timer, frame.timer, { start: frame.lap === null ? null : now - frame.lap });
      return was - t;
    },
  };
}
