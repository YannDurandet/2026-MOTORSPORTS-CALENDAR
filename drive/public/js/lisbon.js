// The Lisbon lap's landmarks: the Arco da Rua Augusta and the king on his horse, the Santa Justa
// lift, the columns of Pombal and Pedro IV, the cathedral, the Panteão and the castle, the yellow
// trams, the wave pavement of the squares, and across the river the 25 de Abril bridge and the
// Cristo Rei. data/lisbon.json says where each stands (tools/build-lisbon.py); they are drawn by
// hand and simplified, they are not survey drawings. The grandstands, the theatre's columns and
// the obelisk of Restauradores are Paris's (paris.js).
import * as THREE from 'three';
import { solidColours } from './domain.js';

export const LISBON_LANDMARKS = { ruaaugusta, king, columns, lift, pedro, pombal, castle, cathedral, panteon, abril, cristo, tram, calcada };

/* ---- shared ---- */

// Everything of one colour in one mesh. A far landmark keeps out of the fog and fades part of
// the way to its colour (`haze`) instead, so that it stays in sight.
function seen(kit, { fog = true, haze = 0 } = {}) {
  if (fog && !haze) return solidColours(kit);
  const painters = { push: (paint) => kit.painters.push(paint) };
  const add = (geometry, material) => {
    material.fog = fog;
    painters.push((p) => material.color.lerp(new THREE.Color(p.fog), haze)); // after its own colour is set
    return kit.add(geometry, material);
  };
  return solidColours({ add, painters });
}

// A frame at (x, y, z) facing `yaw`: local x is to the side, z forward, y up.
function frameAt(x, y, z, yaw = 0) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  return {
    point: (px, py, pz) => new THREE.Vector3(px, py, pz).applyMatrix4(m),
    place: (geometry) => geometry.applyMatrix4(m),
    // a box `w` wide, `h` tall, `d` deep, standing on y at (px, pz)
    box: (w, h, d, px, py, pz) => new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz).applyMatrix4(m),
    // an upright cylinder standing on y
    pole: (top, bottom, h, px, py, pz, sides = 12) => new THREE.CylinderGeometry(top, bottom, h, sides).translate(px, py + h / 2, pz).applyMatrix4(m),
  };
}

// A beam from a to b, square in section.
function beam(a, b, thick) {
  const d = b.clone().sub(a);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return new THREE.BoxGeometry(thick, thick, d.length()).lookAt(d).translate(mid.x, mid.y, mid.z);
}

function lines(kit, key, points, { fog = true, haze = 0 } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.LineBasicMaterial({ fog });
  kit.painters.push((p) => {
    material.color.set(p[key]);
    if (haze) material.color.lerp(new THREE.Color(p.fog), haze);
  });
  kit.group.add(new THREE.LineSegments(g, material));
}

// A standing figure about `h` tall.
function figure(made, f, key, py, h) {
  made.into(key, f.pole(h * 0.1, h * 0.2, h * 0.72, 0, py, 0, 8));
  made.into(key, f.place(new THREE.SphereGeometry(h * 0.11, 8, 6).translate(0, py + h * 0.82, 0)));
}

/* ---- the Arco da Rua Augusta: the way from the Baixa to the river, 30 m high ---- */

function ruaaugusta(kit, { x, y, z, yaw }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw); // z forward is the face to the square
  const half = 15, deep = 5, vault = 5, spring = 14;
  const face = new THREE.Shape();
  face.moveTo(-half, -1);
  face.lineTo(-vault, -1);
  face.lineTo(-vault, spring);
  face.absarc(0, spring, vault, Math.PI, 0, true);
  face.lineTo(vault, -1);
  face.lineTo(half, -1);
  face.lineTo(half, 23);
  face.lineTo(-half, 23);
  made.into('portland', f.place(new THREE.ExtrudeGeometry(face, { depth: deep * 2, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -deep)));
  // six columns, the entablature, the attic with its clock, and Glory crowning Valour and Genius
  for (const side of [-1, 1]) {
    for (const px of [-13.6, -10, -6.6, 6.6, 10, 13.6]) {
      made.into('portlandShade', f.pole(0.55, 0.7, 15, px, 3, side * (deep + 0.7)));
      made.into('portland', f.box(1.9, 3, 1.9, px, 0, side * (deep + 0.6)));
    }
    made.into('glass', f.place(new THREE.CircleGeometry(1.7, 24).rotateY(side > 0 ? 0 : Math.PI).translate(0, 26.4, side * (deep - 0.45))));
    made.into('portlandShade', f.place(new THREE.TorusGeometry(1.9, 0.25, 6, 24).translate(0, 26.4, side * (deep - 0.45))));
  }
  made.into('portlandShade', f.box(half * 2 + 2, 1.4, deep * 2 + 3, 0, 18, 0));
  made.into('portland', f.box(half * 2 + 3, 0.9, deep * 2 + 2, 0, 23, 0));
  made.into('portland', f.box(17, 5.2, deep * 2 - 1, 0, 23.9, 0));
  made.into('portlandShade', f.box(18.4, 0.8, deep * 2, 0, 29.1, 0));
  figure(made, f, 'portland', 29.9, 7);
  for (const px of [-5.5, 5.5]) figure(made, frameAt(x + px, y, z, yaw), 'portland', 29.9, 4.4);
  made.build();
}

/* ---- Dom José I on his horse, in the middle of Praça do Comércio ---- */

// A horse, facing forward from y = 0, as on Paris's bridges (paris.js).
function horse(made, f, key) {
  const limb = (from, to, thick, thin = thick) => {
    const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a);
    const g = new THREE.CylinderGeometry(thin, thick, d.length(), 7).translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    made.into(key, f.place(g.translate(a.x, a.y, a.z)));
  };
  limb([0, 1.75, -1.1], [0, 1.95, 0.9], 0.55, 0.6);
  limb([0, 1.9, 0.75], [0, 3.1, 1.45], 0.44, 0.24);
  limb([0, 3.15, 1.35], [0, 2.7, 2.1], 0.27, 0.15);
  limb([0, 2, -1.05], [0, 1, -1.75], 0.22, 0.08);
  for (const side of [-0.34, 0.34]) limb([side, 1.6, -0.9], [side, 0, -0.95], 0.2, 0.11);
  limb([-0.34, 1.6, 0.75], [-0.34, 0, 0.85], 0.2, 0.11);
  limb([0.34, 1.6, 0.75], [0.34, 1.15, 1.5], 0.2, 0.14);
  limb([0.34, 1.15, 1.5], [0.34, 0.55, 1.35], 0.14, 0.1);
}

function king(kit, { x, y, z, yaw }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw); // he looks at the river
  made.into('portlandShade', f.box(11, 0.6, 13, 0, -0.2, 0));
  made.into('portlandShade', f.box(9, 0.6, 11, 0, 0.4, 0));
  made.into('portland', f.box(4.6, 7, 6.6, 0, 1, 0));
  made.into('portlandShade', f.box(5.4, 0.6, 7.4, 0, 8, 0));
  for (const side of [-1, 1]) figure(made, frameAt(x + side * 3.4, y, z, yaw), 'portland', 1, 4);
  const k = 1.7;
  const top = frameAt(x, y + 8.6, z, yaw);
  const big = { point: top.point, place: (g) => top.place(g.scale(k, k, k)) };
  horse(made, big, 'dome');
  made.into('dome', top.pole(0.45, 0.7, 2.6, 0, 3.4, -0.2, 8));
  made.into('dome', top.place(new THREE.SphereGeometry(0.55, 8, 6).translate(0, 6.5, -0.2)));
  made.build();
}

/* ---- Cais das Colunas: the two columns in the river ---- */

function columns(kit, { x, y, z }) {
  const made = seen(kit);
  const f = frameAt(x, y, z);
  for (const side of [-11, 11]) {
    made.into('portlandShade', f.box(3, 4.4, 3, side, -0.6, 0));
    made.into('portland', f.pole(0.75, 0.9, 6, side, 3.8, 0));
    made.into('portlandShade', f.box(2.2, 0.6, 2.2, side, 9.8, 0));
    made.into('portland', f.place(new THREE.SphereGeometry(0.8, 12, 8).translate(side, 11.1, 0)));
  }
  made.build();
}

/* ---- the Santa Justa lift: an iron tower, and the walkway to the hill ---- */

function lift(kit, { x, y, z }) {
  const made = seen(kit);
  const f = frameAt(x, y, z);
  const tall = 34, half = 3;
  const lattice = [];
  const thread = (a, b) => lattice.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const corners = [[half, half], [-half, half], [-half, -half], [half, -half]];
  for (const [cx, cz] of corners) made.into('post', f.box(0.7, tall, 0.7, cx, -1, cz));
  for (let h = -1; h < tall - 1; h += 4.2) {
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
      thread(f.point(ax, h, az), f.point(bx, h + 4.2, bz));
      thread(f.point(bx, h, bz), f.point(ax, h + 4.2, az));
      made.into('post', beam(f.point(ax, h + 4.2, az), f.point(bx, h + 4.2, bz), 0.35));
    }
  }
  made.into('glass', f.box(4, tall - 2, 4, 0, -1, 0));
  made.into('post', f.box(10, 4.4, 10, 0, tall - 1, 0));
  made.into('portlandShade', f.box(11.4, 0.6, 11.4, 0, tall + 3.4, 0));
  made.into('post', f.box(5.4, 3, 5.4, 0, tall + 4, 0));
  made.into('post', f.pole(0.1, 2.6, 4, 0, tall + 7, 0, 8));
  made.into('post', f.box(28, 2.6, 3.4, -18, tall - 1, 0)); // the walkway, west to the Carmo
  made.into('portlandShade', f.box(2.4, tall, 3, -31, -1, 0));
  made.build();
  lines(kit, 'post', lattice);
}

/* ---- the columns of Dom Pedro IV (Rossio) and of Pombal (the top of the avenue) ---- */

function pedro(kit, { x, y, z }) {
  const made = seen(kit);
  const f = frameAt(x, y, z);
  made.into('portlandShade', f.box(9, 1, 9, 0, -0.3, 0));
  made.into('portland', f.box(5, 5, 5, 0, 0.7, 0));
  made.into('portland', f.pole(1.1, 1.3, 17, 0, 5.7, 0, 20));
  made.into('portlandShade', f.box(3, 0.9, 3, 0, 22.7, 0));
  figure(made, f, 'dome', 23.6, 4);
  made.build();
}

function pombal(kit, { x, y, z, yaw }) {
  const made = seen(kit, { fog: false, haze: 0.1 });
  const f = frameAt(x, y, z, yaw); // the marquis looks down the avenue
  made.into('portlandShade', f.pole(12, 13, 2, 0, -0.6, 0, 8));
  made.into('portland', f.box(11, 9, 11, 0, 1.4, 0));
  made.into('portlandShade', f.box(12, 0.8, 12, 0, 10.4, 0));
  made.into('portland', f.pole(2.2, 3, 23, 0, 11.2, 0, 4));
  made.into('portlandShade', f.box(5, 1, 5, 0, 34.2, 0));
  figure(made, frameAt(x, y, z, yaw), 'dome', 35.2, 5.4);
  // the lion at his side
  made.into('dome', f.box(1.1, 1.4, 3, 2, 35.2, 0.3));
  made.into('dome', f.place(new THREE.SphereGeometry(0.8, 8, 6).translate(2, 37, 1.9)));
  for (const side of [-1, 1]) for (const end of [-1, 1]) figure(made, frameAt(x + side * 7.5, y, z + end * 7.5, yaw), 'portland', 1.4, 5);
  made.build();
}

/* ---- the castle on its hill ---- */

function castle(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.25 });
  const ring = [[-34, -30], [6, -38], [36, -20], [38, 18], [8, 34], [-30, 26]];
  const merlons = (f, w, d, py) => {
    for (let px = -w / 2 + 0.8; px <= w / 2 - 0.6; px += 2.4) {
      for (const pz of [-d / 2 + 0.5, d / 2 - 0.5]) made.into('sandstone', f.box(1.2, 1.5, 1, px, py, pz));
    }
    for (let pz = -d / 2 + 3; pz <= d / 2 - 3; pz += 2.4) {
      for (const px of [-w / 2 + 0.5, w / 2 - 0.5]) made.into('sandstone', f.box(1, 1.5, 1.2, px, py, pz));
    }
  };
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    const long = Math.hypot(bx - ax, bz - az);
    const wall = frameAt(x + (ax + bx) / 2, y, z + (az + bz) / 2, Math.atan2(bx - ax, bz - az));
    made.into('sandstone', wall.box(2.6, 22, long, 0, -14, 0));
    merlons(wall, 2.6, long, 8);
    const tower = frameAt(x + ax, y, z + az, Math.atan2(bx - ax, bz - az));
    made.into('sandstone', tower.box(9, 28, 9, 0, -14, 0));
    merlons(tower, 9, 9, 14);
  });
  made.build();
}

/* ---- the cathedral: two square towers and the rose window between them ---- */

function cathedral(kit, { x, y, z, yaw }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw); // z forward is the west front
  made.into('sandstone', f.box(16, 20, 44, 0, -2, -14));
  made.into('tile', f.place(new THREE.CylinderGeometry(9.2, 9.2, 44, 3).rotateX(Math.PI / 2).rotateZ(Math.PI).scale(1, 0.55, 1).translate(0, 20.4, -14)));
  for (const side of [-12, 12]) {
    made.into('sandstone', f.box(9, 30, 9, side, -2, 8));
    for (const [dx, dz] of [[-3.6, -3.6], [0, -3.6], [3.6, -3.6], [-3.6, 3.6], [0, 3.6], [3.6, 3.6], [-3.6, 0], [3.6, 0]]) {
      made.into('sandstone', f.box(1.4, 1.8, 1.4, side + dx, 28, 8 + dz));
    }
    made.into('glass', f.box(2.6, 4.6, 0.2, side, 20, 12.6));
  }
  made.into('sandstone', f.box(15, 22, 2, 0, -2, 9));
  made.into('glass', f.place(new THREE.CircleGeometry(3.2, 24).translate(0, 15, 10.1)));
  made.into('portland', f.place(new THREE.TorusGeometry(3.3, 0.4, 6, 24).translate(0, 15, 10.1)));
  const door = new THREE.Shape();
  door.moveTo(-3, -2);
  door.lineTo(-3, 4);
  door.absarc(0, 4, 3, Math.PI, 0, true);
  door.lineTo(3, -2);
  made.into('glass', f.place(new THREE.ShapeGeometry(door, 12).translate(0, 0, 10.1)));
  made.build();
}

/* ---- the Panteão: the white dome over Alfama's eastern end ---- */

function panteon(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.2 });
  const f = frameAt(x, y, z);
  made.into('portland', f.box(38, 22, 38, 0, -4, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) made.into('portland', f.box(11, 28, 11, sx * 15, -4, sz * 15));
  made.into('portlandShade', f.pole(13, 13, 14, 0, 18, 0, 24));
  made.into('portland', f.pole(14.4, 14.4, 2, 0, 31, 0, 24));
  made.into('portland', f.place(new THREE.SphereGeometry(13, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1).translate(0, 33, 0)));
  made.into('portland', f.pole(2.4, 3, 7, 0, 47, 0, 10));
  figure(made, f, 'portlandShade', 54, 4);
  made.build();
}

/* ---- the 25 de Abril bridge: red, a kilometre between its towers ---- */

function abril(kit, { x, y, z, yaw }) {
  const HAZE = { fog: false, haze: 0.22 };
  const made = seen(kit, HAZE);
  const f = frameAt(x, y, z, yaw); // local z runs along the bridge
  const deck = 70, top = 190, tower = 420, end = 900, wide = 14;
  made.into('rust', f.box(wide * 2, 6, end * 2, 0, deck - 6, 0));
  for (const pz of [-tower, tower]) {
    for (const side of [-1, 1]) made.into('rust', f.box(9, top, 9, side * wide, -2, pz));
    for (const h of [deck - 18, 112, 150, top - 8]) made.into('rust', f.box(wide * 2, 6, 6, 0, h, pz));
    made.into('portlandShade', f.box(wide * 2 + 24, 10, 26, 0, -4, pz));
  }
  for (let pz = -end; pz <= end; pz += 150) {
    if (Math.abs(Math.abs(pz) - tower) > 60) made.into('portlandShade', f.box(5, Math.abs(pz) > tower ? deck - 6 : 0.1, 5, 0, -2, pz));
  }
  // the two main cables, and the hangers from them
  const hang = [];
  const height = (pz) => (Math.abs(pz) <= tower ? deck + 6 + (top - deck - 6) * (pz / tower) ** 2 : top - (top - deck) * ((Math.abs(pz) - tower) / (end - tower)));
  for (const side of [-wide, wide]) {
    for (let pz = -end; pz < end; pz += 60) made.into('rust', beam(f.point(side, height(pz), pz), f.point(side, height(pz + 60), pz + 60), 3));
    for (let pz = -tower + 30; pz < tower; pz += 30) {
      const a = f.point(side, deck, pz), b = f.point(side, height(pz), pz);
      hang.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  made.build();
  lines(kit, 'rust', hang, HAZE);
}

/* ---- the Cristo Rei, across the river ---- */

function cristo(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.35 });
  const f = frameAt(x, y, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) made.into('portland', f.box(7, 82, 7, sx * 9, -8, sz * 9));
  made.into('portland', f.box(28, 8, 28, 0, 74, 0));
  made.into('portland', f.pole(3.4, 6, 24, 0, 82, 0, 10));
  made.into('portland', f.box(26, 4, 3.4, 0, 97, 0)); // the open arms
  made.into('portland', f.place(new THREE.SphereGeometry(3.4, 12, 8).translate(0, 109, 0)));
  made.build();
}

/* ---- a yellow tram, stopped beside the road ---- */

function tram(kit, { x, y, z, yaw }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw);
  made.into('post', f.box(1.9, 0.6, 6.6, 0, 0, 0));
  made.into('yellow', f.box(2.4, 1.25, 8.4, 0, 0.5, 0));
  made.into('wallA', f.box(2.42, 0.14, 8.42, 0, 1.75, 0));
  made.into('glass', f.box(2.3, 1.05, 8.2, 0, 1.89, 0));
  for (let pz = -3.9; pz <= 3.91; pz += 1.3) {
    for (const px of [-1.17, 1.17]) made.into('wallA', f.box(0.1, 1.05, 0.14, px, 1.89, pz));
  }
  for (const pz of [-4.1, 4.1]) for (const px of [-1.1, 0, 1.1]) made.into('yellow', f.box(0.14, 1.05, 0.1, px, 1.89, pz));
  made.into('yellow', f.box(2.4, 0.3, 8.4, 0, 2.94, 0));
  made.into('wallA', f.box(2.2, 0.28, 7.8, 0, 3.24, 0));
  made.into('wallA', f.box(1.2, 0.35, 4.6, 0, 3.52, 0));
  for (const pz of [-4.24, 4.24]) made.into('line', f.place(new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.1, pz)));
  made.into('post', beam(f.point(0, 3.8, 1), f.point(0, 5.6, -3), 0.08));
  made.build();
}

/* ---- calçada: the black and white waves underfoot ---- */

function calcada(kit, { ring }) {
  const { painters, canvasTexture, ground } = kit;
  const wave = canvasTexture(256, 256, true);
  painters.push((p) => {
    const { ctx, texture } = wave;
    ctx.fillStyle = p.portland;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = p.wave;
    for (let row = 0; row < 4; row++) {
      ctx.beginPath();
      for (let px = 0; px <= 256; px += 4) ctx.lineTo(px, row * 64 + 14 * Math.sin((px / 256) * Math.PI * 4));
      for (let px = 256; px >= 0; px -= 4) ctx.lineTo(px, row * 64 + 30 + 14 * Math.sin((px / 256) * Math.PI * 4));
      ctx.fill();
    }
    texture.needsUpdate = true;
  });
  const inside = (x, z) => {
    let odd = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if ((ring[i + 1] > z) !== (ring[j + 1] > z) && x < ring[i] + ((z - ring[i + 1]) / (ring[j + 1] - ring[i + 1])) * (ring[j] - ring[i])) odd = !odd;
    }
    return odd;
  };
  const xs = ring.filter((_, i) => !(i % 2)), zs = ring.filter((_, i) => i % 2);
  const STEP = 3, pos = [], uv = [];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += STEP) {
    for (let z = Math.min(...zs); z < Math.max(...zs); z += STEP) {
      if (!inside(x + STEP / 2, z + STEP / 2)) continue;
      for (const [dx, dz] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) {
        const px = x + dx * STEP, pz = z + dz * STEP;
        pos.push(px, ground(px, pz) + 0.12, pz);
        uv.push(px / 16, pz / 16);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  kit.add(g, new THREE.MeshBasicMaterial({ map: wave.texture, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
}
