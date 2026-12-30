// Steering by tipping the phone like a wheel. Which way the ground is comes from the browser's
// deviceorientation; how far the screen's right-hand side dips below the left is the lock. So it
// works however far back the phone is leant, and level is straight ahead. No three.js
// (drive/test.mjs).

const DEAD = 3, FULL = 28; // degrees: straight ahead, and full lock

/** `beta` and `gamma` as the event gives them, `angle` the screen's turn (0, 90, 180 or 270);
 *  -1 to 1, left positive like the rest of the game. */
export function tiltSteer(beta, gamma, angle) {
  const b = (beta * Math.PI) / 180, g = (gamma * Math.PI) / 180;
  // up, in the phone's own axes (x to its right, y to its top)
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  // the part of it along the screen's right-hand side, as the screen is turned now
  const turn = ((Math.round(angle / 90) % 4) + 4) % 4;
  const along = [x, -y, -x, y][turn];
  const lean = (Math.asin(Math.max(-1, Math.min(1, along))) * 180) / Math.PI;
  const share = Math.min(1, Math.max(0, (Math.abs(lean) - DEAD) / (FULL - DEAD)));
  return Math.sign(lean) * share ** 1.2 || 0;
}

/**
 * The phone's tilt as a way of steering: `state.steer` follows it once `enable()` (from a tap) has
 * been allowed, and `seen` says whether it has ever said anything.
 */
export function createTilt(page = globalThis) {
  const state = { steer: 0 };
  let seen = false, listening = false, asking = null;
  // inside Claude's viewer the sensors are its to allow (allowing reloads the game, once)
  let viewer = null, allowed = null;
  page.claude?.use?.('permissions')?.then(async (permissions) => {
    viewer = permissions;
    allowed = await permissions?.state('motion');
  }).catch(() => {});
  const angle = () => page.screen?.orientation?.angle ?? page.orientation ?? 0;
  const heard = (e) => {
    if (e.beta === null || e.gamma === null) return;
    seen = true;
    state.steer = tiltSteer(e.beta, e.gamma, angle());
  };
  async function ask() {
    if (viewer && allowed !== 'granted') {
      if ((await viewer.request(['motion']))?.motion !== 'granted') return false;
    }
    // iPhones (and newer Chrome) ask for themselves, and only straight from a tap. Listen whatever
    // they answer: a phone that says no sends nothing, and then there are arrows to press
    await page.DeviceOrientationEvent?.requestPermission?.().catch(() => {});
    page.addEventListener('deviceorientation', heard);
    listening = true;
    return true;
  }
  return {
    state,
    get seen() { return seen; },
    /** Resolves once it is settled, true if the phone is being listened to. Asks until it is. */
    enable() {
      if (listening) return Promise.resolve(true);
      asking ??= ask().catch(() => false).then((on) => {
        if (!on) asking = null;
        return on;
      });
      return asking;
    },
  };
}
