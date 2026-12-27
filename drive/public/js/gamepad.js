// A gamepad, in the usual layout: the left stick or d-pad steers, the right trigger (or A) goes,
// the left one (or B) brakes, the left bumper pulls a handbrake and the right one looks back.
// Pressing the right stick in rewinds, and the left one sounds the truck's horn.
// main.js decides what the other presses do. It is read once a frame.

const DEAD = 0.12; // of the stick's travel, which rests a little off centre
const NAMES = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb', 8: 'back', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const hundredths = (value) => Math.round(value * 100) / 100;

/** `onPress(name)` hears each button as it goes down, and each flick of the stick. */
export function createGamepad(onPress) {
  const state = { steer: 0, throttle: 0, brake: 0, handbrake: 0, look: 0, rewind: 0, horn: 0 };
  let pad = null, down = new Set();

  const find = () => {
    try {
      const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
      return pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
    } catch {
      return null; // a page that is not allowed to ask
    }
  };

  return {
    state,
    get connected() { return pad !== null; },
    poll() {
      pad = find();
      const button = (i) => pad?.buttons[i];
      const held = (i) => Boolean(button(i)?.pressed);
      const squeeze = (i) => (button(i)?.value > 0.05 ? button(i).value : held(i) ? 1 : 0);
      const x = pad?.axes[0] ?? 0, y = pad?.axes[1] ?? 0;
      // a little curve: small movements of the stick are fine adjustments
      const bent = Math.sign(x) * Math.max(0, (Math.abs(x) - DEAD) / (1 - DEAD)) ** 1.5;
      state.steer = held(14) ? 1 : held(15) ? -1 : hundredths(-Math.min(1, Math.max(-1, bent))) || 0;
      state.throttle = hundredths(Math.max(squeeze(7), held(0) ? 1 : 0));
      state.brake = hundredths(Math.max(squeeze(6), held(1) ? 1 : 0));
      state.handbrake = held(4) ? 1 : 0;
      state.look = held(5) ? 1 : 0;
      state.rewind = held(11) ? 1 : 0;
      state.horn = held(10) ? 1 : 0;

      const now = new Set(Object.entries(NAMES).filter(([i]) => held(Number(i))).map(([, name]) => name));
      // the stick's flicks have their own names: they work the menu, not the game's keys
      if (x < -0.6) now.add('stick-left');
      if (x > 0.6) now.add('stick-right');
      if (y < -0.6) now.add('stick-up');
      if (y > 0.6) now.add('stick-down');
      const fresh = [...now].filter((name) => !down.has(name));
      down = now;
      for (const name of fresh) onPress(name);
    },
    /** A shake in the hands for `ms`, `strength` 0 to 1, where the pad can. */
    rumble(strength, ms) {
      pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength / 2 })?.catch?.(() => {});
    },
  };
}
