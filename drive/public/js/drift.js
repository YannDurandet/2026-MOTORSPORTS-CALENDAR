// Points for going sideways: the further out of line and the faster, the more. Slides that follow one
// another make a chain, and a chain that swaps sides or goes on long counts for more. A wall, a spin
// or the grass throws the chain away; a moment of driving straight puts it in the bank. No three.js.
export const DRIFT = {
  angle: 0.2,   // rad between where the car points and where it goes, before it counts
  speed: 10,    // m/s
  grace: 1.2,   // s of straight driving before a chain is banked
  worth: 1,     // points a second for each degree past 6 and each m/s
  long: 2.5,    // s of sliding for each step of the multiplier
  most: 5,
  show: 60,     // points before a chain is worth mentioning: a wobble is not
};

export function createDrift() {
  let points = 0, held = 0, swaps = 0, idle = 0, side = 0, sliding = false;
  const multiplier = () => Math.min(DRIFT.most, 1 + swaps + Math.floor(held / DRIFT.long));
  const clear = () => { points = held = swaps = idle = side = 0; sliding = false; };
  /** Ends the chain and says what became of it, if it was worth saying. */
  const end = (kept) => {
    const total = Math.round(points);
    clear();
    return total >= DRIFT.show ? { points: total, kept } : null;
  };
  return {
    /** The chain so far, or null while there is none worth showing. */
    get chain() { return points >= DRIFT.show ? { points: Math.round(points), times: multiplier(), sliding } : null; },
    reset: clear,
    /** One physics step of your car; `rough` when it is off the road. Returns a chain that just
     *  ended as {points, kept}, else null. */
    step(car, rough, dt) {
      if (points && (car.spin > 0 || car.hit > 1.5 || rough)) return end(false);
      const fx = Math.sin(car.psi), fz = Math.cos(car.psi);
      const forward = car.vx * fx + car.vz * fz, across = car.vx * -fz + car.vz * fx; // as rightOf
      const speed = Math.hypot(car.vx, car.vz);
      const angle = Math.atan2(Math.abs(across), Math.max(forward, 0));
      sliding = !rough && car.spin <= 0 && forward > 0 && speed > DRIFT.speed && angle > DRIFT.angle;
      if (sliding) {
        const way = Math.sign(across);
        if (side && way !== side) swaps++;
        side = way;
        idle = 0;
        held += dt;
        points += DRIFT.worth * ((angle * 180) / Math.PI - 6) * speed * multiplier() * dt;
      } else if (points) {
        idle += dt;
        if (idle > DRIFT.grace) return end(true);
      }
      return null;
    },
  };
}
