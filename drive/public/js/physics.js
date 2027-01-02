// Easy driving: the car goes where it points until the tyres run out. Banking and dips add
// grip, crests take it away, kerbs bounce the car on its springs, and a big enough hit spins it.
// Units are metres and seconds. No three.js, so drive/test.mjs can run it.
import { clamp, wrapAngle, forwardOf, rightOf } from './track.js';
import { CARS, DEFAULT_CAR, specOf } from './cars.js';

const G = 9.81;

// The numbers that decide how each car feels are in cars.js. These are the original's.
export const CAR = CARS[DEFAULT_CAR];

// Rain: `track.wet` is set for it. The tyres hold, brake and put power down this much of what they
// do in the dry, and a painted kerb takes more from them still. A car with no downforce has nothing
// pressing it into the road, so it holds this much of the rain's grip still.
export const WET = { grip: 0.76, kerb: 0.16, noAero: 0.95 };
// Off the road of a circuit with a verge: less to hold on to, and `drag` m/s² more in the way.
export const SOFT = { grass: { grip: 0.4, drag: 1.5, loose: 4 }, gravel: { grip: 0.45, drag: 4.5 } };
export const gripOf = (track, P) => (track.wet ? WET.grip * (P && (P.downforce ?? 0) <= 0 ? WET.noAero : 1) : 1);

// Tyres in a long race (race.js sets `wearOn` on the cars when the race is ten laps or more):
// they wear with use and hold this much less grip when fully worn (`grip`), and scrub this much
// extra speed in a bend (`scrub`, per v²·curvature) — a banked oval holds a car on its own, so the
// wear has to cost something there too. `perM` is the wear per metre driven, `kick` how much the
// wear already there quickens it, `perV4` the extra per metre at speed⁴ (the aero load on the
// tyres: a fast oval lap wears them far more than a slow street one) and `corner` per metre of
// v³·curvature in a bend. The racing line's colours use the same `grip` (js/line.js).
export const TYRES = { grip: 0.12, scrub: 0.26, perM: 1e-7, perV4: 8.5e-14, kick: 10, corner: 2.5e-9 };
/** Grip a car with tyres worn `wear` (0 fresh, 1 gone) still has. */
export const tyreGrip = (wear) => 1 - TYRES.grip * (wear ?? 0);

// In the rain, asking the tyres for more than this share past what a bend can hold breaks the
// rear loose (rolling, below).
const WETBREAK = 0.25;

// Losing it. Nothing you do on a clear road will: it takes another car or a wall.
export const SPIN = {
  time: 2.6,     // s, the longest a car stays out of control
  kick: 1.4,     // rad/s of twist from a wall that breaks the rear loose
  contact: 1.8,  // and from another car
  wall: 17,      // m/s into a barrier, at an angle, that does the same
  most: 4.5,     // rad/s, as fast as it ever goes round
  damp: 0.7,     // share of the spin lost each second
  friction: 1.1, // and rad/s lost each second on top
  catch: 4,      // rad/s² the steering can take back
  slide: 11,     // m/s² a spinning car slows by
};
export const INERTIA = 2.6; // m², how hard a car is to turn, per kilogram

/** A car of kind `cls` (cars.js) on the road at `s`. */
export function createCar(track, s = 0, off = 0, cls = DEFAULT_CAR) {
  const car = { cls, x: 0, y: 0, z: 0, psi: 0, vx: 0, vz: 0, yawRate: 0, steer: 0, s: 0, off: 0, i: 0, kerb: false, slide: 0, hit: 0, struck: 0, spin: 0, draft: 0, air: 1, wear: 0, wearOn: false, ride: null };
  placeCar(car, track, s, off);
  return car;
}

/** Puts the car on the road at `s`, standing still and facing the right way. */
export function placeCar(car, track, s, off = 0) {
  const p = track.point(s, off);
  Object.assign(car, { x: p.x, z: p.z, psi: p.psi, vx: 0, vz: 0, yawRate: 0, steer: 0, hit: 0, slide: 0, kerb: false, spin: 0, draft: 0 });
  // wheels: how far the ground under each is above the road; the rest is the body on its springs
  car.ride = { wheels: [0, 0, 0, 0], heave: 0, pitch: 0, roll: 0, vHeave: 0, vPitch: 0, vRoll: 0 };
  // search near `s` only, so a track that crosses itself stays on the right deck
  const at = track.locate(car.x, car.z, track.indexAt(s));
  Object.assign(car, { i: at.i, s: at.s, off: at.off, y: track.height(at.frame, at.off) });
}

/**
 * A flying start: the car `back` metres before the line (by default a few seconds' run at the speed
 * a good lap carries over it), already doing that speed and on the line, so the first timed lap
 * counts. `line` is the racing line (line.js) for the car being driven. `track.runUp` is the
 * longest it may be, in metres, where a corner comes too soon before the line (New York).
 */
export function flyingStart(car, track, line, back) {
  const v = line.near(0).speed;
  const s = track.length - (back ?? clamp(v * 3.5, 80, track.runUp ?? 600));
  placeCar(car, track, s, line.near(s).off);
  car.vx = Math.sin(car.psi) * v;
  car.vz = Math.cos(car.psi) * v;
}

/** One step. `input` is {throttle: 0..1, brake: 0..1, steer: -1..1, left positive}. */
export function stepCar(car, input, track, dt) {
  // The wheel eases toward the key and comes back faster than it went.
  const want = clamp(input.steer, -1, 1);
  const P = specOf(car);
  const rate = want === 0 ? 7 : want * car.steer < 0 ? 9 : P.steerRate;
  car.steer += clamp(want - car.steer, -rate * dt, rate * dt);

  const { frame, off } = track.locate(car.x, car.z, car.i);
  const bank = track.bankAt(frame, off); // none out on a flat apron
  const [roadRx, roadRz] = rightOf(frame.psi);
  const [roadFx, roadFz] = forwardOf(frame.psi);
  const speed = Math.hypot(car.vx, car.vz);
  const along = car.vx * roadFx + car.vz * roadFz;

  // Banking presses the car into the road when it corners with it, dips do the same and
  // crests lift it: N = g cos θ + v²κ sin θ + v²y''.
  const load = Math.max(0.3 * G, G * Math.cos(bank) + along * along * (frame.kappa * Math.sin(bank) + frame.crest));
  const jolt = Math.abs(car.ride.vHeave) + 1.2 * Math.abs(car.ride.vRoll);
  const planted = 1 - Math.min(0.3, jolt * 0.9) - (car.kerb ? (track.wet ? WET.kerb : 0.05) : 0);
  const ground = SOFT[track.surface(car.s, car.off)]; // grass or gravel under the car
  // rally tyres lose less to it (cars.js `loose`)
  const soft = ground && P.loose ? { grip: 1 - (1 - ground.grip) * P.loose, drag: ground.drag * P.loose, loose: (ground.loose ?? 0) * P.loose } : ground;
  const grip = P.mu * (load + P.downforce * speed * speed) * planted * gripOf(track, P) * (soft?.grip ?? 1) * tyreGrip(car.wear) * (car.boost ?? 1);
  // worn tyres (a long race only, race.js): cornering scrubs them most, and the wear there is
  // quickens the rest, so the back of a no-stop race really is slower
  if (car.wearOn) {
    const ds = speed * dt; // metres this step
    car.wear = Math.min(1, car.wear + ds * (TYRES.perM * (1 + TYRES.kick * car.wear) + TYRES.perV4 * speed ** 4 + TYRES.corner * speed ** 3 * Math.abs(frame.kappa)));
  }
  // The bank leans the car toward the low side, a hill pulls it back down the road.
  const lean = -load * Math.sin(bank);
  const hill = (-G * frame.grade) / Math.hypot(1, frame.grade);
  const pullX = lean * roadRx + hill * roadFx, pullZ = lean * roadRz + hill * roadFz;

  if (car.spin > 0) spinning(car, input, pullX, pullZ, gripOf(track, P), dt);
  else rolling(car, input, track, { frame, grip, bank, lean, pullX, pullZ, roadRx, roadRz, speed, soft }, dt);

  car.x += car.vx * dt;
  car.z += car.vz * dt;

  hitWalls(car, track, dt);

  const at = track.locate(car.x, car.z, car.i);
  Object.assign(car, { i: at.i, s: at.s, off: at.off, y: track.height(at.frame, at.off) });
  ride(car, track, at, along, frame.crest, dt);
}

/** Breaks the car loose, with `twist` rad/s more of spin (positive turns left). */
export function loseIt(car, twist) {
  car.spin = SPIN.time;
  car.yawRate = clamp(car.yawRate + twist, -SPIN.most, SPIN.most);
}

// Tyres that no longer grip: the car goes round as it was thrown, and slides where it was going.
function spinning(car, input, pullX, pullZ, wet, dt) {
  car.spin = Math.max(0, car.spin - dt);
  let turn = (car.yawRate + car.steer * SPIN.catch * dt) * Math.exp(-SPIN.damp * dt);
  turn = Math.abs(turn) <= SPIN.friction * dt ? 0 : turn - Math.sign(turn) * SPIN.friction * dt;
  car.yawRate = turn;
  car.psi = wrapAngle(car.psi + turn * dt);
  car.vx += pullX * dt;
  car.vz += pullZ * dt;
  const speed = Math.hypot(car.vx, car.vz);
  const drag = ((SPIN.slide + (input.brake > 0 ? 3 : 0)) * wet + specOf(car).drag * speed * speed) * dt;
  const keep = speed <= drag ? 0 : 1 - drag / speed;
  car.vx *= keep;
  car.vz *= keep;
  const [rx, rz] = rightOf(car.psi);
  car.slide = Math.abs(car.vx * rx + car.vz * rz);
  // caught: it has all but stopped going round, and is no longer sliding much
  if (Math.abs(turn) < 1 && car.slide < 6) car.spin = 0;
}

// The car on its wheels.
function rolling(car, input, track, { frame, grip, bank, lean, pullX, pullZ, roadRx, roadRz, speed, soft }, dt) {
  const P = specOf(car), wet = gripOf(track, P), tyres = tyreGrip(car.wear);
  // Turning. Full lock asks for a touch more than the tyres and the banking can give.
  let [fx, fz] = forwardOf(car.psi);
  let [rx, rz] = rightOf(car.psi);
  const backing = car.vx * fx + car.vz * fz < -0.5;
  const help = -Math.sign(car.steer) * lean * (roadRx * rx + roadRz * rz);
  // The rally car turns further than its tyres hold, so it drifts: less the further sideways it
  // already is, and no more at 20°, where it can be held.
  const asks = P.rotate ? P.rotate - (P.rotate - 1) * clamp(car.slide / (0.2 * Math.max(speed, 1)), 0, 1) : 1.05;
  // with the handbrake on, the back end lets go: it swings round and slides where it was going
  const hand = input.handbrake > 0 && speed > 6 ? P.handbrake : undefined;
  const yawMax = Math.min(speed / P.minRadius, ((hand?.turn ?? asks) * (grip * Math.cos(bank) + help)) / Math.max(speed, 1));
  const lock = 1 - (1 - track.lock) * clamp(speed / 60, 0, 1); // an oval takes away lock at speed
  const yawWant = car.steer * Math.max(0, yawMax) * lock * (backing ? -1 : 1);
  car.yawRate += (yawWant - car.yawRate) * Math.min(1, P.turnIn * dt);
  car.psi = wrapAngle(car.psi + car.yawRate * dt);

  [fx, fz] = forwardOf(car.psi);
  [rx, rz] = rightOf(car.psi);
  let ahead = car.vx * fx + car.vz * fz;
  let side = car.vx * rx + car.vz * rz;

  // Pedals. Holding brake at a standstill reverses.
  const was = ahead;
  const hold = soft?.grip ?? 1; // on grass or gravel the pedals only get what the tyres can
  let push = pullX * fx + pullZ * fz; // the part of the slope that runs along the car
  // (a truck's governor cuts the drive at its limit; the others have none)
  if (input.throttle > 0 && !(ahead >= P.limit)) push += ahead < -0.5 ? P.brake * wet : Math.min(P.maxDrive * wet * tyres * hold, P.power / Math.max(ahead, 1)) * (car.boost ?? 1) * input.throttle;
  if (input.brake > 0) {
    if (ahead > 0.5) push -= (P.brake + P.brakeAero * ahead * ahead) * wet * tyres * hold * (car.boost ?? 1) * input.brake;
    else if (ahead > -P.maxReverse) push -= P.reverse * input.brake;
  }
  ahead += push * dt;
  if (input.brake > 0 && was > 0.5 && ahead < 0) ahead = 0;

  // Resistance slows the car but never pushes it backwards.
  const idle = input.throttle || input.brake ? 0 : P.engineBrake;
  // out on a run-off, past the white line, the loose paint and marbles slow the car
  const wide = Math.abs(car.off) > frame.w - track.margin + 0.5 && track.run(car.s, Math.sign(car.off)) > 1;
  // tucked in behind another car there is less air to push (js/race.js sets car.draft)
  const air = P.drag * (1 - P.tow * car.draft) * car.air; // (a rival's car is a touch more or less slippery)
  // worn tyres scrub speed in a bend (a long race only): the more they corner, the more they lose
  const scrub = TYRES.scrub * (car.wear ?? 0) * Math.abs(frame.kappa) * ahead * ahead;
  const drag = (air * ahead * ahead + P.rolling + idle + scrub + (wide ? P.runoffDrag : 0) + (soft?.drag ?? 0) + (hand?.drag ?? 0)) * dt;
  ahead = Math.abs(ahead) <= drag ? 0 : ahead - Math.sign(ahead) * drag;

  // Tyres kill sideways motion up to their grip; beyond that the car slides.
  const pullSide = pullX * rx + pullZ * rz;
  const holds = hand ? grip * hand.grip : grip;
  side += (pullSide + clamp(-side / dt - pullSide, -holds, holds)) * dt;
  car.slide = Math.abs(side);

  car.vx = fx * ahead + rx * side;
  car.vz = fz * ahead + rz * side;
  // knocked this far sideways the tyres are not getting it back
  // (further, while the handbrake holds it there on purpose)
  if (Math.abs(side) > P.spinSide + 0.05 * speed + (hand ? 6 : 0)) loseIt(car, car.yawRate * 0.5 + Math.sign(side) * 1.5);
  // On grass, steering with a pedal down brings the back round: lift and be gentle, or catch it.
  if (soft?.loose && speed > 12 && Math.abs(car.steer) > 0.3 && (input.throttle > 0 || input.brake > 0)) car.yawRate += car.steer * soft.loose * dt;
  // In the rain, asking for more turn than the tyres have — flat out through a bend, or power or
  // brakes on top of the ask — breaks the rear loose: the car slides on where it was going, and
  // the steering can take it back (spinning), so it is a slide to catch, not an instant spin.
  if (track.wet && !car.kerb && speed > 10 && Math.abs(car.steer) > 0.25) {
    const turning = Math.max(0, grip * Math.cos(bank) + help); // what yawMax above allows
    // the bend at this speed asks for v²κ; what the car is not turning (understeer) is the excess —
    // on power or on the brakes into the turn, past the tyres the rear steps out, a little more
    // the further past; left alone the car slides on (and the spin check above can still catch
    // it), steering back takes it back
    const over = speed * speed * Math.abs(frame.kappa) - Math.abs(car.yawRate) * speed;
    if (over > WETBREAK * turning) car.yawRate += Math.sign(car.steer) * Math.min(2.5, over * 0.35) * dt;
  }
}

// Kerbs under the four tyres, and the body following them on its springs.
function ride(car, track, at, along, crest, dt) {
  const body = car.ride, ground = body.wheels;
  const [fx, fz] = forwardOf(car.psi);
  const [rx, rz] = rightOf(car.psi);
  const nearEdge = Math.abs(at.off) > at.frame.w - track.margin - 2.5;
  const P = specOf(car);
  P.wheels.forEach(([left, ahead], i) => {
    if (!nearEdge) {
      ground[i] = 0;
      return;
    }
    const p = track.locate(car.x + fx * ahead - rx * left, car.z + fz * ahead - rz * left, at.i);
    ground[i] = track.kerbHeight(p.s, p.off, p.frame);
  });
  const [fl, fr, rl, rr] = ground;
  const spring = (key, speed, target) => {
    body[speed] += (P.spring ** 2 * (target - body[key]) - 2 * P.damping * P.spring * body[speed]) * dt;
    body[key] += body[speed] * dt;
  };
  spring('heave', 'vHeave', (fl + fr + rl + rr) / 4 - clamp(along * along * crest * 0.0009, -0.02, 0.02));
  spring('pitch', 'vPitch', (fl + fr - rl - rr) / 2 / 3.4);
  spring('roll', 'vRoll', (fl + rl - fr - rr) / 2 / 1.6);
  car.kerb = ground.some((h) => h > 0.012);
  // a kerb under one side tugs the car toward it
  car.yawRate += ((fl + rl - fr - rr) / 2) * Math.min(Math.abs(along), 40) * 0.25 * dt;
}

// Two feelers, nose and tail, so an angled hit swings the car straight.
function hitWalls(car, track, dt) {
  const P = specOf(car);
  car.hit = 0;
  for (const reach of [P.probe, -P.probe]) {
    const [fx, fz] = forwardOf(car.psi);
    const p = track.locate(car.x + fx * reach, car.z + fz * reach, car.i);
    const over = Math.abs(p.off) - (p.frame.w + track.run(p.s, Math.sign(p.off)) - P.radius);
    if (over <= 0) continue;
    const [rx, rz] = rightOf(p.frame.psi);
    const wx = rx * Math.sign(p.off), wz = rz * Math.sign(p.off); // into the barrier
    car.x -= wx * over;
    car.z -= wz * over;
    const into = car.vx * wx + car.vz * wz;
    // a hard hit on one end at an angle throws the car round, the wall pushing that end away
    const twist = (reach * into * (fx * wz - fz * wx)) / (P.inertia ?? INERTIA);
    const thrown = into > SPIN.wall && Math.abs(twist) > SPIN.kick;
    if (into > 0) {
      const keep = (1 - Math.min(P.wallMost, into * P.wallBite)) * (1 - P.scrape * dt); // the hit, then the scrape
      car.vx = (car.vx - (1 + P.bounce) * into * wx) * keep;
      car.vz = (car.vz - (1 + P.bounce) * into * wz) * keep;
      car.hit = Math.max(car.hit, into);
      car.struck = Math.max(car.struck, into); // kept until the sparks have been drawn (fx.js)
    }
    if (thrown) {
      loseIt(car, clamp(twist * 0.35, -SPIN.most, SPIN.most));
      continue;
    }
    // nothing straightens a car that is already going round, and a tail still touching as the
    // car pulls away must not turn it back
    if (car.spin > 0 || into <= 0) continue;
    let turn = wrapAngle(p.frame.psi - car.psi);
    if (Math.abs(turn) > Math.PI / 2) turn = wrapAngle(turn + Math.PI);
    car.psi = wrapAngle(car.psi + turn * Math.min(0.5, 0.03 + Math.max(0, into) * 0.02));
    car.yawRate *= 0.7;
  }
}

/** Laps and lap times. Reversing over the line and back never counts twice. */
export function createLapTimer(length, s) {
  // the line to watch for is the next one ahead: at 0 from behind it, a lap away from past it
  const behind = s > length / 2;
  const timer = { at: s, progress: behind ? s - length : s, line: behind ? 0 : length, start: null, laps: 0, last: null };
  timer.update = (now, time, dt) => {
    let moved = now - timer.at;
    if (moved > length / 2) moved -= length;
    if (moved < -length / 2) moved += length;
    timer.at = now;
    timer.progress += moved;
    if (timer.progress < timer.line) return null;
    // when the line was crossed, part-way through this step
    const crossed = time - (moved > 0 ? (timer.progress - timer.line) / moved : 0) * dt;
    let lap = null;
    if (timer.start !== null) {
      lap = crossed - timer.start;
      timer.laps++;
      timer.last = lap;
    }
    timer.start = crossed;
    timer.line += length;
    return lap;
  };
  return timer;
}
