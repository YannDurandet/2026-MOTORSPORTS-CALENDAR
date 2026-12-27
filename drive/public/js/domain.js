// The Auckland Domain lap's own scenery: the War Memorial Museum, the cenotaph in front of it, the
// arch of Grafton Bridge and the trees. data/domain.json says where each stands (tools/build-domain.py);
// the museum and the bridge are simplified by hand, they are not survey drawings.
import * as THREE from 'three';

export const DOMAIN_LANDMARKS = { museum, cenotaph, graftonArch };

// Everything of one colour goes into one mesh, lit like the rest of the track.
export function solidColours({ add, painters }) {
  const sets = {};
  const into = (key, geometry) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const set = (sets[key] ??= { pos: [], normal: [] });
    for (const v of g.attributes.position.array) set.pos.push(v);
    for (const v of g.attributes.normal.array) set.normal.push(v);
    g.dispose();
    geometry.dispose();
  };
  // a box standing on `y`, turned so that its depth runs along the heading `yaw`
  const box = (key, width, height, depth, x, y, z, yaw = 0) => into(key, new THREE.BoxGeometry(width, height, depth).rotateY(yaw).translate(x, y + height / 2, z));
  const build = () => {
    for (const [key, { pos, normal }] of Object.entries(sets)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
      painters.push((p) => material.color.set(p[key]));
      add(g, material);
    }
  };
  return { into, box, build };
}

// An outline [x, z, x, z, ...] raised from y0 to y1.
export function block(ring, y0, y1) {
  const shape = new THREE.Shape();
  for (let i = 0; i < ring.length; i += 2) shape[i ? 'lineTo' : 'moveTo'](ring[i], -ring[i + 1]);
  return new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);
}

/* ---- the War Memorial Museum ---- */

function museum(kit, { y, parts }) {
  const made = solidColours(kit);
  const boxed = parts.map(([height, ring]) => {
    const xs = ring.filter((_, i) => i % 2 === 0), zs = ring.filter((_, i) => i % 2 === 1);
    return { height, ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  const area = (p) => (p.x1 - p.x0) * (p.z1 - p.z0);
  const main = boxed.reduce((a, b) => (area(b) > area(a) ? b : a));
  const porch = boxed.reduce((a, b) => (b.z0 < a.z0 ? b : a)); // the north front
  const court = boxed.filter((p) => p !== main && p.height >= 18).reduce((a, b) => (b.z1 > a.z1 ? b : a)); // under the dome

  for (const part of boxed) if (part !== porch) made.into('portland', block(part.ring, y - 1, y + part.height));

  // the long walls: a plinth, a cornice, and pilasters with tall windows between them
  const corners = [];
  for (let i = 0; i < main.ring.length; i += 2) corners.push(new THREE.Vector2(main.ring[i], main.ring[i + 1]));
  const winding = Math.sign(THREE.ShapeUtils.area(corners));
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const length = a.distanceTo(b);
    if (length < 6) return;
    const dx = (b.x - a.x) / length, dz = (b.y - a.y) / length;
    const ox = dz * winding, oz = -dx * winding, yaw = Math.atan2(dx, dz);
    const put = (key, out, height, along, t, base, thick) => made.box(key, thick, height, along, a.x + dx * t + ox * out, base, a.y + dz * t + oz * out, yaw);
    put('portlandShade', 0.3, 2.2, length + 1.2, length / 2, y - 0.6, 1.2);
    put('portland', 0.35, 1, length + 1.1, length / 2, y + main.height - 0.9, 1.3);
    const bays = Math.floor(length / 4.6);
    for (let k = 0; k <= bays; k++) put('portland', 0.2, main.height - 2.6, 0.9, (k / bays) * length, y + 1.6, 0.6);
    for (let k = 0; k < bays; k++) put('glass', 0.06, 5.4, 1.5, ((k + 0.5) / bays) * length, y + 4.4, 0.14);
  });

  // the portico: steps, eight Doric columns, the entablature and the pediment
  const cx = (porch.x0 + porch.x1) / 2, width = porch.x1 - porch.x0, front = porch.z0, back = porch.z1 + 1;
  for (let k = 0; k < 3; k++) {
    const near = front - 3.6 + k * 1.1;
    made.box('portlandShade', width + 6 - k * 1.6, 0.5, back - near, cx, y - 0.5 + 0.45 * k, (near + back) / 2);
  }
  const foot = y + 0.9, shaft = 9.4;
  for (let k = 0; k < 8; k++) {
    const x = porch.x0 + 1.4 + (k * (width - 2.8)) / 7, z = front + 0.9;
    made.into('portland', new THREE.CylinderGeometry(0.72, 0.95, shaft, 12).translate(x, foot + shaft / 2, z));
    made.box('portland', 2.1, 0.45, 2.1, x, foot + shaft, z);
  }
  made.box('glass', width - 3, 8.2, 0.3, cx, foot, porch.z1 - 0.2); // the shade behind the columns
  made.box('portland', width + 0.8, 1.9, back - front, cx, foot + shaft + 0.45, (front + back) / 2);
  const gable = new THREE.Shape();
  gable.moveTo(-width / 2 - 0.5, 0);
  gable.lineTo(width / 2 + 0.5, 0);
  gable.lineTo(0, 3.6);
  made.into('portland', new THREE.ExtrudeGeometry(gable, { depth: back - front, bevelEnabled: false }).translate(cx, foot + shaft + 2.35, front));

  // the copper roof over the south court, rolling like the volcanoes it stands for
  const dome = new THREE.SphereGeometry(1, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const at = dome.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i);
    at.setY(i, at.getY(i) * (1 + 0.3 * Math.sin(3 * Math.atan2(z, x)) * Math.sin(Math.PI * Math.min(1, Math.hypot(x, z)))));
  }
  dome.computeVertexNormals();
  made.into('dome', dome.scale((court.x1 - court.x0) / 2, 5.5, (court.z1 - court.z0) / 2).translate((court.x0 + court.x1) / 2, y + court.height, (court.z0 + court.z1) / 2));
  made.build();
}

/* ---- the cenotaph, after the one in Whitehall ---- */

function cenotaph(kit, { x, y, z }) {
  const made = solidColours(kit);
  [[9, 7, 0], [7.2, 5.4, 0.5], [5.6, 4, 1]].forEach(([w, d, h]) => made.box('portlandShade', w, 0.5, d, x, y + h - 0.2, z));
  made.box('portland', 3.6, 1.2, 2.4, x, y + 1.3, z);
  made.box('portland', 3.1, 5.6, 2, x, y + 2.5, z);
  made.box('portland', 2.6, 1.5, 1.6, x, y + 8.1, z);
  made.box('portlandShade', 3, 0.35, 2, x, y + 9.6, z);
  made.box('portland', 2.2, 0.8, 1.1, x, y + 9.95, z);
  made.build();
}

/* ---- Grafton Bridge: two concrete ribs under the deck, with posts up to it ---- */

function graftonArch(kit, { x, y, z, yaw, span, rise }) {
  const made = solidColours(kit);
  const along = [Math.sin(yaw), Math.cos(yaw)], across = [Math.cos(yaw), -Math.sin(yaw)];
  const where = (t, off) => [x + along[0] * t + across[0] * off, z + along[1] * t + across[1] * off];
  const soffit = (t) => kit.track.locate(...where(t, 0)).frame.y - 1.1;
  const crown = soffit(0) - 0.9;
  const rib = (t) => crown - rise * ((2 * t) / span) ** 2;
  const point = (t, off) => {
    const [px, pz] = where(t, off);
    return new THREE.Vector3(px, rib(t), pz);
  };
  const bar = (a, b, width, thick) => {
    const d = b.clone().sub(a), mid = a.clone().add(b).multiplyScalar(0.5);
    made.into('portland', new THREE.BoxGeometry(width, thick, d.length() + 0.3).lookAt(d).translate(mid.x, mid.y, mid.z));
  };
  const RIB = 4.6, PIECES = 32;
  for (const off of [-RIB, RIB]) {
    for (let i = 0; i < PIECES; i++) bar(point((i / PIECES - 0.5) * span, off), point(((i + 1) / PIECES - 0.5) * span, off), 1.5, 1.8);
  }
  for (let t = -span / 2 + 8; t < span / 2; t += 8.5) {
    const top = soffit(t), bottom = rib(t) + 0.7;
    if (top - bottom < 0.8) continue;
    for (const off of [-RIB, RIB]) {
      const [px, pz] = where(t, off);
      made.box('portland', 0.9, top - bottom, 0.9, px, bottom, pz, yaw);
    }
    const [px, pz] = where(t, 0);
    made.box('portlandShade', RIB * 2, 0.5, 0.5, px, bottom + 0.2, pz, yaw);
  }
  for (const t of [-span / 2, span / 2]) { // the big piers where the ribs spring from the gully's sides
    const [px, pz] = where(t, 0);
    const low = Math.min(kit.ground(px, pz), rib(t)) - 2;
    made.box('portland', 2 * RIB + 3.4, soffit(t) - low, 3.2, px, low, pz, yaw);
  }
  made.build();
}

/* ---- trees: a crown and a trunk each, a batch for each 220 m square ---- */

export function trees({ group, painters, random }, list) {
  const rnd = random(41);
  const paint = (key) => {
    const material = new THREE.MeshLambertMaterial({ flatShading: true });
    painters.push((p) => material.color.set(p[key]));
    return material;
  };
  // a lumpy ball: each corner of an icosahedron pushed in or out, the same for every face that shares it
  const crown = new THREE.IcosahedronGeometry(1, 1), corner = crown.attributes.position;
  for (let i = 0; i < corner.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(corner, i);
    const noise = Math.abs(Math.sin(p.x * 12.9898 + p.y * 78.233 + p.z * 37.719) * 43758.5453) % 1;
    corner.setXYZ(i, ...p.multiplyScalar(0.78 + 0.44 * noise).toArray());
  }
  const trunk = new THREE.CylinderGeometry(0.7, 1, 1, 5).translate(0, 0.5, 0);
  const leaves = paint('tree'), bark = paint('trunk');
  const squares = new Map();
  for (const tree of list) {
    const key = `${Math.floor(tree[0] / 220)},${Math.floor(tree[2] / 220)}`;
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key).push(tree);
  }
  const dummy = new THREE.Object3D(), shade = new THREE.Color();
  for (const set of squares.values()) {
    const tops = new THREE.InstancedMesh(crown, leaves, set.length), stems = new THREE.InstancedMesh(trunk, bark, set.length);
    set.forEach(([x, y, z, height, radius], i) => {
      const half = Math.min(height * 0.36, radius * 1.25), wide = radius * 0.78;
      dummy.position.set(x, y + height - half, z);
      dummy.rotation.set(0, rnd() * 6.28, 0);
      dummy.scale.set(wide, half, wide);
      dummy.updateMatrix();
      tops.setMatrixAt(i, dummy.matrix);
      tops.setColorAt(i, shade.setScalar(0.8 + rnd() * 0.4));
      dummy.position.set(x, y - 0.3, z);
      const girth = 0.1 + radius * 0.07;
      dummy.scale.set(girth, height - half, girth);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
    });
    group.add(tops, stems);
  }
}
