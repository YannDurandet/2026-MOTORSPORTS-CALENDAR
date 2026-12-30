// A racing truck, to an original shape: a tall flat-nosed cab over the front wheels, a bare chassis
// behind it with its tanks and fifth wheel, and twin tyres at the back. Metres, nose toward +z,
// +x is its left, tyres on y = 0, like the other cars (car.js).
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, LIGHT, grid, skin, cap, oval, ball, plate, bar, quad, sculpt, turned } from './shapes.js';

const FRONT = 1.85, REAR = -1.75; // where the axles are
const R = 0.52;                    // the tyres
const W = 1.22;                    // half the cab's width
const SILL = 1.62, ROOF = 2.5;     // where the windows start and end
const BACK = 0.72, NOSE = 3.16;    // the cab's ends

const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) => (end > 0
  ? { side, front: true, x: side * 1.04, z: FRONT, radius: R, half: 0.17 }
  : { side, front: false, x: side * 0.94, z: REAR, radius: R, half: 0.29 }));

const mirror = (half) => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
const both = [1, -1];
// a flat panel facing sideways (on the side s), front (z) or across the top (y)
const sidePanel = (s, x, outline, thick, paint) => plate(outline, (z, y, w) => [s * (x + w), y, z], thick, paint);
const endPanel = (z, outline, paint, thick = 0.02) => plate(outline, (x, y, w) => [x, y, z + w], thick, paint);
const topPanel = (y, outline, thick, paint) => plate(outline, (x, z, w) => [x, y + w, z], thick, paint);

// the cab below the windows: the bumper hangs low ahead of the front wheels, which have arches
function lowerCab(add) {
  const reach = R + 0.09;
  const ring = (z) => {
    const base = 0.6, d = z - FRONT; // the bumper hides what is below
    const low = Math.abs(d) < reach ? Math.max(base, R + Math.sqrt(reach * reach - d * d)) : base;
    const half = [[0, base], [0.7, base], [0.72, low], [W - 0.04, low], [W, low + 0.07], [W, SILL - 0.08], [W - 0.05, SILL], [0, SILL + 0.02]];
    return mirror(half).map(([x, y]) => [x, y, z]);
  };
  const zs = [BACK, 0.9, 2.7, 3.05, NOSE, ...[-1.02, -0.98, -0.85, -0.6, -0.3, 0, 0.3, 0.6, 0.85, 0.98, 1.02].map((k) => FRONT + reach * k)];
  const rings = [...new Set(zs)].sort((a, b) => a - b).map(ring);
  const n = rings[0].length;
  const paint = (i, j) => (j < 3 || j >= n - 3 || j === 6 || j === 7 ? DARK : BODY);
  // a band in the accent along the doors, climbing a little toward the nose
  add(skin(rings, paint), [([x, y, z]) => Math.min(y - (0.93 + 0.05 * z), 1.1 + 0.05 * z - y, Math.abs(x) - 0.9), ACCENT]);
  add(cap(rings[0], BODY));
  add(cap(rings.at(-1), BODY));
  // the door's edges and its handle
  for (const s of both) {
    for (const z of [1.9, 2.98]) add(bar([[s * (W + 0.004), z > 2 ? 0.95 : 1.2, z], [s * (W + 0.004), SILL, z]], 0.012, 0.012, DARK, 4));
    add(bar([[s * (W + 0.02), 1.47, 2.02], [s * (W + 0.02), 1.47, 2.2]], 0.018, 0.018, METAL, 6));
  }
}

function nose(add) {
  // the grille and its slats
  add(endPanel(NOSE + 0.012, [[-0.58, 0.86], [0.58, 0.86], [0.5, 1.44], [-0.5, 1.44]], DARK));
  for (const y of [0.98, 1.11, 1.24, 1.37]) add(bar([[-0.5, y, NOSE + 0.03], [0.5, y, NOSE + 0.03]], 0.014, 0.022, METAL, 5));
  add(endPanel(NOSE + 0.016, [[-1.16, 1.48], [1.16, 1.48], [1.14, 1.57], [-1.14, 1.57]], ACCENT));
  // headlights over the bumper, which wraps round the corners, and the splitter under it
  for (const s of both) add(endPanel(NOSE + 0.02, [[s * 0.74, 0.72], [s * 1.06, 0.72], [s * 1.06, 0.84], [s * 0.74, 0.84]], LIGHT));
  add(bar([[1.23, 0.55, 2.52], [1.23, 0.55, 2.95], [1.1, 0.55, NOSE + 0.04], [0.6, 0.55, NOSE + 0.07], [-0.6, 0.55, NOSE + 0.07], [-1.1, 0.55, NOSE + 0.04], [-1.23, 0.55, 2.95], [-1.23, 0.55, 2.52]], 0.05, 0.14, DARK, 8, 48));
  add(topPanel(0.37, [[1.18, 3.3], [1.2, 2.86], [-1.2, 2.86], [-1.18, 3.3]], 0.04, DARK));
  add(bar([[1.19, 0.37, 3.31], [-1.19, 0.37, 3.31]], 0.018, 0.018, ACCENT, 5));
}

// the roof, its pillars, the panels behind the doors and the back wall
function upperCab(add) {
  const ring = ([z, drop]) => mirror([[0, ROOF], [1.19, ROOF], [1.22, 2.6], [1.1, 2.76 - drop], [0.6, 2.83 - drop], [0, 2.85 - drop]]).map(([x, y]) => [x, y, z]);
  const rings = [[BACK, 0.02], [0.9, 0], [2.6, 0], [2.86, 0.04], [2.99, 0.12]].map(ring);
  add(skin(rings, (i, j) => (j === 0 || j === rings[0].length - 1 ? DARK : BODY)));
  add(cap(rings[0], BODY));
  add(cap(rings.at(-1), BODY));
  for (const s of both) {
    add(bar([[s * 1.18, SILL, 3.13], [s * 1.16, ROOF + 0.04, 2.95]], 0.045, 0.045, BODY, 6));
    add(bar([[s * 1.19, SILL, 1.86], [s * 1.18, ROOF + 0.04, 1.86]], 0.05, 0.05, BODY, 6));
    add(bar([[s * 1.19, SILL, BACK + 0.03], [s * 1.18, ROOF + 0.04, BACK + 0.03]], 0.05, 0.05, BODY, 6));
    add(sidePanel(s, 1.19, [[1.86, SILL], [BACK, SILL], [BACK, ROOF + 0.04], [1.86, ROOF + 0.04]], 0.04, BODY));
    // mirrors on their arms, big ones
    add(bar([[s * 1.2, 2.24, 3.02], [s * 1.44, 2.2, 3.14]], 0.022, 0.022, DARK, 5));
    add(bar([[s * 1.2, 1.72, 3.08], [s * 1.44, 1.82, 3.14]], 0.022, 0.022, DARK, 5));
    add(endPanel(3.14, [[s * 1.38, 1.8], [s * 1.53, 1.8], [s * 1.53, 2.24], [s * 1.38, 2.24]], ACCENT, 0.08));
  }
  add(endPanel(BACK + 0.02, [[-1.19, SILL], [1.19, SILL], [1.19, ROOF + 0.04], [-1.19, ROOF + 0.04]], BODY, 0.04));
  add(endPanel(BACK - 0.008, [[-0.36, 2.02], [0.36, 2.02], [0.34, 2.32], [-0.34, 2.32]], DARK, 0.006));
  // a spoiler at the back of the roof
  add(topPanel(2.93, [[1.12, 0.62], [1.06, 1.02], [-1.06, 1.02], [-1.12, 0.62]], 0.035, ACCENT));
  for (const s of both) add(sidePanel(s, 1.08, [[0.62, 2.78], [1.02, 2.8], [1.02, 2.96], [0.62, 2.96]], 0.025, DARK));
}

// the windscreen and door windows, apart so that the driver's view can take them out
function glazing(add) {
  add(grid(4, 10, (i, j) => {
    const u = i / 4, v = j / 5 - 1;
    return [v * (1.14 - 0.02 * u), SILL + 0.02 + (ROOF - SILL) * u, 3.14 - 0.19 * u + 0.05 * (1 - v * v)];
  }, GLASS));
  for (const s of both) add(quad([s * 1.19, SILL, 3.1], [s * 1.17, ROOF, 2.93], [s * 1.18, ROOF, 1.9], [s * 1.19, SILL, 1.9], GLASS));
}

// the chassis behind the cab, its tanks, the fifth wheel, the mudguards and the tail
function chassis(add) {
  for (const s of both) add(bar([[s * 0.46, 0.74, BACK + 0.1], [s * 0.46, 0.74, -2.74]], 0.055, 0.11, DARK, 4));
  for (const z of [0.4, -0.55, -2.66]) add(bar([[-0.46, 0.72, z], [0.46, 0.72, z]], 0.045, 0.07, DARK, 4));
  add(bar([[-0.75, R, REAR], [0.75, R, REAR]], 0.09, 0.09, DARK, 6)); // the rear axle
  // the fifth wheel
  add(topPanel(0.94, [[0.52, -1.3], [0.5, -2.02], [0.12, -2.12], [0.12, -1.86], [-0.12, -1.86], [-0.12, -2.12], [-0.5, -2.02], [-0.52, -1.3]], 0.08, DARK));
  // a fuel tank one side, a water tank the other (for cooling the brakes), and the exhaust
  for (const s of both) {
    const end = (z) => oval(s * 0.9, 0.67, z, 0.3, 0.27, 2.6, 16);
    add(skin([end(0.5), end(-0.6)], METAL));
    add(cap(end(0.5), METAL));
    add(cap(end(-0.6), DARK));
    for (const z of [0.25, -0.35]) add(skin([z, z - 0.05].map((at) => oval(s * 0.9, 0.67, at, 0.31, 0.28, 2.6, 16)), DARK));
  }
  add(bar([[-0.6, 0.55, 0.85], [-0.62, 0.45, -0.7], [-0.85, 0.42, -0.95]], 0.07, 0.07, METAL, 8, 16));
  // mudguards over the rear tyres, and flaps behind all four wheels
  const arc = (rr, x0, x1, paint) => grid(12, 1, (i, j) => {
    const a = ((22 + (136 * i) / 12) * Math.PI) / 180;
    return [j ? x1 : x0, R + rr * Math.sin(a), REAR + rr * Math.cos(a)];
  }, paint);
  for (const s of both) {
    add(arc(R + 0.1, s * 0.6, s * 1.14, BODY));
    add(arc(R + 0.105, s * 1.14, s * 1.25, ACCENT));
    add(endPanel(-2.38, [[s * 0.66, 0.14], [s * 1.23, 0.14], [s * 1.23, 0.66], [s * 0.66, 0.66]], DARK));
    add(endPanel(1.24, [[s * 0.92, 0.2], [s * 1.2, 0.2], [s * 1.2, 0.6], [s * 0.92, 0.6]], DARK));
  }
  // the tail: a board for the name, the lamps and a bar under them
  add(endPanel(-2.76, [[-0.72, 0.74], [0.72, 0.74], [0.72, 0.96], [-0.72, 0.96]], ACCENT, 0.03));
  for (const s of both) add(endPanel(-2.77, [[s * 0.78, 0.73], [s * 1.12, 0.73], [s * 1.12, 0.87], [s * 0.78, 0.87]], LAMP, 0.04));
  add(bar([[1.18, 0.6, -2.74], [-1.18, 0.6, -2.74]], 0.05, 0.08, DARK, 4));
}

// the dashboard, the seat and the driver's shoulders, seen through the glass
function interior(add) {
  add(topPanel(SILL + 0.05, [[-1.14, 3.1], [1.14, 3.1], [1.14, 2.74], [-1.14, 2.74]], 0.03, DARK));
  add(topPanel(SILL + 0.1, [[0.4, 2.8], [0.72, 2.8], [0.72, 2.74], [0.4, 2.74]], 0.05, HUB)); // the dials
  add(sidePanel(1, 0.42, [[2.06, 1.3], [2.0, 2.0], [1.94, 2.0], [1.94, 1.3]], 0.3, DARK)); // the seat back
  add(ball([0.55, 1.8, 2.1], [0.24, 0.2, 0.13], ACCENT, 8, 12), [([x]) => 0.06 - Math.abs(x - 0.55), BODY]);
}

// a big wheel, lying nearly flat
function steering(material) {
  const hub = new THREE.Vector3(0.55, 1.78, 2.68), lean = 1.05;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 24 }, (_, i) => place(0.24 * Math.cos((i / 24) * 2 * Math.PI), 0.24 * Math.sin((i / 24) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.022, 0.022, DARK, 6, 48));
  for (const a of [Math.PI / 2, -Math.PI / 6, (-5 * Math.PI) / 6]) wheel.add(bar([place(0, 0), place(0.23 * Math.cos(a), 0.23 * Math.sin(a))], 0.02, 0.012, DARK, 5));
  wheel.add(bar([place(-0.03, 0.24), place(0.03, 0.24)], 0.028, 0.028, ACCENT, 6)); // straight ahead
  for (const side of both) wheel.add(ball(place(side * 0.22, 0.09, 0.02), [0.04, 0.055, 0.045], ACCENT, 8, 10)); // gloves
  wheel.add(bar([place(0, 0), place(0, 0, -0.3)], 0.035, 0.035, DARK, 6));
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

// a fat road slick with a small shoulder line; the back wheels carry two side by side
function tyre({ side, front, radius: r }) {
  const mesh = sculpt();
  const rubber = (at, w) => {
    const rim = r * 0.6;
    const profile = [[at - w + 0.01, rim], [at - w - 0.012, rim + 0.07], [at - w - 0.012, r - 0.08], [at - w + 0.025, r - 0.012], [at - w + 0.055, r],
      [at + w - 0.055, r], [at + w - 0.025, r - 0.012], [at + w + 0.012, r - 0.08], [at + w + 0.012, rim + 0.07], [at + w - 0.01, rim]];
    mesh.add(turned(side, profile, 32, (i, j) => {
      if (j === 5) return BODY; // a line round the outer shoulder, or the tyre is lost on the road
      return j === 7 && i % 16 < 7 && i % 2 === 0 ? ACCENT : TYRE; // lettering, which shows the spin
    }));
  };
  if (front) rubber(0, 0.17);
  else {
    rubber(-0.15, 0.135);
    rubber(0.15, 0.135);
  }
  // the front hubs stick out, the back ones sit deep in their dishes
  const out = front ? 0.17 : 0.285, deep = front ? 0.02 : 0.14;
  const rim = [[out - 0.01, r * 0.6], [out - 0.005, r * 0.56], [out - 0.05, r * 0.5], [out - deep, r * 0.34], [out - deep, 0.11], [out - deep + 0.09, 0.08], [out - deep + 0.11, 0]];
  mesh.add(turned(side, rim, 30, (i, j) => (j === 2 && i % 3 === 0 ? DARK : j === 4 ? METAL : HUB)));
  return mesh.geometry();
}

// the brake drum behind each wheel
const upright = ({ side, half: w }) => {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.03, 0], [-w - 0.03, 0.22], [-w + 0.08, 0.27]], 20, DARK));
  return mesh.geometry();
};

// the number on the back panels and the roof, the name on the doors, the nose and the tail, and the
// sponsor's plate low behind the front wheel
function decorate(sticker) {
  const { NUMBER, WORDMARK, BADGE } = sticker.kinds;
  for (const s of both) {
    const x = s * (W + 0.008);
    sticker.add(NUMBER, false, (a, t) => [x, 1.76 + 0.5 * t, s > 0 ? 1.66 - 0.72 * a : 0.94 + 0.72 * a], 1, 1);
    sticker.add(WORDMARK, false, (a, t) => [x, 1.25 + 0.18 * t, s > 0 ? 2.9 - 0.9 * a : 2.0 + 0.9 * a], 1, 1);
    sticker.add(BADGE, false, (a, t) => [x, 0.72 + 0.16 * t, s > 0 ? 1.18 - 0.42 * a : 0.76 + 0.42 * a], 1, 1);
  }
  sticker.add(WORDMARK, false, (a, t) => [-0.66 + 1.32 * a, 2.56 + 0.16 * t, 3.005], 1, 1); // over the windscreen
  sticker.add(WORDMARK, true, (a, t) => [0.55 - 1.1 * a, 0.76 + 0.19 * t, -2.778], 1, 1); // on the accent board
  sticker.add(NUMBER, false, (a, t) => [0.27 - 0.54 * a, 1.68 + 0.3 * t, BACK - 0.008], 1, 1);
  sticker.add(NUMBER, false, (a, t) => [0.36 - 0.72 * a, 2.862, 1.5 + 0.46 * t], 6, 1);
}

/** The truck's pieces, in the shape car.js puts cars together from. */
export function truckKit({ material, sticker }) {
  const shell = sculpt(), panes = sculpt(), lid = sculpt();
  for (const part of [lowerCab, nose, upperCab, chassis, interior]) part(shell.add);
  glazing(panes.add);
  lid.add(ball([0.55, 2.1, 2.14], [0.13, 0.14, 0.15], HELMET, 10, 16), [([, y, z]) => Math.min(y - 2.09, 2.15 - y, z - 2.2), GLASS]);
  decorate(sticker);
  const glass = new THREE.Mesh(panes.geometry(), material);
  const head = new THREE.Mesh(lid.geometry(), material);
  const controls = steering(material);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), glass, head, controls.mesh],
    wheels: WHEELS,
    tyre,
    upright,
    lamps: [[0.95, 0.8, -2.8], [-0.95, 0.8, -2.8]],
    shadow: [[0, 0.2, 2.5, 6.1, 0.6, 20], [0, 3.15, 2.3, 0.5, 0.32, 10]],
    shadowSize: [3.4, 7.4],
    steer: (amount) => controls.turn(amount * 2.2),
    cockpit(on) {
      glass.visible = head.visible = !on;
    },
  };
}
