// A Grand Prix car of the nineteen-thirties, to an original shape: a long, narrow bonnet behind a
// tall upright radiator, skinny tyres on big wheels, an open cockpit with a driver in goggles, and
// the exhaust running along the side into a tailpipe. No wing, no roll hoop. Metres, nose toward
// +z, +x is its left, tyres on y = 0, like the other cars (car.js, classic.js).
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HELMET, GLASS, METAL, LAMP, span, grid, skin, cap, oval, ball, solid, bar, spline, sculpt, turned } from './shapes.js';

const deg = Math.PI / 180;

// z, half width, half height, middle height: tail to the radiator
const CIGAR = spline([
  [-2.1, 0.06, 0.05, 0.42], [-1.95, 0.13, 0.11, 0.41], [-1.6, 0.22, 0.18, 0.4], [-1.25, 0.275, 0.23, 0.4],
  [-0.9, 0.3, 0.25, 0.395], [-0.5, 0.305, 0.255, 0.39], [0.1, 0.3, 0.25, 0.385], [0.6, 0.29, 0.24, 0.38],
  [1.1, 0.27, 0.225, 0.375], [1.55, 0.24, 0.2, 0.37], [1.95, 0.205, 0.17, 0.365], [2.2, 0.175, 0.145, 0.36],
]);
const ROUND = 2.2; // how square the cigar is in section
const curve = (v) => Math.sign(v) * Math.abs(v) ** (2 / ROUND);
/** A point on the skin at z, `angle` up from level on the left side (-90° is the keel). */
function on(z, angle, out = 0) {
  const [w, h, y] = CIGAR(z);
  return [(w + out) * curve(Math.cos(angle)), y + (h + out) * curve(Math.sin(angle)), z];
}

const OPEN = [-0.42, 0.42]; // where the driver gets in
const STEPS = 14; // points from the keel to the top, on each side

// one cross-section, dipping into the car where the driver sits
function section(z) {
  const half = span(-Math.PI / 2, Math.PI / 2, STEPS).map((a) => on(z, a).slice(0, 2));
  if (z > OPEN[0] && z < OPEN[1]) {
    const inner = 0.19 - 0.05 * Math.max(0, (z - 0.02) / 0.4) ** 2;
    const rim = half[STEPS - 4][1];
    half.splice(STEPS - 3, 4, [inner + 0.025, rim + 0.03], [inner, rim + 0.008], [inner * 0.8, 0.44], [0, 0.42]);
  }
  return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
}

function body(add, sticker) {
  const zs = [...new Set([-2.1, -2.0, -1.85, -1.7, -1.55, -1.4, -1.25, -1.1, -0.95, -0.8, -0.65, -0.5, OPEN[0] - 0.01, OPEN[0] + 0.01,
    -0.3, -0.15, 0, 0.15, 0.3, OPEN[1] - 0.01, OPEN[1] + 0.01, 0.55, 0.7, 0.85, 1.0, 1.15, 1.3, 1.45, 1.6, 1.75, 1.9, 2.05, 2.2])].sort((a, b) => a - b);
  const rings = zs.map(section);
  const paint = (i, j) => {
    const k = Math.min(j, 2 * STEPS - 1 - j), z = (zs[i] + zs[i + 1]) / 2;
    return k <= 1 || (z > OPEN[0] && z < OPEN[1] && k >= STEPS - 3) ? DARK : BODY;
  };
  add(skin(rings, paint),
    [([x, y, z]) => Math.min(0.055 - Math.abs(x), y - 0.5, z - 0.5), ACCENT], // the stripe down the bonnet
    [([x, y, z]) => Math.min(0.14 - Math.hypot(y - 0.42, z - 1.55), Math.abs(x) - 0.09), ACCENT], // roundels on the bonnet, clear of the wheels
    [([x, y, z]) => Math.min(0.12 - Math.hypot(y - 0.4, z + 1.7), Math.abs(x) - 0.08), ACCENT]); // and on the tail
  add(cap(rings[0], DARK));

  // the tall upright radiator at the nose, with its cap and its grille
  const face = oval(0, 0.36, 2.2, 0.175, 0.145, ROUND, 2 * STEPS);
  add(skin([oval(0, 0.36, 2.26, 0.19, 0.16, ROUND, 2 * STEPS), face], DARK));
  add(grid(1, 6, (i, j) => {
    const v = j / 6;
    return [0.16 * Math.sin(Math.PI * v) * curve(0.9), 0.36 + (0.145 * Math.cos(Math.PI * v)) * 0.9, 2.2 - 0.012 + i * 0.024];
  }, METAL)); // the grille bars
  add(cap(face, DARK));
  add(solid(new THREE.CylinderGeometry(0.035, 0.045, 0.09, 12).translate(0, 0.545, 2.22), METAL)); // the filler cap
  add(bar([...span(-1.2, 1.2, 10).map((a) => [0.185 * Math.sin(a), 0.505, 2.2 + 0.05 * Math.cos(a)]), [0.185, 0.505, 2.25]], 0.014, 0.014, ACCENT, 6, 22)); // the cap's rim

  const { NUMBER, WORDMARK } = sticker.kinds;
  for (const side of [1, -1]) {
    const run = (from, to, s) => (side > 0 ? to - (to - from) * s : from + (to - from) * s);
    const lay = (z, angle) => {
      const [x, y] = on(z, angle, 0.006);
      return [side * x, y, z];
    };
    sticker.add(WORDMARK, false, (s, t) => lay(run(-1.15, -0.35, s), -0.1 + 0.4 * t), 8, 4); // along the tail
    sticker.add(NUMBER, true, (s, t) => lay(run(0.95, 1.35, s), -0.18 + 0.6 * t), 4, 4); // the roundel on the bonnet
  }
  // and on the tail, for whoever is following
  sticker.add(NUMBER, false, (s, t) => {
    const z = -1.88 + 0.26 * t, x = 0.1 - 0.2 * s;
    const [w, h, y] = CIGAR(z);
    return [x, y + h * Math.max(0, 1 - (Math.abs(x) / w) ** ROUND) ** (1 / ROUND) + 0.008, z];
  }, 4, 4);
}

// the engine under the long bonnet, its louvres and the exhaust along the right side into a tailpipe
function engine(add) {
  for (let i = 0; i < 7; i++) add(solid(new THREE.BoxGeometry(0.012, 0.09, 0.012).translate(0.16, 0.6 - i * 0.012, 0.9 - i * 0.14), DARK)); // louvres
  for (let i = 0; i < 4; i++) {
    const z = 1.15 - i * 0.16;
    add(bar([[0.18, 0.5, z], [0.26, 0.42, z - 0.12], [0.28, 0.36, z - 0.3]], 0.024, 0.024, METAL, 6, 8));
  }
  const pipe = [[0.28, 0.36, -0.5], [0.26, 0.33, -1.1], [0.22, 0.31, -1.7], [0.18, 0.3, -2.12]];
  add(bar(pipe, 0.046, 0.046, METAL, 10, 10));
  add(solid(new THREE.CylinderGeometry(0.06, 0.048, 0.24, 12, 1, true).rotateX(-Math.PI / 2).translate(0.18, 0.3, -2.12), METAL));
  add(solid(new THREE.CircleGeometry(0.054, 12).rotateY(Math.PI).translate(0.18, 0.3, -2.24), DARK));
  add(solid(new THREE.BoxGeometry(0.16, 0.14, 0.3).translate(0, 0.34, -1.75), DARK)); // the gearbox
  add(solid(new THREE.BoxGeometry(0.07, 0.05, 0.03).translate(0, 0.36, -1.92), LAMP));
}

function cockpit(add) {
  // the shoulders, in the colour of the suit
  add(ball([0, 0.62, -0.18], [0.18, 0.11, 0.12], ACCENT, 8, 14), [([x]) => 0.05 - Math.abs(x), BODY]);
  // a small aero screen in front of the driver
  const rim = (i, a) => [0.21 * Math.sin(a), 0.66 + i * 0.1 - 0.04 * Math.abs(a) * i, 0.34 + 0.2 * Math.cos(a) - i * 0.08];
  add(grid(2, 10, (i, j) => rim(i / 2, -1.1 + (2.2 * j) / 10), GLASS));
  add(bar(span(-1.1, 1.1, 10).map((a) => rim(1, a)), 0.008, 0.008, ACCENT, 5, 20));
  // no roll hoop in the thirties: just a headrest fairing
  add(ball([0, 0.66, -0.42], [0.1, 0.06, 0.17], BODY, 8, 12));
  // two small mirrors on stalks
  for (const side of [1, -1]) {
    add(bar([[side * 0.26, 0.62, 0.5], [side * 0.33, 0.7, 0.48]], 0.01, 0.01, METAL, 6));
    const shell = [[0.39, 0.032], [0.36, 0.042], [0.34, 0.04]].map(([z, r]) => oval(side * 0.34, 0.72, z, r, r * 0.62, 2, 14));
    add(skin(shell, BODY));
    add(cap(shell[0], ACCENT));
    add(cap(shell.at(-1), METAL));
  }
}

// an open-face helmet with goggles; a mesh of its own, since the cockpit camera sits inside it
function helmet(add) {
  add(ball([0, 0.86, -0.22], [0.128, 0.133, 0.142], HELMET, 16, 24),
    [([x, y]) => Math.min(0.03 - Math.abs(x), y - 0.9), BODY],
    [([, y, z]) => Math.min(0.885 - y, z + 0.165), DARK], // the face, under a scarf
    [([, y, z]) => Math.min(y - 0.855, 0.9 - y, z + 0.16), GLASS], // the goggles
    [([, y]) => 0.78 - y, DARK]);
}

/* ---- the wheel in the driver's hands ---- */

function steering(material) {
  const hub = new THREE.Vector3(0, 0.62, 0.16), lean = 0.45;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 24 }, (_, i) => place(0.15 * Math.cos((i / 24) * 2 * Math.PI), 0.15 * Math.sin((i / 24) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.017, 0.017, DARK, 8, 48));
  for (const a of [Math.PI, 0, -Math.PI / 2]) wheel.add(bar([place(0, 0), place(0.145 * Math.cos(a), 0.145 * Math.sin(a))], 0.014, 0.006, METAL, 6));
  wheel.add(solid(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12).rotateX(Math.PI / 2 - lean), ACCENT));
  for (const side of [1, -1]) {
    wheel.add(ball(place(side * 0.14, 0.02, 0.012), [0.028, 0.038, 0.032], HELMET, 8, 10));
    wheel.add(bar([place(side * 0.15, 0.0, 0.03), place(side * 0.18, -0.04, 0.17)], 0.026, 0.03, ACCENT, 8)); // sleeves
  }
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

/* ---- skinny tyres on big spoked wheels ---- */

function tyre({ side, radius: r, half: w }) {
  const mesh = sculpt();
  const rubber = [[-w + 0.008, r * 0.66], [-w - 0.004, r * 0.78], [-w - 0.006, r * 0.9], [-w + 0.01, r - 0.014], [0, r], [w - 0.01, r - 0.014],
    [w + 0.006, r * 0.9], [w + 0.004, r * 0.78], [w - 0.008, r * 0.66]];
  mesh.add(turned(side, rubber, 36, (i, j) => {
    if (j === 3 || j === 5) return BODY; // a line round each shoulder
    return TYRE;
  }));
  // spokes, thin as a bicycle's
  const rim = [[w - 0.008, r * 0.6], [w + 0.002, r * 0.58], [w + 0.002, r * 0.5], [w - 0.008, r * 0.48]];
  mesh.add(turned(side, rim, 30, () => METAL));
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * 2 * Math.PI;
    mesh.add(bar([[side * (w + 0.004) * Math.cos(a), r * 0.52 * Math.sin(a), r * 0.52 * Math.cos(a)],
    [side * w * Math.cos(a + 0.26), r * 0.1 * Math.sin(a + 0.26), r * 0.1 * Math.cos(a + 0.26)]], 0.006, 0.006, METAL, 4, 1));
  }
  mesh.add(turned(side, [[w - 0.01, 0.05], [w + 0.012, 0.038], [w + 0.014, 0]], 6, METAL));
  return mesh.geometry();
}

function upright({ side, half: w }) {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.016, 0], [-w - 0.016, 0.09], [-w, 0.16], [-w + 0.026, 0.18]], 18, DARK)); // brake
  return mesh.geometry();
}

/* ---- suspension: thin arms out in the wind ---- */

const FRONT_ARMS = [
  [[0.14, 0.28, 1.05], [0.6, 0.22, 1.35], 0.014, 0.011], [[0.13, 0.28, 1.62], [0.6, 0.22, 1.35], 0.014, 0.011],
  [[0.15, 0.48, 1.08], [0.6, 0.42, 1.35], 0.012, 0.009], [[0.14, 0.46, 1.58], [0.6, 0.42, 1.35], 0.012, 0.009],
  [[0.17, 0.56, 1.34], [0.54, 0.25, 1.33], 0.028, 0.028],
];
const REAR_ARMS = [
  [[0.2, 0.26, -0.85], [0.6, 0.25, -1.3], 0.014, 0.011], [[0.09, 0.28, -1.68], [0.6, 0.25, -1.3], 0.014, 0.011],
  [[0.26, 0.52, -0.82], [0.6, 0.47, -1.28], 0.012, 0.009], [[0.15, 0.48, -1.58], [0.6, 0.47, -1.28], 0.012, 0.009],
  [[0.2, 0.58, -1.32], [0.53, 0.28, -1.3], 0.026, 0.026],
];

const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
  (end > 0
    ? { side, front: true, x: side * 0.62, z: 1.35, radius: 0.31, half: 0.07, open: true }
    : { side, front: false, x: side * 0.64, z: -1.3, radius: 0.34, half: 0.095, open: true }));

/** The thirties car's pieces, in the shape car.js puts cars together from. */
export function prewarKit({ material, sticker }) {
  const shell = sculpt(), lid = sculpt();
  body(shell.add, sticker);
  engine(shell.add);
  cockpit(shell.add);
  helmet(lid.add);
  const head = new THREE.Mesh(lid.geometry(), material);
  const controls = steering(material);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), head, controls.mesh],
    wheels: WHEELS,
    tyre,
    upright,
    suspension: [FRONT_ARMS, REAR_ARMS],
    lamps: [[0, 0.38, -2.14]],
    shadow: [[0, 0.05, 0.7, 4.4, 0.5, 14], [0, 0.55, 1.3, 0.28, 0.18, 10], [0, -1.3, 1.35, 0.38, 0.22, 10]],
    steer: (amount) => controls.turn(amount * 1.2),
    cockpit(on) {
      head.visible = !on;
    },
  };
}
