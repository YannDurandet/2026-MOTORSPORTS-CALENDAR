// Keys are read by where they sit, not by their letter: the W A S D positions are Z Q S D
// on an AZERTY keyboard, so both work with no setting. Only the on-screen labels differ.
const DRIVE = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake', Space: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyB: 'look', // behind you, for as long as it is held
  KeyE: 'rewind', // back the way you came, for as long as it is held (on your own)
  KeyH: 'horn', // the truck's
  // the second player's own (two on one keyboard): they drive on the arrows
  ShiftRight: 'hand', Enter: 'hand', NumpadEnter: 'hand', Slash: 'look',
};
// With two on one keyboard, the letters and Space are the first player's; the arrows, the keys
// round them and a gamepad are the second's.
const OF = { one: (id) => !id.startsWith('Arrow') && !['ShiftRight', 'Enter', 'NumpadEnter', 'Slash'].includes(id), two: (id) => !id.startsWith('Key') && id !== 'Space' && !id.startsWith('touch') };
const ACTIONS = { Backspace: 'reset2', KeyR: 'reset', KeyC: 'camera', KeyL: 'line', KeyG: 'ghost', KeyT: 'theme', KeyV: 'sound', KeyP: 'replay', KeyF: 'photo', KeyX: 'box', Period: 'box2', Escape: 'exit' };

/** `pad` is what a gamepad is pressing (gamepad.js) and `tilt` how a phone is tipped (tilt.js),
 *  read along with the keys and touch. */
export function createInput({ onAction, onLayout, onDrive, pad, tilt }) {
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
    if (e.target.closest?.('select, input[type=number], input[type=color], input[type=text]')) return; // keys choose or type there
    const letter = e.key.toLowerCase();
    if ((e.code === 'KeyW' && letter === 'z') || (e.code === 'KeyA' && letter === 'q')) setLayout('zqsd');
    if ((e.code === 'KeyW' && letter === 'w') || (e.code === 'KeyA' && letter === 'a')) setLayout('wasd');
    // Space and Enter still press a focused button
    if ((e.code === 'Space' || e.code.endsWith('Enter')) && e.target.closest?.('button')) return;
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
      button.classList.add('held');
      onDrive(button.dataset.hold, false);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) {
      button.addEventListener(end, () => {
        held.delete(id);
        button.classList.remove('held');
      });
    }
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  return {
    /** What is held now: all of it, or with two players only what is `who`'s ('one' or 'two'). */
    read(who) {
      const mine = [...held].filter(([id]) => !who || OF[who](id));
      const does = new Set(mine.map(([, what]) => what));
      const hand = who === 'one' ? null : pad; // a gamepad is the second player's
      const steer = (does.has('left') ? 1 : 0) - (does.has('right') ? 1 : 0);
      // Space is apart: the brake, or the handbrake of a car that has one (main.js)
      const braking = mine.some(([code, what]) => what === 'brake' && code !== 'Space');
      // whichever is pushing: the keys, or a gamepad
      return {
        throttle: Math.max(does.has('throttle') ? 1 : 0, hand?.throttle ?? 0),
        brake: Math.max(braking ? 1 : 0, hand?.brake ?? 0),
        space: mine.some(([code]) => code === 'Space') || (who === 'two' && does.has('hand')) ? 1 : 0,
        handbrake: hand?.handbrake ?? 0,
        steer: steer || (hand?.steer ?? 0) || (who === 'two' ? 0 : tilt?.steer ?? 0),
        look: does.has('look') || hand?.look ? 1 : 0,
        rewind: does.has('rewind') || hand?.rewind ? 1 : 0,
        horn: does.has('horn') || hand?.horn ? 1 : 0,
      };
    },
  };
}
