// A driver that follows the racing line: it steers at a point of the line a little way ahead and
// keeps to the line's speed, scaled by its own pace. The rivals in a race drive with it, and
// drive/test.mjs uses it to check that the line can be driven. No three.js.
import { clamp, wrapAngle } from './track.js';
import { specOf } from './cars.js';
import { gripOf } from './physics.js';

// the share of the steering the help does mid-road with the wheel let go, and where across the road
// (0 the middle, 1 the edge) it starts doing more of it, up to all of it
const HELP = 0.25, NEAR = 0.3, EDGE = 0.9;
const SWEEP = 300; // m: a bend tighter than this has all of the help
const APEX = 150, TOWARD = 0.6; // m: in a bend this tight the lane it holds has moved this far to the line

/**
 * Driving help for a phone: your keys, with a light hand on the wheel that only keeps you on the
 * road. It follows the bends in the part of the road you are in, never pulling you to the racing
 * line, firms up toward the edge and lets go the more you steer yourself. It also lifts and brakes
 * for the bends.
 */
export function assist(keys, car, track, line, { pace = 0.8 } = {}) {
  const speed = Math.hypot(car.vx, car.vz);
  const ahead = line.near(car.s + 3 + 0.3 * speed).off;
  let tightest = 0; // the most curved bit on or just ahead
  for (let d = 0; d <= 0.8 * speed; d += 5) tightest = Math.max(tightest, Math.abs(track.frame(car.s + d).kappa));
  const shift = (car.off - ahead) * (1 - TOWARD * Math.min(1, tightest * APEX));
  // the speeds of the lane it is in, but for banking, where those come out far too slow (line.js)
  const banked = Math.abs(track.bankAt(track.frame(car.s), car.off)) > 0.03;
  const guide = pilot(car, track, line, { pace, shift, speedShift: banked ? 0 : undefined });
  const room = track.frame(car.s).w - track.margin - (specOf(car).radius - 0.1);
  const firm = clamp((Math.abs(car.off) / room - NEAR) / (EDGE - NEAR), 0, 1);
  const help = Math.max(HELP + (1 - HELP) * firm, Math.min(1, tightest * SWEEP)) * (1 - Math.abs(keys.steer));
  const steer = clamp(keys.steer + guide.steer * help, -1, 1);
  return { ...keys, steer, brake: Math.max(keys.brake, guide.brake), throttle: Math.min(keys.throttle, guide.throttle) };
}

/**
 * The keys to hold this step. `shift` moves it off the line, in metres to the right, `limit` caps
 * its speed and `tow` (0 to 1) is how much it is being towed along by the car in front. `dive` is
 * how much later than usual it brakes, to get by someone. `speedShift`, when given, is the offset
 * the speeds are read at instead of `shift` — for holding a grid column without paying for the
 * lane beside the line.
 */
export function pilot(car, track, line, { pace = 1, shift = 0, limit = Infinity, tow = 0, dive = 0, speedShift } = {}) {
  const speed = Math.hypot(car.vx, car.vz);
  const P = specOf(car);
  const s = car.s + 3 + 0.3 * speed; // look further the faster it goes, or it saws at the wheel
  const room = track.frame(s).w - track.margin - (P.radius - 0.1);
  const aim = track.point(s, clamp(line.near(s).off + shift, -room, room));
  // where it is going, not where the nose points, once it is moving
  const heading = speed > 8 ? Math.atan2(car.vx, car.vz) : car.psi;
  const turn = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - heading);
  const bend = (2 * Math.sin(turn)) / Math.max(4, Math.hypot(aim.x - car.x, aim.z - car.z));
  let grip = gripOf(track, P);
  if (track.wet) { // rain takes nothing from what a banking holds, so there it counts for less
    const frame = track.frame(car.s), bank = Math.abs(track.bankAt(frame, car.off));
    const load = 9.81 * Math.cos(bank) + speed * speed * Math.abs(frame.kappa) * Math.sin(bank);
    const tyres = P.mu * (load + P.downforce * speed * speed) * Math.cos(bank), banking = load * Math.sin(bank);
    grip = (tyres * grip + banking) / (tyres + banking);
  }
  const boost = car.boost ?? 1; // a quicker car than the book's (race.js BOOST): more of everything but top speed
  grip *= boost;
  // (a car that turns further than its tyres hold, as the rally car does, needs less lock for it)
  const sharp = (P.rotate ?? 1.05) / 1.05;
  const yawMax = Math.max(0.05, Math.min(speed / P.minRadius, (sharp * P.mu * grip * (9.81 + P.downforce * speed * speed)) / Math.max(speed, 1)));
  let target = limit;
  for (let d = 0; d <= speed * 0.1 + 2; d += 3) {
    let v = line.paced(car.s + d, speedShift ?? shift);
    if (dive && line.near(car.s + d).brake) v *= 1 + dive;
    // Flat out is flat out, for everyone: a driver's pace shows in the bends and on the brakes.
    if (v >= line.top - 1) continue;
    const share = clamp((line.top - v) / 14, 0.1, 1); // fast sweepers are nearly flat too
    // grip and brakes up by `boost` let every bend and braking point go sqrt(boost) quicker
    target = Math.min(target, v * Math.sqrt(boost) * (1 - (1 - pace) * share) + (v > 60 ? 6 * tow : 0));
  }
  const steer = clamp((speed * bend) / yawMax, -1, 1);
  // Past the kerbs of a circuit with a verge there is grass, not a wall to lean on: out of
  // lock and running wide, it lifts until it is back.
  const wide = track.verge && speed > 10 && Math.abs(steer) > 0.9 && (car.off - line.near(car.s).off) * Math.sign(steer) > 1.2;
  return { throttle: speed < target && !wide ? 1 : 0, brake: speed > target + 1 ? 1 : 0, steer };
}
