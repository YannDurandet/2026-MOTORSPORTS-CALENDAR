// Keys are read by where they sit, not by their letter: the W A S D positions are Z Q S D
// on an AZERTY keyboard, so both work with no setting. Only the on-screen labels differ.
const DRIVE = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake', Space: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyB: 'look', // behind you, for as long as it is held
};
const ACTIONS = { KeyR: 'reset', KeyC: 'camera', KeyL: 'line', KeyG: 'ghost', KeyT: 'theme', KeyV: 'sound', KeyP: 'replay', KeyF: 'photo', Escape: 'exit' };

/** `pad` is what a gamepad is pressing (gamepad.js), read along with the keys and touch. */
export function createInput({ onAction, onLayout, onDrive, pad }) {
  const held = new Map(); // key code or touch button -> what it does
  let layout;
  const setLayout = (next) => {
    if (next !== layout) onLayout((layout = next));
  };

  // A first guess from the language, then the browser's own layout map (Chrome, Edge),
  // then whatever the first key actually types (Safari, Firefox).
  setLayout(/^fr(-(FR|BE))?$/i.test(navigator.language) ? 'zqsd' : 'wasd');
  navigator.keyboard?.getLayoutMap?.().then((map) => setLayout(map.get('KeyW') === 'z' ? 'zqsd' : 'wasd'), () => {});

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest?.('select, input[type=number], input[type=color]')) return; // keys choose there
    const letter = e.key.toLowerCase();
    if ((e.code === 'KeyW' && letter === 'z') || (e.code === 'KeyA' && letter === 'q')) setLayout('zqsd');
    if ((e.code === 'KeyW' && letter === 'w') || (e.code === 'KeyA' && letter === 'a')) setLayout('wasd');
    // Space and Enter still press a focused button
    if (e.code === 'Space' && e.target.closest?.('button')) return;
    // M is read by its letter: AZERTY keyboards have it somewhere else
    const drive = DRIVE[e.code], action = letter === 'm' ? 'map' : ACTIONS[e.code];
    if (!drive && !action) return;
    e.preventDefault();
    if (drive) {
      held.set(e.code, drive);
      onDrive(drive, e.repeat, e.code);
    } else if (!e.repeat) onAction(action);
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());

  for (const button of document.querySelectorAll('[data-hold]')) {
    const id = `touch:${button.dataset.hold}`;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      held.set(id, button.dataset.hold);
      onDrive(button.dataset.hold, false);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(end, () => held.delete(id));
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  return {
    read() {
      const does = new Set(held.values());
      const steer = (does.has('left') ? 1 : 0) - (does.has('right') ? 1 : 0);
      // Space is apart: the brake, or the handbrake of a car that has one (main.js)
      const braking = [...held].some(([code, what]) => what === 'brake' && code !== 'Space');
      // whichever is pushing: the keys, or a gamepad
      return {
        throttle: Math.max(does.has('throttle') ? 1 : 0, pad?.throttle ?? 0),
        brake: Math.max(braking ? 1 : 0, pad?.brake ?? 0),
        space: held.has('Space') ? 1 : 0,
        handbrake: pad?.handbrake ?? 0,
        steer: steer || (pad?.steer ?? 0),
        look: does.has('look') || pad?.look ? 1 : 0,
      };
    },
  };
}
