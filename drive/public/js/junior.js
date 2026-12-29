// A junior single-seater (F3 in spirit, to an original shape): smaller and narrower than the
// formula car, with a rounded nose, a single-element front wing and a small rear wing — modest
// wings, no halo, just a little aeroscreen. Metres, nose toward +z, +x is its left, tyres on
// y = 0, like the other cars (car.js).
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, span, grid, skin, cap, oval, ball, plate, bar, solid, wing, spline, sculpt, turned, holed } from './shapes.js';

const deg = Math.PI / 180;

/* ---- the tub: a rounded nose into an open cockpit, then the engine cover ---- */

// z, half width, half height, middle height: tail to nose tip
const TUB = spline([
  [-2.0, 0.07, 0.06, 0.3], [-1.8, 0.16, 0.13, 0.3], [-1.45, 0.24, 0.19, 0.31], [-1.05, 0.29, 0.23, 0.315],
  [-0.6, 0.31, 0.25, 0.32], [-0.2, 0.31, 0.25, 0.32], [0.2, 0.3, 0.245, 0.315], [0.6, 0.28, 0.23, 0.31],
  [1.0, 0.24, 0.2, 0.3], [1.4, 0.185, 0.16, 0.29], [1.8, 0.135, 0.12, 0.28], [2.1, 0.1, 0.09, 0.275], [2.3, 0.055, 0.05, 0.27],
]);
const ROUND = 2.2;
const curve = (v) => Math.sign(v) * Math.abs(v) ** (2 / ROUND);
function on(z, angle, out = 0) {
  const [w, h, y] = TUB(z);
  return [(w + out) * curve(Math.cos(angle)), y + (h + out) * curve(Math.sin(angle)), z];
}
const OPEN = [-0.35, 0.45]; // the cockpit
const STEPS = 12;
function section(z) {
  const half = span(-Math.PI / 2, Math.PI / 2, STEPS).map((a) => on(z, a).slice(0, 2));
  if (z > OPEN[0] && z < OPEN[1]) {
    const inner = 0.17 - 0.05 * Math.max(0, (z - 0.05) / 0.35) ** 2;
    const rim = half[STEPS - 3][1];
    half.splice(STEPS - 2, 3, [inner + 0.02, rim + 0.025], [inner, 0.42], [0, 0.4]);
  }
  return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
}

function tub(add, sticker) {
  const zs = [...new Set([-2.0, -1.9, -1.8, -1.65, -1.45, -1.25, -1.05, -0.85, -0.65, -0.45, OPEN[0] - 0.01, OPEN[0] + 0.01,
    -0.2, 0, 0.2, OPEN[1] - 0.01, OPEN[1] + 0.01, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.1, 2.2, 2.3])].sort((a, b) => a - b);
  const rings = zs.map(section);
  const paint = (i, j) => {
    const k = Math.min(j, 2 * STEPS - 1 - j), z = (zs[i] + zs[i + 1]) / 2;
    return k <= 1 || (z > OPEN[0] && z < OPEN[1] && k >= STEPS - 2) ? DARK : BODY;
  };
  add(skin(rings, paint),
    [([x, y, z]) => Math.min(0.05 - Math.abs(x), y - 0.44, 2.28 - z), ACCENT], // a flash down the nose
    [([x, y, z]) => Math.min(0.1 - Math.hypot(y - 0.33, z - 1.55), Math.abs(x) - 0.08), ACCENT]); // roundels on the cover
  add(cap(rings[0], DARK));
  add(cap(rings.at(-1), ACCENT)); // the nose tip
  const { NUMBER, WORDMARK } = sticker.kinds;
  // the number big on the nose, junior style
  sticker.add(NUMBER, true, (s, t) => {
    const z = 1.62 - 0.4 * t, w = TUB(1.82)[0];
    return [w * (0.62 - 1.24 * s) * 0.9, on(1.82, -0.5 + 0.9 * t, 0.006)[1], 1.82];
  }, 4, 4);
  for (const side of [1, -1]) {
    sticker.add(WORDMARK, false, (s, t) => {
      const [x, y] = on(side > 0 ? -1.15 - 0.5 * s : -1.65 + 0.5 * s, -0.15 + 0.5 * t, 0.006);
      return [side * x, y, 0];
    }, 8, 3);
  }
}

/* ---- small sidepods ---- */

const PODS = spline([
  [-1.35, 0.1, 0.3, 0.12, 0.34], [-1.0, 0.14, 0.44, 0.11, 0.4], [-0.6, 0.17, 0.54, 0.11, 0.45],
  [-0.2, 0.18, 0.56, 0.12, 0.46], [0.15, 0.17, 0.5, 0.14, 0.43],
]);
function sidepods(add) {
  for (const side of [1, -1]) {
    const zs = [-1.35, -1.15, -0.95, -0.75, -0.55, -0.35, -0.15, 0.05, 0.15];
    const rings = zs.map((z) => {
      const [xi, xo, yb, yt] = PODS(z), h = yt - yb;
      return [[xi, yb], [xo, yb], [xo - 0.01, yb + h * 0.4], [xo, yb + h * 0.75], [(xo + xi) / 2, yt + 0.01], [xi, yt]]
        .map(([x, y]) => [side * x, y, z]);
    });
    add(skin(rings, (i, j) => (j === 0 || j === 4 ? DARK : j === 2 ? ACCENT : BODY)));
    add(cap(rings[0], DARK));
    add(cap(rings.at(-1), DARK));
  }
}

/* ---- engine cover, airbox and the little aeroscreen (no halo) ---- */

function cowl(add) {
  const zs = [-2.0, -1.85, -1.65, -1.45, -1.25, -1.05, -0.85, -0.65, -0.5];
  const cover = (z) => {
    const t = Math.min(1, Math.max(0, (z + 2.0) / 1.5));
    return [0.07 + 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.3 + 0.28 * Math.sin(Math.PI * t) * 0.9, 0.32 + 0.3 * Math.sin(Math.PI * t)];
  };
  // a full ring at each z: the half from the keel up, mirrored
  const rings = zs.map((z) => {
    const [w, ym, yt] = cover(z);
    const half = [[0, ym - 0.14], [w, ym - 0.14], [w, ym], [w * 0.7, yt], [0, yt]];
    return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
  });
  add(skin(rings, (i, j) => (j === 0 || j >= rings[0].length - 1 ? DARK : BODY)),
    [([, y, z]) => Math.min(0.05 - Math.abs(y - 0.52), -1.1 - z), ACCENT]); // a stripe over the cover
  add(cap(rings[0], DARK));
  // the airbox over the driver's head
  const gape = oval(0, 0.62, -0.5, 0.075, 0.055, 2.6, 14);
  add(holed(rings.at(-1), gape, BODY));
  const throat = gape.map(([x, y]) => [x * 0.7, 0.62 + (y - 0.62) * 0.7, -0.68]);
  add([...skin([gape, throat], DARK), ...cap(throat, DARK)]);
  // the aeroscreen in front of the cockpit
  const rim = (i, a) => [0.19 * Math.sin(a), 0.5 + i * 0.11 - 0.035 * Math.abs(a) * i, 0.42 + 0.17 * Math.cos(a) - i * 0.07];
  add(grid(2, 10, (i, j) => rim(i / 2, -1.15 + (2.3 * j) / 10), GLASS));
  add(bar(span(-1.15, 1.15, 10).map((a) => rim(1, a)), 0.009, 0.009, ACCENT, 5, 20));
}

/* ---- cockpit: driver and mirrors ---- */

function cockpit(add) {
  add(ball([0, 0.48, -0.08], [0.19, 0.12, 0.15], DARK)); // shoulders
  add(bar([[0.2, 0.6, 0.12], [0.22, 0.63, -0.16], [0, 0.65, -0.28], [-0.22, 0.63, -0.16], [-0.2, 0.6, 0.12]], 0.038, 0.034, DARK, 8, 18)); // headrest
  for (const side of [1, -1]) {
    add(bar([[side * 0.26, 0.55, 0.42], [side * 0.33, 0.61, 0.38]], 0.012, 0.009, DARK, 6));
    const shell = [[0.36, 0.03, 0.011], [0.35, 0.055, 0.024], [0.33, 0.07, 0.032]]
      .map(([z, a, b]) => oval(side * 0.38, 0.63, z, a, b, 2.6, 14));
    add(skin(shell, ACCENT));
    add(cap(shell[0], ACCENT));
    add(cap(shell.at(-1), DARK));
    add(cap(oval(side * 0.38, 0.63, 0.315, 0.064, 0.024, 4, 12), GLASS));
  }
}

function helmet(add) {
  add(ball([0, 0.68, -0.02], [0.128, 0.131, 0.14], HELMET, 14, 22),
    [([x, y]) => Math.min(0.026 - Math.abs(x), y - 0.718), BODY],
    [([, y, z]) => Math.min(y - 0.648, 0.712 - y, z - 0.05), GLASS],
    [([, y]) => 0.605 - y, DARK]);
}

/* ---- steering wheel ---- */

function steering(material) {
  const hub = new THREE.Vector3(0, 0.56, 0.26), lean = 0.4;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 20 }, (_, i) => place(0.13 * Math.cos((i / 20) * 2 * Math.PI), 0.115 * Math.sin((i / 20) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.016, 0.016, DARK, 8, 40));
  wheel.add(bar([place(-0.13, 0), place(0.13, 0)], 0.013, 0.009, METAL, 6));
  wheel.add(bar([place(0, 0), place(0, -0.11)], 0.013, 0.009, METAL, 6));
  wheel.add(solid(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 12).rotateX(Math.PI / 2 - lean), ACCENT));
  for (const side of [1, -1]) wheel.add(ball(place(side * 0.125, 0.02, 0.012), [0.026, 0.036, 0.03], ACCENT, 8, 10));
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

/* ---- modest wings: one element front and rear ---- */

function frontWing(add) {
  const taper = (x) => (Math.abs(x) / 0.82) ** 2;
  add(wing(span(-0.82, 0.82, 16).map((x) => [x, 0.06 + 0.025 * Math.max(0, 1 - Math.abs(x) / 0.3), 2.62 - 0.14 * taper(x), 0.17, 4 * deg]), BODY));
  for (const side of [1, -1]) {
    add(plate([[2.6, 0.04], [2.63, 0.075], [2.55, 0.14], [2.45, 0.18], [2.36, 0.17], [2.34, 0.04]], (z, y, w) => [side * (0.82 + w), y, z], 0.018, ACCENT));
    add(plate([[2.5, 0.07], [2.46, 0.13], [2.36, 0.13], [2.34, 0.07]], (z, y, w) => [side * (0.045 + w), y, z], 0.012, DARK)); // nose pylon
  }
}

function rearWing(add, sticker) {
  add(wing(span(-0.44, 0.44, 8).map((x) => [x, 0.68 - 0.02 * (x / 0.44) ** 2, -1.98, 0.24, 11 * deg]), BODY));
  const { WORDMARK } = sticker.kinds;
  sticker.add(WORDMARK, true, (s, t) => {
    const x = 0.3 - 0.6 * s, y = 0.7 + 0.14 * t, z = -2.0 - 0.115;
    return [x, y - 0.006, z];
  }, 2, 4);
  const end = [[-1.9, 0.78], [-1.96, 0.85], [-2.2, 0.86], [-2.24, 0.8], [-2.2, 0.5], [-2.0, 0.42], [-1.92, 0.44], [-1.9, 0.6]];
  for (const side of [1, -1]) {
    add(plate(end, (z, y, w) => [side * (0.44 + w), y, z], 0.022, ACCENT));
    add(solid(new THREE.BoxGeometry(0.015, 0.16, 0.01).translate(side * 0.44, 0.68, -2.24), LAMP));
    add(bar([[side * 0.3, 0.42, -1.85], [side * 0.3, 0.68, -1.95]], 0.016, 0.02, DARK, 6)); // the stay
  }
}

/* ---- floor, diffuser, exhaust, rain light ---- */

function floor(add) {
  const half = [[0.18, 1.15], [0.22, 0.95], [0.4, 0.8], [0.62, 0.6], [0.66, -0.8], [0.6, -1.05], [0.48, -1.15], [0.44, -1.6]];
  add(plate([...half, ...[...half].reverse().map(([x, z]) => [-x, z])], (x, z, w) => [x, 0.065 + w, z], 0.03, DARK));
  // the diffuser
  const zs = span(-2.15, -1.55, 5);
  const rise = (z) => 0.055 + 0.22 * Math.max(0, (-1.55 - z) / 0.6) ** 1.7;
  add(grid(5, 3, (i, j) => [-0.4 + j * 0.2, rise(zs[i]), zs[i]], DARK));
  // exhaust and rain light
  add(solid(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0.4, -1.85), METAL));
  add(solid(new THREE.CircleGeometry(0.044, 14).rotateY(Math.PI).translate(0, 0.4, -1.99), DARK));
  const lamp = [[-2.2, 0.04, 0.05], [-2.24, 0.044, 0.055], [-2.27, 0.028, 0.04]].map(([z, a, b]) => oval(0, 0.3, z, a, b, 4, 10));
  add(skin(lamp, LAMP));
  add(cap(lamp[2], LAMP));
}

/* ---- wheels: narrow single-seater tyres ---- */

function tyre({ side, radius: r, half: w }) {
  const mesh = sculpt();
  const rubber = [[-w + 0.01, r * 0.62], [-w - 0.004, r * 0.74], [-w - 0.006, r * 0.88], [-w + 0.012, r - 0.018], [0, r], [w - 0.012, r - 0.018],
    [w + 0.006, r * 0.88], [w + 0.004, r * 0.74], [w - 0.01, r * 0.62]];
  mesh.add(turned(side, rubber, 36, (i, j) => {
    if (j === 3 || j === 5) return BODY;
    return j === 6 && i % 18 < 8 && i % 2 ? ACCENT : TYRE;
  }));
  const rim = [[w - 0.01, r * 0.6], [w + 0.003, r * 0.58], [w + 0.003, r * 0.46], [w - 0.024, r * 0.42], [w - 0.05, r * 0.2], [w - 0.05, 0]];
  mesh.add(turned(side, rim, 30, (i, j) => (j === 2 && i % 6 < 3 ? DARK : HUB)));
  return mesh.geometry();
}

function upright({ side, half: w }) {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.018, 0], [-w - 0.018, 0.1], [-w - 0.004, 0.18], [-w + 0.02, 0.2]], 20, DARK));
  return mesh.geometry();
}

const FRONT_ARMS = [
  [[0.12, 0.2, 1.85], [0.6, 0.19, 1.62], 0.026, 0.01], [[0.16, 0.17, 1.3], [0.6, 0.19, 1.56], 0.026, 0.01],
  [[0.1, 0.38, 1.82], [0.61, 0.42, 1.62], 0.024, 0.009], [[0.15, 0.45, 1.3], [0.61, 0.42, 1.56], 0.024, 0.009],
  [[0.14, 0.44, 1.58], [0.58, 0.21, 1.6], 0.016, 0.012],
];
const REAR_ARMS = [
  [[0.14, 0.18, -1.05], [0.58, 0.18, -1.45], 0.026, 0.01], [[0.08, 0.2, -1.85], [0.58, 0.18, -1.55], 0.026, 0.01],
  [[0.15, 0.4, -1.1], [0.58, 0.44, -1.45], 0.024, 0.009], [[0.06, 0.35, -1.85], [0.58, 0.44, -1.55], 0.024, 0.009],
  [[0.09, 0.2, -1.4], [0.56, 0.42, -1.5], 0.026, 0.026],
];

const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
  (end > 0
    ? { side, front: true, x: side * 0.78, z: 1.6, radius: 0.31, half: 0.13, open: true }
    : { side, front: false, x: side * 0.8, z: -1.5, radius: 0.33, half: 0.15, open: true }));

/** The junior car's pieces, in the shape car.js puts cars together from. */
export function juniorKit({ material, sticker }) {
  const shell = sculpt(), lid = sculpt();
  tub(shell.add, sticker);
  sidepods(shell.add);
  cowl(shell.add);
  cockpit(shell.add);
  floor(shell.add);
  frontWing(shell.add);
  rearWing(shell.add, sticker);
  helmet(lid.add);
  const head = new THREE.Mesh(lid.geometry(), material);
  const controls = steering(material);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), head, controls.mesh],
    wheels: WHEELS,
    tyre,
    upright,
    suspension: [FRONT_ARMS, REAR_ARMS],
    lamps: [[0, 0.3, -2.28]],
    shadow: [[0, -0.4, 1.2, 2.9, 0.55, 15], [0, 0.25, 0.55, 4.6, 0.3, 13], [0, 2.45, 1.7, 0.35, 0.35, 10], [0, -2.15, 0.95, 0.45, 0.35, 11]],
    steer: (amount) => controls.turn(amount * 0.8),
    cockpit(on) {
      head.visible = !on;
    },
  };
}
