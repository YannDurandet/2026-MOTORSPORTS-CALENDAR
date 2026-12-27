// The Paris lap's landmarks: the Arc de Triomphe, the Eiffel Tower, the Obelisk and its fountains,
// the Trocadéro's two wings, the Grand and Petit Palais, the Invalides' dome, the two river bridges'
// statues and the grandstands on the Champs-Élysées. data/paris.json says where each stands
// (tools/build-paris.py); they are drawn by hand and simplified, they are not survey drawings.
import * as THREE from 'three';
import { solidColours, block } from './domain.js';

export const PARIS_LANDMARKS = {
  arc, eiffel, obelisk, fountain, chaillot, grandpalais, petitpalais, temple, invalides, montparnasse, sacrecoeur,
  alexandre, iena, basin, stand,
};

/* ---- shared ---- */

// A colour of the palette, part of the way to the colour of the far air (`haze`), for what stands
// on the skyline. `fog: false` keeps a landmark in sight from the far end of the lap.
function paint({ painters }, material, key, haze = 0) {
  painters.push((p) => {
    const colour = typeof key === 'function' ? key(p) : p[key];
    material.color.set(colour);
    if (haze) material.color.lerp(new THREE.Color(p.fog), haze);
  });
  return material;
}

// Everything of one colour in one mesh, lit like the rest of the track.
function seen(kit, { fog = true, haze = 0 } = {}) {
  const sets = {};
  const into = (key, geometry) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const set = (sets[key] ??= { pos: [], normal: [] });
    for (const v of g.attributes.position.array) set.pos.push(v);
    for (const v of g.attributes.normal.array) set.normal.push(v);
    g.dispose();
    geometry.dispose();
  };
  const build = () => {
    for (const [key, { pos, normal }] of Object.entries(sets)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      kit.add(g, paint(kit, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, fog }), key, haze));
    }
  };
  return { into, build };
}

// Thin lines, for lattice work and ribs.
function lines(kit, key, points, { fog = true, opacity = 1 } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.LineBasicMaterial({ fog, transparent: opacity < 1, opacity });
  paint(kit, material, key);
  kit.group.add(new THREE.LineSegments(g, material));
}

// A frame at (x, y, z) facing `yaw`: local x is to the side, z forward, y up.
function frameAt(x, y, z, yaw) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  return {
    point: (px, py, pz) => new THREE.Vector3(px, py, pz).applyMatrix4(m),
    place: (geometry) => geometry.applyMatrix4(m),
    // a box `w` wide, `h` tall, `d` deep, standing on y at (px, pz)
    box: (w, h, d, px, py, pz) => new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz).applyMatrix4(m),
  };
}

// A beam from a to b, square in section.
function beam(a, b, thick) {
  const d = b.clone().sub(a);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return new THREE.BoxGeometry(thick, thick, d.length()).lookAt(d).translate(mid.x, mid.y, mid.z);
}

// The outline [x, z, x, z, ...] as points.
const pointsOf = (flat) => Array.from({ length: flat.length / 2 }, (_, i) => new THREE.Vector2(flat[2 * i], flat[2 * i + 1]));

// The long axis of an outline: its middle, direction and half-lengths, from its longest wall.
function axisOf(flat) {
  const pts = pointsOf(flat);
  let along = new THREE.Vector2(1, 0), longest = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a.distanceTo(b) > longest) [longest, along] = [a.distanceTo(b), b.clone().sub(a).normalize()];
  });
  const across = new THREE.Vector2(-along.y, along.x);
  const span = (v) => [Math.min(...pts.map((p) => p.dot(v))), Math.max(...pts.map((p) => p.dot(v)))];
  let [a0, a1] = span(along), [b0, b1] = span(across);
  if (b1 - b0 > a1 - a0) {
    [along, across.x, across.y] = [across.clone(), -along.x, -along.y];
    [a0, a1] = span(along);
    [b0, b1] = span(across);
  }
  const centre = along.clone().multiplyScalar((a0 + a1) / 2).addScaledVector(across, (b0 + b1) / 2);
  return { centre, along, across, half: (a1 - a0) / 2, wide: (b1 - b0) / 2 };
}

// Walls with a cornice and pilasters, round an outline, `tall` above y.
function facade(made, flat, y, tall, { bay = 5.5, deep = 0.7 } = {}) {
  made.into('portland', block(flat, y - 2, y + tall));
  const corners = pointsOf(flat);
  const winding = Math.sign(THREE.ShapeUtils.area(corners));
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const length = a.distanceTo(b);
    if (length < 6) return;
    const dx = (b.x - a.x) / length, dz = (b.y - a.y) / length;
    const ox = dz * winding, oz = -dx * winding, yaw = Math.atan2(dx, dz);
    const put = (key, out, height, along, t, base, thick) => made.into(key, new THREE.BoxGeometry(thick, height, along)
      .translate(0, height / 2, 0).rotateY(yaw).translate(a.x + dx * t + ox * out, base, a.y + dz * t + oz * out));
    put('portlandShade', 0.3, 1.4, length + 1, length / 2, y - 0.5, 1);
    put('portland', 0.4, 1.3, length + 1, length / 2, y + tall - 0.6, 1.2);
    const bays = Math.floor(length / bay);
    for (let k = 0; k <= bays; k++) put('portland', deep / 2, tall - 2, 0.9, (k / Math.max(bays, 1)) * length, y + 0.8, deep);
    for (let k = 0; k < bays; k++) put('glass', 0.05, tall - 7, Math.min(2.4, length / bays - 2), ((k + 0.5) / bays) * length, y + 3.4, 0.14);
  });
}

/* ---- the Arc de Triomphe: 45 m across, 22 m deep, 50 m tall ---- */

function arc(kit, { x, y, z, yaw }) {
  const made = seen(kit, { fog: false });
  const f = frameAt(x, y, z, yaw);
  const half = 22.5, deep = 11, vault = 7.3, spring = 21.9;
  // the two piers and the great vault, cut out of one face and carried through
  const face = new THREE.Shape();
  face.moveTo(-half, -1);
  face.lineTo(-vault, -1);
  face.lineTo(-vault, spring);
  face.absarc(0, spring, vault, Math.PI, 0, true);
  face.lineTo(vault, -1);
  face.lineTo(half, -1);
  face.lineTo(half, 36);
  face.lineTo(-half, 36);
  made.into('portland', f.place(new THREE.ExtrudeGeometry(face, { depth: deep * 2, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -deep)));
  // the frieze, the cornice, the attic with its row of shields, the top
  made.into('portlandShade', f.box(half * 2 + 0.6, 1.8, deep * 2 + 0.6, 0, 33.4, 0));
  made.into('portland', f.box(half * 2 + 2.4, 2.2, deep * 2 + 2.4, 0, 36, 0));
  made.into('portland', f.box(half * 2 - 1, 9.6, deep * 2 - 1, 0, 38.2, 0));
  made.into('portland', f.box(half * 2 + 1.4, 2.2, deep * 2 + 1.4, 0, 47.8, 0));
  for (const side of [-1, 1]) {
    for (let k = -4; k <= 4; k++) {
      made.into('portlandShade', f.place(new THREE.CylinderGeometry(1.6, 1.6, 0.5, 12).rotateX(Math.PI / 2).translate(k * 4.6, 43, side * (deep - 0.35))));
    }
    // the four great reliefs, one on each pier and face
    for (const pier of [-1, 1]) {
      const at = pier * (half + vault) / 2;
      made.into('portlandShade', f.box(9, 12.5, 0.9, at, 4.5, side * (deep + 0.3)));
      made.into('portland', f.box(6.4, 8.6, 1.5, at, 6.2, side * (deep + 0.3)));
      made.into('portlandShade', f.box(3, 4.6, 2.1, at, 9.4, side * (deep + 0.3)));
      made.into('portlandShade', f.box(10, 3.4, 0.7, at, 24, side * (deep + 0.2)));
    }
  }
  // the small arch through each end
  for (const end of [-1, 1]) {
    const door = new THREE.Shape();
    door.moveTo(-4.2, -1);
    door.lineTo(-4.2, 14.5);
    door.absarc(0, 14.5, 4.2, Math.PI, 0, true);
    door.lineTo(4.2, -1);
    made.into('glass', f.place(new THREE.ShapeGeometry(door, 12).rotateY((end * Math.PI) / 2).translate(end * (half + 0.06), 0, 0)));
  }
  made.build();
}

/* ---- the Eiffel Tower ---- */

// Half the width over the outer corners, and how wide each leg is, going up.
const WIDTH = [[0, 62.5], [20, 49], [40, 40], [57, 34], [80, 27], [115, 19.5], [150, 14], [200, 9.8], [276, 6.6], [300, 4]];
const LEG = [[0, 25], [57, 15], [115, 10]];
const along = (table, y) => {
  if (y <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [y1, v1] = table[i], [y0, v0] = table[i - 1];
    if (y <= y1) return v0 + ((v1 - v0) * (y - y0)) / (y1 - y0);
  }
  return table[table.length - 1][1];
};

function eiffel(kit, { x, y, z, yaw }) {
  const made = seen(kit, { fog: false });
  const f = frameAt(x, y, z, yaw);
  const lattice = [];
  const thread = (a, b) => lattice.push(a.x, a.y, a.z, b.x, b.y, b.z);
  // one square column going up: its four chords, and crosses on each face
  const column = (cornersAt, from, to, step, thick) => {
    let last = cornersAt(from);
    for (let h = from; h < to - 0.01;) {
      const next = Math.min(to, h + step(h));
      const now = cornersAt(next);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        made.into('post', beam(last[i], now[i], thick(h)));
        thread(last[i], now[j]);
        thread(last[j], now[i]);
        thread(now[i], now[j]);
        // and a half step, so the lattice reads fine close up
        const mid = (p, q) => p.clone().add(q).multiplyScalar(0.5);
        thread(mid(last[i], now[i]), mid(last[j], now[j]));
      }
      last = now;
      h = next;
    }
  };
  // four legs up to the second floor
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const cornersAt = (h) => {
      const w = along(WIDTH, h), t = along(LEG, h);
      return [[w, w], [w - t, w], [w - t, w - t], [w, w - t]].map(([a, b]) => f.point(sx * a, h, sz * b));
    };
    column(cornersAt, 0, 115, (h) => (h < 57 ? 9.5 : 9.7), (h) => (h < 57 ? 1.9 : 1.4));
    made.into('portlandShade', f.box(27, 3, 27, sx * 50, -1, sz * 50)); // the masonry it stands on
  }
  // one shaft above it
  column((h) => {
    const w = along(WIDTH, h);
    return [[w, w], [-w, w], [-w, -w], [w, -w]].map(([a, b]) => f.point(a, h, b));
  }, 115, 276, (h) => 14 - h / 40, () => 1.1);
  // the three floors
  const floor = (h, half, thick) => {
    made.into('post', f.box(half * 2, thick, half * 2, 0, h - thick / 2, 0));
    made.into('portlandShade', f.box(half * 2 + 1.6, 0.6, half * 2 + 1.6, 0, h + thick / 2, 0));
    for (const side of [-1, 1]) {
      for (const [ax, az] of [[1, 0], [0, 1]]) {
        const n = Math.round(half / 1.4);
        for (let k = 0; k <= n; k++) {
          const t = (k / n) * 2 - 1;
          const px = ax * t * half + az * side * half, pz = az * t * half + ax * side * half;
          thread(f.point(px, h + thick / 2, pz), f.point(px, h + thick / 2 + 2.6, pz));
        }
        made.into('post', f.box(ax ? half * 2 : 0.35, 0.35, az ? half * 2 : 0.35, az * side * half, h + thick / 2 + 2.6, ax * side * half));
      }
    }
  };
  floor(57, 36.5, 4.4);
  floor(115, 21.5, 3.6);
  floor(276, 9, 4);
  // the arches under the first floor, on all four sides
  for (let side = 0; side < 4; side++) {
    const turn = (p, h) => {
      const w = along(WIDTH, h) - 1.5;
      return side === 0 ? f.point(p, h, w) : side === 1 ? f.point(p, h, -w) : side === 2 ? f.point(w, h, p) : f.point(-w, h, p);
    };
    const span = 37, ribs = [[41, 33], [47, 35]];
    const rib = ([top, rise], t) => turn(t * span, top - rise * t * t);
    const N = 22;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 - 1, b = ((i + 1) / N) * 2 - 1;
      for (const r of ribs) made.into('post', beam(rib(r, a), rib(r, b), 1));
      thread(rib(ribs[0], a), rib(ribs[1], b));
      thread(rib(ribs[0], b), rib(ribs[1], a));
      thread(rib(ribs[1], a), turn(a * span, 55));
    }
  }
  // the lantern and the mast
  made.into('post', f.box(7, 7, 7, 0, 278, 0));
  made.into('portlandShade', f.place(new THREE.CylinderGeometry(2.6, 3.6, 8, 10).translate(0, 289, 0)));
  made.into('post', f.place(new THREE.CylinderGeometry(0.5, 1.4, 37, 8).translate(0, 311.5, 0)));
  made.build();
  lines(kit, 'post', lattice, { fog: false, opacity: 0.85 });
}

/* ---- the Obelisk of Luxor ---- */

function obelisk(kit, { x, y, z }) {
  const made = seen(kit, { fog: false });
  const f = frameAt(x, y, z, 0);
  made.into('portlandShade', f.box(9, 1.1, 9, 0, -0.3, 0));
  made.into('portlandShade', f.box(6.6, 1, 6.6, 0, 0.8, 0));
  made.into('portland', f.box(4.6, 6.6, 4.6, 0, 1.8, 0));
  made.into('portlandShade', f.box(5.2, 0.6, 5.2, 0, 8.4, 0));
  const square = (top, bottom, h, at) => f.place(new THREE.CylinderGeometry(top * Math.SQRT1_2, bottom * Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).translate(0, at + h / 2, 0));
  made.into('portland', square(1.7, 2.6, 22, 9));
  made.into('boardA', square(0, 1.7, 2.6, 31)); // the gilded tip, in the house blue
  made.build();
}

/* ---- fountains: a basin, a stem with two bowls, the water thrown up ---- */

function fountain(kit, { x, y, z, r }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, 0);
  made.into('portlandShade', f.place(new THREE.CylinderGeometry(r, r + 0.4, 1, 24, 1, true).translate(0, 0.45, 0)));
  made.into('portland', f.place(new THREE.TorusGeometry(r, 0.28, 6, 32).rotateX(Math.PI / 2).translate(0, 0.95, 0)));
  made.into('sea', f.place(new THREE.CircleGeometry(r - 0.2, 24).rotateX(-Math.PI / 2).translate(0, 0.7, 0)));
  const k = r / 8.5;
  made.into('portland', f.place(new THREE.CylinderGeometry(0.5 * k, 0.9 * k, 7 * k, 10).translate(0, 3.5 * k, 0)));
  for (const [rad, at] of [[3.4, 3.4], [1.9, 6]]) {
    made.into('portlandShade', f.place(new THREE.CylinderGeometry(rad * k, 0.4 * k, 0.8 * k, 16).translate(0, at * k, 0)));
  }
  made.build();
  const spray = new THREE.MeshBasicMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  kit.add(f.place(new THREE.ConeGeometry(1.1 * k, 4.4 * k, 10, 1, true).translate(0, 9 * k, 0)), spray);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const jet = new THREE.ConeGeometry(0.45 * k, 3.2 * k, 6, 1, true).rotateZ(0.5).rotateY(-a).translate(Math.cos(a) * r * 0.62, 2.2 * k, Math.sin(a) * r * 0.62);
    kit.add(f.place(jet), spray);
  }
}

/* ---- the Trocadéro's two curved wings ---- */

function chaillot(kit, { y, rings }) {
  const made = seen(kit);
  for (const ring of rings) facade(made, ring, y, 21, { bay: 6, deep: 0.9 });
  made.build();
}

/* ---- the Grand Palais: stone below, iron and glass above ---- */

function grandpalais(kit, { y, ring }) {
  const made = seen(kit);
  facade(made, ring, y, 19, { bay: 7, deep: 1.2 });
  const { centre, along, half, wide } = axisOf(ring);
  const yaw = Math.atan2(along.x, along.y);
  const f = frameAt(centre.x, y + 19, centre.y, yaw);
  const glass = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.82, side: THREE.DoubleSide, forceSinglePass: true });
  paint(kit, glass, 'lit');
  const radius = Math.min(wide * 0.42, 21), length = half * 1.75;
  kit.add(f.place(new THREE.CylinderGeometry(radius, radius, length, 28, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.75, 1)), glass);
  const dome = f.place(new THREE.SphereGeometry(radius * 1.3, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1).translate(0, 4, 0));
  kit.add(dome, glass);
  made.into('portlandShade', f.place(new THREE.CylinderGeometry(radius * 1.32, radius * 1.32, 5, 28, 1, true).translate(0, 2, 0)));
  made.into('post', f.place(new THREE.CylinderGeometry(2.4, 3, 5, 12).translate(0, 4 + radius * 1.3 * 0.85, 0)));
  made.into('post', f.box(0.4, 8, 0.4, 0, 6 + radius * 1.3 * 0.85, 0));
  made.build();
  // the ribs of the glass
  const ribs = [];
  for (let z = -length / 2; z <= length / 2; z += 7) {
    for (let i = 0; i < 14; i++) {
      for (const k of [i, i + 1]) {
        const a = -Math.PI / 2 + (k / 14) * Math.PI;
        const p = f.point(Math.sin(a) * radius * 1.005, Math.cos(a) * radius * 0.755, z);
        ribs.push(p.x, p.y, p.z);
      }
    }
  }
  lines(kit, 'post', ribs);
}

/* ---- the Petit Palais ---- */

function petitpalais(kit, { y, ring }) {
  const made = seen(kit);
  facade(made, ring, y, 15, { bay: 5 });
  const { centre, across } = axisOf(ring);
  // its domed door faces Avenue Winston Churchill, to the west
  const out = across.x < 0 ? across : across.clone().negate();
  const pts = pointsOf(ring);
  const reach = Math.max(...pts.map((p) => p.clone().sub(centre).dot(out)));
  const door = centre.clone().addScaledVector(out, reach - 6);
  made.into('portland', new THREE.CylinderGeometry(9, 9, 6, 20).translate(door.x, y + 18, door.y));
  made.into('dome', new THREE.SphereGeometry(9.4, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(door.x, y + 21, door.y));
  made.into('portlandShade', new THREE.CylinderGeometry(1, 1.6, 5, 8).translate(door.x, y + 32.5, door.y));
  made.build();
}

/* ---- a temple front: the Palais Bourbon's colonnade, the Madeleine ---- */

function temple(kit, { x, y, z, yaw, wide, deep, tall, columns, around }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw); // z forward is the front
  const front = 0, back = -deep;
  made.into('portlandShade', f.box(wide + 4, 5, deep + 4, 0, -2, back / 2)); // the plinth, with its steps
  made.into('portland', f.box(wide - 7, tall * 0.62, deep - 7, 0, 3, back / 2));
  const shaft = tall * 0.6, radius = shaft / 16;
  const column = (px, pz) => made.into('portland', f.place(new THREE.CylinderGeometry(radius * 0.85, radius, shaft, 10).translate(px, 3 + shaft / 2, pz)));
  for (let k = 0; k < columns; k++) {
    const px = -wide / 2 + 1.5 + (k * (wide - 3)) / (columns - 1);
    column(px, front - 1.5);
    if (around) column(px, back + 1.5);
  }
  if (around) {
    const n = Math.round(deep / 6);
    for (let k = 1; k < n; k++) {
      for (const side of [-1, 1]) column(side * (wide / 2 - 1.5), front - 1.5 - (k * (deep - 3)) / n);
    }
  }
  made.into('portland', f.box(wide, tall * 0.12, deep, 0, 3 + shaft, back / 2));
  const gable = new THREE.Shape();
  gable.moveTo(-wide / 2, 0);
  gable.lineTo(wide / 2, 0);
  gable.lineTo(0, wide * 0.11);
  const top = 3 + shaft + tall * 0.12;
  made.into('portland', f.place(new THREE.ExtrudeGeometry(gable, { depth: around ? deep : 3, bevelEnabled: false }).translate(0, top, around ? back : -3)));
  made.build();
}

/* ---- the Invalides: the long front to the esplanade, and the dome behind ---- */

function invalides(kit, { x, y, z, front }) {
  const made = seen(kit, { fog: false, haze: 0.25 });
  const f = frameAt(x, y, front, 0);
  made.into('portland', f.box(196, 17, 18, 0, -1, 0));
  made.into('slate', f.box(194, 4.5, 14, 0, 16, 0));
  made.into('portland', f.box(34, 26, 22, 0, -1, -1));
  const d = frameAt(x, y, z, 0);
  made.into('portland', d.box(44, 30, 44, 0, -1, 0));
  made.into('portland', d.place(new THREE.CylinderGeometry(15, 15, 22, 24).translate(0, 40, 0)));
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    made.into('portlandShade', d.place(new THREE.CylinderGeometry(0.8, 0.8, 16, 6).translate(Math.cos(a) * 16.6, 38, Math.sin(a) * 16.6)));
  }
  made.into('portlandShade', d.place(new THREE.CylinderGeometry(17.6, 17.6, 2, 24).translate(0, 47, 0)));
  made.into('portland', d.place(new THREE.CylinderGeometry(13.4, 14.4, 8, 24).translate(0, 55, 0)));
  made.into('dome', d.place(new THREE.SphereGeometry(14, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.7, 1).translate(0, 59, 0)));
  made.into('portland', d.place(new THREE.CylinderGeometry(3.4, 3.8, 9, 10).translate(0, 86, 0)));
  made.into('dome', d.place(new THREE.ConeGeometry(2.6, 16, 10).translate(0, 98, 0)));
  made.build();
  const ribs = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    for (let k = 0; k < 10; k++) {
      for (const j of [k, k + 1]) {
        const e = (j / 10) * (Math.PI / 2) * 0.94;
        const p = d.point(Math.cos(a) * Math.cos(e) * 14.15, 59 + Math.sin(e) * 23.95, Math.sin(a) * Math.cos(e) * 14.15);
        ribs.push(p.x, p.y, p.z);
      }
    }
  }
  lines(kit, 'line', ribs, { fog: false, opacity: 0.6 });
}

/* ---- on the skyline ---- */

function montparnasse(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.55 });
  const f = frameAt(x, y, z, 0.5);
  made.into('glass', f.box(50, 209, 30, 0, -5, 0));
  made.into('portlandShade', f.box(34, 5, 20, 0, 204, 0));
  made.build();
}

function sacrecoeur(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.3 });
  const f = frameAt(x, y, z, 0);
  made.into('grid', f.place(new THREE.ConeGeometry(330, 70, 24).translate(0, -34, 0))); // the butte it crowns
  made.into('portland', f.box(52, 30, 80, 0, -2, 0));
  const domed = (r, tall, base, px, pz) => {
    made.into('portland', f.place(new THREE.CylinderGeometry(r, r, tall, 16).translate(px, base + tall / 2, pz)));
    made.into('portland', f.place(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.5, 1).translate(px, base + tall, pz)));
    made.into('portland', f.place(new THREE.CylinderGeometry(r * 0.12, r * 0.2, r * 0.8, 8).translate(px, base + tall + r * 1.8, pz)));
  };
  domed(13, 24, 28, 0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) domed(6, 14, 26, sx * 16, sz * 16);
  domed(5, 52, 0, 0, -52); // the bell tower behind
  made.build();
}

/* ---- Pont Alexandre III: four columns with their horses, one low arch, lamps along it ---- */

function spanOf({ a, b }) {
  const from = new THREE.Vector2(a[0], a[1]), to = new THREE.Vector2(b[0], b[1]);
  const dir = to.clone().sub(from), length = dir.length();
  dir.normalize();
  const right = new THREE.Vector2(-dir.y, dir.x);
  const where = (t, off) => [from.x + dir.x * t + right.x * off, from.y + dir.y * t + right.y * off];
  return { length, where, yaw: Math.atan2(dir.x, dir.y) };
}

// A horse, facing forward from y = 0: round barrel, arched neck, four thin legs, one of them raised.
function horse(made, f, key, { wings = false } = {}) {
  const limb = (from, to, thick, thin = thick) => {
    const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a);
    const g = new THREE.CylinderGeometry(thin, thick, d.length(), 7).translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    made.into(key, f.place(g.translate(a.x, a.y, a.z)));
  };
  limb([0, 1.75, -1.1], [0, 1.95, 0.9], 0.55, 0.6); // the barrel
  limb([0, 1.9, 0.75], [0, 3.1, 1.45], 0.44, 0.24); // the neck
  limb([0, 3.15, 1.35], [0, 2.7, 2.1], 0.27, 0.15); // the head
  limb([0, 2, -1.05], [0, 1, -1.75], 0.22, 0.08); // the tail
  for (const side of [-0.34, 0.34]) limb([side, 1.6, -0.9], [side, 0, -0.95], 0.2, 0.11);
  limb([-0.34, 1.6, 0.75], [-0.34, 0, 0.85], 0.2, 0.11);
  limb([0.34, 1.6, 0.75], [0.34, 1.15, 1.5], 0.2, 0.14); // the raised leg
  limb([0.34, 1.15, 1.5], [0.34, 0.55, 1.35], 0.14, 0.1);
  if (!wings) return;
  for (const side of [-1, 1]) {
    const wing = new THREE.Shape([[0, 0], [2.7, 1.5], [2.3, 0.5], [1.7, 0.3], [1.2, -0.3], [0.2, -0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
    made.into(key, f.place(new THREE.ShapeGeometry(wing).rotateY(Math.PI / 2).rotateZ(-side * 0.75).translate(side * 0.5, 2.3, 0.2)));
  }
}

function alexandre(kit, spot) {
  const made = seen(kit);
  const { length, where, yaw } = spanOf(spot);
  const { y, half } = spot;
  const ground = kit.ground;
  for (const t of [-3, length + 3]) {
    for (const side of [-1, 1]) {
      const [px, pz] = where(t, side * (half + 3));
      const base = Math.min(ground(px, pz), y) - 2;
      const f = frameAt(px, y, pz, yaw);
      made.into('portland', f.box(4.2, y - base + 4.2, 4.2, 0, base - y, 0));
      made.into('portlandShade', f.box(4.8, 0.6, 4.8, 0, 4.2, 0));
      made.into('portland', f.place(new THREE.CylinderGeometry(0.85, 1, 12, 12).translate(0, 10.8, 0)));
      made.into('portlandShade', f.box(3, 1.2, 3, 0, 16.8, 0));
      made.into('portland', f.box(2.4, 0.8, 3.6, 0, 18, 0));
      horse(made, frameAt(px, y + 18.8, pz, t < 0 ? yaw + Math.PI : yaw), 'boardA', { wings: true });
    }
  }
  // the arch: a flat bow from quay to quay under the deck
  const crown = y - 1.5, foot = 0.4;
  const bow = (t) => crown - (crown - foot) * ((2 * t) / length - 1) ** 2;
  const N = 40;
  for (const side of [-1, 1]) {
    const off = side * (half + 0.2);
    const point = (t) => {
      const [px, pz] = where(t, off);
      return new THREE.Vector3(px, bow(t), pz);
    };
    for (let i = 0; i < N; i++) made.into('portlandShade', beam(point((i / N) * length), point(((i + 1) / N) * length), 1.3));
    for (let i = 1; i < N; i += 2) {
      const t = (i / N) * length;
      const top = y - 1.1;
      if (top - bow(t) < 0.6) continue;
      const [px, pz] = where(t, off);
      made.into('portlandShade', new THREE.BoxGeometry(0.5, top - bow(t), 0.5).translate(px, (top + bow(t)) / 2, pz));
    }
    // the candelabra
    for (let t = 8; t < length - 4; t += 13) {
      const [px, pz] = where(t, side * (half + 1.1));
      const f = frameAt(px, y, pz, yaw);
      made.into('post', f.box(0.3, 4.2, 0.3, 0, -0.2, 0));
      made.into('post', f.box(0.12, 0.12, 1.5, 0, 3.4, 0));
      for (const [dz, up] of [[0, 4.3], [-0.75, 3.7], [0.75, 3.7]]) made.into('line', f.place(new THREE.SphereGeometry(0.3, 8, 6).translate(0, up, dz)));
    }
  }
  made.build();
}

/* ---- Pont d'Iéna: a man and his horse on a pedestal at each corner ---- */

function iena(kit, spot) {
  const made = seen(kit);
  const { length, where, yaw } = spanOf(spot);
  const { y, half } = spot;
  for (const t of [-4, length + 4]) {
    for (const side of [-1, 1]) {
      const [px, pz] = where(t, side * (half + 3.4));
      const base = Math.min(kit.ground(px, pz), y) - 2;
      const f = frameAt(px, y, pz, t < 0 ? yaw + Math.PI : yaw);
      made.into('portlandShade', f.box(4.4, y - base + 0.8, 5, 0, base - y, 0));
      made.into('portland', f.box(3, 5.4, 4, 0, 0.8, 0));
      made.into('portlandShade', f.box(3.6, 0.5, 4.6, 0, 6.2, 0));
      const top = frameAt(px, y + 6.7, pz, t < 0 ? yaw + Math.PI : yaw);
      horse(made, top, 'portland');
      made.into('portland', top.place(new THREE.CylinderGeometry(0.22, 0.3, 1.9, 8).translate(0.95, 0.95, 0.9)));
      made.into('portland', top.place(new THREE.SphereGeometry(0.27, 8, 6).translate(0.95, 2.15, 0.9)));
    }
  }
  made.build();
}

/* ---- water in the gardens ---- */

function basin(kit, { y, ring }) {
  const made = seen(kit);
  const pts = pointsOf(ring);
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)));
  made.into('sea', new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y + 0.12, 0));
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const length = a.distanceTo(b);
    if (length < 0.5) return;
    made.into('portlandShade', new THREE.BoxGeometry(0.5, 0.6, length + 0.3).rotateY(Math.atan2(b.x - a.x, b.y - a.y))
      .translate((a.x + b.x) / 2, y + 0.2, (a.y + b.y) / 2));
  });
  made.build();
}

/* ---- a grandstand: steps, a roof, a crowd ---- */

function stand(kit, { x, y, z, yaw, long }) {
  const made = seen(kit);
  const f = frameAt(x, y, z, yaw); // z forward looks at the track
  const ROWS = 6;
  for (let i = 0; i < ROWS; i++) made.into('wallB', f.box(long, 1 + i * 0.8, 1.1, 0, -0.2, 3 - i * 1.1));
  made.into('wallA', f.box(long, 1.2, 0.2, 0, 0, 3.7));
  made.into('boardA', f.box(long, 0.5, 0.24, 0, 0.5, 3.72));
  for (let px = -long / 2; px <= long / 2 + 0.01; px += long / 6) {
    made.into('post', f.box(0.25, 8.4, 0.25, px, -0.2, -3.6));
  }
  made.into('wallA', f.place(new THREE.BoxGeometry(long + 0.6, 0.25, 8.2).rotateX(-0.09).translate(0, 8.4, -0.4)));
  made.build();
  // the crowd: a head and shoulders in each seat that is taken
  const rnd = kit.random(Math.round(x * 7 + z));
  const seats = [];
  for (let i = 0; i < ROWS; i++) {
    for (let px = -long / 2 + 0.6; px < long / 2 - 0.4; px += 0.75) {
      if (rnd() < 0.82) seats.push([px + rnd() * 0.15, 0.8 + i * 0.8, 3 - i * 1.1, Math.floor(rnd() * 4)]);
    }
  }
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.75, 0.34).translate(0, 0.38, 0), new THREE.MeshLambertMaterial(), seats.length);
  const dummy = new THREE.Object3D();
  seats.forEach(([px, py, pz], i) => {
    const p = f.point(px, py, pz);
    dummy.position.copy(p);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
  });
  kit.painters.push((p) => {
    const colours = [p.stripe, p.kerbA, p.car.helmet, p.wallB].map((c) => new THREE.Color(c));
    seats.forEach(([, , , which], i) => crowd.setColorAt(i, colours[which]));
    if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  });
  crowd.computeBoundingSphere();
  kit.group.add(crowd);
}
