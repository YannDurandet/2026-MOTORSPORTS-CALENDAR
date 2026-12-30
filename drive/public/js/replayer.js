// Watching it back: the playhead, which car and which camera, and the panel that works it.
// The tape and the trackside cameras are js/replay.js. It moves the live cars about to show them,
// and puts them back as they were when you leave.
import { clamp, wrapAngle, forwardOf } from './track.js';
import { createTape, cameraSpots, spotAt, shotFor, zoomFor } from './replay.js';

const CAMERAS = [['tv', 'TV'], ['chase', 'Chase'], ['onboard', 'Onboard'], ['heli', 'Helicopter']];
const RATES = [0.25, 0.5, 1, 2, 4];
const SOUND = 343; // m/s, for the note of a car going past a camera

export function createReplayer({ elements, format }) {
  const stands = new WeakMap(); // track -> its trackside cameras, found the first time
  let track = null, trees = [], tape = null, on = null;
  const written = {};
  const write = (key, text) => {
    if (written[key] !== text) elements[key].textContent = written[key] = text;
  };

  const labels = () => {
    write('play', on.playing ? 'Pause' : 'Play');
    write('rate', `${on.rate}×`);
    write('camera', `Camera: ${CAMERAS[on.camera][1]}`);
  };

  // moves the playhead, and starts the pictures again from where it lands
  function jump(t) {
    on.t = clamp(t, on.from, on.to);
    on.cut = on.jumped = true;
  }

  return {
    /** A new track: what was taped on the old one is no use. `wood` is where its trees are. */
    load(next, wood = []) {
      track = next;
      trees = wood;
      tape = createTape(next.length);
      on = null;
    },
    /** Call every physics step. Nothing is taped while you are watching. */
    record(t, cars, pedals) {
      if (!on) tape.step(t, cars, pedals);
    },
    clear() {
      tape?.clear();
    },
    /** A rewind takes its `seconds` off the end of the tape. */
    cut(seconds) {
      tape?.cut(seconds);
    },
    /** Seconds on the tape. */
    get length() {
      return tape ? tape.to - tape.from : 0;
    },
    get on() { return Boolean(on); },

    /**
     * Starts watching. `cars` are the live ones in the order they were taped, `names` and `colours`
     * theirs. `lap` starts it from your last whole lap, `to` ends it early, and `still` stops it on
     * the last moment instead of playing, with the smoke and marks left as they are.
     */
    start(cars, { names, colours, lap = false, to = Infinity, still = false } = {}) {
      const marks = tape.marks.filter((m) => m < Math.min(to, tape.to) - 8);
      const from = lap ? marks.at(-1) ?? tape.from : tape.from;
      const end = Math.max(from, Math.min(to, tape.to));
      on = {
        cars, names, colours,
        pedals: cars.map(() => ({ throttle: 0, brake: 0 })),
        laps: cars.map(() => 0),
        was: cars.map((car) => ({ ...car, ride: { ...car.ride, wheels: [...car.ride.wheels] } })),
        from, to: end, t: still ? end : from,
        playing: !still, rate: 1, camera: 0, follow: 0,
        cut: true, jumped: !still, stepped: 0, key: '', look: null, zoom: 40, swing: 0,
      };
      if (!stands.has(track)) stands.set(track, cameraSpots(track, { trees }));
      elements.follow.hidden = cars.length < 2;
      written.name = undefined;
      labels();
    },
    /** Puts every car back as it was. */
    stop() {
      if (!on) return;
      on.cars.forEach((car, k) => {
        const { ride, ...rest } = on.was[k];
        Object.assign(car, rest);
        Object.assign(car.ride, ride);
      });
      on = null;
    },

    toggle() {
      if (!on.playing && on.t >= on.to) jump(on.from); // at the end, play goes round again
      on.playing = !on.playing;
      labels();
    },
    seek(seconds) {
      jump(on.t + seconds);
    },
    pause() {
      on.playing = false;
      labels();
    },
    /** A small step either way for a photo: the smoke stays, and goes on with a step forward. */
    nudge(seconds) {
      const t = clamp(on.t + seconds, on.from, on.to);
      on.stepped += Math.max(0, t - on.t);
      on.t = t;
      on.playing = false;
      on.cut = true; // the camera follows at once, though no time has passed to pan in
      labels();
    },
    /** `part` of the way through, 0 to 1. */
    at(part) {
      jump(on.from + (on.to - on.from) * part);
    },
    restart() {
      jump(on.from);
      on.playing = true;
      labels();
    },
    /** One step up or down the speeds, or round them. */
    faster(way) {
      const i = RATES.indexOf(on.rate);
      on.rate = way ? RATES[clamp(i + way, 0, RATES.length - 1)] : RATES[(i + 1) % RATES.length];
      labels();
    },
    camera() {
      on.camera = (on.camera + 1) % CAMERAS.length;
      on.cut = true;
      labels();
    },
    follow() {
      on.follow = (on.follow + 1) % on.cars.length;
      on.cut = on.jumped = true;
    },

    /**
     * Moves the playhead on by `dt` seconds of watching and puts the cars where they were.
     * Returns what to draw: the car followed, how long passed for it, and the shot. A shot is
     * 'chase' or 'onboard' (the game's own cameras, on that car) or a place to stand and look from.
     */
    step(dt, aspect) {
      let ran = on.playing ? Math.min(dt * on.rate, on.to - on.t) : 0;
      on.t += ran;
      ran += on.stepped;
      on.stepped = 0;
      if (on.playing && on.t >= on.to - 1e-6) {
        on.playing = false;
        labels();
      }
      on.cars.forEach((car, k) => {
        on.laps[k] = tape.put(on.t, k, car, on.pedals[k]);
        car.i = track.indexAt(car.s);
        car.y = track.height(track.frame(car.s), car.off);
      });
      const car = on.cars[on.follow];
      const frame = track.frame(car.s);
      const road = track.height(frame, clamp(car.off, -frame.w, frame.w));
      const speed = Math.hypot(car.vx, car.vz);
      const at = [car.x, road + 0.7, car.z];

      let kind = CAMERAS[on.camera][0], spot = null;
      if (kind === 'tv') {
        const spots = stands.get(track), k = spotAt(spots, car.s), choice = shotFor(k);
        if (choice === 'trackside') spot = spots[k];
        kind = choice;
        if (`${choice} ${k}` !== on.key) on.cut = true;
        on.key = `${choice} ${k}`;
      } else {
        if (kind !== on.key) on.cut = true;
        on.key = kind;
      }
      const shot = { kind, cut: on.cut };
      if (kind === 'trackside') {
        const away = Math.hypot(spot.x - at[0], spot.y - at[1], spot.z - at[2]);
        const zoom = zoomFor(away, aspect);
        // the camera operator: a touch behind the car, and slower still with the lens
        const pan = on.cut ? 1 : 1 - Math.exp(-ran * 14), pull = on.cut ? 1 : 1 - Math.exp(-ran * 3);
        on.look = on.cut || !on.look ? [...at] : on.look.map((v, i) => v + (at[i] - v) * pan);
        on.zoom += (zoom - on.zoom) * pull;
        Object.assign(shot, { from: [spot.x, spot.y, spot.z], to: on.look, fov: on.zoom });
      } else if (kind === 'heli') {
        on.swing = on.cut ? car.psi : on.swing + wrapAngle(car.psi - on.swing) * (1 - Math.exp(-ran * 1.6));
        const [fx, fz] = forwardOf(on.swing);
        Object.assign(shot, { from: [car.x - fx * 24, road + 22, car.z - fz * 24], to: [car.x + fx * 6, road, car.z + fz * 6], fov: 42 });
      }
      // what is heard: a camera by the road hears the car come and go past
      let level = 1, pitch = 1;
      if (shot.from) {
        const dx = shot.from[0] - car.x, dy = shot.from[1] - road, dz = shot.from[2] - car.z;
        const away = Math.hypot(dx, dy, dz) || 1;
        level = clamp(34 / (18 + away), 0.22, 1);
        pitch = kind === 'trackside' ? clamp(SOUND / (SOUND - (car.vx * dx + car.vz * dz) / away), 0.82, 1.22) : 1;
      }

      const jumped = on.jumped;
      on.cut = on.jumped = false;

      // the panel: the lap and its clock, whose car and how fast, and how far through
      const mark = tape.marks.filter((m) => m <= on.t + 1e-3).at(-1);
      const lap = Math.max(1, on.laps[on.follow]);
      write('lap', on.follow === 0 && mark !== undefined ? `Lap ${lap} · ${format(on.t - mark)}` : `Lap ${lap}`);
      if (written.name !== on.names[on.follow]) elements.chip.style.background = on.colours[on.follow];
      write('name', on.names[on.follow]);
      // the order at this moment, by laps done and then the way round
      const ahead = on.cars.reduce((n, other, k) => n + (on.laps[k] * track.length + other.s > on.laps[on.follow] * track.length + car.s ? 1 : 0), 0);
      write('place', on.cars.length > 1 ? `P${ahead + 1}` : '');
      write('speed', String(Math.round(speed * 3.6)));
      elements.seek.value = String(Math.round(((on.t - on.from) / Math.max(1e-6, on.to - on.from)) * 1000));

      return { car: on.follow, ran, jumped, playing: on.playing, shot, pedals: on.pedals, level, pitch };
    },
  };
}
