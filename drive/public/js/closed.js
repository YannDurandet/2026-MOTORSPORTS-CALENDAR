// The closed cars: GT, stock, prototype and rally, each lofted from a few measurements. All four
// are original shapes, not copies of anyone's. Metres, nose toward +z, +x the car's left (where the
// driver sits), tyres on y = 0.
import * as THREE from 'three';
import { BODY, ACCENT, DARK, HUB, HELMET, GLASS, METAL, LAMP, LIGHT, grid, skin, cap, oval, ball, plate, bar, wing, span, spline, sculpt, quad } from './shapes.js';

const deg = Math.PI / 180;

/*
 * A design: where the wheels go; `body`, rows of [z, half width, underside, top of the middle, top
 * over the wheels], tail first; and `house`, the cabin: where the windscreen starts (zw0, y0), the
 * roof runs (zw1 to zr, at `roof`) and the rear screen ends (zt, yt), and its half widths.
 */
const DESIGNS = {
  gt: {
    wheels: { front: 1.36, rear: -1.34, x: 0.84, radius: [0.34, 0.355], half: [0.15, 0.175] },
    body: [
      [-2.25, 0.82, 0.34, 0.8, 0.82], [-2.12, 0.93, 0.2, 0.87, 0.9], [-1.75, 0.995, 0.12, 0.89, 0.96], [-1.34, 1.01, 0.1, 0.89, 0.98],
      [-0.85, 0.94, 0.1, 0.85, 0.91], [-0.2, 0.91, 0.1, 0.82, 0.82], [0.5, 0.92, 0.1, 0.82, 0.83], [0.95, 0.955, 0.1, 0.8, 0.86],
      [1.36, 0.995, 0.1, 0.73, 0.87], [1.75, 0.965, 0.1, 0.65, 0.8], [2.1, 0.89, 0.11, 0.53, 0.66], [2.3, 0.77, 0.16, 0.42, 0.52],
    ],
    house: { zw0: 0.74, zw1: 0.04, zr: -0.64, zt: -1.45, y0: 0.82, yt: 0.89, roof: 1.27, w0: 0.78, w1: 0.56 },
    door: 0.64, // the number's height, clear of the stripe
    driver: 0.33,
    lamps: [[0.58, 0.77, -2.33], [-0.58, 0.77, -2.33]],
    shadow: [[0, 0, 1.9, 4.4, 0.6, 18], [0, 2.2, 1.6, 0.5, 0.3, 10]],
  },
  stock: {
    wheels: { front: 1.46, rear: -1.46, x: 0.87, radius: [0.36, 0.36], half: [0.16, 0.17] },
    body: [
      [-2.5, 0.9, 0.34, 0.96, 0.96], [-2.35, 0.97, 0.22, 0.99, 1.0], [-1.95, 1.01, 0.14, 1.0, 1.02], [-1.46, 1.03, 0.12, 1.0, 1.02],
      [-0.8, 1.0, 0.12, 0.95, 0.97], [0, 0.99, 0.12, 0.93, 0.93], [0.85, 1.0, 0.12, 0.93, 0.93], [1.46, 1.03, 0.12, 0.89, 0.95],
      [2.0, 1.0, 0.12, 0.82, 0.88], [2.32, 0.93, 0.13, 0.73, 0.78], [2.5, 0.83, 0.2, 0.58, 0.62],
    ],
    house: { zw0: 0.88, zw1: 0.12, zr: -0.82, zt: -1.62, y0: 0.93, yt: 0.99, roof: 1.43, w0: 0.85, w1: 0.64 },
    door: 0.6,
    driver: 0.38,
    lamps: [[0.6, 0.83, -2.58], [-0.6, 0.83, -2.58]],
    shadow: [[0, 0, 1.95, 4.9, 0.6, 18], [0, 2.4, 1.7, 0.5, 0.3, 10]],
  },
  prototype: {
    wheels: { front: 1.55, rear: -1.45, x: 0.86, radius: [0.34, 0.355], half: [0.165, 0.2] },
    body: [
      [-2.35, 0.9, 0.2, 0.55, 0.7], [-2.1, 1.0, 0.1, 0.57, 0.77], [-1.45, 1.01, 0.08, 0.6, 0.82], [-0.85, 0.99, 0.08, 0.58, 0.68],
      [-0.2, 0.97, 0.08, 0.55, 0.6], [0.55, 0.97, 0.08, 0.54, 0.62], [1.05, 0.99, 0.08, 0.5, 0.74], [1.55, 1.01, 0.08, 0.43, 0.8],
      [2.0, 0.99, 0.08, 0.34, 0.7], [2.3, 0.93, 0.09, 0.26, 0.48], [2.48, 0.82, 0.11, 0.18, 0.27],
    ],
    house: { zw0: 1.05, zw1: 0.12, zr: -0.42, zt: -1.3, y0: 0.55, yt: 0.64, roof: 1.05, w0: 0.52, w1: 0.31 },
    door: 0.5, // over the sill's name: the body is low
    driver: 0.17,
    lamps: [[0.68, 0.63, -2.42], [-0.68, 0.63, -2.42]],
    shadow: [[0, 0.05, 1.95, 4.7, 0.62, 16], [0, 2.3, 1.7, 0.5, 0.3, 10]],
  },
  // a short, tall hatchback on chunky tyres
  rally: {
    wheels: { front: 1.3, rear: -1.25, x: 0.78, radius: [0.33, 0.33], half: [0.135, 0.135] },
    body: [
      [-2.02, 0.8, 0.44, 0.98, 1.0], [-1.9, 0.89, 0.3, 1.0, 1.03], [-1.6, 0.92, 0.22, 1.0, 1.03], [-1.25, 0.94, 0.19, 0.99, 1.05],
      [-0.8, 0.87, 0.17, 0.97, 0.99], [0, 0.85, 0.17, 0.95, 0.95], [0.8, 0.87, 0.17, 0.93, 0.95], [1.3, 0.94, 0.17, 0.87, 0.98],
      [1.7, 0.9, 0.18, 0.81, 0.91], [2.0, 0.86, 0.2, 0.73, 0.79], [2.1, 0.79, 0.28, 0.62, 0.66],
    ],
    house: { zw0: 0.78, zw1: 0.22, zr: -1.5, zt: -1.95, y0: 0.94, yt: 1.02, roof: 1.46, w0: 0.79, w1: 0.66 },
    door: 0.58,
    driver: 0.36,
    lamps: [[0.68, 0.84, -2.08], [-0.68, 0.84, -2.08]],
    shadow: [[0, 0, 1.85, 4.2, 0.6, 18], [0, 1.95, 1.6, 0.5, 0.3, 10]],
  },
  // a low, wide coupe on fat rear tyres, built to be thrown into a slide
  drift: {
    wheels: { front: 1.45, rear: -1.4, x: 0.85, radius: [0.34, 0.36], half: [0.17, 0.19] },
    body: [
      [-2.3, 0.78, 0.3, 0.62, 0.66], [-2.18, 0.9, 0.16, 0.72, 0.78], [-1.8, 1.0, 0.1, 0.78, 0.86], [-1.4, 1.02, 0.09, 0.8, 0.9],
      [-0.9, 0.96, 0.09, 0.78, 0.84], [-0.3, 0.93, 0.09, 0.74, 0.76], [0.4, 0.94, 0.09, 0.74, 0.78], [0.95, 0.97, 0.09, 0.72, 0.8],
      [1.45, 1.0, 0.09, 0.68, 0.82], [1.85, 0.96, 0.1, 0.6, 0.74], [2.2, 0.86, 0.12, 0.5, 0.62], [2.35, 0.74, 0.18, 0.42, 0.5],
    ],
    house: { zw0: 0.78, zw1: 0.1, zr: -0.7, zt: -1.5, y0: 0.76, yt: 0.82, roof: 1.18, w0: 0.8, w1: 0.58 },
    door: 0.55,
    driver: 0.34,
    lamps: [[0.62, 0.62, -2.38], [-0.62, 0.62, -2.38]],
    shadow: [[0, 0, 1.9, 4.6, 0.6, 18], [0, 2.3, 1.6, 0.5, 0.3, 10]],
  },
};

const mirror = (half) => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];

// The lower body at z: a ring from the keel round the side and over the top, the wheel arches
// cut up into its sides.
function sections(design) {
  const at = spline(design.body);
  const { wheels } = design;
  const arches = [[wheels.front, wheels.radius[0], wheels.half[0]], [wheels.rear, wheels.radius[1], wheels.half[1]]];
  const inner = wheels.x - Math.max(...wheels.half) - 0.04;
  function half(z) {
    const [w, base, mid, over] = at(z);
    let low = base;
    for (const [zc, r] of arches) {
      const reach = r + 0.075, d = z - zc;
      if (Math.abs(d) < reach) low = Math.max(low, r + Math.sqrt(reach * reach - d * d));
    }
    low = Math.min(low, over - 0.07);
    const belly = Math.max(low + 0.035, base + (over - base) * 0.55);
    return [
      [0, base], [inner, base], [inner + 0.012, low], [w * 0.965, low + 0.004], [w, belly],
      [w * 0.968, Math.max(belly + 0.008, over - 0.075)], [w * 0.875, over - 0.014], [w * 0.64, Math.max(over - 0.05, mid - 0.004)], [w * 0.32, mid + 0.008], [0, mid + 0.014],
    ];
  }
  const zs = new Set(design.body.map(([z]) => z));
  const [first, last] = [design.body[0][0], design.body.at(-1)[0]];
  for (const [zc, r] of arches) {
    for (const k of [-1.04, -0.98, -0.85, -0.6, -0.3, 0, 0.3, 0.6, 0.85, 0.98, 1.04]) {
      const z = zc + (r + 0.075) * k;
      if (z > first && z < last) zs.add(z);
    }
  }
  const sorted = [...zs].sort((a, b) => a - b);
  const ring = (z) => mirror(half(z)).map(([x, y]) => [x, y, z]);
  // how far out the side of the body is at height y, so that a sticker can lie on it
  const flank = (z, y) => {
    const side = half(z).slice(3, 7);
    for (let i = 0; i + 1 < side.length; i++) {
      const [ax, ay] = side[i], [bx, by] = side[i + 1];
      if (y <= by) return ax + (bx - ax) * Math.min(1, Math.max(0, (y - ay) / Math.max(1e-6, by - ay)));
    }
    return side.at(-1)[0];
  };
  return { zs: sorted, ring, flank, at };
}

// Paint by where a segment sits round the ring: the underside and the inside of the arches dark.
const bodyPaint = (n) => (i, j) => (j < 3 || j >= n - 3 ? DARK : BODY);

function lowerBody(design, add, livery) {
  const body = sections(design);
  const rings = body.zs.map(body.ring);
  add(skin(rings, bodyPaint(rings[0].length)), ...livery);
  add(cap(rings[0], DARK));
  add(cap(rings.at(-1), DARK));
  return body;
}

// The cabin: pillars and roof in the car's paint, the glass apart so the driver's view can take
// it out.
function cabin(design, add, glass, livery) {
  const h = design.house;
  const lerp = (a, b, t) => a + (b - a) * t;
  const screen = (z0, y0, z1, y1, w0, w1, bulge) => grid(4, 8, (i, j) => {
    const u = i / 4, v = j / 4 - 1;
    return [v * lerp(w0, w1, u), lerp(y0, y1, u) + 0.015 * Math.sin(Math.PI * u), lerp(z0, z1, u) + bulge * (1 - v * v) * Math.sin(Math.PI * (0.15 + u * 0.7))];
  }, GLASS);
  glass(screen(h.zw0, h.y0, h.zw1, h.roof, h.w0, h.w1, 0.09));
  glass(screen(h.zt, h.yt, h.zr, h.roof, h.w0 * 0.94, h.w1, -0.06));
  // a band across the top of the windscreen
  glass(grid(1, 8, (i, j) => {
    const u = i ? 0.99 : 0.8, v = j / 4 - 1;
    return [v * lerp(h.w0, h.w1, u), lerp(h.y0, h.roof, u) + 0.016 * Math.sin(Math.PI * u) + 0.006, lerp(h.zw0, h.zw1, u) + 0.09 * (1 - v * v) * Math.sin(Math.PI * (0.15 + u * 0.7)) + 0.004];
  }, ACCENT));
  // the roof, a gentle dome
  add(grid(6, 8, (i, j) => {
    const u = i / 6, v = j / 4 - 1;
    return [v * h.w1, h.roof + 0.05 * (1 - v * v) * (0.7 + 0.3 * Math.sin(Math.PI * u)) - 0.004, lerp(h.zw1, h.zr, u)];
  }, BODY), ...livery);
  const mid = (h.zw1 + h.zr) / 2;
  for (const side of [1, -1]) {
    const a = [side * h.w0, h.y0, h.zw0], b = [side * h.w1, h.roof, h.zw1], c = [side * h.w1, h.roof, h.zr], d = [side * h.w0 * 0.94, h.yt, h.zt];
    const am = [side * h.w0 * 0.985, lerp(h.y0, h.yt, 0.55), mid], bm = [side * h.w1, h.roof + 0.004, mid];
    glass([...quad(a, am, bm, b, GLASS), ...quad(am, d, c, bm, GLASS)]);
    for (const [from, to, thick] of [[a, b, 0.024], [b, c, 0.026], [c, d, 0.034], [am, bm, 0.024]]) add(bar([from, to], thick, thick, BODY, 6));
    add(bar([a, am, d], 0.02, 0.018, DARK, 5, 16)); // the belt line
  }
  add(bar([[h.w1, h.roof, h.zw1], [0, h.roof + 0.045, h.zw1 + 0.02], [-h.w1, h.roof, h.zw1]], 0.024, 0.022, BODY, 6, 12));
  add(bar([[h.w1, h.roof, h.zr], [0, h.roof + 0.045, h.zr - 0.02], [-h.w1, h.roof, h.zr]], 0.024, 0.022, BODY, 6, 12));
}

/* ---- what the driver sees: dashboard, wheel, hands ---- */

function interior(design, add) {
  const h = design.house, x = design.driver;
  const dash = h.y0 + 0.02;
  add(plate([[-h.w0 * 0.92, h.zw0 - 0.02], [h.w0 * 0.92, h.zw0 - 0.02], [h.w0 * 0.94, h.zw0 - 0.22], [-h.w0 * 0.94, h.zw0 - 0.22]], (u, z, w) => [u, dash + w, z], 0.02, DARK));
  add(plate([[x - 0.13, h.zw0 - 0.23], [x + 0.13, h.zw0 - 0.23], [x + 0.13, h.zw0 - 0.33], [x - 0.13, h.zw0 - 0.33]], (u, z, w) => [u, dash + 0.035 + w, z], 0.012, DARK));
  add(plate([[x - 0.09, dash + 0.06], [x + 0.09, dash + 0.06], [x + 0.09, dash + 0.11], [x - 0.09, dash + 0.11]], (u, y, w) => [u, y, h.zw0 - 0.27 + w], 0.008, HUB)); // the screen
  // mirror, seat back and the cage behind
  add(plate([[-0.065, h.roof - 0.115], [0.065, h.roof - 0.115], [0.072, h.roof - 0.07], [-0.072, h.roof - 0.07]], (u, y, w) => [u, y, h.zw1 + 0.24 + w], 0.025, DARK));
  add(bar([[-h.w1 * 0.9, h.y0, h.zr + 0.12], [-h.w1 * 0.8, h.roof - 0.06, h.zr + 0.08], [0, h.roof - 0.03, h.zr + 0.08], [h.w1 * 0.8, h.roof - 0.06, h.zr + 0.08], [h.w1 * 0.9, h.y0, h.zr + 0.12]], 0.022, 0.022, METAL, 6, 24));
}

// a steering wheel the driver's hands turn
function steering(design, material) {
  const h = design.house, x = design.driver;
  const hub = new THREE.Vector3(x, h.y0 + 0.035, h.zw0 - 0.48);
  const lean = 0.35;
  const column = new THREE.Vector3(0, Math.sin(lean), -Math.cos(lean));
  const place = (u, v, w = 0) => [u, v * Math.cos(lean) + w * Math.sin(lean), v * Math.sin(lean) - w * Math.cos(lean)];
  const wheel = sculpt();
  const ring = Array.from({ length: 20 }, (_, i) => place(0.155 * Math.cos((i / 20) * 2 * Math.PI), 0.13 * Math.sin((i / 20) * 2 * Math.PI)));
  wheel.add(bar([...ring, ring[0]], 0.022, 0.022, DARK, 6, 40));
  wheel.add(bar([place(-0.15, 0), place(0.15, 0)], 0.018, 0.012, DARK, 6));
  wheel.add(bar([place(0, 0), place(0, -0.12)], 0.018, 0.012, DARK, 6));
  wheel.add(bar([place(-0.03, 0.13), place(0.03, 0.13)], 0.024, 0.024, ACCENT, 6)); // straight ahead
  wheel.add(plate([[-0.06, -0.035], [0.06, -0.035], [0.06, 0.035], [-0.06, 0.035]], (u, v, w) => place(u, v, w + 0.01), 0.02, ACCENT));
  for (const side of [1, -1]) {
    wheel.add(ball(place(side * 0.14, 0.045, 0.02), [0.034, 0.045, 0.036], ACCENT, 8, 10));
    wheel.add(bar([place(side * 0.145, 0.03, 0.035), place(side * 0.158, 0.012, 0.105)], 0.024, 0.024, DARK, 8)); // cuffs
  }
  const mesh = new THREE.Mesh(wheel.geometry(), material);
  mesh.position.copy(hub);
  return { mesh, turn: (angle) => mesh.quaternion.setFromAxisAngle(column, angle) };
}

/* ---- each design's own parts ---- */

const flatFront = (z, outline, paint) => plate(outline, (u, v, w) => [u, v, z + w], 0.016, paint);
const both = (make) => [1, -1].flatMap(make);

function gtParts(design, add, sticker, body) {
  // splitter, skirts and diffuser
  add(plate([[0.55, 2.42], [0.92, 2.14], [0.94, 1.85], [0.3, 1.9], [-0.3, 1.9], [-0.94, 1.85], [-0.92, 2.14], [-0.55, 2.42]], (x, z, w) => [x, 0.085 + w, z], 0.028, DARK));
  add(bar([[0.92, 0.095, 2.14], [0.55, 0.095, 2.42], [-0.55, 0.095, 2.42], [-0.92, 0.095, 2.14]], 0.012, 0.012, ACCENT, 5, 18));
  for (const side of [1, -1]) add(bar([[side * 0.91, 0.13, 0.92], [side * 0.9, 0.12, 0], [side * 0.93, 0.13, -0.92]], 0.035, 0.028, DARK, 6, 12));
  for (const x of [-0.55, -0.2, 0.2, 0.55]) add(plate([[-1.7, 0.1], [-2.28, 0.3], [-2.28, 0.34], [-1.7, 0.14]], (z, y, w) => [Math.sign(x) * (Math.abs(x) + w), y, z], 0.014, DARK));
  // the big wing on swan necks
  add(wing(span(-0.95, 0.95, 12).map((x) => [x, 1.2 - 0.02 * (x / 0.95) ** 2, -2.02, 0.34, 9 * deg]), BODY));
  for (const side of [1, -1]) {
    add(plate([[-1.98, 1.26], [-2.36, 1.3], [-2.4, 1.06], [-2.02, 1.08]], (z, y, w) => [side * (0.955 + w), y, z], 0.022, ACCENT));
    add(bar([[side * 0.42, 0.86, -1.9], [side * 0.42, 1.24, -2.02], [side * 0.42, 1.245, -2.14]], 0.014, 0.034, DARK, 6, 10));
    // headlights, tail lights and mirrors
    add(flatFront(2.31, [[side * 0.44, 0.37], [side * 0.68, 0.4], [side * 0.66, 0.47], [side * 0.46, 0.455]], LIGHT));
    add(flatFront(-2.265, [[side * 0.4, 0.74], [side * 0.76, 0.75], [side * 0.75, 0.79], [side * 0.4, 0.78]], LAMP));
    add(bar([[side * 0.8, 0.9, 0.62], [side * 1.0, 0.96, 0.58]], 0.016, 0.012, DARK, 5));
    add(skin([oval(side * 1.04, 0.97, 0.63, 0.085, 0.052, 3, 14), oval(side * 1.04, 0.97, 0.52, 0.08, 0.048, 3, 14)], ACCENT));
    add(cap(oval(side * 1.04, 0.97, 0.63, 0.085, 0.052, 3, 14), ACCENT));
    add(cap(oval(side * 1.04, 0.97, 0.52, 0.08, 0.048, 3, 14), GLASS));
    add(skin([0.9, 0.62].map((z) => oval(side * 0.94, 0.62, z, 0.02, 0.09, 4, 10)), DARK)); // side vent, behind the front wheel
    // exhaust
    add(skin([[-2.2, 0.06], [-2.3, 0.062]].map(([z, r]) => oval(side * 0.14, 0.34, z, r, r, 2, 12)), METAL));
    add(cap(oval(side * 0.14, 0.34, -2.28, 0.05, 0.05, 2, 12), DARK));
  }
  add(flatFront(2.315, [[-0.36, 0.22], [0.36, 0.22], [0.32, 0.34], [-0.32, 0.34]], DARK)); // grille
  decorate(design, sticker, body, { rearZ: -2.262, rearY: 0.5, badge: (side) => [side * 0.975, 1.1, -2.04, -2.34] });
}

function stockParts(design, add, sticker, body) {
  add(plate([[0.9, 2.56], [0.96, 2.3], [-0.96, 2.3], [-0.9, 2.56]], (x, z, w) => [x, 0.14 + w, z], 0.03, DARK)); // front valance
  for (const side of [1, -1]) add(bar([[side * 0.99, 0.14, 1.02], [side * 0.99, 0.13, -1.02]], 0.03, 0.026, ACCENT, 6, 4));
  // the blade across the boot lid
  add(plate([[0.93, 0.98], [-0.93, 0.98], [-0.9, 1.13], [0.9, 1.13]], (x, y, w) => [x, y, -2.47 + (y - 0.98) * -0.3 + w], 0.02, DARK));
  for (const side of [1, -1]) {
    add(flatFront(2.51, [[side * 0.38, 0.45], [side * 0.7, 0.46], [side * 0.7, 0.55], [side * 0.38, 0.54]], LIGHT));
    add(flatFront(-2.51, [[side * 0.36, 0.78], [side * 0.82, 0.78], [side * 0.82, 0.88], [side * 0.36, 0.88]], LAMP));
    add(skin([[-2.45, 0.07], [-2.54, 0.072]].map(([z, r]) => oval(side * 0.55, 0.3, z, r, r * 0.8, 2, 12)), METAL));
    // window nets and the roof flaps
    add(plate([[-0.55, 1.405], [-0.2, 1.405], [-0.2, 1.425], [-0.55, 1.425]], (z, y, w) => [side * (0.36 + w), y + 0.06, z], 0.16, DARK));
  }
  add(flatFront(2.515, [[-0.3, 0.3], [0.3, 0.3], [0.3, 0.43], [-0.3, 0.43]], DARK));
  decorate(design, sticker, body, { rearZ: -2.512, rearY: 0.52, badge: (side) => [side * 1.035, 0.68, -1.86, -2.3], sillInBody: true });
}

function prototypeParts(design, add, sticker, body) {
  add(plate([[0.62, 2.6], [1.0, 2.34], [0.99, 2.0], [-0.99, 2.0], [-1.0, 2.34], [-0.62, 2.6]], (x, z, w) => [x, 0.065 + w, z], 0.026, DARK));
  add(bar([[1.0, 0.075, 2.34], [0.62, 0.075, 2.6], [-0.62, 0.075, 2.6], [-1.0, 0.075, 2.34]], 0.012, 0.012, ACCENT, 5, 18));
  for (const x of [-0.6, -0.22, 0.22, 0.6]) add(plate([[-1.75, 0.08], [-2.42, 0.33], [-2.42, 0.37], [-1.75, 0.12]], (z, y, w) => [Math.sign(x) * (Math.abs(x) + w), y, z], 0.014, DARK));
  // the shark fin from the roof back to the wing
  add(plate([[-0.38, 1.07], [-2.3, 1.03], [-2.36, 0.62], [-1.3, 0.62]], (z, y, w) => [w, y, z], 0.03, ACCENT));
  add(wing(span(-0.98, 0.98, 12).map((x) => [x, 0.99, -2.1, 0.33, 10 * deg]), BODY));
  for (const side of [1, -1]) {
    add(plate([[-2.02, 1.08], [-2.48, 1.1], [-2.46, 0.72], [-2.2, 0.62]], (z, y, w) => [side * (0.99 + w), y, z], 0.025, ACCENT));
    add(bar([[side * 0.5, 0.6, -2.0], [side * 0.5, 1.02, -2.2]], 0.018, 0.035, DARK, 6));
    // tall thin lamps on the leading edge of each front wheel arch
    add(bar([[side * 0.82, 0.62, 2.14], [side * 0.86, 0.44, 2.335]], 0.035, 0.012, LIGHT, 6));
    add(flatFront(-2.362, [[side * 0.5, 0.6], [side * 0.86, 0.62], [side * 0.86, 0.66], [side * 0.5, 0.64]], LAMP));
    add(bar([[side * 0.5, 0.7, 0.75], [side * 0.72, 0.82, 0.72]], 0.014, 0.01, DARK, 5)); // mirrors
    add(skin([oval(side * 0.75, 0.83, 0.76, 0.07, 0.035, 3, 12), oval(side * 0.75, 0.83, 0.68, 0.066, 0.032, 3, 12)], ACCENT));
    add(cap(oval(side * 0.75, 0.83, 0.68, 0.066, 0.032, 3, 12), GLASS));
    add(skin([[-2.3, 0.05], [-2.4, 0.052]].map(([z, r]) => oval(side * 0.12, 0.23, z, r, r, 2, 12)), METAL)); // under the name
  }
  decorate(design, sticker, body, { rearZ: -2.362, rearY: 0.39, badge: (side) => [side * 1.008, 0.83, -2.1, -2.42] });
}

function rallyParts(design, add, sticker, body) {
  const { wheels } = design;
  // bumpers, the lip under the front one and the sills
  add(plate([[0.6, 2.2], [0.86, 2.06], [0.87, 1.9], [-0.87, 1.9], [-0.86, 2.06], [-0.6, 2.2]], (x, z, w) => [x, 0.19 + w, z], 0.03, DARK));
  add(bar([[0.86, 0.2, 2.06], [0.6, 0.2, 2.2], [-0.6, 0.2, 2.2], [-0.86, 0.2, 2.06]], 0.014, 0.014, ACCENT, 5, 18));
  for (const side of [1, -1]) add(bar([[side * 0.87, 0.19, 0.86], [side * 0.86, 0.19, 0], [side * 0.87, 0.19, -0.8]], 0.04, 0.035, DARK, 6, 12));
  // flared arches, and mud flaps behind all four wheels
  for (const [zc, r] of [[wheels.front, wheels.radius[0]], [wheels.rear, wheels.radius[1]]]) {
    const reach = r + 0.085;
    for (const side of [1, -1]) {
      add(bar(span(8, 172, 8).map((a) => {
        const z = zc + reach * Math.cos(a * deg), y = r + reach * Math.sin(a * deg);
        return [side * (body.flank(z, y) + 0.012), y, z];
      }), 0.045, 0.028, DARK, 6, 24));
      add(flatFront(zc - r - 0.16, [[side * 0.66, 0.07], [side * 0.93, 0.07], [side * 0.92, 0.38], [side * 0.68, 0.38]], DARK));
    }
  }
  // four lamps across the nose for the night stages
  add(bar([[0.58, 0.83, 1.9], [-0.58, 0.83, 1.9]], 0.022, 0.022, DARK, 5));
  for (const x of [-0.45, -0.15, 0.15, 0.45]) {
    const rim = (z, r) => oval(x, 0.93, z, r, r, 2, 14);
    add(skin([rim(1.86, 0.09), rim(1.97, 0.115)], DARK));
    add(cap(rim(1.86, 0.09), DARK));
    add(cap(rim(1.97, 0.115), ACCENT));
    add(cap(rim(1.975, 0.092), LIGHT));
  }
  // the spoiler over the back window on its end plates, a lip below it, and a scoop on the roof
  add(wing(span(-0.74, 0.74, 10).map((x) => [x, 1.53, -1.44, 0.4, 13 * deg]), ACCENT));
  for (const side of [1, -1]) add(plate([[-1.4, 1.42], [-1.52, 1.56], [-1.9, 1.66], [-1.82, 1.5]], (z, y, w) => [side * (0.73 + w), y, z], 0.03, BODY));
  add(plate([[0.84, -2.0], [-0.84, -2.0], [-0.82, -2.14], [0.82, -2.14]], (x, z, w) => [x, 1.02 + w, z], 0.035, DARK));
  add(plate([[0.14, 0.14], [-0.14, 0.14], [-0.11, -0.2], [0.11, -0.2]], (x, z, w) => [x, 1.545 + w, z], 0.07, DARK));
  for (const side of [1, -1]) {
    add(flatFront(2.11, [[side * 0.42, 0.5], [side * 0.7, 0.5], [side * 0.68, 0.61], [side * 0.44, 0.61]], LIGHT));
    add(flatFront(-2.025, [[side * 0.55, 0.74], [side * 0.8, 0.74], [side * 0.8, 0.94], [side * 0.55, 0.94]], LAMP));
    add(bar([[side * 0.8, 0.96, 0.62], [side * 0.98, 1.04, 0.56]], 0.016, 0.012, DARK, 5)); // mirrors
    add(skin([oval(side * 1.02, 1.05, 0.6, 0.08, 0.06, 3, 12), oval(side * 1.02, 1.05, 0.5, 0.075, 0.055, 3, 12)], ACCENT));
    add(cap(oval(side * 1.02, 1.05, 0.6, 0.08, 0.06, 3, 12), ACCENT));
    add(cap(oval(side * 1.02, 1.05, 0.5, 0.075, 0.055, 3, 12), GLASS));
  }
  add(flatFront(2.112, [[-0.36, 0.42], [0.36, 0.42], [0.36, 0.62], [-0.36, 0.62]], DARK)); // grille
  add(skin([[-1.98, 0.075], [-2.1, 0.08]].map(([z, r]) => oval(-0.5, 0.3, z, r, r, 2, 12)), METAL));
  add(cap(oval(-0.5, 0.3, -2.08, 0.062, 0.062, 2, 12), DARK));
  decorate(design, sticker, body, { rearZ: -2.03, rearY: 0.56, badge: (side) => [side * 0.935, 0.79, -1.6, -1.94] });
}

// The number on the doors and the roof, the name along the sills and across the back, and the
// sponsor's plate on the rear corners.
function decorate(design, sticker, body, { rearZ, rearY, badge, sillInBody = false }) {
  const h = design.house;
  const { NUMBER, WORDMARK, BADGE } = sticker.kinds;
  for (const side of [1, -1]) {
    sticker.add(NUMBER, false, (s, t) => {
      const z = side > 0 ? 0.32 - 0.48 * s : -0.16 + 0.48 * s, y = design.door - 0.1 + 0.27 * t;
      return [side * (body.flank(z, y) + 0.012), y, z];
    }, 6, 4);
    // the sills' name in the body colour where the lower half is painted in the accent
    sticker.add(WORDMARK, sillInBody, (s, t) => {
      const z = side > 0 ? 0.62 - 0.95 * s : -0.33 + 0.95 * s, y = 0.2 + 0.17 * t;
      return [side * (body.flank(z, y) + 0.012), y, z];
    }, 8, 3);
    const [x, y, z0, z1] = badge(side);
    sticker.add(BADGE, false, (s, t) => [x + side * 0.003, y + 0.12 * t, side > 0 ? z0 + (z1 - z0) * s : z1 + (z0 - z1) * s], 1, 1);
  }
  // read from behind: the car's left (+x) is the reader's left
  sticker.add(WORDMARK, false, (s, t) => [0.4 - 0.8 * s, rearY + 0.16 * t, rearZ], 1, 1);
  sticker.add(NUMBER, false, (s, t) => [0.24 - 0.48 * s, h.roof + 0.056, h.zr + 0.08 + 0.3 * t], 6, 1);
}

// a coupe built for sliding: splitter, side skirts, a ducktail and four exhausts
function driftParts(design, add, sticker, body) {
  add(plate([[0.6, 2.45], [0.95, 2.2], [0.96, 1.9], [-0.96, 1.9], [-0.95, 2.2], [-0.6, 2.45]], (x, z, w) => [x, 0.08 + w, z], 0.026, DARK)); // splitter
  add(bar([[0.95, 0.085, 2.2], [0.6, 0.085, 2.45], [-0.6, 0.085, 2.45], [-0.95, 0.085, 2.2]], 0.012, 0.012, ACCENT, 5, 18));
  for (const side of [1, -1]) add(bar([[side * 0.94, 0.12, 0.9], [side * 0.93, 0.11, 0], [side * 0.95, 0.12, -0.95]], 0.04, 0.03, DARK, 6, 12)); // skirts
  // the ducktail over the tail
  add(wing(span(-0.8, 0.8, 10).map((x) => [x, 0.86, -2.28, 0.3, 16 * deg]), BODY));
  for (const side of [1, -1]) add(plate([[-2.22, 0.78], [-2.42, 0.84], [-2.44, 0.68], [-2.26, 0.66]], (z, y, w) => [side * (0.8 + w), y, z], 0.02, ACCENT));
  for (const side of [1, -1]) {
    add(flatFront(2.36, [[side * 0.45, 0.3], [side * 0.72, 0.32], [side * 0.7, 0.42], [side * 0.47, 0.4]], LIGHT));
    add(flatFront(-2.34, [[side * 0.42, 0.6], [side * 0.78, 0.62], [side * 0.77, 0.7], [side * 0.43, 0.68]], LAMP));
    add(bar([[side * 0.84, 0.82, 0.6], [side * 1.02, 0.88, 0.56]], 0.016, 0.012, DARK, 5)); // mirrors
    add(skin([oval(side * 1.06, 0.88, 0.62, 0.085, 0.055, 3, 14), oval(side * 1.06, 0.88, 0.5, 0.08, 0.05, 3, 14)], ACCENT));
    add(cap(oval(side * 1.06, 0.88, 0.62, 0.085, 0.055, 3, 14), ACCENT));
    add(cap(oval(side * 1.06, 0.88, 0.5, 0.08, 0.05, 3, 14), GLASS));
    // four exhausts along the tail
    for (const x of [-0.3, -0.1, 0.1, 0.3]) {
      add(skin([[-2.2, 0.09], [-2.34, 0.095]].map(([z, r]) => oval(x, 0.32, z, r, r, 2, 12)), METAL));
      add(cap(oval(x, 0.32, -2.34, 0.075, 0.075, 2, 12), DARK));
    }
  }
  add(flatFront(2.365, [[-0.34, 0.18], [0.34, 0.18], [0.3, 0.3], [-0.3, 0.3]], DARK)); // grille
  decorate(design, sticker, body, { rearZ: -2.345, rearY: 0.42, badge: (side) => [side * 0.98, 0.72, -1.95, -2.28] });
}

const PARTS = { gt: gtParts, stock: stockParts, prototype: prototypeParts, rally: rallyParts, drift: driftParts };
const LIVERY = {
  gt: [
    [([x, y, z]) => Math.min(0.16 - Math.abs(x), y - 0.6, z - 0.8), ACCENT], // two stripes over the bonnet
    [([x, y]) => Math.min(0.06 - Math.abs(x), y - 0.6), BODY],
    [([x, y, z]) => Math.min(y - (0.42 + 0.06 * z), 0.54 + 0.06 * z - y, Math.abs(x) - 0.5), ACCENT],
  ],
  stock: [
    [([, y, z]) => 0.42 + 0.09 * z - y, ACCENT], // the lower half, climbing toward the nose
    [([, y, z]) => Math.min(y - (0.44 + 0.09 * z), 0.49 + 0.09 * z - y), ACCENT],
    [([x, y]) => Math.min(0.14 - Math.abs(x), y - 0.6), ACCENT],
  ],
  rally: [
    [([x, y, z]) => Math.min(0.1 - Math.abs(x), y - 0.6, z - 0.7), ACCENT], // down the bonnet
    [([x, y, z]) => Math.min(y - (0.5 - 0.13 * z), 0.62 - 0.13 * z - y, Math.abs(x) - 0.5), ACCENT], // two bands climbing to the tail
    [([x, y, z]) => Math.min(y - (0.68 - 0.13 * z), 0.73 - 0.13 * z - y, Math.abs(x) - 0.5), ACCENT],
  ],
  prototype: [
    [([x, y, z]) => Math.min(0.1 - Math.abs(x), y - 0.15, z - 0.9), ACCENT], // down the nose
    [([x, y, z]) => Math.min(Math.abs(x) - 0.62, y - 0.66, z - 0.9), ACCENT], // the front wheel arches
    [([x, y, z]) => Math.min(y - (0.3 - 0.05 * z), 0.4 - 0.05 * z - y, Math.abs(x) - 0.6), ACCENT],
  ],
  drift: [
    [([x, y, z]) => Math.min(0.14 - Math.abs(x), y - 0.55, z - 0.9), ACCENT], // a stripe down the bonnet
    [([, y]) => Math.min(y - 1.13, 1.23 - y), ACCENT], // the roof
    [([x, y, z]) => Math.min(y - (0.42 + 0.05 * z), 0.52 + 0.05 * z - y, Math.abs(x) - 0.55), ACCENT], // a band along the flank
  ],
};

/** The pieces of closed car `cls`, in the shape car.js puts cars together from. */
export function closedKit(cls, { material, sticker }) {
  const design = DESIGNS[cls];
  const shell = sculpt(), panes = sculpt(), lid = sculpt();
  const body = lowerBody(design, shell.add, LIVERY[cls]);
  cabin(design, shell.add, panes.add, []);
  interior(design, shell.add);
  PARTS[cls](design, shell.add, sticker, body);
  const h = design.house;
  lid.add(ball([design.driver, h.roof - 0.2, h.zw0 - 0.95], [0.125, 0.13, 0.14], HELMET, 10, 16),
    [([, y, z]) => Math.min(y - (h.roof - 0.22), h.roof - 0.15 - y, z - (h.zw0 - 0.9)), GLASS]);
  const glass = new THREE.Mesh(panes.geometry(), material);
  const head = new THREE.Mesh(lid.geometry(), material);
  const controls = steering(design, material);
  const { front, rear, x, radius, half } = design.wheels;
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), glass, head, controls.mesh],
    wheels: [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([side, end]) => ({ side, front: end === 0, x: side * x, z: end ? rear : front, radius: radius[end], half: half[end], open: false })),
    suspension: false,
    lamps: design.lamps,
    shadow: design.shadow,
    steer: (amount) => controls.turn(amount * 1.1),
    cockpit(on) {
      glass.visible = head.visible = !on;
    },
  };
}
