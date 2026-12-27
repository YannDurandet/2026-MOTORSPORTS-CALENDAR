// A racing kart, to an original shape: a tube frame on a flat floor, fat little slicks, a nose,
// two side pods, and a driver sat out in the open with the engine beside them. Metres, nose
// toward +z, +x is its left, tyres on y = 0, like the other cars (car.js, classic.js, closed.js).
import * as THREE from 'three';
import { BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, skin, cap, oval, ball, plate, bar, solid, sculpt, turned } from './shapes.js';

const FRONT = 0.53, REAR = -0.52; // where the axles are
const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
  (end > 0
    ? { side, front: true, x: side * 0.55, z: FRONT, radius: 0.135, half: 0.065 }
    : { side, front: false, x: side * 0.58, z: REAR, radius: 0.15, half: 0.105 }));

function frame(add) {
  // the floor, narrow at the front
  add(plate([[-0.3, -0.66], [0.3, -0.66], [0.34, -0.2], [0.26, 0.55], [0.18, 0.74], [-0.18, 0.74], [-0.26, 0.55], [-0.34, -0.2]], (x, z, t) => [x, 0.055 + t, z], 0.012, DARK));
  for (const side of [1, -1]) { // the two rails, and the arms out to the front wheels
    add(bar([[side * 0.33, 0.085, -0.7], [side * 0.36, 0.085, -0.15], [side * 0.27, 0.085, 0.4], [side * 0.2, 0.09, 0.74]], 0.018, 0.018, ACCENT, 8, 16));
    add(bar([[side * 0.27, 0.085, 0.4], [side * 0.47, 0.13, FRONT]], 0.018, 0.018, ACCENT, 6));
    add(bar([[side * 0.2, 0.09, FRONT - 0.04], [side * 0.47, 0.11, FRONT + 0.06]], 0.011, 0.011, METAL, 6)); // track rod
  }
  // the axle at the back, with its sprocket and brake disc
  add(solid(new THREE.CylinderGeometry(0.022, 0.022, 1.08, 10).rotateZ(Math.PI / 2).translate(0, 0.15, REAR), METAL));
  add(solid(new THREE.CylinderGeometry(0.095, 0.095, 0.012, 20).rotateZ(Math.PI / 2).translate(-0.33, 0.15, REAR), DARK));
  add(solid(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 20).rotateZ(Math.PI / 2).translate(0.36, 0.15, REAR), METAL));
  // bumpers, front and back
  add(bar([[0.3, 0.09, 0.62], [0.24, 0.1, 0.84], [-0.24, 0.1, 0.84], [-0.3, 0.09, 0.62]], 0.016, 0.016, METAL, 8, 18));
  add(bar([[0.56, 0.16, -0.66], [0.5, 0.16, -0.8], [-0.5, 0.16, -0.8], [-0.56, 0.16, -0.66]], 0.024, 0.024, DARK, 8, 18));
  // the pedals
  for (const side of [1, -1]) add(bar([[side * 0.14, 0.09, 0.56], [side * 0.14, 0.24, 0.6]], 0.018, 0.012, METAL, 6));
}

function bodywork(add, sticker) {
  // the nose: a wedge across the front, ahead of the wheels
  const nose = [[0.69, 0.33, 0.085, 0.18], [0.77, 0.39, 0.07, 0.15], [0.86, 0.36, 0.035, 0.105]]
    .map(([z, a, b, y]) => oval(0, y, z, a, b, 5, 20));
  add(skin(nose, BODY), [([x]) => 0.07 - Math.abs(x), ACCENT]);
  add(cap(nose[0], DARK));
  add(cap(nose.at(-1), BODY));
  // the panel in front of the wheel, leaning back, with the number on it
  const panel = (x, y) => [x, y, 0.56 - (y - 0.2) * 0.45];
  add(plate([[-0.13, 0.17], [0.13, 0.17], [0.155, 0.36], [0.1, 0.46], [-0.1, 0.46], [-0.155, 0.36]], (x, y, t) => {
    const [px, py, pz] = panel(x, y);
    return [px, py, pz + t];
  }, 0.02, BODY));
  const { NUMBER, WORDMARK } = sticker.kinds;
  sticker.add(NUMBER, false, (s, t) => {
    const [x, y, z] = panel(-0.1 + 0.2 * s, 0.25 + 0.15 * t);
    return [x, y, z + 0.014];
  });
  // the side pods
  for (const side of [1, -1]) {
    const pod = [[-0.34, 0.075, 0.075], [-0.28, 0.1, 0.095], [0.2, 0.095, 0.09], [0.3, 0.06, 0.055]]
      .map(([z, a, b]) => oval(side * 0.5, 0.155, z, a, b, 4, 20));
    add(skin(pod, BODY), [([, y]) => y - 0.215, ACCENT]);
    add(cap(pod[0], DARK));
    add(cap(pod.at(-1), ACCENT));
    // along the outside, read the way you pass it
    sticker.add(WORDMARK, false, (s, t) => [side * 0.601, 0.11 + 0.085 * t, side > 0 ? 0.2 - 0.46 * s : -0.26 + 0.46 * s], 1, 2);
  }
}

// the seat, and the engine on the driver's right with its pipe
function machinery(add) {
  const shell = [[-0.14, 0.1, -0.02], [-0.3, 0.12, -0.1], [-0.36, 0.3, -0.26], [-0.4, 0.5, -0.36]]
    .map(([z, y], i) => [[0.2 - i * 0.015, y + 0.12, z + 0.06], [0.17, y, z], [-0.17, y, z], [-0.2 + i * 0.015, y + 0.12, z + 0.06]]);
  for (let i = 0; i + 1 < shell.length; i++) {
    for (let j = 0; j < 3; j++) add([[shell[i][j], shell[i + 1][j], shell[i + 1][j + 1], DARK], [shell[i][j], shell[i + 1][j + 1], shell[i][j + 1], DARK]]);
  }
  add(solid(new THREE.BoxGeometry(0.17, 0.2, 0.22).translate(-0.3, 0.24, -0.29), DARK));
  for (let i = 0; i < 5; i++) add(solid(new THREE.BoxGeometry(0.2, 0.012, 0.19).translate(-0.3, 0.355 + i * 0.022, -0.29), METAL)); // cooling fins
  add(solid(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 14).rotateX(Math.PI / 2).translate(-0.3, 0.3, -0.14), ACCENT));
  add(bar([[-0.3, 0.33, -0.4], [-0.33, 0.33, -0.55], [-0.25, 0.3, -0.7], [-0.05, 0.28, -0.74]], 0.034, 0.034, METAL, 8, 18));
  add(bar([[-0.05, 0.28, -0.74], [0.24, 0.27, -0.72]], 0.052, 0.052, METAL, 10)); // silencer
  add(solid(new THREE.BoxGeometry(0.075, 0.045, 0.03).translate(0, 0.19, -0.82), LAMP));
}

function driver(add) {
  add(ball([0, 0.42, -0.24], [0.17, 0.21, 0.13], ACCENT, 10, 16), [([x]) => 0.045 - Math.abs(x), BODY]); // chest
  add(ball([0, 0.24, -0.17], [0.15, 0.09, 0.15], DARK, 8, 14)); // hips
  for (const side of [1, -1]) {
    add(bar([[side * 0.09, 0.24, -0.12], [side * 0.17, 0.33, 0.18], [side * 0.14, 0.19, 0.5]], 0.062, 0.062, ACCENT, 8, 12)); // legs
    add(ball([side * 0.14, 0.2, 0.545], [0.045, 0.07, 0.055], DARK, 8, 10)); // boots
    add(bar([[side * 0.18, 0.54, -0.24], [side * 0.27, 0.39, -0.06], [side * 0.13, 0.47, 0.1]], 0.042, 0.042, ACCENT, 8, 12)); // arms
  }
}

function helmet(add) {
  add(ball([0, 0.75, -0.24], [0.13, 0.135, 0.145], HELMET, 16, 24),
    [([x, y]) => Math.min(0.03 - Math.abs(x), y - 0.79), BODY],
    [([, y, z]) => Math.min(y - 0.725, 0.79 - y, z + 0.2), GLASS],
    [([, y]) => 0.665 - y, DARK]);
}

function steering(material) {
  const hub = new THREE.Vector3(0, 0.47, 0.14), lean = 0.62;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 24 }, (_, i) => place(0.13 * Math.cos((i / 24) * 2 * Math.PI), 0.115 * Math.sin((i / 24) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.017, 0.017, DARK, 8, 48));
  wheel.add(bar([place(-0.13, 0), place(0.13, 0)], 0.014, 0.008, METAL, 6));
  wheel.add(solid(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12).rotateX(Math.PI / 2 - lean), ACCENT));
  wheel.add(bar([place(0, 0, 0.01), place(0, 0, 0.3)], 0.012, 0.012, METAL, 6));
  for (const side of [1, -1]) wheel.add(ball(place(side * 0.125, 0.015, 0.012), [0.03, 0.04, 0.034], DARK, 8, 10)); // gloves
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

// a slick as wide as it is tall, on a small deep wheel
function tyre({ side, radius: r, half: w }) {
  const mesh = sculpt();
  const rubber = [[-w + 0.006, r * 0.56], [-w - 0.006, r * 0.72], [-w - 0.006, r * 0.9], [-w + 0.012, r - 0.004], [0, r], [w - 0.012, r - 0.004],
    [w + 0.006, r * 0.9], [w + 0.006, r * 0.72], [w - 0.006, r * 0.56]];
  mesh.add(turned(side, rubber, 28, (i, j) => {
    if (j === 2 || j === 5) return BODY; // a line round each shoulder, or the tyre is lost on the road
    return j === 6 && i % 14 < 7 && i % 2 ? ACCENT : TYRE; // lettering, which shows the spin
  }));
  const rim = [[w - 0.006, r * 0.56], [w, r * 0.52], [w - 0.02, r * 0.46], [w - 0.035, r * 0.2], [w - 0.02, 0]];
  mesh.add(turned(side, rim, 24, (i, j) => (j === 2 && i % 4 === 0 ? DARK : HUB)));
  mesh.add(turned(side, [[w - 0.02, 0.03], [w + 0.012, 0.022], [w + 0.014, 0]], 6, METAL));
  return mesh.geometry();
}

const upright = ({ side, half: w }) => {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.02, 0], [-w - 0.02, 0.03], [-w + 0.004, 0.045]], 12, DARK));
  return mesh.geometry();
};

/** The kart's pieces, in the shape car.js puts cars together from. */
export function kartKit({ material, sticker }) {
  const shell = sculpt(), lid = sculpt();
  frame(shell.add);
  bodywork(shell.add, sticker);
  machinery(shell.add);
  driver(shell.add);
  helmet(lid.add);
  const head = new THREE.Mesh(lid.geometry(), material);
  const controls = steering(material);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), head, controls.mesh],
    wheels: WHEELS,
    tyre,
    upright,
    lamps: [[0, 0.19, -0.84]],
    shadow: [[0, 0, 0.95, 1.7, 0.55, 10], [0, 0.82, 0.8, 0.14, 0.3, 8]],
    steer: (amount) => controls.turn(amount * 1.4),
    cockpit(on) {
      head.visible = !on;
    },
  };
}
