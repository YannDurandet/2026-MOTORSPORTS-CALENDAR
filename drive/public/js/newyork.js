// The New York lap's landmarks: the Manhattan skyline across the Hudson, the light rail under the
// deck at the foot of Pershing Road, the ferries on the river and the water towers on the roofs.
// data/newyork.json says where each stands (tools/build-newyork.py). The skyline's shapes are
// OpenStreetMap's; the rest is drawn by hand and simplified, with no real names or logos on it.
import * as THREE from 'three';
import { seen, lines, frameAt, beam, pointsOf } from './paris.js';

export const NEWYORK_LANDMARKS = { manhattan, lightrail, ferry, watertank };

/* ---- Manhattan: every tall building as it stands, in two or three hazes by how far off it is ---- */

function manhattan(kit, { ground, list }) {
  const bands = [[1500, 0.3], [2300, 0.45], [Infinity, 0.6]].map(([to, haze]) => ({ to, made: seen(kit, { fog: false, haze }), lit: [] }));
  const rnd = kit.random(212);
  for (const [low, top, pointed, ...ring] of list) {
    const pts = pointsOf(ring), middle = pts.reduce((m, p) => m.add(p), new THREE.Vector2()).divideScalar(pts.length);
    const band = bands.find(({ to }) => middle.length() < to);
    const key = top > 180 || rnd() < 0.35 ? 'glass' : rnd() < 0.5 ? 'brick' : 'stone';
    const y0 = low ? ground + low : 0, y1 = ground + top;
    band.made.into(key, raised(pts, middle, y0, y1, pointed));
    // windows, lit here and there: short dashes on the walls that face the river
    if (pointed || top - low < 20) continue;
    const winding = Math.sign(THREE.ShapeUtils.area(pts));
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], length = a.distanceTo(b);
      const ox = ((b.y - a.y) / length) * winding, oz = (-(b.x - a.x) / length) * winding;
      if (length < 10 || ox > 0.3) return; // that wall looks away from New Jersey
      const dashes = Math.min(60, Math.round((length * (top - low)) / 130));
      for (let k = 0; k < dashes; k++) {
        const y = y0 + (Math.floor(rnd() * ((y1 - y0) / 8)) + 0.5) * 8, t = rnd() * (1 - 5 / length);
        for (const at of [t, t + 5 / length]) band.lit.push(a.x + (b.x - a.x) * at + ox, y, a.y + (b.y - a.y) * at + oz);
      }
    });
  }
  for (const { made, lit } of bands) {
    made.build();
    if (lit.length) lines(kit, 'lit', lit, { fog: false, opacity: 0.55 });
  }
}

// An outline raised from y0 to y1, or drawn in to a point there.
function raised(pts, middle, y0, y1, pointed) {
  const pos = [], out = Math.sign(THREE.ShapeUtils.area(pts));
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], [a, b] = out > 0 ? [q, p] : [p, q];
    if (pointed) pos.push(a.x, y0, a.y, b.x, y0, b.y, middle.x, y1, middle.y);
    else pos.push(a.x, y0, a.y, b.x, y0, b.y, b.x, y1, b.y, a.x, y0, a.y, b.x, y1, b.y, a.x, y1, a.y);
  });
  if (!pointed) for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) for (const i of [a, c, b]) pos.push(pts[i].x, y1, pts[i].y);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* ---- the light rail: two rails on a bed of ballast for each track, and a tram on the longest ---- */

function lightrail(kit, { lines: tracks }) {
  const made = seen(kit);
  const strip = (key, flat, from, to, lift) => {
    const pos = [];
    for (let i = 0; i + 5 < flat.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = flat.slice(i, i + 6), l = Math.hypot(bx - ax, bz - az);
      if (!l) continue;
      const nx = -(bz - az) / l, nz = (bx - ax) / l;
      const c = (x, y, z, off) => [x + nx * off, y + lift, z + nz * off];
      const [p, q, r, s] = [c(ax, ay, az, from), c(ax, ay, az, to), c(bx, by, bz, to), c(bx, by, bz, from)];
      pos.push(...p, ...q, ...r, ...p, ...r, ...s);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    made.into(key, g);
  };
  for (const flat of tracks) {
    strip('gravel', flat, -1.7, 1.7, 0.35);
    for (const side of [-0.72, 0.72]) strip('silver', flat, side - 0.06, side + 0.06, 0.5);
  }
  const longest = tracks.reduce((a, b) => (b.length > a.length ? b : a), []);
  for (let k = 0, i = 3 * Math.floor(longest.length / 6); k < 3 && i + 8 < longest.length; k++, i += 6) {
    const [ax, ay, az] = longest.slice(i, i + 3), [bx, by, bz] = longest.slice(i + 6, i + 9);
    const f = frameAt((ax + bx) / 2, (ay + by) / 2 + 0.6, (az + bz) / 2, Math.atan2(bx - ax, bz - az));
    made.into('panel', f.box(2.6, 3, 11.4, 0, 0.3, 0));
    made.into('glass', f.box(2.66, 1.1, 10.6, 0, 1.5, 0));
    made.into('slate', f.box(2.2, 0.4, 10.4, 0, 3.3, 0));
  }
  made.build();
}

/* ---- a river ferry: a white catamaran with a long glass cabin ---- */

function ferry(kit, { x, y, z, yaw }) {
  const made = seen(kit, { fog: false });
  const f = frameAt(x, y, z, yaw);
  for (const side of [-3, 3]) made.into('slate', f.box(2.2, 2, 27, side, -0.4, 0));
  made.into('panel', f.box(8.6, 1, 28, 0, 1.6, 0));
  made.into('glass', f.box(7.6, 2.2, 20, 0, 2.6, -2));
  made.into('panel', f.box(8, 0.5, 21, 0, 4.8, -2));
  made.into('glass', f.box(4.4, 1.9, 4, 0, 5.3, 5));
  made.into('panel', f.box(4.8, 0.4, 4.6, 0, 7.2, 5));
  made.into('post', f.box(0.25, 4, 0.25, 0, 7.6, 4));
  made.build();
}

/* ---- a water tower: a wooden tank on legs, with a conical roof, on a rooftop ---- */

function watertank(kit, { x, y, z, w, h }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, (x * 7 + z * 13) % 3);
  const leg = h * 0.32;
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    made.into('post', f.box(0.5, leg, 0.5, px * w * 0.32, 0, pz * w * 0.32));
  }
  made.into('timber', f.place(new THREE.CylinderGeometry(w / 2, w / 2 + 0.3, h, 14).translate(0, leg + h / 2, 0)));
  made.into('timber', f.place(new THREE.CylinderGeometry(0.6, w / 2 + 0.5, h * 0.36, 14).translate(0, leg + h + h * 0.18, 0)));
  for (let i = 0; i < 8; i++) { // the tank's staves
    const a = (i / 8) * Math.PI * 2;
    made.into('post', beam(f.point(Math.cos(a) * w * 0.48, leg, Math.sin(a) * w * 0.48), f.point(Math.cos(a) * w * 0.48, leg + h, Math.sin(a) * w * 0.48), 0.12));
  }
  made.build();
}
