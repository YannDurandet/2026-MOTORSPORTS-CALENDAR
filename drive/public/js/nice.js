// The Nice lap's look: the sea and the pebble beach along the Promenade, the palms OpenStreetMap
// maps there, the port with its boats, the Hôtel Negresco with its dome and the castle on the
// Colline du Château. data/nice.json says where each stands (tools/build-nice.py); the dome, the
// castle, the palms, the boats and the beach are drawn by hand and simplified — original shapes,
// no logos, not survey drawings.
import * as THREE from 'three';
import { seen, frameAt, facade, beam } from './paris.js';

export const NICE_LANDMARKS = { negresco, chateau, palmrow, boats, pebbles: beach };

/* ---- the Hôtel Negresco: its long front to the Promenade, the great dome on top ---- */

function negresco(kit, { x, y, z, yaw, ring }) {
  const made = seen(kit);
  facade(made, ring, y, 26, { bay: 6.4, deep: 0.8 });            // the hotel's front, as the map has it
  const f = frameAt(x, y, z, yaw);
  made.into('cream', f.box(56, 30, 20, 0, 0, -14));              // the body behind the front
  made.into('rose', f.place(new THREE.SphereGeometry(17, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 30, -14))); // the dome
  made.into('rose', f.place(new THREE.CylinderGeometry(1.6, 1.6, 7, 10).translate(0, 44, -14)));
  made.into('gold', f.place(new THREE.SphereGeometry(1.1, 10, 8).translate(0, 48, -14)));
  for (let k = -2; k <= 2; k++) {                                // flags along the roof
    made.into('post', f.box(0.22, 7, 0.22, k * 11, 30, -4));
    made.into('lit', f.box(3.2, 2, 0.1, k * 11, 34.5, -4));
  }
  made.build();
}

/* ---- the castle on the Colline du Château: wall stubs and a tower, on the hill's top ---- */

function chateau(kit, { x, y, z }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, 0.6);
  made.into('rock', f.box(26, 5, 2.4, -9, 0, 8));                 // the curtain wall, broken
  made.into('rock', f.box(2.4, 9, 2.4, 9, 0, 8));
  made.into('rock', f.box(10, 3.4, 2.4, -14, 0, 2));
  made.into('rock', f.place(new THREE.CylinderGeometry(5.4, 6.4, 16, 12).translate(6, 8, -6))); // the keep
  made.into('rock', f.place(new THREE.ConeGeometry(6.6, 7, 12).translate(6, 19.5, -6)));
  made.into('tree', f.place(new THREE.SphereGeometry(4.5, 10, 8).scale(1.3, 0.8, 1.3).translate(-12, 4.5, -4))); // a tree on the hill
  made.build();
}

/* ---- the palms of the Promenade: a leaning trunk and a crown of fronds each ---- */

function palmrow(kit, { list }) {
  const made = seen(kit);
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [x, y, z, h] of list) {
    const lean = (rnd() - 0.5) * 0.35, away = rnd() * Math.PI * 2;
    const f = frameAt(x, y, z, away);
    const top = f.point(Math.sin(lean) * h, h, Math.cos(lean) * h);
    made.into('trunk', beam(f.point(0, 0, 0), top, 0.34));
    for (let k = 0; k < 9; k++) {                                   // the fronds, drooping out of the crown
      const a = (k / 9) * Math.PI * 2 + rnd() * 0.4;
      const tip = f.point(Math.cos(a) * 5.2 + Math.sin(lean) * h, h + 0.6 - 0.16 * 5.2, Math.sin(a) * 5.2 + Math.cos(lean) * h);
      const mid = f.point(Math.cos(a) * 2.4 + Math.sin(lean) * h * 0.7, h + 1.1, Math.sin(a) * 2.4 + Math.cos(lean) * h * 0.7);
      made.into('tree', beam(top, mid, 0.22));
      made.into('tree', beam(mid, tip, 0.16));
    }
  }
  made.build();
}

/* ---- the port: a few boats lying in the water ---- */

function boats(kit, { list }) {
  const made = seen(kit);
  for (const [x, y, z, yaw] of list) {
    const f = frameAt(x, y, z, yaw);
    made.into('portland', f.box(6.4, 1.1, 2.2, 0, 0, 0));           // the hull
    made.into('portland', f.box(2.6, 0.9, 1.6, -0.4, 1.1, 0));      // the cabin
    made.into('post', f.box(0.12, 4.6, 0.12, 0.8, 1.6, 0));         // the mast
    made.into('lit', f.place(new THREE.CircleGeometry(0.5, 10).rotateX(-Math.PI / 2).translate(0.8, 6.2, 0)));
    made.into('slate', f.box(6.6, 0.24, 2.4, 0, -0.1, 0));           // the waterline
  }
  made.build();
}

/* ---- the pebble beach: a ribbon of shingle from the road's edge down to the water ---- */

function beach(kit, { inner, outer }) {
  const a = [], b = [];
  for (let i = 0; i < inner.length; i += 3) a.push([inner[i], inner[i + 1], inner[i + 2]]);
  for (let i = 0; i < outer.length; i += 3) b.push([outer[i], outer[i + 1], outer[i + 2]]);
  const n = Math.min(a.length, b.length);
  const pos = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pos.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  kit.painters.push((p) => material.color.set(p.sandstone));
  kit.add(g, material);
}
