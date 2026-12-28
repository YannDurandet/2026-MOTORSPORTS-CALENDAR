// The London lap's landmarks: the clock on the Elizabeth Tower, the London Eye, Buckingham Palace
// and the Victoria Memorial, Admiralty Arch, Nelson's Column, the IMAX, the river bridges and, on
// the skyline, St Paul's and the Shard. data/london.json says where each stands
// (tools/build-london.py, which takes the Palace of Westminster and the tower itself from
// OpenStreetMap's 3D shapes); these are drawn by hand and simplified, they are not survey drawings.
import * as THREE from 'three';
import { seen, lines, frameAt, beam, facade, pointsOf } from './paris.js';

export const LONDON_LANDMARKS = { clock, eye, palace, memorial, admiralty, column, imax, stpauls, shard, thames };

/* ---- the clock: four faces on the tower, at ten past ten ---- */

function clock(kit, { x, y, z, yaw, half }) {
  const made = seen(kit, { fog: false });
  for (let i = 0; i < 4; i++) {
    const f = frameAt(x, y, z, yaw + (i * Math.PI) / 2); // z comes out of this face
    const out = half + 0.25;
    made.into('gold', f.box(8.8, 8.8, 0.3, 0, -4.4, out - 0.15));
    made.into('clockface', f.place(new THREE.CircleGeometry(3.6, 32).translate(0, 0, out + 0.06)));
    made.into('hands', f.place(new THREE.TorusGeometry(3.75, 0.22, 6, 40).translate(0, 0, out + 0.08)));
    for (const [angle, long, thick] of [[-Math.PI / 3, 2.3, 0.42], [Math.PI / 3, 3.1, 0.3]]) {
      made.into('hands', f.place(new THREE.BoxGeometry(thick, long, 0.1).translate(0, long / 2 - 0.3, 0).rotateZ(angle).translate(0, 0, out + 0.14)));
    }
    for (let k = 0; k < 12; k++) {
      made.into('hands', f.place(new THREE.BoxGeometry(0.16, 0.6, 0.08).translate(0, 3.05, 0).rotateZ((k * Math.PI) / 6).translate(0, 0, out + 0.1)));
    }
  }
  made.build();
}

/* ---- the Eye: 120 m of wheel, its hub 75 m up, held from the bank side only ---- */

function eye(kit, { x, y, z, yaw }) {
  const made = seen(kit, { fog: false, haze: 0.1 });
  const f = frameAt(x, y, z, yaw); // the wheel stands in x and y, z goes to the bank
  const HUB = 75, RIM = 60;
  for (const side of [-2, 2]) made.into('silver', f.place(new THREE.TorusGeometry(RIM, 0.55, 6, 96).translate(0, HUB, side)));
  made.into('silver', f.place(new THREE.TorusGeometry(RIM - 5, 0.3, 5, 96).translate(0, HUB, 0)));
  const spokes = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const rim = f.point(Math.cos(a) * (RIM - 5), HUB + Math.sin(a) * (RIM - 5), 0), hub = f.point(Math.cos(a + 0.5) * 2.4, HUB + Math.sin(a + 0.5) * 2.4, i % 2 ? 3 : -3);
    spokes.push(rim.x, rim.y, rim.z, hub.x, hub.y, hub.z);
    for (const side of [-2, 2]) made.into('silver', beam(f.point(Math.cos(a) * RIM, HUB + Math.sin(a) * RIM, side), rim, 0.25));
  }
  // thirty-two capsules ride outside the rim
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + 0.05;
    const px = Math.cos(a) * (RIM + 3), py = HUB + Math.sin(a) * (RIM + 3);
    made.into('lit', f.place(new THREE.SphereGeometry(1, 12, 8).scale(3.2, 1.9, 2.6).translate(px, py, 0)));
    made.into('hands', f.place(new THREE.TorusGeometry(2, 0.18, 4, 20).scale(1.62, 1, 1).rotateX(Math.PI / 2).translate(px, py, 0)));
  }
  made.into('portland', f.place(new THREE.CylinderGeometry(2.6, 2.6, 9, 16).rotateX(Math.PI / 2).translate(0, HUB, 2)));
  // the A frame and its stays
  for (const s of [-1, 1]) made.into('portland', beam(f.point(0, HUB, 7), f.point(s * 17, -2, 26), 2.6));
  made.into('portlandShade', f.box(46, 2.4, 9, 0, -1.6, 27));
  for (const s of [-1, 0, 1]) made.into('silver', beam(f.point(0, HUB, 6), f.point(s * 9, -1, 58), 0.4));
  made.build();
  lines(kit, 'silver', spokes, { fog: false, opacity: 0.55 });
}

/* ---- the Palace: its own outline, a portico and a balcony towards the Mall, a flag ---- */

function palace(kit, { y, rings, face }) {
  const made = seen(kit);
  facade(made, rings[0], y, 22, { bay: 5.2, deep: 0.6 });
  const pts = pointsOf(rings[0]);
  const centre = pts.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(pts.length);
  const to = new THREE.Vector2(face[0], face[1]).sub(centre).normalize();
  // the front is as far towards the memorial as the outline goes
  const reach = Math.max(...pts.map((p) => p.clone().sub(centre).dot(to)));
  const yaw = Math.atan2(to.x, to.y);
  const f = frameAt(centre.x + to.x * reach, y, centre.y + to.y * reach, yaw); // z out of the front
  made.into('portland', f.box(30, 24, 3, 0, -1, 0.6));
  for (let k = -3; k <= 3; k++) made.into('portland', f.place(new THREE.CylinderGeometry(0.75, 0.85, 15, 10).translate(k * 3.9, 13.5, 2.8)));
  made.into('portlandShade', f.box(31, 1.6, 5, 0, 21, 1.8));
  const gable = new THREE.Shape([new THREE.Vector2(-15, 0), new THREE.Vector2(15, 0), new THREE.Vector2(0, 5)]);
  made.into('portland', f.place(new THREE.ExtrudeGeometry(gable, { depth: 3.5, bevelEnabled: false }).translate(0, 22.6, 0.2)));
  // the balcony, with its red drape
  made.into('portlandShade', f.box(12, 0.5, 2.4, 0, 6, 3.2));
  made.into('lantern', f.box(12, 1.1, 0.15, 0, 6.5, 4.4));
  made.into('post', f.box(0.25, 12, 0.25, 0, 25, -4));
  made.into('lantern', f.box(4.6, 2.4, 0.1, 2.4, 34.4, -4));
  made.build();
}

/* ---- the Victoria Memorial: white steps, a pillar, a gilded Victory ---- */

function memorial(kit, { x, y, z, yaw }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw);
  const round = (top, bottom, h, at, key = 'portland') => made.into(key, f.place(new THREE.CylinderGeometry(top, bottom, h, 24).translate(0, at + h / 2, 0)));
  round(17, 18, 1.2, -0.3, 'portlandShade');
  round(13, 13.6, 1.4, 0.9);
  round(8.5, 9, 1.6, 2.3, 'portlandShade');
  made.into('portland', f.box(7, 9, 7, 0, 3.9, 0));
  for (let i = 0; i < 4; i++) { // a seated figure on each side
    const g = frameAt(x, y, z, yaw + (i * Math.PI) / 2);
    made.into('portland', g.box(2.6, 2.6, 2, 0, 3.9, 5.2));
    made.into('portland', g.place(new THREE.SphereGeometry(0.8, 10, 8).translate(0, 7.4, 5.2)));
  }
  round(2, 2.8, 8, 12.9);
  round(3, 2.2, 1.2, 20.9, 'portlandShade');
  made.into('gold', f.place(new THREE.SphereGeometry(1.2, 14, 10).translate(0, 23.2, 0)));
  made.into('gold', f.place(new THREE.ConeGeometry(0.9, 3.4, 10).translate(0, 25.8, 0)));
  made.into('gold', f.place(new THREE.SphereGeometry(0.45, 10, 8).translate(0, 27.8, 0)));
  for (const s of [-1, 1]) {
    const wing = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(s * 2.8, 2.4), new THREE.Vector2(s * 0.5, -0.6)]);
    made.into('gold', f.place(new THREE.ShapeGeometry(wing).translate(0, 26.4, -0.3)));
  }
  made.build();
}

/* ---- Admiralty Arch: one great opening over the road ---- */

function admiralty(kit, { x, y, z, yaw, half }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw); // z runs along the road
  const open = half + 2.2, wide = open + 11, tall = 23, deep = 13, spring = 7.5, rise = 5.5;
  const front = new THREE.Shape();
  front.moveTo(-wide, -1);
  front.lineTo(-open, -1);
  front.lineTo(-open, spring);
  for (let i = 1; i <= 24; i++) {
    const a = Math.PI - (i / 24) * Math.PI;
    front.lineTo(Math.cos(a) * open, spring + Math.sin(a) * rise);
  }
  front.lineTo(open, -1);
  front.lineTo(wide, -1);
  front.lineTo(wide, tall);
  front.lineTo(-wide, tall);
  made.into('portland', f.place(new THREE.ExtrudeGeometry(front, { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2)));
  made.into('portlandShade', f.box(wide * 2 + 1.6, 1.2, deep + 1.6, 0, 15.4, 0)); // the cornice
  made.into('portlandShade', f.box(wide * 2 + 1, 0.8, deep + 1, 0, tall, 0));
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      // columns by each pier, a side arch, and windows over it
      for (const dx of [1.4, 4, 6.6, 9.2]) made.into('portland', f.place(new THREE.CylinderGeometry(0.6, 0.7, 14.6, 10).translate(s * (open + dx), 7.6, d * (deep / 2 + 0.8))));
      made.into('slate', f.box(3.4, 5.6, 0.2, s * (open + 5.3), -0.5, d * (deep / 2 + 0.05)));
      for (let k = -2; k <= 2; k++) made.into('glass', f.box(1.7, 3.4, 0.2, k * 4.6 + s * 0.01, 17.6, d * (deep / 2 + 0.05)));
    }
  }
  made.build();
}

/* ---- Nelson's Column, and the lions round its foot ---- */

function column(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.1 });
  const f = frameAt(x, y, z, 0);
  made.into('portlandShade', f.box(15, 1.4, 15, 0, -0.4, 0));
  made.into('portland', f.box(7, 7, 7, 0, 1, 0));
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    made.into('hands', f.box(2.2, 1.5, 4.6, sx * 6, 1, sz * 5));
    made.into('hands', f.place(new THREE.SphereGeometry(1.05, 10, 8).translate(sx * 6, 3.1, sz * 6.6)));
  }
  made.into('portland', f.place(new THREE.CylinderGeometry(1.7, 2.2, 36, 16).translate(0, 26, 0)));
  made.into('portlandShade', f.place(new THREE.CylinderGeometry(2.9, 1.7, 2.6, 16).translate(0, 45.3, 0)));
  made.into('portland', f.box(4.6, 1, 4.6, 0, 46.6, 0));
  made.into('portlandShade', f.place(new THREE.CylinderGeometry(0.7, 1, 4.6, 10).translate(0, 49.9, 0)));
  made.into('portlandShade', f.place(new THREE.SphereGeometry(0.65, 10, 8).translate(0, 52.7, 0)));
  made.build();
}

/* ---- the IMAX: a glass drum in the middle of its roundabout ---- */

function imax(kit, { x, y, z, r }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, 0);
  const drum = (radius, h, at, key) => made.into(key, f.place(new THREE.CylinderGeometry(radius, radius, h, 48, 1, true).translate(0, at + h / 2, 0)));
  drum(r, 4, -0.5, 'portlandShade');
  drum(r - 0.8, 17, 3.5, 'glass');
  drum(r, 1, 20.5, 'lit');
  made.into('slate', f.place(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2).translate(0, 21.5, 0)));
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    made.into(i % 3 ? 'boardA' : 'lit', f.place(new THREE.BoxGeometry(2.4, 13 + (i % 5) * 0.7, 0.2).translate(0, 11.5, r - 0.55).rotateY(a)));
  }
  made.build();
}

/* ---- on the skyline ---- */

function stpauls(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.3 });
  const f = frameAt(x, y, z, 0);
  made.into('portland', f.box(120, 30, 36, 8, -2, 0));
  made.into('portland', f.box(40, 30, 70, 8, -2, 0));
  made.into('portland', f.place(new THREE.CylinderGeometry(19, 20, 26, 32).translate(8, 41, 0)));
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    made.into('portlandShade', f.place(new THREE.CylinderGeometry(0.9, 0.9, 16, 6).translate(8 + Math.cos(a) * 21, 39, Math.sin(a) * 21)));
  }
  made.into('portlandShade', f.place(new THREE.CylinderGeometry(22, 22, 2.4, 32).translate(8, 48, 0)));
  made.into('silver', f.place(new THREE.SphereGeometry(17, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.45, 1).translate(8, 54, 0)));
  made.into('portland', f.place(new THREE.CylinderGeometry(3.6, 4.4, 12, 12).translate(8, 84, 0)));
  made.into('gold', f.place(new THREE.SphereGeometry(2, 12, 8).translate(8, 92, 0)));
  made.into('gold', f.box(0.8, 9, 0.8, 8, 93, 0));
  made.into('gold', f.box(4, 0.8, 0.8, 8, 98, 0));
  for (const s of [-1, 1]) { // the two west towers
    made.into('portland', f.box(13, 52, 13, -48, -2, s * 17));
    made.into('portland', f.place(new THREE.CylinderGeometry(4.6, 6, 12, 12).translate(-48, 56, s * 17)));
    made.into('silver', f.place(new THREE.ConeGeometry(4.6, 8, 12).translate(-48, 66, s * 17)));
  }
  made.build();
}

function shard(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.4 });
  const f = frameAt(x, y, z, 0.3);
  // four faces of glass that do not quite meet at the top
  const half = 32, tall = 310, gap = 3.5;
  for (let i = 0; i < 4; i++) {
    const g = frameAt(x, y, z, 0.3 + (i * Math.PI) / 2);
    const corners = [g.point(-half, 0, half), g.point(half, 0, half), g.point(gap - 1, tall - (i % 2) * 14, gap), g.point(-gap, tall - ((i + 1) % 2) * 14, gap)];
    const face = new THREE.BufferGeometry().setFromPoints([corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]]);
    face.computeVertexNormals();
    made.into(i % 2 ? 'glass' : 'silver', face);
  }
  const ribs = [];
  for (let h = 20; h < tall - 40; h += 14) {
    const w = half - (half - gap) * (h / tall);
    const ring = [[-w, w], [w, w], [w, -w], [-w, -w]].map(([px, pz]) => f.point(px, h, pz));
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % 4];
      ribs.push(a.x, a.y, a.z, b.x, b.y, b.z);
    });
  }
  made.build();
  lines(kit, 'lit', ribs, { fog: false, opacity: 0.35 });
}

/* ---- the river bridges: parapets and lamps, and Westminster's green arches ---- */

function thames(kit, { name, a, b, y, half }) {
  const made = seen(kit);
  const green = name.startsWith('Westminster'); // it matches the benches of the House of Commons
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const f = frameAt((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1])); // z along the bridge
  const spans = green ? 7 : 5, each = length / spans;
  for (const s of [-1, 1]) {
    const side = s * (half + 1.5);
    made.into(green ? 'hedge' : 'concrete', f.box(0.7, 1.5, length, side, y - 0.4, 0));
    made.into(green ? 'hedge' : 'concrete', f.box(0.9, 2.2, length, side, y - 2.6, 0));
    for (let d = -length / 2 + 8; d < length / 2; d += 24) {
      made.into('hands', f.box(0.28, 4.2, 0.28, side, y + 1, d));
      made.into('hands', f.box(1.5, 0.14, 0.14, side, y + 4.6, d));
      for (const [dx, h] of [[0, 5.5], [-0.7, 4.9], [0.7, 4.9]]) made.into('lit', f.place(new THREE.SphereGeometry(0.34, 8, 6).translate(side + dx, y + h, d)));
    }
    // the arches under it, from pier to pier
    for (let k = 0; k < spans; k++) {
      const from = -length / 2 + k * each;
      let last = null;
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const p = f.point(side, Math.max(0.6, (y - 3) * Math.sin(Math.PI * (0.08 + 0.84 * t))), from + t * each);
        if (last) made.into(green ? 'hedge' : 'concrete', beam(last, p, green ? 0.9 : 1.3));
        last = p;
      }
      made.into('portlandShade', f.box(2.6, y - 2.4, 3.2, side, -1, from));
    }
  }
  made.build();
}
