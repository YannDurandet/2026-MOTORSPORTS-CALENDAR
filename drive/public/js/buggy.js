// An off-road buggy, to an original shape: a flat floor pan on a tube frame, a roll cage over an
// open cockpit, big knobbly tyres, and the engine hanging out at the back. Metres, nose toward +z,
// +x is its left, tyres on y = 0, like the other cars (car.js, kart.js).
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, LIGHT, skin, cap, oval, ball, plate, bar, solid, sculpt, turned } from './shapes.js';

const FRONT = 1.25, REAR = -1.2; // where the axles are
const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
  (end > 0
    ? { side, front: true, x: side * 0.82, z: FRONT, radius: 0.42, half: 0.21 }
    : { side, front: false, x: side * 0.84, z: REAR, radius: 0.44, half: 0.23 }));

function frame(add) {
  // the floor pan
  add(plate([[-0.62, -1.05], [0.62, -1.05], [0.72, -0.3], [0.66, 0.6], [0.5, 1.05], [-0.5, 1.05], [-0.66, 0.6], [-0.72, -0.3]], (x, z, t) => [x, 0.14 + t, z], 0.03, DARK));
  // the main rails
  for (const side of [1, -1]) {
    add(bar([[side * 0.66, 0.17, -1.0], [side * 0.72, 0.17, -0.2], [side * 0.62, 0.17, 0.7], [side * 0.5, 0.17, 1.1]], 0.024, 0.024, ACCENT, 8, 16));
    add(bar([[side * 0.62, 0.17, 0.7], [side * 0.82, 0.3, FRONT]], 0.02, 0.02, METAL, 6)); // out to the front wheels
  }
  // the rear axle
  add(solid(new THREE.CylinderGeometry(0.028, 0.028, 1.5, 10).rotateZ(Math.PI / 2).translate(0, 0.3, REAR), METAL));
  // bumpers, front and back
  add(bar([[0.5, 0.32, 1.5], [0.4, 0.34, 1.68], [-0.4, 0.34, 1.68], [-0.5, 0.32, 1.5]], 0.03, 0.03, METAL, 8, 18));
  add(bar([[0.72, 0.4, -1.15], [0.64, 0.42, -1.35], [-0.64, 0.42, -1.35], [-0.72, 0.4, -1.15]], 0.034, 0.034, DARK, 8, 18));
}

// the roll cage: a main hoop behind the driver and downtubes to the nose
function cage(add) {
  for (const side of [1, -1]) {
    add(bar([[side * 0.6, 0.2, -0.55], [side * 0.62, 1.28, -0.62], [side * 0.58, 1.38, -0.2]], 0.03, 0.03, METAL, 8, 12)); // main hoop
    add(bar([[side * 0.58, 1.36, -0.18], [side * 0.5, 0.24, 1.02]], 0.026, 0.026, METAL, 8, 12)); // downtube to the nose
    add(bar([[side * 0.62, 1.28, -0.62], [side * 0.2, 1.34, -0.4], [-side * 0.2, 1.34, -0.4], [-side * 0.62, 1.28, -0.62]], 0.026, 0.026, METAL, 8, 8)); // the top hoop
  }
  add(bar([[0.58, 1.36, -0.18], [0, 1.44, 0.1], [-0.58, 1.36, -0.18]], 0.026, 0.026, METAL, 8, 12)); // the front screen's top rail
}

function bodywork(add, sticker) {
  // the nose cone ahead of the wheels
  const nose = [[1.12, 0.34, 0.1, 0.3], [1.3, 0.42, 0.08, 0.26], [1.48, 0.38, 0.04, 0.2]]
    .map(([z, a, b, y]) => oval(0, y, z, a, b, 5, 20));
  add(skin(nose, BODY), [([x]) => 0.06 - Math.abs(x), ACCENT]);
  add(cap(nose[0], DARK));
  add(cap(nose.at(-1), BODY));
  // the side panels, where the number goes
  const { NUMBER, WORDMARK } = sticker.kinds;
  for (const side of [1, -1]) {
    const panel = (x, y) => [side * (0.68 + 0.02 * (y - 0.3)), y, x];
    add(plate([[-0.75, 0.24], [0.55, 0.24], [0.62, 0.62], [-0.68, 0.62]], (x, y, t) => {
      const [px, py, pz] = panel(x, y);
      return [px, py, pz + (side > 0 ? t : -t)];
    }, 0.02, BODY));
    sticker.add(NUMBER, false, (s, t) => {
      const x = side > 0 ? 0.5 - 1.1 * s : -0.6 + 1.1 * s, y = 0.3 + 0.28 * t;
      return [side * 0.702, y, x];
    }, 4, 4);
    sticker.add(WORDMARK, false, (s, t) => {
      const x = side > 0 ? -0.85 - 0.3 * s : -0.85 + 0.3 * s;
      return [side * 0.705, 0.34 + 0.1 * t, x - 0.5];
    }, 1, 2);
  }
  // two lamps on the nose
  for (const side of [1, -1]) {
    add(skin([oval(side * 0.3, 0.42, 1.42, 0.07, 0.07, 2, 14), oval(side * 0.3, 0.42, 1.5, 0.085, 0.085, 2, 14)], DARK));
    add(cap(oval(side * 0.3, 0.42, 1.42, 0.07, 0.07, 2, 14), DARK));
    add(cap(oval(side * 0.3, 0.42, 1.5, 0.065, 0.065, 2, 14), LIGHT));
  }
  add(solid(new THREE.BoxGeometry(0.14, 0.05, 0.04).translate(0, 0.36, -1.38), LAMP));
}

// the seat, the driver, and the engine hanging out at the back with its pipe
function machinery(add) {
  // the seat
  add(solid(new THREE.BoxGeometry(0.4, 0.08, 0.4).translate(0, 0.3, -0.5), DARK));
  add(solid(new THREE.BoxGeometry(0.4, 0.34, 0.08).translate(0, 0.46, -0.68), ACCENT));
  // the driver
  add(ball([0, 0.62, -0.45], [0.18, 0.2, 0.14], ACCENT, 10, 16), [([x]) => 0.05 - Math.abs(x), BODY]); // chest
  add(ball([0, 0.38, -0.38], [0.16, 0.09, 0.16], DARK, 8, 14)); // hips
  for (const side of [1, -1]) {
    add(bar([[side * 0.1, 0.38, -0.32], [side * 0.18, 0.46, 0.16], [side * 0.15, 0.32, 0.55]], 0.06, 0.06, ACCENT, 8, 12)); // legs
    add(ball([side * 0.15, 0.34, 0.6], [0.045, 0.07, 0.055], DARK, 8, 10)); // boots
    add(bar([[side * 0.19, 0.72, -0.42], [side * 0.28, 0.56, -0.2], [side * 0.14, 0.64, 0.1]], 0.042, 0.042, ACCENT, 8, 12)); // arms
  }
  // the engine, out in the air behind the cage
  add(solid(new THREE.BoxGeometry(0.44, 0.34, 0.5).translate(0, 0.52, -1.05), DARK));
  for (let i = 0; i < 5; i++) add(solid(new THREE.BoxGeometry(0.46, 0.014, 0.42).translate(0, 0.72 + i * 0.026, -1.05), METAL)); // cooling fins
  add(bar([[-0.1, 0.72, -0.85], [-0.12, 0.86, -0.7], [-0.02, 0.88, -0.4], [0.2, 0.8, -0.2]], 0.036, 0.036, METAL, 8, 14)); // the exhaust
  add(solid(new THREE.CylinderGeometry(0.05, 0.04, 0.16, 10).rotateX(Math.PI / 2).translate(0.22, 0.78, -0.16), METAL));
}

function helmet(add) {
  add(ball([0, 0.92, -0.45], [0.13, 0.135, 0.145], HELMET, 16, 24),
    [([x, y]) => Math.min(0.03 - Math.abs(x), y - 0.96), BODY],
    [([, y, z]) => Math.min(y - 0.885, 0.965 - y, z + 0.29), GLASS],
    [([, y]) => 0.845 - y, DARK]);
}

function steering(material) {
  const hub = new THREE.Vector3(0, 0.68, 0.18), lean = 0.55;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 24 }, (_, i) => place(0.14 * Math.cos((i / 24) * 2 * Math.PI), 0.125 * Math.sin((i / 24) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.018, 0.018, DARK, 8, 48));
  wheel.add(bar([place(-0.14, 0), place(0.14, 0)], 0.014, 0.01, METAL, 6));
  wheel.add(solid(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12).rotateX(Math.PI / 2 - lean), ACCENT));
  wheel.add(bar([place(0, 0, 0.01), place(0, 0, 0.34)], 0.012, 0.012, METAL, 6));
  for (const side of [1, -1]) wheel.add(ball(place(side * 0.13, 0.015, 0.012), [0.03, 0.04, 0.034], DARK, 8, 10)); // gloves
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

// a knobbly off-road tyre on a plain steel wheel
function tyre({ side, radius: r, half: w }) {
  const mesh = sculpt();
  const rubber = [[-w + 0.01, r * 0.6], [-w - 0.01, r * 0.72], [-w - 0.012, r * 0.88], [-w + 0.014, r - 0.02], [0, r], [w - 0.014, r - 0.02],
    [w + 0.012, r * 0.88], [w + 0.01, r * 0.72], [w - 0.01, r * 0.6]];
  mesh.add(turned(side, rubber, 32, (i, j) => {
    if (j === 4 && (i % 8 < 4)) return DARK; // the tread blocks, which show the spin
    return j === 3 || j === 5 ? BODY : TYRE;
  }));
  const rim = [[w - 0.012, r * 0.58], [w + 0.004, r * 0.56], [w + 0.004, r * 0.44], [w - 0.012, r * 0.42], [w - 0.02, 0.06], [w - 0.02, 0]];
  mesh.add(turned(side, rim, 24, (i, j) => (j === 2 && i % 6 === 0 ? DARK : HUB)));
  return mesh.geometry();
}

const upright = ({ side, half: w }) => {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.024, 0], [-w - 0.024, 0.05], [-w + 0.006, 0.09]], 12, DARK));
  return mesh.geometry();
};

/** The buggy's pieces, in the shape car.js puts cars together from. */
export function buggyKit({ material, sticker }) {
  const shell = sculpt(), lid = sculpt();
  frame(shell.add);
  cage(shell.add);
  bodywork(shell.add, sticker);
  machinery(shell.add);
  helmet(lid.add);
  const head = new THREE.Mesh(lid.geometry(), material);
  const controls = steering(material);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), head, controls.mesh],
    wheels: WHEELS,
    tyre,
    upright,
    lamps: [[0, 0.42, 1.52]],
    shadow: [[0, 0, 1.0, 2.9, 0.62, 12], [0, 0.9, 0.9, 0.16, 0.3, 8]],
    steer: (amount) => controls.turn(amount * 1.3),
    cockpit(on) {
      head.visible = !on;
    },
  };
}
