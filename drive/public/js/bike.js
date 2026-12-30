// A racing motorcycle and its rider, to an original shape. Metres, nose toward +z, +x is its
// left, tyres on y = 0, like the other vehicles. car.js leans the whole of it about the line
// where the tyres touch the road, and `lean` here moves the rider off to the inside.
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, grid, skin, cap, oval, ball, bar, solid, sculpt, turned } from './shapes.js';

const FRONT = 0.72, REAR = -0.68; // where the axles are
// one wheel at each end: `from` says which of the physics' four corners it rides on
const WHEELS = [
  { side: 0, front: true, x: 0, z: FRONT, radius: 0.31, half: 0.065, from: [0, 1] },
  { side: 0, front: false, x: 0, z: REAR, radius: 0.32, half: 0.095, from: [2, 3] },
];

function fairing(add, sticker) {
  // the nose and the flanks: rings from the tip back to the engine
  const rings = [[0.98, 0.78, 0.045, 0.05], [0.9, 0.8, 0.13, 0.12], [0.72, 0.82, 0.19, 0.15], [0.5, 0.71, 0.23, 0.23],
    [0.26, 0.6, 0.235, 0.29], [0.02, 0.45, 0.19, 0.22], [-0.14, 0.38, 0.12, 0.13]].map(([z, y, a, b]) => oval(0, y, z, a, b, 3, 20));
  add(skin(rings, BODY), [([x, y, z]) => Math.min(0.66 - y + 0.12 * z, Math.abs(x) - 0.08), ACCENT]);
  add(cap(rings[0], ACCENT));
  add(cap(rings.at(-1), DARK));
  // the screen, leaning back over the nose
  add(grid(3, 8, (i, j) => {
    const u = (j / 8 - 0.5) * 2, v = i / 3;
    return [u * (0.14 - 0.05 * v), 0.93 + 0.15 * v - 0.04 * u * u, 0.8 - 0.2 * v - 0.08 * u * u];
  }, GLASS));
  const { NUMBER, WORDMARK } = sticker.kinds;
  sticker.add(NUMBER, false, (s, t) => {
    const u = s - 0.5;
    return [u * 0.2, 0.74 + 0.13 * t - 0.1 * u * u, 0.975 - 0.075 * t - 0.14 * u * u];
  }, 6, 2);
  for (const side of [1, -1]) {
    sticker.add(WORDMARK, false, (s, t) => [side * 0.242, 0.5 + 0.1 * t, side > 0 ? 0.46 - 0.42 * s : 0.04 + 0.42 * s], 4, 2);
  }
}

// tank, seat and the tail behind it
function back(add) {
  add(ball([0, 0.83, 0.1], [0.17, 0.11, 0.26], ACCENT, 10, 16), [([x]) => 0.035 - Math.abs(x), BODY]);
  add(bar([[0, 0.82, -0.08], [0, 0.83, -0.3], [0, 0.87, -0.46]], 0.11, 0.035, DARK, 10, 8));
  const tail = [[-0.36, 0.86, 0.13, 0.075], [-0.62, 0.91, 0.11, 0.075], [-0.82, 0.96, 0.075, 0.055], [-0.96, 1.0, 0.025, 0.025]]
    .map(([z, y, a, b]) => oval(0, y, z, a, b, 4, 16));
  add(skin(tail, BODY), [([, y, z]) => y - 0.9 - (-z - 0.36) * 0.18, ACCENT]);
  add(cap(tail[0], DARK));
  add(cap(tail.at(-1), LAMP));
}

function engine(add) {
  add(solid(new THREE.BoxGeometry(0.28, 0.24, 0.4).translate(0, 0.42, 0.04), DARK));
  add(solid(new THREE.BoxGeometry(0.3, 0.14, 0.18).rotateX(-0.5).translate(0, 0.58, 0.14), METAL)); // the head
  for (const side of [1, -1]) add(solid(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 18).rotateZ(Math.PI / 2).translate(side * 0.16, 0.4, -0.02), METAL));
  add(bar([[0, 0.2, 0.34], [0, 0.17, 0], [0, 0.22, -0.28]], 0.12, 0.05, BODY, 10, 8)); // belly pan
  // the pipe: down from the head, along and up under the tail
  add(bar([[-0.1, 0.5, 0.26], [-0.15, 0.27, 0.12], [-0.17, 0.3, -0.3], [-0.18, 0.45, -0.62]], 0.032, 0.032, METAL, 10, 20));
  add(bar([[-0.18, 0.43, -0.54], [-0.19, 0.56, -0.86]], 0.058, 0.058, DARK, 12));
  // the swinging arm and its chain
  for (const side of [1, -1]) add(bar([[side * 0.12, 0.32, REAR], [side * 0.12, 0.41, -0.18]], 0.022, 0.045, METAL, 8));
  add(bar([[0.135, 0.4, -0.16], [0.135, 0.36, REAR]], 0.006, 0.012, DARK, 6));
}

// forks, bars and the mudguard over the front wheel
function front(add) {
  for (const side of [1, -1]) {
    add(bar([[side * 0.1, 0.31, FRONT], [side * 0.1, 0.66, 0.59]], 0.026, 0.026, METAL, 8));
    add(bar([[side * 0.1, 0.62, 0.605], [side * 0.1, 0.9, 0.5]], 0.036, 0.036, DARK, 8));
    add(bar([[side * 0.1, 0.89, 0.5], [side * 0.27, 0.88, 0.46]], 0.016, 0.016, METAL, 6)); // clip-ons
    add(bar([[side * 0.24, 0.88, 0.465], [side * 0.34, 0.875, 0.45]], 0.026, 0.026, DARK, 8));
    add(bar([[side * 0.13, 0.2, 0.16], [side * 0.21, 0.36, -0.2]], 0.012, 0.012, DARK, 6)); // pegs' hangers
  }
  add(grid(10, 4, (i, j) => {
    const a = 0.45 + i * 0.17, out = 0.345 + (j === 1 || j === 2 || j === 3 ? 0.012 : 0);
    return [(j / 4 - 0.5) * 0.17, 0.31 + out * Math.sin(a), FRONT + out * Math.cos(a)];
  }, (i, j) => (j === 1 || j === 2 ? BODY : ACCENT)));
}

// a tyre with a round shoulder, so that it can lean on it, on a spoked rim
function tyre({ radius: r, half: w }) {
  const mesh = sculpt();
  for (const side of [1, -1]) {
    const rubber = [[0, r], [w * 0.45, r - 0.006], [w * 0.75, r - 0.025], [w * 0.95, r - 0.055], [w, r - 0.085], [w * 0.8, r - 0.11]];
    mesh.add(turned(side, rubber, 40, (i, j) => (j === 1 ? (i % 20 < 9 ? ACCENT : TYRE) : j === 3 ? BODY : TYRE)));
    const rim = [[w * 0.8, r - 0.11], [w * 0.55, r - 0.12], [w * 0.4, r - 0.135]];
    mesh.add(turned(side, rim, 40, HUB));
    mesh.add(turned(side, [[0.02, r - 0.135], [0.018, 0.06]], 40, (i) => (i % 8 < 2 ? HUB : DARK))); // spokes
    mesh.add(turned(side, [[0.045, 0.062], [0.055, 0.04], [0.058, 0]], 16, METAL));
  }
  return mesh.geometry();
}

// the calipers and disc, which steer with the wheel and don't spin
function upright({ front: ahead, radius: r }) {
  const mesh = sculpt();
  for (const side of ahead ? [1, -1] : [1]) {
    mesh.add(turned(side, [[0.072, r * 0.52], [0.076, r * 0.36], [0.076, r * 0.34]], 28, METAL));
    mesh.add(solid(new THREE.BoxGeometry(0.035, 0.09, 0.06).translate(side * 0.088, r * 0.36, ahead ? -0.08 : 0.08), ACCENT));
  }
  return mesh.geometry();
}

// the rider, crouched on it. `head` is what you do not see of yourself from your own eyes.
function rider(limbs, head) {
  for (const side of [1, -1]) {
    limbs(bar([[side * 0.1, 0.9, -0.26], [side * 0.23, 0.68, 0.12], [side * 0.2, 0.62, 0.14]], 0.072, 0.072, ACCENT, 8, 10)); // thighs
    limbs(bar([[side * 0.22, 0.66, 0.11], [side * 0.2, 0.4, -0.22]], 0.052, 0.052, ACCENT, 8)); // shins
    limbs(ball([side * 0.21, 0.66, 0.13], [0.055, 0.06, 0.06], BODY, 8, 10)); // knee sliders
    limbs(ball([side * 0.2, 0.37, -0.2], [0.05, 0.055, 0.1], DARK, 8, 10)); // boots
    limbs(bar([[side * 0.17, 1.12, 0.1], [side * 0.27, 0.99, 0.26], [side * 0.285, 0.885, 0.44]], 0.048, 0.048, ACCENT, 8, 10)); // arms
    limbs(ball([side * 0.285, 0.885, 0.455], [0.038, 0.036, 0.05], DARK, 8, 10)); // gloves
  }
  head(ball([0, 0.93, -0.27], [0.16, 0.11, 0.15], DARK, 10, 14));
  head(bar([[0, 0.94, -0.26], [0, 1.08, -0.08], [0, 1.14, 0.13]], 0.17, 0.11, ACCENT, 12, 10), [([x]) => 0.05 - Math.abs(x), BODY]);
  head(ball([0, 1.09, -0.06], [0.1, 0.07, 0.11], DARK, 8, 10)); // the hump
  head(ball([0, 1.255, 0.27], [0.125, 0.125, 0.145], HELMET, 14, 22),
    [([x, y]) => Math.min(0.028 - Math.abs(x), y - 1.3), BODY],
    [([, y, z]) => Math.min(y - 1.22, 1.29 - y, z - 0.33), GLASS],
    [([, y]) => 1.175 - y, DARK]);
}

/** The bike's pieces, in the shape car.js puts vehicles together from. */
export function bikeKit({ material, sticker }) {
  const shell = sculpt(), limbs = sculpt(), head = sculpt();
  fairing(shell.add, sticker);
  back(shell.add);
  engine(shell.add);
  front(shell.add);
  rider(limbs.add, head.add);
  const seated = new THREE.Group(), torso = new THREE.Mesh(head.geometry(), material);
  seated.add(new THREE.Mesh(limbs.geometry(), material), torso);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), seated],
    wheels: WHEELS,
    tyre,
    upright,
    lamps: [[0, 0.99, -0.97]],
    shadow: [[0, 0.02, 0.34, 1.85, 0.6, 10], [0, 0, 0.62, 0.9, 0.3, 12]],
    shadowSize: [1.5, 2.8],
    steer: () => {},
    /** `angle` is how far it is leant over, left positive: the rider hangs off to that side. */
    lean(angle) {
      seated.position.x = Math.max(-1, Math.min(1, angle / 0.8)) * 0.11;
      seated.rotation.z = -angle * 0.12;
    },
    cockpit(on) {
      torso.visible = !on;
    },
  };
}
