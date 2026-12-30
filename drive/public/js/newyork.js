// The New York lap's landmarks: the two suspension bridges over the East River, the water towers
// on the roofs, the yellow cabs parked behind the walls, and the skyline's glass towers on the far
// ground. data/newyork.json says where each stands (tools/build-newyork.py); these are drawn by
// hand and simplified, they are not survey drawings, and no real names or logos appear on them.
import * as THREE from 'three';
import { seen, lines, frameAt, beam } from './paris.js';

export const NEWYORK_LANDMARKS = { suspension, watertank, cabs, skyline };

/* ---- a suspension bridge: two stone towers, main cables, suspenders and lamps ---- */

function suspension(kit, { a, b, y, half }) {
  const made = seen(kit, { haze: 0.15 });
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const f = frameAt((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1])); // z along the deck
  const TOWER = 40, T0 = 0.16, T1 = 0.84; // the towers stand near the ends of the span
  const z0 = -length / 2, z1 = length / 2;
  const tz0 = z0 + T0 * length, tz1 = z0 + T1 * length;
  // the cable's height above the deck at z along the span: straight up to each tower top from the
  // anchorages, then a parabola sagging to 12 m above the deck in the middle
  const cableY = (z) => {
    if (z <= tz0) return y + 0.5 + (TOWER - 0.5) * (z - (z0 - 14)) / (tz0 - z0 + 14);
    if (z >= tz1) return y + 0.5 + (TOWER - 0.5) * (z1 + 14 - z) / (z1 - tz1 + 14);
    const u = (z - tz0) / (tz1 - tz0);
    return y + TOWER - (TOWER - 12) * (1 - (2 * u - 1) ** 2);
  };
  // the deck's parapets, lamp posts and the truss under them
  for (const s of [-1, 1]) {
    const side = s * (half + 1.2);
    made.into('concrete', f.box(0.8, 1.6, length, side, y - 0.5, 0));
    made.into('silver', f.box(0.3, 2.6, length, side, y - 2.2, 0));
    for (let d = z0 + 6; d < z1; d += 18) {
      made.into('hands', f.box(0.24, 3.4, 0.24, side, y + 1, d));
      made.into('lit', f.place(new THREE.SphereGeometry(0.3, 8, 6).translate(side, y + 3.6, d)));
    }
  }
  // the two towers: legs either side of the deck, cross beams above and below it
  for (const tz of [tz0, tz1]) {
    for (const s of [-1, 1]) {
      const side = s * (half + 2.2);
      made.into('concrete', f.box(2.6, TOWER + 6, 2.2, side, y - 3, tz));
    }
    for (const [by, bh] of [[y + 6, 3], [y + TOWER / 2, 2.4], [y + TOWER - 6, 3]]) {
      made.into('concrete', f.box(2 * (half + 2.2) + 2.6, bh, 2.6, 0, by, tz));
    }
  }
  made.build();
  // the main cables, one each side, and the suspenders hanging from them
  const cable = [], hang = [];
  for (const s of [-1, 1]) {
    const side = s * (half + 1.6);
    for (let z = z0 - 14; z < z1 + 14; z += 8) {
      const p = f.point(side, cableY(z), z);
      const q = f.point(side, cableY(Math.min(z + 8, z1 + 14)), Math.min(z + 8, z1 + 14));
      cable.push(p.x, p.y, p.z, q.x, q.y, q.z);
    }
    for (let z = z0 + 4; z <= z1 - 4; z += 10) {
      const top = f.point(side, cableY(z), z), low = f.point(s * (half + 1.2), y + 1.2, z);
      hang.push(top.x, top.y, top.z, low.x, low.y, low.z);
    }
  }
  lines(kit, 'silver', cable, { opacity: 0.8 });
  lines(kit, 'silver', hang, { opacity: 0.55 });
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

/* ---- yellow cabs parked behind the barrier, nose to the kerb ---- */

function cabs(kit, { x, y, z, yaw, n }) {
  const made = seen(kit, { fog: false });
  const f = frameAt(x, y, z, yaw); // z along the kerb
  for (let i = 0; i < n; i++) {
    const oz = -((n - 1) / 2) * 5.2 + i * 5.2;
    const g = frameAt(x, y, z, yaw).point(0, 0, oz);
    const c = frameAt(g.x, y, g.z, yaw);
    made.into('yellow', c.box(4.4, 1.05, 1.9, 0, 0.55, 0));       // the body
    made.into('glass', c.box(2.2, 0.75, 1.7, -0.2, 1.55, 0));       // the cabin
    made.into('yellow', c.box(1.1, 0.5, 1.94, 1.75, 0.25, 0));      // the bonnet
    made.into('yellow', c.box(1.1, 0.5, 1.94, -1.75, 0.25, 0));     // the boot
    made.into('hands', c.box(4.5, 0.12, 1.0, 0, 0.62, 0));           // the checker band
    for (const [px, pz] of [[-1.4, -0.95], [1.4, -0.95], [-1.4, 0.95], [1.4, 0.95]]) {
      made.into('hands', c.place(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 10).rotateX(Math.PI / 2).translate(px, 0.34, pz)));
    }
    made.into('lit', c.box(0.3, 0.24, 0.1, 2.21, 0.85, -0.6));       // the headlights
    made.into('lit', c.box(0.3, 0.24, 0.1, 2.21, 0.85, 0.6));
  }
  made.build();
}

/* ---- the skyline: a glass tower on the far ground, its crown lit ---- */

function skyline(kit, { x, y, z, w, d, h, yaw }) {
  const made = seen(kit, { fog: false, haze: 0.5 });
  const f = frameAt(x, y, z, yaw);
  made.into('glass', f.box(w, h, d, 0, 0, 0));
  made.into('silver', f.box(w + 1.5, 2.2, d + 1.5, 0, h - 1, 0)); // the crown
  if (h > 200) { // a setback near the top, like the older towers
    made.into('glass', f.box(w * 0.62, h * 0.22, d * 0.62, 0, h + 1, 0));
    made.into('lit', f.box(w * 0.62 + 1, 1.6, d * 0.62 + 1, 0, h + h * 0.11, 0));
  } else {
    made.into('lit', f.box(w * 0.8, 1.6, d * 0.8, 0, h * 0.5, 0));
  }
  made.build();
  // the lit window lines, thin, so they read at 2 km
  const win = [];
  for (let fy = 8; fy < h - 6; fy += 7) {
    for (const s of [-1, 1]) {
      const a = f.point(s * w / 2, fy, -d / 2), b = f.point(s * w / 2, fy, d / 2);
      win.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  lines(kit, 'lit', win, { fog: false, opacity: 0.4 });
}
