// Where you were, kept over a reload: the viewer the game is shared in reloads the page when a new
// version arrives, and main.js puts the drive or the race back from this. No three.js
// (drive/test.mjs).

export const RESUME = 3; // bump when the shape changes: an older one is then left alone
const FRESH = 10 * 60e3; // ms: older than this, it is not a reload any more

const CAR = ['x', 'y', 'z', 'psi', 'vx', 'vz', 'yawRate', 'steer', 's', 'off', 'i', 'kerb', 'slide', 'hit', 'struck', 'spin', 'draft', 'air', 'wear', 'wearOn', 'ride'];
const TIMER = ['at', 'progress', 'line', 'start', 'laps', 'last'];
const ENTRY = ['slot', 'side', 'pace', 'basePace', 'baseAir', 'aim', 'share', 'react', 'finished', 'done', 'best', 'marks', 'shift', 'aimOff', 'covered', 'braking', 'slipped', 'stuck', 'steady', 'splits', 'box', 'pitting', 'stopLap'];

const pick = (from, keys) => Object.fromEntries(keys.map((key) => [key, from[key]]));
export const keepCar = (car) => pick(car, CAR);
export const keepTimer = (timer) => pick(timer, TIMER);
/** Every car of a race and what its driver had in mind. */
export const keepField = (race) => race.entries.map((entry) => ({ name: entry.name, car: keepCar(entry.car), timer: keepTimer(entry.timer), ...pick(entry, ENTRY) }));

/** Whether `kept` (parsed back from JSON) is something to go back to. */
export const resumable = (kept, now) => kept?.v === RESUME && (kept.mode === 'drive' || kept.mode === 'race') && now - kept.at < FRESH;

/** Puts a race just set up (race.js) where the kept one was. */
export function restoreField(race, field) {
  for (const kept of field) {
    const entry = race.entries.find((e) => e.name === kept.name);
    if (!entry) continue;
    Object.assign(entry.car, kept.car);
    Object.assign(entry.timer, kept.timer);
    Object.assign(entry, pick(kept, ENTRY), { pass: null, attack: null, cover: null, late: null });
    // kept from before tyre wear and stops were switched off (race.js STOPS)
    if (!race.pits) { Object.assign(entry.car, { wear: 0, wearOn: false }); Object.assign(entry, { box: false, pitting: null, stopLap: null }); }
    // JSON has no infinity: these two come back as null
    entry.slipped ??= -Infinity;
    entry.aim ??= Infinity;
  }
}
