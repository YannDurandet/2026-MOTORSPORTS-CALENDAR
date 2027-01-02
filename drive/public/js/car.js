// The cars. The modern open-wheeler is here: an original formula car built in code from lofted
// bodywork, aerofoil wings and turned wheels; the sixties one is in classic.js and the closed cars
// in closed.js. Metres, nose
// toward +z, +x is its left, tyres on y = 0. Every part shares one shader and carries a paint
// number per vertex, so a whole car is a dozen draw calls and a change of theme only swaps the
// paints.
import * as THREE from 'three';
import { SPONSORS, stamp } from './sponsors.js';
import { BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, span, grid, skin, cap, oval, ball, holed, plate, solid, bar, foil, wing, spline, sculpt, turned } from './shapes.js';
import { closedKit } from './closed.js';
import { classicKit } from './classic.js';
import { prewarKit } from './prewar.js';
import { buggyKit } from './buggy.js';
import { juniorKit } from './junior.js';
import { kartKit } from './kart.js';
import { truckKit } from './truck.js';
import { bikeKit } from './bike.js';

// per paint: highlight strength, highlight tightness, light of its own, sheen at grazing angles
const FINISH = [
  [0.3, 40, 0.02, 0.16], // body
  [0.22, 40, 0.1, 0.1], // accent
  [0.14, 18, 0, 0.14], // dark
  [0.08, 6, 0, 0.4], // tyre
  [0.4, 22, 0.1, 0.2], // hub
  [0.6, 60, 0.12, 0.3], // helmet
  [0.8, 80, 0, 0.4], // glass
  [0.6, 14, 0.04, 0.2], // metal
  [0.2, 20, 0.1, 0], // lamp
  [0.2, 20, 0.95, 0], // headlights
];

// fl, fr, rl, rr: the order setRide() takes the ground heights in
const WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
  (end > 0
    ? { side, front: true, x: side * 0.8, z: 1.75, radius: 0.34, half: 0.15, open: true }
    : { side, front: false, x: side * 0.8, z: -1.65, radius: 0.35, half: 0.19, open: true }));

/* ---- the wordmark and the number, drawn on a canvas and laid over the paintwork ---- */

// canvas rectangles [x, y, w, h] of the accent-inked copies; `twin` is how far right the body-inked ones are
const WORDMARK = { rect: [6, 14, 500, 100], twin: 512 }, NUMBER = { rect: [40, 140, 176, 104], twin: 256 };
const BADGE = { rect: [490, 138, 330, 110], twin: 0 }; // a sponsor's plate, in its own colours

function decals() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  const position = [], uv = [];
  return {
    kinds: { NUMBER, WORDMARK, BADGE },
    // place(s, t) runs s left to right and t bottom to top, as the reader sees it
    add({ rect: [x, y, w, h], twin }, white, place, nu = 1, nv = 1) {
      const left = x + (white ? twin : 0);
      const corner = (i, j) => {
        position.push(...place(i / nu, j / nv));
        uv.push((left + (w * i) / nu) / 1024, 1 - (y + h - (h * j) / nv) / 256);
      };
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) corner(i + a, j + b);
      }
    },
    paint({ body, accent, team = 'dord', number = '27' }) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 1024, 256);
      [accent, body].forEach((ink, i) => {
        stamp(ctx, SPONSORS[team], ink, 512 * i + 6, 14, 500, 100);
        ctx.fillStyle = ink;
        ctx.font = 'italic 900 124px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(number, 256 * i + 128, 194, 176);
      });
      const [x, y, w, h] = BADGE.rect, plate = SPONSORS.vantage;
      ctx.fillStyle = plate.bg;
      ctx.fillRect(x, y, w, h);
      stamp(ctx, plate, plate.ink, x + 18, y + 8, w - 36, h - 16);
      map.needsUpdate = true;
    },
    mesh() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: 0xe6e9f2, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    },
  };
}

/* ---- the nose and the tub ---- */

// z, half width low down, half width up top, underside, top
const NOSE = spline([
  [-0.36, 0.35, 0.29, 0.08, 0.65], [0.2, 0.34, 0.28, 0.08, 0.66], [0.62, 0.3, 0.245, 0.09, 0.645],
  [1.0, 0.252, 0.2, 0.1, 0.61], [1.35, 0.212, 0.168, 0.13, 0.565], [1.75, 0.172, 0.138, 0.17, 0.505],
  [2.1, 0.145, 0.116, 0.185, 0.44], [2.45, 0.116, 0.092, 0.17, 0.36], [2.72, 0.084, 0.067, 0.15, 0.29],
  [2.86, 0.055, 0.042, 0.152, 0.247], [2.92, 0.02, 0.014, 0.172, 0.215],
]);

// one cross-section, open on top where the driver sits
function hull(z) {
  const [w, top, low, high] = NOSE(z);
  const h = high - low;
  const open = z > -0.335 && z < 0.545;
  const inner = Math.min(0.215, 0.215 - (z - 0.3) * 0.38); // the opening rounds off toward the front
  const half = [
    [0, low], [w * 0.6, low], [w * 0.9, low + h * 0.07], [w, low + h * 0.26], [w * 0.98, low + h * 0.52],
    [(w + top) / 2, low + h * 0.76], [top * 0.93, low + h * 0.91],
    ...(open ? [[inner + 0.03, high], [inner, 0.44], [0, 0.4]] : [[top * 0.68, high - h * 0.012], [top * 0.36, high], [0, high + 0.002]]),
  ];
  return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
}

function tub(add, sticker) {
  const zs = [-0.36, -0.34, -0.33, -0.2, -0.05, 0.1, 0.22, 0.32, 0.4, 0.48, 0.54, 0.55, 0.66, 0.8, 1.0,
    1.2, 1.4, 1.6, 1.75, 1.9, 2.1, 2.3, 2.45, 2.6, 2.72, 2.8, 2.86, 2.9, 2.92];
  const rings = zs.map(hull);
  const paint = (i, j) => {
    const k = Math.min(j, 17 - j), z = (zs[i] + zs[i + 1]) / 2; // k counts from the keel on both sides
    return k === 0 || (z > -0.34 && z < 0.55 && k >= 7) ? DARK : BODY;
  };
  add(skin(rings, paint),
    [([x, y, z]) => Math.min(0.075 * Math.min(1, (z - 1.6) / 0.85) - Math.abs(x), y - 0.3), ACCENT], // the arrow down the nose
    [([, , z]) => z - 2.62, ACCENT]); // and its tip
  add(cap(rings[0], DARK));
  add(cap(rings.at(-1), ACCENT));
  // the number, read from the driver's side
  sticker.add(NUMBER, false, (s, t) => [0.085 - 0.17 * s, NOSE(1.2 + 0.26 * t)[3] + 0.008, 1.2 + 0.26 * t], 1, 4);
}

/* ---- sidepods: a letterbox inlet, a deep undercut and a waist that pinches in at the back ---- */

// z, inner edge, outer edge, underside, top, how far the underside is tucked in
const PODS = spline([
  [-1.75, 0.08, 0.23, 0.12, 0.27, 0.02], [-1.4, 0.13, 0.36, 0.1, 0.32, 0.05], [-1.0, 0.18, 0.53, 0.1, 0.4, 0.09],
  [-0.6, 0.22, 0.66, 0.1, 0.49, 0.14], [-0.15, 0.24, 0.72, 0.1, 0.545, 0.17], [0.22, 0.24, 0.7, 0.13, 0.565, 0.17],
  [0.42, 0.25, 0.63, 0.2, 0.55, 0.14],
]);
// how far out the pod's side is at height y, so the wordmark can lie on it
function flank(z, y) {
  const [, xo, yb, yt, tuck] = PODS(z), h = yt - yb;
  const mid = yb + h * 0.7;
  return y < mid ? xo - (tuck * 0.08 * (mid - y)) / (h * 0.24) : xo - (0.02 * (y - mid)) / (h * 0.18);
}
// bare carbon low down at the back
const CARBON = [([, y, z]) => Math.min(-1.45 - z, 0.43 - y), DARK];
// the blue sweep that climbs from the floor to the tail, with a pinstripe over it
const sweep = (lift) => ([, y, z]) => 0.19 - 0.3 * z + lift - y;
const SWOOSH = [[sweep(0.062), ACCENT], [sweep(0.034), BODY], [sweep(0), ACCENT]];

function sidepods(add, sticker) {
  const zs = [-1.75, -1.6, -1.42, -1.22, -1.02, -0.82, -0.62, -0.4, -0.18, 0.04, 0.22, 0.33, 0.4];
  for (const side of [1, -1]) {
    // toward the front the face leans, so the top lip of the inlet leads the undercut
    const lean = (x, y, z) => [x, y, z + Math.max(0, z - 0.22) * 1.6 * (y - 0.42)];
    const ring = (z) => {
      const [xi, xo, yb, yt, tuck] = PODS(z), h = yt - yb;
      return [[xi, yb], [xo - tuck, yb], [xo - tuck * 0.45, yb + h * 0.22], [xo - tuck * 0.08, yb + h * 0.46], [xo, yb + h * 0.7],
        [xo - 0.02, yb + h * 0.88], [xo - 0.08, yt], [(xo + xi) / 2, yt + 0.012], [xi, yt]].map(([x, y]) => lean(side * x, y, z));
    };
    const [xi, xo, yb, yt] = PODS(0.4), cx = (side * (xi + xo)) / 2, cy = yt - 0.085;
    const lip = ring(0.4).map(([x, y]) => lean(cx + (x - cx) * 0.92, (yb + yt) / 2 + (y - (yb + yt) / 2) * 0.92, 0.432));
    const rings = [...zs.map(ring), lip];
    add(skin(rings, (i, j) => (j === 0 || j === 8 ? DARK : j < 3 ? ACCENT : BODY)), ...SWOOSH, CARBON);
    add(cap(rings[0], DARK));
    // the letterbox inlet, sunk into the front face
    const mouth = oval(cx, cy, 0.432, (xo - xi) / 2 - 0.055, 0.05, 4, 16).map(([x, y]) => lean(x, y, 0.432));
    add(holed(lip, mouth, BODY), ...SWOOSH);
    const throat = mouth.map(([x, y]) => [cx + (x - cx) * 0.82, cy + (y - cy) * 0.6, 0.27]);
    add([...skin([mouth, throat], DARK), ...cap(throat, DARK)]);
    // cooling louvres
    for (let i = 0; i < 5; i++) {
      const z = -0.36 - i * 0.095, out = PODS(z)[1] - 0.13;
      add(plate([[0.34, z], [out, z - 0.025], [out, z - 0.06], [0.34, z - 0.035]], (x, v, w) => [side * x, PODS(v)[3] + 0.014 + w, v], 0.008, DARK));
    }
    sticker.add(WORDMARK, false, (s, t) => {
      const z = side > 0 ? 0.24 - 0.58 * s : -0.34 + 0.58 * s, y = 0.36 + 0.112 * t;
      return [side * (flank(z, y) + 0.006), y, z];
    }, 8, 4);
  }
}

/* ---- airbox, engine cover, shark fin and the camera on top ---- */

// z, half width low, at the waist and on the spine, then the heights of the bottom, waist and top
const COWL = spline([
  [-2.1, 0.1, 0.07, 0.035, 0.24, 0.37, 0.47], [-1.75, 0.17, 0.105, 0.045, 0.22, 0.42, 0.565],
  [-1.35, 0.245, 0.155, 0.062, 0.2, 0.5, 0.7], [-0.9, 0.3, 0.205, 0.1, 0.25, 0.6, 0.885],
  [-0.55, 0.28, 0.22, 0.14, 0.38, 0.67, 1.0], [-0.36, 0.24, 0.2, 0.135, 0.4, 0.66, 0.99],
]);
const FIN = [[-0.6, 0.985], [-1.75, 0.93], [-1.93, 0.89], [-2.07, 0.56], [-2.02, 0.45], [-1.75, 0.54], [-1.35, 0.68], [-0.9, 0.86]];

function cowl(add, sticker) {
  const lean = ([x, y, z]) => [x, y, z - Math.max(0, y - 0.66) * Math.max(0, z + 0.6)]; // the airbox rakes back
  const rings = [-2.1, -1.95, -1.75, -1.55, -1.35, -1.15, -0.95, -0.75, -0.6, -0.48, -0.36].map((z) => {
    const [wb, wm, wt, yb, ym, yt] = COWL(z);
    const half = [[0, yb], [wb, yb], [wb * 0.97, yb + (ym - yb) * 0.6], [wm, ym], [wt * 1.2, ym + (yt - ym) * 0.52],
      [wt, yt - 0.075], [wt * 0.76, yt - 0.028], [wt * 0.42, yt - 0.006], [0, yt]];
    return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => lean([x, y, z]));
  });
  add(skin(rings, (i, j) => (j === 0 || j === 15 ? DARK : BODY)), ...SWOOSH, CARBON);
  add(cap(rings[0], DARK));
  // the air intake over the driver's head
  const gape = oval(0, 0.875, -0.36, 0.08, 0.062, 2.6, 16);
  const mouth = gape.map(lean), throat = gape.map(([x, y]) => [x * 0.7, 0.875 + (y - 0.875) * 0.7, -0.56]);
  add(holed(rings.at(-1), mouth, BODY), ...SWOOSH);
  add([...skin([mouth, throat], DARK), ...cap(throat, DARK)]);
  add(bar([...mouth, mouth[0]].map(([x, y, z]) => [x, y, z + 0.004]), 0.011, 0.011, ACCENT, 5, 24));

  add(plate(FIN, (z, y, w) => [w, y, z], 0.014, ACCENT));
  for (const side of [1, -1]) {
    sticker.add(NUMBER, true, (s, t) => [side * 0.009, 0.7 + 0.17 * t, side > 0 ? -1.34 - 0.36 * s : -1.7 + 0.36 * s]);
  }
  // T-bar camera
  add(solid(new THREE.BoxGeometry(0.03, 0.06, 0.07).translate(0, 1.02, -0.52), DARK));
  const camera = [-0.13, -0.085, 0.085, 0.13].map((x, i) => oval(0, 1.055, 0, 0.05, i % 3 ? 0.018 : 0.01, 2, 8).map(([u, y]) => [x, y, u - 0.52]));
  add(skin(camera, (i) => (i === 1 ? DARK : ACCENT)));
  add([...cap(camera[0], ACCENT), ...cap(camera[3], ACCENT)]);
}

/* ---- floor, diffuser, gearbox, exhaust and rain light ---- */

function floor(add) {
  const half = [[0.2, 1.3], [0.25, 1.06], [0.45, 0.93], [0.7, 0.78], [0.76, 0.55], [0.77, -0.9], [0.7, -1.1], [0.57, -1.22], [0.52, -1.75]];
  add(plate([...half, ...[...half].reverse().map(([x, z]) => [-x, z])], (x, z, w) => [x, 0.068 + w, z], 0.034, DARK));
  for (const side of [1, -1]) {
    // the raised edge, the fences ahead of the sidepods, and the kick-up before the rear tyre
    add(bar([[0.74, 0.092, 0.62], [0.768, 0.096, -0.1], [0.765, 0.098, -0.85], [0.69, 0.115, -1.1], [0.57, 0.15, -1.24]]
      .map(([x, y, z]) => [side * x, y, z]), 0.014, 0.012, ACCENT, 6, 20));
    for (const x of [0.47, 0.62]) {
      add(plate([[0.98, 0.08], [0.82, 0.21], [0.5, 0.19], [0.44, 0.08]], (z, y, w) => [side * (x + (0.98 - z) * 0.14 + w), y, z], 0.014, DARK));
    }
    add(plate([[0.66, 0.085], [0.6, 0.19], [0.5, 0.245], [0.36, 0.255], [0.3, 0.085]], (z, y, w) => [side * (0.715 + w), y, z], 0.014, ACCENT));
    add(grid(4, 2, (i, j) => [side * (0.57 + j * 0.095), 0.09 + 0.085 * (i / 4) ** 2, -0.95 - i * 0.065], DARK));
  }
  // the diffuser sweeps up under the rear wing, between strakes
  const zs = span(-2.35, -1.7, 6);
  const climb = (z) => Math.max(0, (-1.7 - z) / 0.65);
  const rise = (z) => 0.058 + 0.27 * climb(z) ** 1.7;
  add(grid(6, 4, (i, j) => [-0.5 + j * 0.25, rise(zs[i]), zs[i]], DARK));
  for (const x of [-0.5, -0.17, 0.17, 0.5]) add(grid(6, 1, (i, j) => [x, j ? rise(zs[i]) + 0.012 : 0.055 + 0.13 * climb(zs[i]) ** 2, zs[i]], DARK));
  add(bar([[-0.5, 0.332, -2.35], [0.5, 0.332, -2.35]], 0.012, 0.012, ACCENT, 5));

  const tail = [[-2.45, 0.055, 0.27, 0.39], [-2.1, 0.09, 0.23, 0.4], [-1.6, 0.15, 0.17, 0.42]]
    .map(([z, w, y0, y1]) => oval(0, (y0 + y1) / 2, z, w, (y1 - y0) / 2, 4, 12));
  add(skin(tail, DARK));
  add(cap(tail[0], DARK));
  const lamp = [[-2.45, 0.042, 0.056], [-2.5, 0.046, 0.062], [-2.525, 0.03, 0.046]].map(([z, a, b]) => oval(0, 0.33, z, a, b, 4, 12));
  add(skin(lamp, LAMP));
  add(cap(lamp[2], LAMP));
  add(solid(new THREE.CylinderGeometry(0.064, 0.064, 0.34, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0.455, -2.06), METAL));
  add(solid(new THREE.CircleGeometry(0.056, 16).rotateY(Math.PI).translate(0, 0.455, -2.2), DARK));
}

/* ---- wings ---- */

const deg = Math.PI / 180;

function rearWing(add, sticker) {
  const across = span(-0.5, 0.5, 8);
  add(wing(across.map((x) => [x, 0.775 - 0.035 * (1 - (x / 0.5) ** 2), -2.2, 0.27, 13 * deg]), BODY));
  const flap = (x) => [x, 0.855, -2.44, 0.18, 55 * deg];
  add(wing(across.map(flap), ACCENT));
  add(wing(across.map((x) => [x, 0.52, -2.16, 0.14, 24 * deg]), DARK)); // beam wing
  // the wordmark faces whoever is following
  sticker.add(WORDMARK, true, (s, t) => {
    const [x, y, z] = foil(flap(0.34 - 0.68 * s), 0.12 + 0.76 * t, -1);
    return [x, y - 0.006 * Math.cos(55 * deg), z - 0.006 * Math.sin(55 * deg)];
  }, 2, 5);
  const end = [[-2.12, 0.9], [-2.2, 0.99], [-2.55, 1.005], [-2.62, 0.95], [-2.6, 0.63], [-2.43, 0.47], [-2.36, 0.3], [-2.17, 0.3], [-2.21, 0.56], [-2.11, 0.76]];
  for (const side of [1, -1]) {
    add(plate(end, (z, y, w) => [side * (0.513 + w), y, z], 0.028, ACCENT), ...SWOOSH);
    add(solid(new THREE.BoxGeometry(0.018, 0.2, 0.012).translate(side * 0.513, 0.78, -2.617), LAMP));
    add(plate([[-2.08, 0.37], [-2.2, 0.35], [-2.35, 0.6], [-2.38, 0.732], [-2.28, 0.74], [-2.2, 0.58]], (z, y, w) => [side * (0.09 + w), y, z], 0.018, DARK));
    sticker.add(BADGE, false, (s, t) => [side * 0.53, 0.755 + 0.11 * t, side > 0 ? -2.22 - 0.33 * s : -2.55 + 0.33 * s]);
  }
}

function frontWing(add) {
  const taper = (x) => (Math.abs(x) / 0.965) ** 1.8; // the elements sweep back toward the tips
  add(wing(span(-0.965, 0.965, 20).map((x) => [x, 0.062 + 0.03 * Math.max(0, 1 - Math.abs(x) / 0.35), 2.99 - 0.18 * taper(x), 0.2 + 0.05 * taper(x), 5 * deg]), BODY),
    [([x, , z]) => Math.abs(x) - 0.74 - (2.99 - z) * 0.4, ACCENT]);
  for (const side of [1, -1]) {
    // inner end, height, leading edge, sweep, chord, angle, paint
    for (const [from, y, z, back, chord, angle, paint] of [[0.07, 0.108, 2.83, 0.16, 0.15, 17, BODY], [0.1, 0.145, 2.72, 0.14, 0.135, 28, ACCENT], [0.12, 0.19, 2.625, 0.12, 0.118, 41, ACCENT]]) {
      add(wing(span(from, 0.965, 10).map((x) => [side * x, y + 0.025 * (x / 0.965) ** 4, z - back * taper(x), chord, angle * deg]), paint));
    }
    // endplate, curling outward, on a footplate
    const out = (z, w = 0) => side * (0.965 + 0.03 * Math.min(1, Math.max(0, (2.9 - z) / 0.45)) + w);
    add(plate([[2.96, 0.045], [2.99, 0.09], [2.9, 0.17], [2.74, 0.27], [2.58, 0.32], [2.42, 0.315], [2.39, 0.045]], (z, y, w) => [out(z, w), y, z], 0.022, ACCENT),
      [([, y]) => y - 0.265, BODY]);
    add(plate([[0.965, 2.4], [1.012, 2.4], [1.012, 2.68], [0.965, 2.95]], (x, z, w) => [side * x, 0.048 + w, z], 0.012, DARK));
    add(plate([[2.87, 0.09], [2.83, 0.18], [2.68, 0.18], [2.65, 0.09]], (z, y, w) => [side * (0.052 + w), y, z], 0.014, DARK)); // nose pylon
  }
}

/* ---- cockpit: driver, halo and mirrors ---- */

// the helmet is a mesh of its own: the cockpit camera sits inside it
function helmet(add) {
  add(ball([0, 0.735, 0], [0.135, 0.138, 0.148], HELMET, 14, 22),
    [([x, y]) => Math.min(0.027 - Math.abs(x), y - 0.775), BODY],
    [([, y, z]) => Math.min(y - 0.702, 0.768 - y, z - 0.055), GLASS],
    [([, y]) => 0.655 - y, DARK]);
}

function cockpit(add) {
  add(ball([0, 0.5, -0.06], [0.2, 0.13, 0.16], DARK)); // shoulders
  add(bar([[0.21, 0.66, 0.16], [0.23, 0.69, -0.14], [0, 0.715, -0.27], [-0.23, 0.69, -0.14], [-0.21, 0.66, 0.16]], 0.042, 0.038, DARK, 8, 20)); // headrest
  // mirrors on their stalks
  for (const side of [1, -1]) {
    const shell = [[0.51, 0.03, 0.012], [0.498, 0.064, 0.027], [0.47, 0.085, 0.036], [0.43, 0.092, 0.039], [0.39, 0.092, 0.039]]
      .map(([z, a, b]) => oval(side * 0.5, 0.69, z, a, b, 2.6, 16));
    add(skin(shell, ACCENT));
    add(cap(shell[0], ACCENT));
    add(cap(shell.at(-1), DARK));
    add(cap(oval(side * 0.5, 0.69, 0.388, 0.076, 0.027, 4, 14), GLASS));
    add(bar([[side * 0.28, 0.6, 0.52], [side * 0.36, 0.66, 0.47], [side * 0.45, 0.675, 0.45]], 0.014, 0.01, DARK, 6, 6));
  }
}

// The halo and its middle leg. `slim` is the one the cockpit camera looks through: the real
// thing would fill a third of the screen.
function halo(add, slim) {
  const thin = slim ? 0.42 : 1;
  const loop = [[0.315, 0.62, -0.33], [0.34, 0.775, -0.2], [0.305, 0.862, 0.1], [0.195, 0.887, 0.37], [0, 0.893, 0.47]];
  add(bar([...loop, ...loop.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])], 0.037 * thin, 0.026 * thin, ACCENT, 10, 40));
  add(bar([[0, 0.89, 0.465], [0, 0.765, 0.578], [0, 0.625, 0.645]], 0.017 * thin, 0.033 * thin, ACCENT, 10, 8));
}

/* ---- steering wheel, gloves and arms ---- */

const LEAN = 0.35; // the wheel leans toward the nose
const HUB_AT = new THREE.Vector3(0, 0.605, 0.3);
const COLUMN = new THREE.Vector3(0, Math.sin(LEAN), -Math.cos(LEAN)); // out of the wheel, toward the driver

function steering() {
  const tilt = (u, v, w) => [u, HUB_AT.y + v * Math.cos(LEAN) + w * Math.sin(LEAN), HUB_AT.z + v * Math.sin(LEAN) - w * Math.cos(LEAN)];
  const wheel = sculpt();
  wheel.add(plate([[-0.135, -0.05], [-0.155, 0], [-0.135, 0.07], [-0.075, 0.075], [-0.05, 0.048], [0.05, 0.048], [0.075, 0.075], [0.135, 0.07], [0.155, 0], [0.135, -0.05], [0.06, -0.062], [-0.06, -0.062]], tilt, 0.036, DARK));
  wheel.add(plate([[-0.052, -0.012], [-0.052, 0.034], [0.052, 0.034], [0.052, -0.012]], (u, v, w) => tilt(u, v, w + 0.022), 0.006, ACCENT));
  wheel.add(plate([[-0.056, 0.05], [-0.056, 0.061], [0.056, 0.061], [0.056, 0.05]], (u, v, w) => tilt(u, v, w + 0.022), 0.006, HUB)); // shift lights
  for (const side of [1, -1]) { // gloves, wrapped round the grips
    wheel.add(ball([side * 0.14, 0.612, 0.285], [0.027, 0.038, 0.033], ACCENT, 8, 10), [([, y]) => y - 0.626, BODY]);
  }
  const wheelGeometry = wheel.geometry().translate(-HUB_AT.x, -HUB_AT.y, -HUB_AT.z);

  const arms = sculpt();
  for (const side of [1, -1]) arms.add(bar([[side * 0.145, 0.595, 0.265], [side * 0.2, 0.49, 0.13], [side * 0.18, 0.5, -0.04]], 0.026, 0.026, DARK, 8, 8),
    [([, , z]) => z - 0.22, ACCENT]); // the cuffs
  const armGeometry = arms.geometry();
  const position = armGeometry.attributes.position;
  const rest = position.array.slice();
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  let turned = 0;
  return {
    wheelGeometry,
    armGeometry,
    /** `angle` in radians, anticlockwise as the driver sees it. The hands follow, the shoulders stay. */
    turn(wheelMesh, angle) {
      if (Math.abs(angle - turned) < 0.002) return;
      turned = angle;
      wheelMesh.quaternion.setFromAxisAngle(COLUMN, angle);
      for (let i = 0; i < position.count; i++) {
        p.fromArray(rest, i * 3);
        const reach = THREE.MathUtils.clamp((p.z + 0.04) / 0.31, 0, 1);
        q.copy(p).sub(HUB_AT).applyAxisAngle(COLUMN, angle).add(HUB_AT);
        p.lerp(q, reach * reach);
        position.setXYZ(i, p.x, p.y, p.z);
      }
      position.needsUpdate = true;
    },
  };
}

/* ---- wheels ---- */

// the parts that spin
function tyre({ side, radius: r, half: w }) {
  const mesh = sculpt();
  const rubber = [[-w + 0.016, 0.232], [-w, 0.252], [-w - 0.006, 0.285], [-w + 0.002, r - 0.027], [-w + 0.024, r - 0.007], [-w + 0.055, r],
    [0, r + 0.002], [w - 0.055, r], [w - 0.024, r - 0.007], [w - 0.002, r - 0.024], [w + 0.003, 0.305], [w + 0.006, 0.282], [w + 0.004, 0.268], [w, 0.252], [w - 0.012, 0.232]];
  // a sidewall band with two gaps, and lettering between them, so the spin shows
  mesh.add(turned(side, rubber, 40, (i, j) => {
    // a line round each shoulder, or the black tyre vanishes into the road seen from behind
    if (j === 4 || j === 7) return BODY;
    if (j === 10 && i % 20 >= 3) return ACCENT;
    return j === 9 && [8, 9, 11, 12, 13].includes(i % 20) ? BODY : TYRE;
  }));
  const rim = [[w - 0.012, 0.232], [w - 0.001, 0.226], [w - 0.001, 0.212], [w - 0.028, 0.2], [w - 0.062, 0.175], [w - 0.082, 0.1], [w - 0.066, 0.075], [w - 0.05, 0.058], [w - 0.05, 0]];
  mesh.add(turned(side, rim, 36, (i, j) => ((j === 3 || j === 4) && i % 6 < 2 ? DARK : HUB)));
  mesh.add(turned(side, [[w - 0.055, 0.05], [w - 0.014, 0.043], [w - 0.006, 0.024], [w - 0.006, 0]], 6, (i, j) => (j ? METAL : ACCENT)));
  return mesh.geometry();
}

// the parts that steer and ride with the wheel but don't spin
function upright({ side, front, radius: r, half: w, open }) {
  const mesh = sculpt();
  mesh.add(turned(side, [[-w - 0.022, 0], [-w - 0.022, 0.12], [-w - 0.006, 0.2], [-w + 0.024, 0.236]], 24, DARK)); // brake drum
  const duct = [[0.02, 0.028, 0.11], [0.15, 0.036, 0.1], [0.215, 0.03, 0.085]].map(([z, a, b]) => oval(side * (-w - 0.036), 0.012, z, a, b, 4, 12));
  mesh.add(skin(duct, (i) => (i ? ACCENT : DARK)));
  mesh.add(cap(duct[2], GLASS));
  for (const y of [-0.15, 0.15]) mesh.add(plate([[-w - 0.075, -0.09], [-w - 0.075, 0.07], [-w - 0.012, 0.1], [-w - 0.012, -0.11]], (x, z, t) => [side * x, y + t, z], 0.01, DARK));
  if (front && open) { // the winglet that arches over the front tyre
    mesh.add(grid(10, 3, (i, j) => {
      const a = 0.3 + i * 0.19, out = r + 0.052 + (j === 1 || j === 2 ? 0.008 : 0);
      return [side * (-w - 0.012 + j * 0.055), out * Math.sin(a), out * Math.cos(a)];
    }, (i, j) => (j === 2 ? BODY : ACCENT)));
    mesh.add(bar([[side * (-w - 0.03), 0.16, -0.02], [side * (-w - 0.03), 0.32, -0.04], [side * (-w + 0.01), r + 0.048, -0.02]], 0.012, 0.012, DARK, 6, 8));
  }
  return mesh.geometry();
}

/* ---- suspension: arms from fixed points on the car to points that move with each wheel ---- */

// inner end, outer end, half width, half height
const FRONT_ARMS = [
  [[0.13, 0.22, 2.04], [0.655, 0.21, 1.78], 0.032, 0.011], [[0.18, 0.19, 1.42], [0.655, 0.21, 1.72], 0.032, 0.011],
  [[0.11, 0.42, 2.02], [0.66, 0.46, 1.78], 0.028, 0.01], [[0.17, 0.5, 1.42], [0.66, 0.46, 1.72], 0.028, 0.01],
  [[0.15, 0.5, 1.7], [0.62, 0.23, 1.75], 0.018, 0.014], [[0.14, 0.34, 1.94], [0.66, 0.34, 1.88], 0.016, 0.01],
];
const REAR_ARMS = [
  [[0.16, 0.2, -1.15], [0.61, 0.2, -1.6], 0.032, 0.011], [[0.09, 0.22, -2.02], [0.61, 0.2, -1.7], 0.032, 0.011],
  [[0.16, 0.45, -1.22], [0.61, 0.48, -1.6], 0.028, 0.01], [[0.07, 0.38, -2.02], [0.61, 0.48, -1.7], 0.028, 0.01],
  [[0.11, 0.22, -1.52], [0.58, 0.46, -1.65], 0.018, 0.014], [[0.1, 0.34, -1.65], [0.63, 0.35, -1.65], 0.03, 0.03],
];

function suspension(wheels, frontArms, rearArms) {
  const mesh = sculpt(), arms = [];
  wheels.forEach(({ side, front }, wheel) => {
    for (const [inner, outer, wide, tall] of front ? frontArms : rearArms) {
      const a = new THREE.Vector3(side * inner[0], inner[1], inner[2]), b = new THREE.Vector3(side * outer[0], outer[1], outer[2]);
      arms.push({ from: mesh.count, a, along: b.clone().sub(a), wheel });
      mesh.add(bar([a.toArray(), b.toArray()], wide, tall, DARK, 6));
    }
  });
  const geometry = mesh.geometry();
  const position = geometry.attributes.position;
  const rest = position.array.slice();
  // how far along its arm each vertex sits: 0 moves with the car, 1 with the wheel
  const reach = new Float32Array(position.count), wheelOf = new Uint8Array(position.count);
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  arms.forEach(({ from, a, along, wheel }, n) => {
    for (let i = from; i < (arms[n + 1]?.from ?? position.count); i++) {
      reach[i] = THREE.MathUtils.clamp(p.fromArray(rest, i * 3).sub(a).dot(along) / along.lengthSq(), 0, 1);
      wheelOf[i] = wheel;
    }
  });
  return {
    geometry,
    ride(carried, heights) {
      for (let i = 0; i < position.count; i++) {
        p.fromArray(rest, i * 3);
        q.copy(p).applyMatrix4(carried);
        p.y += heights[wheelOf[i]];
        q.lerp(p, reach[i]);
        position.setXYZ(i, q.x, q.y, q.z);
      }
      position.needsUpdate = true;
    },
  };
}

/* ---- paint ---- */

const VERTEX = `
  attribute float paint;
  uniform vec3 paints[10];
  uniform vec4 finishes[10];
  varying vec3 vColour, vFace, vView;
  varying vec4 vFinish;
  void main() {
    int k = int(paint + .5);
    vColour = paints[k];
    vFinish = finishes[k];
    vec4 world = modelMatrix * vec4(position, 1.);
    vFace = mat3(modelMatrix) * normal;
    vView = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
// Lit like the scene (main.js's sun, the theme's sky and ground) with a gloss on top. The last
// line but one rolls off the brightest parts, so white bodywork keeps its shape.
const FRAGMENT = `
  uniform vec3 sky, ground, tint;
  uniform float tinted, opacity, shade;
  varying vec3 vColour, vFace, vView;
  varying vec4 vFinish;
  void main() {
    vec3 n = normalize(vFace) * (gl_FrontFacing ? 1. : -1.);
    vec3 v = normalize(vView);
    vec3 sun = normalize(vec3(-.5, .8, .35));
    float facing = max(dot(n, v), 0.);
    float mirrored = smoothstep(0., .35, reflect(-v, n).y); // does this spot reflect the sky?
    vec3 light = mix(ground, sky, n.y * .5 + .5) * .58 + .36 * max(dot(n, sun), 0.) + .18 * facing + .03;
    vec3 c = vColour * (light + vFinish.z);
    c += vFinish.x * (pow(max(dot(n, normalize(sun + v)), 0.), vFinish.y) + .22 * mirrored * sky);
    c += vFinish.w * (pow(1. - facing, 3.) + .25 * max(n.y, 0.)) * sky;
    c -= .6 * max(c - .86, 0.);
    gl_FragColor = vec4(mix(c * shade, tint, tinted), opacity);
  }`;

/* ---- the open-wheeler's parts, ready to put together ---- */

function formulaKit({ material, seeThrough, sticker }) {
  const shell = sculpt();
  for (const part of [tub, sidepods, cowl, floor, rearWing, frontWing, cockpit]) part(shell.add, sticker);
  const lid = sculpt(), full = sculpt(), slim = sculpt();
  helmet(lid.add);
  halo(full.add, false);
  halo(slim.add, true);
  const head = new THREE.Mesh(lid.geometry(), material);
  const hoop = new THREE.Mesh(full.geometry(), material);
  const sight = new THREE.Mesh(slim.geometry(), seeThrough);
  sight.visible = false;
  const controls = steering();
  const wheelMesh = new THREE.Mesh(controls.wheelGeometry, material);
  wheelMesh.position.copy(HUB_AT);
  return {
    parts: [new THREE.Mesh(shell.geometry(), material), head, hoop, sight, wheelMesh, new THREE.Mesh(controls.armGeometry, material)],
    wheels: WHEELS,
    suspension: [FRONT_ARMS, REAR_ARMS],
    lamps: [[0, 0.33, -2.57]],
    // soft dark patches [x, z, wide, long, how dark, blur], the tyres' own added after
    shadow: [[0, -0.45, 1.35, 3.1, 0.55, 16], [0, 0.3, 0.6, 5, 0.3, 14], [0, 2.72, 1.9, 0.4, 0.4, 10], [0, -2.35, 1.05, 0.5, 0.35, 12]],
    steer: (amount) => controls.turn(wheelMesh, amount * 0.75),
    cockpit(on) {
      head.visible = hoop.visible = !on;
      sight.visible = on;
    },
  };
}

/* ---- a car ---- */

// Cars of one kind share their shapes, so a full grid is not forty copies of the same bodywork to
// send to the graphics card: kind of car -> its meshes' geometries, in the order they are made.
const shapes = new Map();
function shareShapes(key, meshes) {
  const known = shapes.get(key);
  if (!known) shapes.set(key, meshes.map((mesh) => mesh.geometry));
  else meshes.forEach((mesh, i) => { mesh.geometry = known[i]; });
}

const COARSE = 0.04; // m: what a car far off loses, well under a pixel there
const distant = new Map(); // kind of car -> its far-off shape
// The whole car as one shape, wheels and all, without the detail too small to see from afar: corners
// are pulled onto a grid, and the triangles that leaves with no area are dropped.
function distantShape(cls, root, material) {
  if (distant.has(cls)) return distant.get(cls);
  const out = { position: [], normal: [], paint: [] };
  const p = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3(), into = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert();
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material !== material || !mesh.visible) return;
    const { position, normal, paint } = mesh.geometry.attributes;
    into.multiplyMatrices(home, mesh.matrixWorld);
    turn.getNormalMatrix(into);
    for (let i = 0; i < position.count; i += 3) {
      const at = [], facing = [];
      for (let k = i; k < i + 3; k++) {
        p.fromBufferAttribute(position, k).applyMatrix4(into);
        at.push(...p.toArray().map((v) => Math.round(v / COARSE) * COARSE));
        facing.push(...n.fromBufferAttribute(normal, k).applyMatrix3(turn).normalize().toArray());
      }
      const same = (a, b) => at[a * 3] === at[b * 3] && at[a * 3 + 1] === at[b * 3 + 1] && at[a * 3 + 2] === at[b * 3 + 2];
      if (same(0, 1) || same(1, 2) || same(0, 2)) continue;
      out.position.push(...at);
      out.normal.push(...facing);
      out.paint.push(paint.getX(i), paint.getX(i + 1), paint.getX(i + 2));
    }
  });
  const shape = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['paint', 1]]) shape.setAttribute(name, new THREE.Float32BufferAttribute(out[name], size));
  distant.set(cls, shape);
  return shape;
}

/**
 * A car of kind `cls` (cars.js). `ghost` makes the see-through one that replays a lap: tinted,
 * with no shadow or stickers.
 */
export function buildCar({ ghost = false, cls = 'formula' } = {}) {
  const uniforms = {
    paints: { value: FINISH.map(() => new THREE.Color()) },
    finishes: { value: FINISH.map((f) => new THREE.Vector4(...f)) },
    sky: { value: new THREE.Color() },
    ground: { value: new THREE.Color() },
    tint: { value: new THREE.Color() },
    tinted: { value: ghost ? 0.7 : 0 },
    opacity: { value: ghost ? 0.45 : 1 },
    shade: { value: 1 },
  };
  const paintWith = (extra) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...extra }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, transparent: ghost });
  const material = paintWith();
  const seeThrough = paintWith({ opacity: { value: ghost ? uniforms.opacity.value : 0.55 } }); // the cockpit's halo
  seeThrough.transparent = true;

  const group = new THREE.Group();
  const near = new THREE.Group(); // the car in full, swapped for `far` a good way off (setFar)
  group.add(near);
  const chassis = new THREE.Group(); // everything the springs carry
  const sticker = decals();
  const kit = cls === 'formula' ? formulaKit({ material, seeThrough, sticker })
    : cls === 'classic' ? classicKit({ material, sticker })
      : cls === 'prewar' ? prewarKit({ material, sticker })
      : cls === 'buggy' ? buggyKit({ material, sticker })
      : cls === 'junior' ? juniorKit({ material, sticker })
      : cls === 'kart' || cls === 'rental' ? kartKit({ material, sticker })
        : cls === 'truck' ? truckKit({ material, sticker })
          : cls === 'bike' ? bikeKit({ material, sticker }) : closedKit(cls, { material, sticker });
  chassis.add(...kit.parts);
  // a bike leans, wheels and all, about the line where its tyres touch the road
  const body = kit.lean ? new THREE.Group() : near;
  const lights = kit.lamps.map(glow);
  const extras = ghost ? [] : [sticker.mesh(), ...lights]; // these go with whichever is showing
  if (!ghost) chassis.add(...extras);

  const corners = kit.wheels.map((wheel) => {
    const hub = new THREE.Group(), pivot = new THREE.Group();
    const spinner = new THREE.Mesh((kit.tyre ?? tyre)(wheel), material);
    hub.position.set(wheel.x, wheel.radius, wheel.z);
    pivot.rotation.z = wheel.side * 0.02; // a touch of camber
    pivot.add(spinner, new THREE.Mesh((kit.upright ?? upright)(wheel), material));
    hub.add(pivot);
    body.add(hub);
    return { ...wheel, hub, pivot, spinner };
  });
  const arms = kit.suspension ? suspension(kit.wheels, ...kit.suspension) : null;
  body.add(chassis);
  if (body !== near) near.add(body);
  let lean = 0, bend = 0, last = null; // how far over, how sharp the line is, where it was
  const solid = [];
  near.traverse((mesh) => { if (mesh.isMesh && (mesh.material === material || mesh.material === seeThrough)) solid.push(mesh); });
  shareShapes(cls, solid);
  if (arms) near.add(new THREE.Mesh(arms.geometry, material)); // bent as it rides: each car's own
  if (!ghost) group.add(shadow(kit.shadow, kit.wheels, kit.shadowSize));

  let braking = false, dark = false; // dark: at night the tail lamps glow all the time
  const paintLamp = () => {
    uniforms.paints.value[LAMP].set(braking ? '#ff2626' : dark ? '#d01c2c' : '#7a1430');
    uniforms.finishes.value[LAMP].z = braking || dark ? 0.9 : FINISH[LAMP][2];
    for (const light of lights) {
      light.visible = braking || dark;
      light.scale.setScalar(braking ? 0.5 : 0.32);
    }
  };
  paintLamp();

  let far = null;
  return {
    group,
    /** A car far off is one plain shape: the same paint and lights, but nothing on it moves. */
    setFar(on) {
      if (ghost || kit.lean || on === Boolean(far?.parent)) return;
      far ??= new THREE.Mesh(distantShape(cls, near, material), material);
      group.remove(on ? near : far);
      group.add(on ? far : near);
      (on ? far : chassis).add(...extras);
    },
    setSteer(amount, speed = 0) {
      // Show less lock as speed rises: full at rest, about a fifth at 300 km/h.
      const shown = amount / (1 + Math.max(0, speed) / 20);
      for (const { front, pivot } of corners) if (front) pivot.rotation.y = shown * 0.32;
      kit.steer(amount);
    },
    setBrake(on) {
      if (on === braking) return;
      braking = on;
      paintLamp();
    },
    /** The view from the driver's seat: nothing in the way of looking out. */
    setCockpit(on) {
      kit.cockpit(on);
    },
    /** How much light reaches the car: 1 outside, less in a tunnel. */
    setShade(value) {
      uniforms.shade.value = value;
    },
    /** How solid the ghost is, 0 to 1. */
    setOpacity(value) {
      uniforms.opacity.value = value;
    },
    setPalette(p) {
      const c = p.car;
      // the last three are the visor, bare metal and the headlights, the same in both themes
      [c.body, c.accent, c.dark, c.tyre, c.hub, c.helmet, '#0a1128', '#8793b8'].forEach((hex, i) => uniforms.paints.value[i].set(hex));
      uniforms.paints.value[9].set('#fff1cc');
      uniforms.sky.value.set(p.hemiSky);
      uniforms.ground.value.set(p.hemiGround);
      uniforms.tint.value.set(c.ghost);
      sticker.paint(c);
      dark = Boolean(p.lamps);
      paintLamp();
    },
    spin(metres) {
      for (const { spinner, radius } of corners) spinner.rotation.x = (spinner.rotation.x + metres / radius) % (Math.PI * 2);
    },
    /** Leans a bike into its corner, once it has been put where it now is, heading `psi` at
     *  `speed` m/s, `dt` s after the last time. Worked out from the line it takes, so it holds
     *  for a ghost, a replay and a rewind alike. Everything else stays level. */
    setLean(psi, speed, dt) {
      if (!kit.lean) return;
      const { x, z } = group.position;
      if (last) {
        const moved = (x - last.x) * Math.sin(psi) + (z - last.z) * Math.cos(psi);
        const turned = Math.atan2(Math.sin(psi - last.psi), Math.cos(psi - last.psi));
        // put somewhere else (R, the grid, a skip through a replay): it stands up again
        if (Math.hypot(x - last.x, z - last.z) > 3 * speed * dt + 2 || Math.abs(turned) > 10 * dt + 0.2) bend = lean = 0;
        else if (speed < 3) bend = 0;
        else if (Math.abs(moved) > 0.03) bend = Math.max(-0.2, Math.min(0.2, turned / moved));
      }
      last = { x, z, psi };
      const want = Math.max(-0.96, Math.min(0.96, Math.atan((speed * speed * bend) / 9.81)));
      lean += (want - lean) * (1 - Math.exp(-dt * 7));
      body.rotation.z = -lean;
      group.userData.lean = lean; // for a camera that is bolted on
      kit.lean(lean);
    },
    setRide({ wheels, heave, pitch, roll }) {
      chassis.position.y = heave;
      chassis.rotation.set(-pitch, 0, kit.lean ? 0 : roll);
      chassis.updateMatrix();
      corners.forEach(({ hub, radius, from }, i) => {
        // a bike's two wheels each ride on two of the physics' four corners
        hub.position.y = radius + (from ? (wheels[from[0]] + wheels[from[1]]) / 2 : wheels[i]);
      });
      arms?.ride(chassis.matrix, wheels);
    },
  };
}

// the bloom round a rain light while braking
function glow(at) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255, 60, 60, .9)');
  fade.addColorStop(0.3, 'rgba(255, 30, 40, .35)');
  fade.addColorStop(1, 'rgba(255, 0, 0, 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), blending: THREE.AdditiveBlending, depthWrite: false }));
  sprite.scale.setScalar(0.5);
  sprite.position.set(...at);
  return sprite;
}

// A soft dark patch under the car, cheaper than real shadows: darkest where the tyres touch.
function shadow(patches, wheels, [W, L] = [2.6, 6.4]) { // m, wide and long
  const MID = 0.1;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  // drawn off the canvas so only its blurred shadow lands: ctx.filter isn't in every browser
  const soft = (x, z, w, l, alpha, blur) => {
    ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 1000;
    ctx.fillRect((x / W + 0.5) * 128 - ((w / W) * 128) / 2 - 1000, ((z - MID) / L + 0.5) * 320 - ((l / L) * 320) / 2, (w / W) * 128, (l / L) * 320);
  };
  for (const patch of patches) soft(...patch);
  for (const { x, z, half } of wheels) soft(x, z, half * 2, 0.5, 0.75, 9);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  mesh.position.set(0, 0.035, MID);
  return mesh;
}
