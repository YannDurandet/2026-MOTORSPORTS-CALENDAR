// A Grand Prix car of the sixties, to an original shape: a cigar on four tall, skinny tyres with no
// wing anywhere, the engine and its pipes in the open behind a driver who sits up in the wind.
// Metres, nose toward +z, +x is its left, tyres on y = 0, like the other cars (car.js, closed.js).
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HELMET, GLASS, METAL, LAMP, span, grid, skin, cap, oval, ball, solid, bar, spline, sculpt, turned } from './shapes.js';

// z, half width, half height, middle height: tail to the mouth of the nose
const CIGAR = spline([
  [-1.86, 0.075, 0.065, 0.5], [-1.7, 0.145, 0.125, 0.49], [-1.35, 0.25, 0.205, 0.47], [-0.9, 0.315, 0.26, 0.46],
  [-0.4, 0.34, 0.28, 0.455], [0.2, 0.34, 0.275, 0.445], [0.75, 0.315, 0.255, 0.44], [1.25, 0.27, 0.22, 0.43],
  [1.65, 0.228, 0.187, 0.42], [1.95, 0.19, 0.155, 0.41], [2.08, 0.165, 0.135, 0.41],
]);
const ROUND = 2.3; // how square the cigar is in section: 2 would be a true oval
const curve = (v) => Math.sign(v) * Math.abs(v) ** (2 / ROUND);
/** A point on the skin at z, `angle` up from level on the left side (-90° is the keel). */
function on(z, angle, out = 0) {
  const [w, h, y] = CIGAR(z);
  return [(w + out) * curve(Math.cos(angle)), y + (h + out) * curve(Math.sin(angle)), z];
}

const OPEN = [-0.44, 0.34]; // where the driver gets in
const STEPS = 14; // points from the keel to the top, on each side

// one cross-section, dipping into the car where the driver sits
function section(z) {
  const half = span(-Math.PI / 2, Math.PI / 2, STEPS).map((a) => on(z, a).slice(0, 2));
  if (z > OPEN[0] && z < OPEN[1]) {
    const inner = 0.2 - 0.06 * Math.max(0, (z - 0.05) / 0.29) ** 2;
    const rim = half[STEPS - 4][1];
    half.splice(STEPS - 3, 4, [inner + 0.025, rim + 0.035], [inner, rim + 0.01], [inner * 0.8, 0.47], [0, 0.45]);
  }
  return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
}

function body(add, sticker) {
  const zs = [...new Set([-1.86, -1.78, -1.65, -1.5, -1.35, -1.2, -1.05, -0.9, -0.75, -0.6, -0.5, OPEN[0] - 0.01, OPEN[0] + 0.01, -0.3, -0.15, 0, 0.15, OPEN[1] - 0.01, OPEN[1] + 0.01,
    0.45, 0.55, 0.61, 0.67, 0.73, 0.79, 0.85, 0.91, 1.02, 1.15, 1.28, 1.42, 1.55, 1.68, 1.79, 1.86, 1.93, 2.0, 2.08])].sort((a, b) => a - b);
  const rings = zs.map(section);
  const paint = (i, j) => {
    const k = Math.min(j, 2 * STEPS - 1 - j), z = (zs[i] + zs[i + 1]) / 2;
    return k <= 1 || (z > OPEN[0] && z < OPEN[1] && k >= STEPS - 3) ? DARK : BODY;
  };
  add(skin(rings, paint),
    [([x, y, z]) => Math.min(0.062 - Math.abs(x), y - 0.55, z - 0.36), ACCENT], // the stripe down the nose
    [([, , z]) => Math.min(z - 1.79, 1.93 - z), ACCENT], // a band behind the mouth
    [([x, y, z]) => Math.min(0.155 - Math.hypot(y - 0.47, z - 0.73), Math.abs(x) - 0.1), ACCENT]); // the number's roundels, clear of the wheels
  add(cap(rings[0], DARK));
  // the mouth of the radiator
  const lip = rings.at(-1), throat = oval(0, 0.41, 1.9, 0.13, 0.1, ROUND, 2 * STEPS);
  add(skin([oval(0, 0.41, 2.08, 0.165, 0.135, ROUND, 2 * STEPS), throat], DARK));
  add(cap(throat, DARK));
  add(bar([...lip, lip[0]], 0.016, 0.016, ACCENT, 6, 56));

  const { NUMBER, WORDMARK } = sticker.kinds;
  for (const side of [1, -1]) {
    // on a skin as round as this, a sticker is laid point by point; `run` goes the way you read it
    const run = (from, to, s) => (side > 0 ? to - (to - from) * s : from + (to - from) * s);
    const lay = (z, angle) => {
      const [x, y] = on(z, angle, 0.006);
      return [side * x, y, z];
    };
    sticker.add(WORDMARK, false, (s, t) => lay(run(-0.5, 0.46, s), -0.12 + 0.44 * t), 8, 4);
    sticker.add(NUMBER, true, (s, t) => lay(run(0.61, 0.85, s), -0.2 + 0.62 * t), 4, 4);
  }
  // and on the tail, for whoever is following
  sticker.add(NUMBER, false, (s, t) => {
    const z = -1.62 + 0.3 * t, x = 0.12 - 0.24 * s;
    const [w, h, y] = CIGAR(z);
    return [x, y + h * Math.max(0, 1 - (Math.abs(x) / w) ** ROUND) ** (1 / ROUND) + 0.008, z];
  }, 4, 4);
}

// the engine, open to the air: eight trumpets on top, four pipes a side into two long tailpipes
function engine(add) {
  for (const side of [1, -1]) {
    add(solid(new THREE.BoxGeometry(0.1, 0.06, 0.56).translate(side * 0.11, 0.725, -0.92), METAL));
    for (let i = 0; i < 4; i++) {
      const z = -0.72 - i * 0.13;
      add(solid(new THREE.CylinderGeometry(0.038, 0.024, 0.1, 10, 1, true).translate(side * 0.075, 0.8, z), METAL));
      add(solid(new THREE.CircleGeometry(0.032, 10).rotateX(-Math.PI / 2).translate(side * 0.075, 0.835, z), DARK));
      add(bar([[side * 0.15, 0.69, z], [side * 0.31, 0.71, z - 0.05], [side * 0.34, 0.6, z - 0.2], [side * 0.3, 0.52, -1.3]], 0.022, 0.022, METAL, 6, 10));
    }
    const pipe = [[side * 0.3, 0.52, -1.24], [side * 0.23, 0.45, -1.62], [side * 0.17, 0.43, -2.14]];
    add(bar(pipe, 0.042, 0.042, METAL, 10, 10));
    add(solid(new THREE.CylinderGeometry(0.058, 0.046, 0.22, 12, 1, true).rotateX(-Math.PI / 2).translate(side * 0.17, 0.43, -2.13), METAL));
    add(solid(new THREE.CircleGeometry(0.052, 12).rotateY(Math.PI).translate(side * 0.17, 0.43, -2.2), DARK));
  }
  add(solid(new THREE.BoxGeometry(0.2, 0.17, 0.34).translate(0, 0.4, -1.86), DARK)); // gearbox
  add(solid(new THREE.BoxGeometry(0.075, 0.055, 0.03).translate(0, 0.42, -2.05), LAMP));
}

function cockpit(add) {
  // the shoulders, in the colour of the suit
  add(ball([0, 0.66, -0.22], [0.19, 0.12, 0.13], ACCENT, 8, 14), [([x]) => 0.05 - Math.abs(x), BODY]);
  // a screen wrapped round the front, and its frame
  const rim = (i, a) => [0.235 * Math.sin(a), 0.69 + i * 0.12 - 0.05 * Math.abs(a) * i, 0.2 + 0.24 * Math.cos(a) - i * 0.09];
  add(grid(2, 12, (i, j) => rim(i / 2, -1.25 + (2.5 * j) / 12), GLASS));
  add(bar(span(-1.25, 1.25, 12).map((a) => rim(1, a)), 0.008, 0.008, ACCENT, 5, 24));
  // the roll hoop behind the head, with its stay back over the engine
  add(bar([[0.19, 0.68, -0.46], [0.165, 0.99, -0.5], [0, 1.045, -0.505], [-0.165, 0.99, -0.5], [-0.19, 0.68, -0.46]], 0.024, 0.024, METAL, 8, 24));
  add(bar([[0, 1.04, -0.51], [0, 0.73, -1.12]], 0.018, 0.018, METAL, 6));
  add(ball([0, 0.71, -0.55], [0.11, 0.07, 0.2], BODY, 8, 12)); // the headrest's fairing
  // two small mirrors on stalks
  for (const side of [1, -1]) {
    add(bar([[side * 0.28, 0.66, 0.42], [side * 0.36, 0.75, 0.4]], 0.01, 0.01, METAL, 6));
    const shell = [[0.43, 0.036], [0.4, 0.047], [0.375, 0.044]].map(([z, r]) => oval(side * 0.37, 0.775, z, r, r * 0.62, 2, 14));
    add(skin(shell, BODY));
    add(cap(shell[0], ACCENT));
    add(cap(shell.at(-1), METAL));
  }
}

// an open face helmet with goggles; a mesh of its own, since the cockpit camera sits inside it
function helmet(add) {
  add(ball([0, 0.91, -0.26], [0.132, 0.137, 0.146], HELMET, 16, 24),
    [([x, y]) => Math.min(0.03 - Math.abs(x), y - 0.95), BODY],
    [([, y, z]) => Math.min(0.935 - y, z + 0.175), DARK], // the face, under a scarf
    [([, y, z]) => Math.min(y - 0.9, 0.945 - y, z + 0.17), GLASS],
    [([, y]) => 0.825 - y, DARK]);
}

/* ---- the wheel in the driver's hands ---- */

function steering(material) {
  const hub = new THREE.Vector3(0, 0.66, 0.13), lean = 0.42;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 24 }, (_, i) => place(0.145 * Math.cos((i / 24) * 2 * Math.PI), 0.145 * Math.sin((i / 24) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.016, 0.016, DARK, 8, 48));
  for (const a of [Math.PI, 0, -Math.PI / 2]) wheel.add(bar([place(0, 0), place(0.14 * Math.cos(a), 0.14 * Math.sin(a))], 0.014, 0.006, METAL, 6));
  wheel.add(solid(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 12).rotateX(Math.PI / 2 - lean), ACCENT));
  for (const side of [1, -1]) {
    wheel.add(ball(place(side * 0.14, 0.02, 0.012), [0.028, 0.038, 0.032], HELMET, 8, 10));
    wheel.add(bar([place(side * 0.145, 0.0, 0.03), place(side * 0.175, -0.04, 0.16)], 0.026, 0.03, ACCENT, 8)); // sleeves
  }
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

/* ---- tall skinny tyres on slotted wheels ---- */

function tyre({ side, radius: r, half: w }) {
  const mesh = sculpt();
  const rubber = [[-w + 0.01, r * 0.64], [-w - 0.004, r * 0.74], [-w - 0.006, r * 0.87], [-w + 0.012, r - 0.018], [-w * 0.55, r - 0.002],
    [-w * 0.18, r], [-w * 0.12, r - 0.008], [w * 0.12, r - 0.008], [w * 0.18, r], [w * 0.55, r - 0.002], [w - 0.012, r - 0.018], [w + 0.006, r * 0.87], [w + 0.004, r * 0.74], [w - 0.01, r * 0.64]];
  mesh.add(turned(side, rubber, 40, (i, j) => {
    if (j === 3 || j === 9) return BODY; // a line round each shoulder, or the tyre is lost on the road
    return j === 11 && i % 20 < 9 && i % 3 ? BODY : TYRE; // the maker's lettering, which shows the spin
  }));
  const rim = [[w - 0.01, r * 0.64], [w + 0.004, r * 0.62], [w + 0.004, r * 0.57], [w - 0.02, r * 0.55], [w - 0.05, r * 0.47], [w - 0.055, r * 0.26], [w - 0.03, r * 0.2], [w - 0.03, 0]];
  mesh.add(turned(side, rim, 36, (i, j) => (j === 4 && i % 6 < 3 ? DARK : METAL)));
  mesh.add(turned(side, [[w - 0.035, 0.066], [w + 0.015, 0.05], [w + 0.02, 0.028], [w + 0.05, 0.02], [w + 0.05, 0]], 6, (i, j) => (j < 2 ? ACCENT : METAL)));
  return mesh.geometry();
}

function upright({ side, half: w }) {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.018, 0], [-w - 0.018, 0.1], [-w, 0.17], [-w + 0.03, 0.19]], 20, DARK)); // brake
  return mesh.geometry();
}

/* ---- suspension: thin arms and a spring a corner, out in the wind ---- */

// inner end, outer end, half width, half height (car.js moves them with the wheels)
const FRONT_ARMS = [
  [[0.16, 0.3, 1.02], [0.64, 0.24, 1.3], 0.016, 0.012], [[0.15, 0.3, 1.6], [0.64, 0.24, 1.3], 0.016, 0.012],
  [[0.17, 0.52, 1.05], [0.64, 0.45, 1.3], 0.014, 0.01], [[0.16, 0.5, 1.55], [0.64, 0.45, 1.3], 0.014, 0.01],
  [[0.19, 0.6, 1.33], [0.56, 0.27, 1.32], 0.03, 0.03], [[0.13, 0.36, 1.5], [0.66, 0.34, 1.46], 0.01, 0.01],
];
const REAR_ARMS = [
  [[0.24, 0.28, -0.85], [0.63, 0.27, -1.25], 0.016, 0.012], [[0.11, 0.3, -1.62], [0.63, 0.27, -1.25], 0.016, 0.012],
  [[0.3, 0.56, -0.8], [0.63, 0.5, -1.22], 0.014, 0.01], [[0.17, 0.52, -1.52], [0.63, 0.5, -1.25], 0.014, 0.01],
  [[0.22, 0.62, -1.3], [0.55, 0.3, -1.3], 0.03, 0.03], [[0.1, 0.4, -1.45], [0.6, 0.4, -1.38], 0.022, 0.022],
];

const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
  (end > 0
    ? { side, front: true, x: side * 0.72, z: 1.3, radius: 0.32, half: 0.095, open: true }
    : { side, front: false, x: side * 0.74, z: -1.25, radius: 0.36, half: 0.135, open: true }));

/** The sixties car's pieces, in the shape car.js puts cars together from. */
export function classicKit({ material, sticker }) {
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
    lamps: [[0, 0.42, -2.09]],
    shadow: [[0, 0.05, 0.75, 3.9, 0.55, 14], [0, 0.6, 1.35, 0.3, 0.2, 10], [0, -1.25, 1.4, 0.4, 0.25, 10]],
    steer: (amount) => controls.turn(amount * 1.3),
    cockpit(on) {
      head.visible = !on;
    },
  };
}
