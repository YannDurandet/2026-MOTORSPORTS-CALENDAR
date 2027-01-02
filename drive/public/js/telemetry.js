// Lap telemetry for the private playable copy: what was pressed and where the car went, kept in
// that page's own store so laps can be studied. Anywhere else there is no store, and nothing is
// recorded. No three.js (drive/test.mjs).
//
// A lap is the car's whole state as it started, every change of the keys by physics step, and
// where the car was ten times a second. Putting the keys through physics.js again gives the lap
// back exactly, with all that the samples leave out. A lap in a race is the same, but contact with
// another car moves yours in a way the keys don't: from a 'bump' on, go by the samples.
import { placeCar, stepCar } from './physics.js';

export const BUILD = '2027-01-02.3'; // raise when physics.js or a track changes: replays need that code
const EVERY = 12;              // physics steps between samples: ten a second
const SHORTEST = 120 * 3;      // less than three seconds is not worth keeping
const AUTOSAVE = 120 * 20;     // keep an unfinished lap this often, in case the tab is closed
const LONGEST = 120 * 1200;    // and give up on it after twenty minutes: drawn tracks can be long

const round = (value, places) => +value.toFixed(places);

/**
 * `save(id, lap)` stores a lap, whole, over what it stored under that id before.
 * Samples are flat rows of [step, x, z, psi, m/s, s, off, slide], keys of [step, throttle,
 * brake, steer] and events of [step, kind, s, off, m/s into the wall].
 */
export function createTelemetry(save, session = Math.random().toString(36).slice(2, 8)) {
  let lap = null, count = 0;

  const sample = (car) => lap.samples.push(lap.step, round(car.x, 2), round(car.z, 2), round(car.psi, 3),
    round(Math.hypot(car.vx, car.vz), 2), round(car.s, 1), round(car.off, 2), round(car.slide, 2));
  const event = (car, kind, value) => lap.events.push(lap.step, kind, round(car.s, 1), round(car.off, 2), round(value, 1));

  function write(done, time = null) {
    if (!lap || lap.step < SHORTEST) return;
    const { head, step, start, keys, hand, samples, events, frames, ms, worst, slow } = lap;
    save(lap.id, {
      ...head, done, time, steps: step, start, keys, ...(hand.length && { hand }), samples, events,
      frames: { count: frames, meanMs: frames ? round(ms / frames, 1) : 0, worstMs: round(worst, 1), over25ms: slow },
    });
  }

  return {
    get active() { return lap !== null; },
    /** Starts a lap from the car as it is now. `head` is kept with it (track, camera and so on). */
    begin(car, head = {}) {
      count++;
      lap = {
        id: `${session}-${String(count).padStart(3, '0')}`,
        head: { build: BUILD, session, lap: count, at: new Date().toISOString(), ...head },
        step: 0, start: structuredClone(car), keys: [], hand: [], samples: [], events: [],
        frames: 0, ms: 0, worst: 0, slow: 0, hitAt: -Infinity, bumpAt: -Infinity,
      };
      sample(car);
    },
    /** After every physics step, with the keys that step was driven with, and how hard it was hit by a car. */
    step(car, { throttle, brake, steer, handbrake = 0 }, bumped = 0) {
      if (!lap) return;
      lap.step++;
      const k = lap.keys;
      if (!k.length || k.at(-3) !== throttle || k.at(-2) !== brake || k.at(-1) !== steer) k.push(lap.step, throttle, brake, steer);
      if (handbrake !== (lap.hand.at(-1) ?? 0)) lap.hand.push(lap.step, handbrake); // kept apart: most cars have none
      if (car.hit > 2 && lap.step - lap.hitAt > 60) {
        event(car, 'hit', car.hit);
        lap.hitAt = lap.step;
      }
      if (bumped > 0 && lap.step - lap.bumpAt > 60) {
        event(car, 'bump', bumped);
        lap.bumpAt = lap.step;
      }
      if (lap.step % EVERY === 0) sample(car);
      if (lap.step % AUTOSAVE === 0) write(false);
      if (lap.step >= LONGEST) {
        write(false);
        lap = null;
      }
    },
    /** Something the driver did, such as putting the car back on the road. */
    note(kind, car) {
      if (lap) event(car, kind, 0);
    },
    /** How long a drawn frame took, so that a slow computer is not mistaken for a bad track. */
    frame(seconds) {
      if (!lap) return;
      lap.frames++;
      lap.ms += seconds * 1000;
      lap.worst = Math.max(lap.worst, seconds * 1000);
      if (seconds > 0.025) lap.slow++;
    },
    /** The lap was completed, in `time` seconds. */
    end(time) {
      write(true, round(time, 3));
      lap = null;
    },
    /** The lap was given up: keeps what there is. */
    stop() {
      write(false);
      lap = null;
    },
    /** Keeps what there is so far and carries on (the tab is being hidden). */
    flush() {
      write(false);
    },
  };
}

/** Drives a stored lap again, calling `seen(car, step, keys)` after every physics step. */
export function replay(lap, track, seen) {
  if (lap.build && lap.build !== BUILD) throw new Error(`lap driven on build ${lap.build}, this is ${BUILD}`);
  const was = track.wet;
  track.wet = Boolean(lap.wet);
  const car = structuredClone(lap.start);
  const controls = { throttle: 0, brake: 0, steer: 0 };
  const resets = new Set();
  for (let i = 0; i < lap.events.length; i += 5) if (lap.events[i + 1] === 'reset') resets.add(lap.events[i]);
  for (let step = 1, k = 0, h = 0; step <= lap.steps; step++) {
    if (resets.has(step - 1)) placeCar(car, track, car.s, 0);
    if (lap.keys[k] === step) {
      [controls.throttle, controls.brake, controls.steer] = lap.keys.slice(k + 1, k + 4);
      k += 4;
    }
    if (lap.hand?.[h] === step) {
      controls.handbrake = lap.hand[h + 1];
      h += 2;
    }
    stepCar(car, controls, track, 1 / 120);
    seen?.(car, step, controls);
  }
  track.wet = was;
  return car;
}
