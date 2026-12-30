// The lap the medals are measured against: the pilot's better of two from a standing start just
// short of the line. tools/medals.mjs writes its time, and the medal ghost drives it, stretched to
// the time of the medal being chased. No three.js (drive/test.mjs).
import { createCar, stepCar, createLapTimer } from './physics.js';
import { racingLine } from './line.js';
import { pilot } from './pilot.js';
import { createRecorder } from './ghost.js';

const DT = 1 / 120;
const LAPS = 2;
const LONGEST = 900; // seconds of driving before giving up on it, more on a very long lap

/**
 * Drives the lap a few steps at a time, so a browser can do it between frames. `line` is the
 * racing line for this car in this weather, if it is already worked out.
 */
export function createPaceLap(track, cls, line = racingLine(track, { cls })) {
  const car = createCar(track, track.length - 14, 0, cls);
  const timer = createLapTimer(track.length, car.s), recorder = createRecorder();
  let t = 0, laps = 0, best = null;
  const longest = Math.max(LONGEST, (LAPS * track.length) / 5); // slow cars on a twisty lap need the time
  return {
    /** Up to `steps` more: the lap ({time, samples}) once both are driven, else null. */
    run(steps = Infinity) {
      for (let i = 0; i < steps && laps < LAPS && t < longest; i++, t += DT) {
        stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
        const lap = timer.update(car.s, t, DT);
        if (lap) {
          const driven = recorder.finish(lap, t - timer.start, car.x, car.z, car.psi);
          if (!best || lap < best.time) best = driven;
          laps++;
        } else if (timer.start !== null) recorder.step(t - timer.start, car.x, car.z, car.psi);
      }
      if (laps < LAPS && t < longest) return null;
      if (!best) throw new Error(`the pilot cannot get a ${cls} round`);
      return best;
    },
  };
}

/** `lap` driven slower or quicker by the same share everywhere, to finish in `time`. */
export function stretched({ time: was, samples }, time) {
  const k = time / was;
  return { time, samples: samples.map(([t, x, z, psi]) => [t * k, x, z, psi]) };
}
