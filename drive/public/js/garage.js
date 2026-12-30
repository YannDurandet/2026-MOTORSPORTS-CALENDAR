// The garage: pick your colours, number and name while the camera walks round your car.
import * as THREE from 'three';
import { PRESETS, TEAMS, cleanPaint, presetOf, readPaint } from './livery.js';

const KEY = 'dord-drive.paint';
const stored = () => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};
const TURN = 0.28; // rad/s, how fast the camera goes round until you take hold of it

/**
 * `elements` are the panel's. `change()` paints the car again, `confine(position)` keeps the
 * camera out of the ground and fences.
 */
export function createGarage({ camera, canvas, elements, change, confine }) {
  const { root, bar, swatches, body, accent, number, team, button } = elements;
  const target = new THREE.Vector3();
  let paint = readPaint(stored()), shown; // `shown`: the car's colours as they are now
  let on = false, yaw = 0.7, spinning = true, drag = null; // yaw: round from the way the car faces

  function keep(next) {
    paint = cleanPaint(next);
    try {
      if (Object.keys(paint).length) localStorage.setItem(KEY, JSON.stringify(paint));
      else localStorage.removeItem(KEY);
    } catch { /* storage off */ }
    change();
  }

  for (const [name, preset] of PRESETS) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.title = name;
    swatch.setAttribute('aria-label', name);
    swatch.style.setProperty('--body', preset.body ?? '#f5f5f5');
    swatch.style.setProperty('--trim', preset.accent ?? '#1556f2');
    swatch.addEventListener('click', () => {
      keep(paint.number ? { ...preset, number: paint.number } : preset);
      swatch.blur();
    });
    swatches.append(swatch);
  }
  for (const [value, name] of Object.entries(TEAMS)) team.add(new Option(name, value));
  body.addEventListener('input', () => keep({ ...paint, body: body.value }));
  accent.addEventListener('input', () => keep({ ...paint, accent: accent.value }));
  team.addEventListener('change', () => {
    keep({ ...paint, team: team.value });
    team.blur();
  });
  number.addEventListener('input', () => keep({ ...paint, number: number.value }));
  number.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') number.blur();
  });

  // drag to walk round the car yourself
  canvas.addEventListener('pointerdown', (e) => {
    if (!on) return;
    canvas.setPointerCapture?.(e.pointerId);
    drag = [e.pointerId, e.clientX];
    spinning = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!on || drag?.[0] !== e.pointerId) return;
    yaw += (drag[1] - e.clientX) * 0.008;
    drag[1] = e.clientX;
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { drag = null; });

  // the room the car has beside the garage's panel, or above it
  function beside() {
    const panel = bar.getBoundingClientRect(), side = panel.left > innerWidth / 2;
    return { left: 0, top: 0, width: side ? panel.left : innerWidth, height: side ? innerHeight : panel.top };
  }

  return {
    get on() { return on; },
    get paint() { return paint; },
    /** Sets the panel to match the car's colours (`car` of a palette, with yours laid over it). */
    show(car) {
      shown = car;
      body.value = car.body;
      accent.value = car.accent;
      if (document.activeElement !== number) number.value = car.number ?? '27';
      team.value = car.team ?? 'dord';
      const at = presetOf(paint);
      [...swatches.children].forEach((swatch, i) => swatch.setAttribute('aria-pressed', i === at));
      button.style.setProperty('--body', car.body);
      button.style.setProperty('--trim', car.accent);
    },
    /** The camera carries on round from where the menu had it. */
    enter() {
      on = true;
      spinning = true;
      root.hidden = false;
      if (shown) this.show(shown);
    },
    exit() {
      on = false;
      drag = null;
      root.hidden = true;
      camera.clearViewOffset();
    },
    turn(by) {
      yaw += by;
      spinning = false;
    },
    /**
     * Each frame: the camera round `car`, which faces `psi`, with the car in `room`: the part of
     * the screen nothing covers, `{ left, top, width, height }`, the garage's own if not said.
     */
    aim(car, psi, dt, calm, size = 1, high = 0.45 * Math.sqrt(size), room = beside()) { // `size`: the car's length against the others', `high` the height to look at
      if (spinning && !calm) yaw += TURN * dt;
      const away = (room.width < innerHeight ? 10.5 : 7.4) * size; // a phone held upright stands further back
      target.copy(car).y += high;
      camera.position.set(target.x + away * Math.sin(psi + yaw), target.y + away * 0.24, target.z + away * Math.cos(psi + yaw));
      confine(camera.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      // wide enough for the whole car (6.4 m end to end) however near the fences have it
      const need = (Math.atan(((3.2 * size) / camera.position.distanceTo(target)) * (innerHeight / room.width)) * 360) / Math.PI;
      camera.fov = Math.min(72, Math.max(38, need));
      camera.near = 0.5;
      // the middle of the picture goes to the middle of the room (this updates the lens too)
      camera.setViewOffset(innerWidth, innerHeight, innerWidth / 2 - room.left - room.width / 2, innerHeight / 2 - room.top - room.height / 2, innerWidth, innerHeight);
    },
  };
}
