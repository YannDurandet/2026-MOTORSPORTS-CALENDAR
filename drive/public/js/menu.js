// The start menu, a screen at a time, as a game has it: what to do, then in what, where and how.
// Which screens follow the title depends on what you picked; main.js fills each one in. Nothing
// here touches the page until it is called, so the order of the screens is tested in
// drive/test.mjs.

export const MODES = { drive: 'Time trial', race: 'Race', season: 'Season', career: 'Career', duel: '2 players' };

/** The screens between the title and the lights. A season under way has its tracks and its car;
 * a career's stages say their own track and car, so it goes straight to its table. */
export function flowOf(mode, underway = false) {
  if (mode === 'career') return ['career'];
  if (mode !== 'season') return ['car', 'track', 'setup']; // the car first: it decides the tracks
  return underway ? ['season'] : ['car', 'setup'];
}

/** Where Back goes: the screen before in the flow, or the title. */
export function screenBefore(screen, mode, underway) {
  const flow = flowOf(mode, underway);
  return flow[flow.indexOf(screen) - 1] ?? 'home';
}

/** Where Next goes, or null at the end of the way. */
export function screenAfter(screen, mode, underway) {
  const flow = flowOf(mode, underway), at = flow.indexOf(screen);
  return at < 0 ? null : flow[at + 1] ?? null;
}

const make = (tag, text = '') => {
  const element = document.createElement(tag);
  element.textContent = text;
  if (tag === 'button') element.type = 'button';
  return element;
};

/**
 * A row that steps through choices, "Weather ‹ Sunset ›": by its arrows, by a click on the value,
 * or by ← → while it has the focus. `values()` is `[[value, text]]`.
 */
export function createChoice({ name, values, get, set }) {
  const row = make('div'), shown = make('b'), before = make('button', '‹'), after = make('button', '›');
  row.className = 'choice';
  row.tabIndex = 0;
  row.dataset.nav = '';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', name);
  shown.setAttribute('aria-live', 'polite');
  const show = () => { shown.textContent = values().find(([value]) => value === get())?.[1] ?? ''; };
  const step = (by) => {
    const list = values(), at = list.findIndex(([value]) => value === get());
    set(list[(at + by + list.length) % list.length][0]);
    show();
  };
  // a click leaves the keys on the row: ← → still change it, and Enter still goes
  const press = (by) => () => {
    step(by);
    row.focus({ preventScroll: true });
  };
  for (const [button, by, say] of [[before, -1, 'the one before'], [after, 1, 'the next one']]) {
    button.tabIndex = -1; // the row is what the keys and a gamepad land on
    button.setAttribute('aria-label', `${name}: ${say}`);
    button.addEventListener('click', press(by));
  }
  shown.addEventListener('click', press(1));
  row.addEventListener('pointerenter', () => row.focus({ preventScroll: true }));
  row.append(make('span', name), before, shown, after);
  show();
  return Object.assign(row, { step, show });
}

/**
 * The menu in `root`, one `section[data-screen]` at a time, with `trail` for how you got there.
 * `underway()` is whether a season is being run, `label(step, picked)` names a step (or what was
 * picked on it), and `entered(screen, mode)` fills a screen in as it opens.
 */
export function createMenu({ root, trail, underway, label, entered }) {
  let screen = 'home', mode = 'drive';
  const section = () => root.querySelector(`section[data-screen="${screen}"]`);
  // what up and down move between: not what is hidden or still waiting
  const stops = () => [...section().querySelectorAll('[data-nav]')].filter((el) => !el.disabled && el.getClientRects().length);

  function crumbs() {
    trail.hidden = screen === 'home';
    const flow = flowOf(mode, underway()), at = flow.indexOf(screen);
    // a screen that is not on the way (Settings, or the table of a season now over) says its name
    const way = screen === 'settings' ? [{ text: 'Settings', here: true }]
      : [{ text: MODES[mode], to: 'home' }, ...(at < 0 ? [{ text: label(screen, false), here: true }]
        : flow.map((step, i) => ({ text: label(step, i < at), to: i < at ? step : null, here: i === at })))];
    trail.querySelector('ol').replaceChildren(...way.map(({ text, to, here }) => {
      const item = make('li', to ? '' : text);
      if (to) {
        const button = make('button', text);
        button.addEventListener('click', () => open(to));
        item.append(button);
      }
      if (here) item.setAttribute('aria-current', 'step');
      return item;
    }));
  }

  /** Puts the keys and a gamepad on what Enter or A should do. */
  function focus() {
    const here = section();
    const el = screen === 'home' ? here.querySelector(`[data-mode="${mode}"]`) : here.querySelector('[aria-pressed="true"]') ?? here.querySelector('[data-focus]');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function open(next, what = mode) {
    screen = next;
    mode = what;
    root.dataset.screen = next;
    for (const each of root.querySelectorAll('section[data-screen]')) each.hidden = each.dataset.screen !== next;
    entered(screen, mode);
    crumbs();
    focus();
  }

  // Enter held down would run through every screen and off the line
  root.addEventListener('keydown', (e) => {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
  });
  for (const button of root.querySelectorAll('[data-mode]')) {
    button.addEventListener('pointerenter', () => button.focus({ preventScroll: true }));
    button.addEventListener('click', () => open(flowOf(button.dataset.mode, underway())[0], button.dataset.mode));
  }

  return {
    get screen() { return screen; },
    get mode() { return mode; },
    open,
    focus,
    /** Off to drive: this is where Menu brings you back to, one press from going again. */
    left(what) {
      mode = what;
      screen = what === 'season' ? 'season' : what === 'career' ? 'career' : 'setup';
    },
    next() {
      const to = screenAfter(screen, mode, underway());
      if (to) open(to);
    },
    back() {
      if (screen !== 'home') open(screen === 'settings' ? 'home' : screenBefore(screen, mode, underway()));
    },
    /** Up and down: to the thing before or after. */
    move(by) {
      const all = stops();
      if (!all.length || screen === 'track' || screen === 'car') return; // those go left and right
      const at = all.indexOf(document.activeElement);
      all[at < 0 ? 0 : (at + by + all.length) % all.length].focus({ preventScroll: true });
    },
    /** Left and right, where the focus is on a row of choices. */
    turn(by) {
      const row = document.activeElement;
      if (row?.step && section().contains(row)) row.step(by);
    },
    /** Enter, or A: presses what has the focus, else the screen's own way on. */
    confirm() {
      const at = document.activeElement;
      if (at?.tagName === 'BUTTON' && section().contains(at)) return at.click();
      section().querySelector(screen === 'home' ? `[data-mode="${mode}"]` : '[data-go]')?.click();
    },
    /** The part of the screen the menu leaves clear, for the camera to put the car or the lap in. */
    stage() {
      const box = section().querySelector('.stage')?.getBoundingClientRect();
      return box && box.width > 80 && box.height > 80 ? box : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    },
  };
}
