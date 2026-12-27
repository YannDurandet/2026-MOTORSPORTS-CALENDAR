// Easy driving: the car goes where it points until the tyres run out. Banking and dips add
// grip, crests take it away, and kerbs bounce the car on its springs.
// Units are metres and seconds. No three.js, so drive/test.mjs can run it.
import { clamp, wrapAngle, forwardOf, rightOf } from './track.js';

const G = 9.81;

// The numbers that decide how it feels. Change these first.
export const CAR = {
  power: 780,        // W per kg
  maxDrive: 13,      // m/s² the rear tyres can put down
  drag: 0.00125,     // air, times speed²
  rolling: 0.35,     // m/s²
  engineBrake: 2.5,  // m/s² with no pedal held
  runoffDrag: 3,     // m/s² more when out on a run-off
  brake: 26,         // m/s²
  brakeAero: 0.0025, // extra braking, times speed²
  reverse: 7,        // m/s²
  maxReverse: 12,    // m/s
  mu: 1.35,          // tyre grip
  downforce: 0.0012, // extra load, times speed²
  steerRate: 5,      // how fast a held key reaches full lock, per second
  minRadius: 7,      // m, the tightest turn at walking pace
  radius: 1.0,       // half the car's width, for the barriers
  probe: 1.8,        // how far ahead and behind the middle the barriers are felt
  bounce: 0.2,
  wallBite: 0.025,   // share of the speed a hit takes, for each m/s into the barrier
  wallMost: 0.5,     // but never more than this much at once
  scrape: 1.2,       // and this share a second while dragging along it
  spring: 28,        // rad/s, how fast the body follows the ground
  damping: 0.38,     // of 1, how soon it stops bouncing
};

// where the tyres touch, [metres left of the middle, metres ahead]: fl, fr, rl, rr
const WHEELS = [[0.8, 1.75], [-0.8, 1.75], [0.8, -1.65], [-0.8, -1.65]];

export function createCar(track, s = 0, off = 0) {
  const car = { x: 0, y: 0, z: 0, psi: 0, vx: 0, vz: 0, yawRate: 0, steer: 0, s: 0, off: 0, i: 0, kerb: false, slide: 0, hit: 0, ride: null };
  placeCar(car, track, s, off);
  return car;
}

/** Puts the car on the road at `s`, standing still and facing the right way. */
export function placeCar(car, track, s, off = 0) {
  const p = track.point(s, off);
  Object.assign(car, { x: p.x, z: p.z, psi: p.psi, vx: 0, vz: 0, yawRate: 0, steer: 0, hit: 0, slide: 0, kerb: false });
  // wheels: how far the ground under each is above the road; the rest is the body on its springs
  car.ride = { wheels: [0, 0, 0, 0], heave: 0, pitch: 0, roll: 0, vHeave: 0, vPitch: 0, vRoll: 0 };
  // search near `s` only, so a track that crosses itself stays on the right deck
  const at = track.locate(car.x, car.z, track.indexAt(s));
  Object.assign(car, { i: at.i, s: at.s, off: at.off, y: track.height(at.frame, at.off) });
}

/** One step. `input` is {throttle: 0..1, brake: 0..1, steer: -1..1, left positive}. */
export function stepCar(car, input, track, dt) {
  // The wheel eases toward the key and comes back faster than it went.
  const want = clamp(input.steer, -1, 1);
  const rate = want === 0 ? 7 : want * car.steer < 0 ? 9 : CAR.steerRate;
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
  const planted = 1 - Math.min(0.3, jolt * 0.9) - (car.kerb ? 0.05 : 0);
  const grip = CAR.mu * (load + CAR.downforce * speed * speed) * planted;
  // The bank leans the car toward the low side, a hill pulls it back down the road.
  const lean = -load * Math.sin(bank);
  const hill = (-G * frame.grade) / Math.hypot(1, frame.grade);
  const pullX = lean * roadRx + hill * roadFx, pullZ = lean * roadRz + hill * roadFz;

  // Turning. Full lock asks for a touch more than the tyres and the banking can give.
  let [fx, fz] = forwardOf(car.psi);
  let [rx, rz] = rightOf(car.psi);
  const backing = car.vx * fx + car.vz * fz < -0.5;
  const help = -Math.sign(car.steer) * lean * (roadRx * rx + roadRz * rz);
  const yawMax = Math.min(speed / CAR.minRadius, (1.05 * (grip * Math.cos(bank) + help)) / Math.max(speed, 1));
  const lock = 1 - (1 - track.lock) * clamp(speed / 60, 0, 1); // an oval takes away lock at speed
  const yawWant = car.steer * Math.max(0, yawMax) * lock * (backing ? -1 : 1);
  car.yawRate += (yawWant - car.yawRate) * Math.min(1, 12 * dt);
  car.psi = wrapAngle(car.psi + car.yawRate * dt);

  [fx, fz] = forwardOf(car.psi);
  [rx, rz] = rightOf(car.psi);
  let ahead = car.vx * fx + car.vz * fz;
  let side = car.vx * rx + car.vz * rz;

  // Pedals. Holding brake at a standstill reverses.
  const was = ahead;
  let push = pullX * fx + pullZ * fz; // the part of the slope that runs along the car
  if (input.throttle > 0) push += ahead < -0.5 ? CAR.brake : Math.min(CAR.maxDrive, CAR.power / Math.max(ahead, 1)) * input.throttle;
  if (input.brake > 0) {
    if (ahead > 0.5) push -= (CAR.brake + CAR.brakeAero * ahead * ahead) * input.brake;
    else if (ahead > -CAR.maxReverse) push -= CAR.reverse * input.brake;
  }
  ahead += push * dt;
  if (input.brake > 0 && was > 0.5 && ahead < 0) ahead = 0;

  // Resistance slows the car but never pushes it backwards.
  const idle = input.throttle || input.brake ? 0 : CAR.engineBrake;
  // out on a run-off, past the white line, the loose paint and marbles slow the car
  const wide = Math.abs(car.off) > frame.w - track.margin + 0.5 && track.run(car.s, Math.sign(car.off)) > 1;
  const drag = (CAR.drag * ahead * ahead + CAR.rolling + idle + (wide ? CAR.runoffDrag : 0)) * dt;
  ahead = Math.abs(ahead) <= drag ? 0 : ahead - Math.sign(ahead) * drag;

  // Tyres kill sideways motion up to their grip; beyond that the car slides.
  const pullSide = pullX * rx + pullZ * rz;
  side += (pullSide + clamp(-side / dt - pullSide, -grip, grip)) * dt;
  car.slide = Math.abs(side);

  car.vx = fx * ahead + rx * side;
  car.vz = fz * ahead + rz * side;
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  hitWalls(car, track, dt);

  const at = track.locate(car.x, car.z, car.i);
  Object.assign(car, { i: at.i, s: at.s, off: at.off, y: track.height(at.frame, at.off) });
  ride(car, track, at, along, frame.crest, dt);
}

// Kerbs under the four tyres, and the body following them on its springs.
function ride(car, track, at, along, crest, dt) {
  const body = car.ride, ground = body.wheels;
  const [fx, fz] = forwardOf(car.psi);
  const [rx, rz] = rightOf(car.psi);
  const nearEdge = Math.abs(at.off) > at.frame.w - track.margin - 2.5;
  WHEELS.forEach(([left, ahead], i) => {
    if (!nearEdge) {
      ground[i] = 0;
      return;
    }
    const p = track.locate(car.x + fx * ahead - rx * left, car.z + fz * ahead - rz * left, at.i);
    ground[i] = track.kerbHeight(p.s, p.off, p.frame);
  });
  const [fl, fr, rl, rr] = ground;
  const spring = (key, speed, target) => {
    body[speed] += (CAR.spring ** 2 * (target - body[key]) - 2 * CAR.damping * CAR.spring * body[speed]) * dt;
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
  car.hit = 0;
  for (const reach of [CAR.probe, -CAR.probe]) {
    const [fx, fz] = forwardOf(car.psi);
    const p = track.locate(car.x + fx * reach, car.z + fz * reach, car.i);
    const over = Math.abs(p.off) - (p.frame.w + track.run(p.s, Math.sign(p.off)) - CAR.radius);
    if (over <= 0) continue;
    const [rx, rz] = rightOf(p.frame.psi);
    const wx = rx * Math.sign(p.off), wz = rz * Math.sign(p.off); // into the barrier
    car.x -= wx * over;
    car.z -= wz * over;
    const into = car.vx * wx + car.vz * wz;
    if (into > 0) {
      const keep = (1 - Math.min(CAR.wallMost, into * CAR.wallBite)) * (1 - CAR.scrape * dt); // the hit, then the scrape
      car.vx = (car.vx - (1 + CAR.bounce) * into * wx) * keep;
      car.vz = (car.vz - (1 + CAR.bounce) * into * wz) * keep;
      car.hit = Math.max(car.hit, into);
    }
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
