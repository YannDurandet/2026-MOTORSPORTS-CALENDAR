// The San Francisco lap's landmarks: the Golden Gate and Bay bridges, Alcatraz, the Transamerica
// Pyramid, Coit Tower, Salesforce Tower, the Ferry Building's clock, the crooked bricks of Lombard
// Street with their flower beds, cable car rails and cars, Chinatown's lanterns, piers and palms.
// data/sanfrancisco.json says where each stands (tools/build-sanfrancisco.py); they are drawn by
// hand and simplified, they are not survey drawings.
import * as THREE from 'three';
import { rightOf } from './track.js';
import { block } from './domain.js';

export const SANFRANCISCO_LANDMARKS = {
  pyramid, coit, salesforce, clocktower, baybridge, goldengate, alcatraz, island, cablecar, lanterns,
  crooked, rails, piers, palms,
};

/* ---- shared ---- */

// A colour of the palette, part of the way to the colour of the far air (`haze`), for what stands
// a long way off. `fog: false` keeps it in sight from the far end of the lap.
function paint({ painters }, material, key, haze = 0) {
  painters.push((p) => {
    material.color.set(p[key]);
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

// A frame at (x, y, z) whose +z runs along a compass `bearing` in degrees: x is to the side, y up.
function frameAt(x, y, z, bearing) {
  const m = new THREE.Matrix4().makeRotationY(Math.PI - (bearing * Math.PI) / 180).setPosition(x, y, z);
  return {
    point: (px, py, pz) => new THREE.Vector3(px, py, pz).applyMatrix4(m),
    place: (geometry) => geometry.applyMatrix4(m),
    // a box `w` wide, `h` tall, `d` deep, standing on y at (px, pz)
    box: (w, h, d, px, py, pz) => new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz).applyMatrix4(m),
  };
}

// A square-sectioned beam from a to b.
function beam(a, b, thick) {
  const d = b.clone().sub(a);
  const g = new THREE.BoxGeometry(thick, d.length(), thick);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

// Thin lines, for cables and hangers.
function lines(kit, key, points, { fog = true, haze = 0 } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  kit.group.add(new THREE.LineSegments(g, paint(kit, new THREE.LineBasicMaterial({ fog }), key, haze)));
}

// A cable from tower top to tower top, hanging `sag` metres lower in the middle, with hangers
// down to the deck.
function cable(out, at, from, to, high, low, side) {
  const n = 24, span = to - from;
  const height = (t) => (Array.isArray(low) ? high + (low[0] - high) * t + (low[1] || 0) * 4 * t * (1 - t) : high - (high - low) * 4 * t * (1 - t));
  let was = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = at.point(side, height(t), from + span * t);
    if (was) out.cables.push(was.x, was.y, was.z, p.x, p.y, p.z);
    if (i > 0 && i < n) {
      const foot = at.point(side, out.deck, from + span * t);
      out.hangers.push(p.x, p.y, p.z, foot.x, foot.y, foot.z);
    }
    was = p;
  }
}

/* ---- the two bridges ---- */

// The Golden Gate: two towers 1280 m apart and 227 m out of the water, the deck at 67 m, all of it
// in International Orange. Drawn nearer and smaller than in life (`scale`), so that it looks right.
function goldengate(kit, { x, z, bearing, scale }) {
  const at = frameAt(x, 0, z, bearing);
  const made = seen(kit, { fog: false, haze: 0.28 });
  const s = scale, up = 1.25 * s, deck = 67 * up, top = 227 * up, main = 640 * s, end = 983 * s, wide = 13.5 * s;
  for (const k of [-1, 1]) {
    for (const side of [-1, 1]) {
      // each leg steps in as it climbs
      made.into('bridge', at.box(12 * s, 90 * up, 18 * s, side * wide, 0, k * main));
      made.into('bridge', at.box(10 * s, 70 * up, 14 * s, side * wide, 90 * up, k * main));
      made.into('bridge', at.box(8 * s, 67 * up, 11 * s, side * wide, 160 * up, k * main));
    }
    for (const h of [56, 112, 150, 186, 216]) made.into('bridge', at.box(2 * wide, 9 * up, 7 * s, 0, h * up, k * main));
  }
  made.into('bridge', at.box(2 * wide, 9 * s, 2 * end + 700 * s, 0, deck - 9 * s, 0));
  const out = { cables: [], hangers: [], deck };
  for (const side of [-wide, wide]) {
    cable(out, at, -main, main, top, deck + 5 * s, side);
    cable(out, at, main, end, top, [deck, -30 * s], side);
    cable(out, at, -main, -end, top, [deck, -30 * s], side);
  }
  lines(kit, 'bridge', out.cables, { fog: false, haze: 0.2 });
  lines(kit, 'bridge', out.hangers, { fog: false, haze: 0.5 });
  // the Marin headlands it lands on
  for (const [dx, dz, r, h] of [[-260, end + 420 * s, 420, 120], [240, end + 700 * s, 520, 150], [-700, end + 500 * s, 460, 100]]) {
    const p = at.point(dx, 0, dz);
    made.into('headland', new THREE.SphereGeometry(1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(r, h, r * 0.7).translate(p.x, -4, p.z));
  }
  made.build();
}

// The western Bay Bridge: two suspension bridges end to end, sharing the concrete anchorage in the
// middle, from Rincon Hill to Yerba Buena Island.
function baybridge(kit, { x, z, bearing }) {
  const at = frameAt(x, 0, z, bearing);
  const made = seen(kit, { fog: false, haze: 0.18 });
  const deck = 62, wide = 13;
  const towers = [0, 704, 1412, 2116], anchor = 1058, ends = [-354, 2470];
  towers.forEach((d, k) => {
    const top = k === 1 || k === 2 ? 158 : 148;
    for (const side of [-wide, wide]) made.into('silver', at.box(7, top, 10, side, 0, d));
    for (const h of [30, 92, top - 8]) made.into('silver', at.box(2 * wide, 7, 5, 0, h, d));
    // the crossed braces between the legs, above the deck
    for (const [a, b] of [[deck + 10, 92], [99, top - 10]]) {
      made.into('silver', beam(at.point(-wide, a, d), at.point(wide, b, d), 2.4));
      made.into('silver', beam(at.point(wide, a, d), at.point(-wide, b, d), 2.4));
    }
  });
  made.into('concrete', at.box(30, deck + 30, 48, 0, 0, anchor));
  made.into('concrete', at.box(30, deck, 60, 0, 0, ends[0]));
  made.into('silver', at.box(2 * wide + 3, 3, ends[1] - ends[0], 0, deck - 3, (ends[0] + ends[1]) / 2));
  made.into('silver', at.box(2 * wide - 2, 2, ends[1] - ends[0], 0, deck - 13, (ends[0] + ends[1]) / 2));
  for (let d = ends[0]; d < ends[1]; d += 26) {
    for (const side of [-wide, wide]) made.into('silver', beam(at.point(side, deck - 12, d), at.point(side, deck - 3, d + 13), 1.1));
  }
  const out = { cables: [], hangers: [], deck };
  for (const side of [-wide, wide]) {
    cable(out, at, 0, 704, 156, deck + 4, side);
    cable(out, at, 1412, 2116, 156, deck + 4, side);
    cable(out, at, 704, anchor, 157, [deck + 28], side);
    cable(out, at, 1412, anchor, 157, [deck + 28], side);
    cable(out, at, 0, ends[0], 147, [deck], side);
    cable(out, at, 2116, ends[1], 147, [deck], side);
  }
  lines(kit, 'silver', out.cables, { fog: false, haze: 0.1 });
  lines(kit, 'silver', out.hangers, { fog: false, haze: 0.5 });
  made.build();
}

/* ---- out in the bay ---- */

// A rocky island: rings of an uneven outline, each smaller and higher.
function rock(made, key, at, long, wide, levels, seed) {
  const outline = (scale) => {
    const ring = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, k = 0.82 + 0.3 * Math.abs(Math.sin(i * 2.3 + seed) * Math.cos(i * 0.7 + seed * 3));
      const p = at.point(Math.cos(a) * wide * k * scale, 0, Math.sin(a) * long * k * scale);
      ring.push(p.x, p.z);
    }
    return ring;
  };
  let low = -3;
  for (const [scale, high] of levels) {
    made.into(key, block(outline(scale), low, high));
    low = high;
  }
}

function alcatraz(kit, { x, z }) {
  const at = frameAt(x, 0, z, 128);
  const made = seen(kit, { fog: false, haze: 0.3 });
  rock(made, 'rock', at, 250, 90, [[1, 9], [0.82, 21], [0.62, 33]], 2);
  made.into('cream', at.box(44, 19, 148, 4, 32, -8)); // the cellhouse
  made.into('rock', at.box(46, 2, 150, 4, 51, -8));
  made.into('cream', at.box(30, 16, 40, -18, 14, 140));
  made.into('cream', at.box(20, 12, 70, 34, 8, -120));
  const light = at.point(8, 0, -100);
  made.into('portland', new THREE.CylinderGeometry(3, 4.4, 30, 10).translate(light.x, 48, light.z));
  made.into('bridge', new THREE.ConeGeometry(4, 6, 10).translate(light.x, 66, light.z));
  const tank = at.point(-10, 0, 108);
  made.into('silver', new THREE.CylinderGeometry(9, 9, 12, 12).translate(tank.x, 50, tank.z));
  for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
    made.into('silver', beam(at.point(-10 + dx, 30, 108 + dz), at.point(-10 + dx * 0.7, 45, 108 + dz * 0.7), 1.2));
  }
  made.build();
}

// Yerba Buena Island, where the Bay Bridge goes into the hill, and flat Treasure Island behind it.
function island(kit, { x, z }) {
  const at = frameAt(x, 0, z, 40);
  const made = seen(kit, { fog: false, haze: 0.34 });
  rock(made, 'headland', at, 430, 330, [[1, 24], [0.78, 56], [0.52, 84], [0.28, 104]], 5);
  const north = frameAt(x + 60, 0, z - 820, 40);
  made.into('headland', north.box(520, 6, 820, 0, -2, 0));
  made.build();
}

/* ---- the towers ---- */

const centre = (ring) => {
  let x = 0, z = 0;
  for (let i = 0; i < ring.length; i += 2) [x, z] = [x + ring[i], z + ring[i + 1]];
  return [(2 * x) / ring.length, (2 * z) / ring.length];
};
const GRID = -9; // degrees: how far the downtown blocks are turned from north

// The Transamerica Pyramid: 260 m, four sloping faces, a wing up two of them and the spire.
function pyramid(kit, { x, y, z, height = 260 }) {
  const made = seen(kit, { fog: false, haze: 0.12 });
  const at = frameAt(x, y, z, GRID);
  const body = height - 48, foot = 26, head = 6.5;
  const half = (h) => foot + (head - foot) * (h / body);
  // a square frustum from h0 to h1, `out` proud of the faces
  const storey = (key, h0, h1, out = 0) => made.into(key, at.place(
    new THREE.CylinderGeometry((half(h1) + out) * Math.SQRT2, (half(h0) + out) * Math.SQRT2, h1 - h0, 4, 1, true)
      .rotateY(Math.PI / 4).translate(0, (h0 + h1) / 2, 0),
  ));
  // on its stilts at the foot
  for (let k = -3; k <= 3; k += 1.5) {
    for (const [px, pz] of [[k * 8, foot], [k * 8, -foot], [foot, k * 8], [-foot, k * 8]]) {
      made.into('portland', beam(at.point(px - 3.5, 0, pz), at.point(px + 1, 15, pz * 0.93), 1.4));
      made.into('portland', beam(at.point(px + 3.5, 0, pz), at.point(px - 1, 15, pz * 0.93), 1.4));
    }
  }
  made.into('glass', at.box(34, 15, 34, 0, -1, 0));
  for (let h = 15; h < body - 1; h += 8) {
    storey('portland', h, h + 5);
    storey('glass', h + 5, Math.min(body, h + 8), -0.25);
  }
  // the two wings: lift shafts to one side, stairs to the other
  for (const side of [-1, 1]) {
    made.into('portlandShade', at.box(4.5, 92, 8, side * (half(150) + 0.4), 108, 0));
  }
  made.into('silver', at.place(new THREE.ConeGeometry(head * Math.SQRT2, 48, 4).rotateY(Math.PI / 4).translate(0, body + 24, 0)));
  made.build();
}

// Coit Tower on Telegraph Hill: a fluted white column with an arcade at the top.
function coit(kit, { y, ring, height = 64 }) {
  const made = seen(kit);
  const [x, z] = centre(ring);
  const round = (key, top, bottom, h, at, sides = 24) => made.into(key, new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + at + h / 2, z));
  made.into('portlandShade', block(ring, y - 4, y + 6));
  round('portland', 7.6, 8.4, height - 14, 6);
  for (let k = 0; k < 12; k++) { // the flutes
    const a = (k / 12) * Math.PI * 2;
    made.into('portlandShade', new THREE.BoxGeometry(0.7, height - 16, 0.7).translate(x + Math.cos(a) * 8, y + 6 + (height - 16) / 2, z + Math.sin(a) * 8));
  }
  round('portland', 8.6, 8.6, 1.4, height - 8);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    made.into('portland', new THREE.BoxGeometry(1.1, 6.5, 1.1).translate(x + Math.cos(a) * 7.6, y + height - 3.4, z + Math.sin(a) * 7.6));
  }
  round('portland', 7.2, 8, 1.6, height - 0.2);
  round('portlandShade', 4.5, 5.5, 4, height + 1.4);
  made.build();
}

// Salesforce Tower: the tallest thing in the city, a rounded shaft that draws in to a soft top.
function salesforce(kit, { x, y, z, height = 326 }) {
  const made = seen(kit, { fog: false, haze: 0.22 });
  const radius = (h) => 27 - 12 * (h / height) ** 2.4;
  const storey = (key, h0, h1, out = 0) => made.into(key, new THREE.CylinderGeometry(radius(h1) + out, radius(h0) + out, h1 - h0, 28, 1, true).translate(x, y + (h0 + h1) / 2, z));
  for (let h = 0; h < height - 26; h += 10) {
    storey('glass', h, h + 7.5, -0.2);
    storey('silver', h + 7.5, h + 10);
  }
  const from = Math.ceil((height - 26) / 10) * 10, r = radius(from);
  made.into('silver', new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(r, Math.max(8, height - from), r).translate(x, y + from, z));
  made.build();
}

// The clock tower of the Ferry Building, at the foot of Market Street.
function clocktower(kit, { x, y, z, bearing }) {
  const made = seen(kit);
  const at = frameAt(x, y, z, bearing);
  made.into('cream', at.box(13, 42, 13, 0, 0, 0));
  made.into('portland', at.box(15, 1.5, 15, 0, 42, 0));
  made.into('cream', at.box(11, 13, 11, 0, 43.5, 0));
  made.into('portland', at.box(13, 1.2, 13, 0, 56.5, 0));
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
    made.into('portland', at.box(1.1, 8, 1.1, dx * 3.8, 57.7, dz * 3.8));
  }
  made.into('portland', at.box(10, 1.2, 10, 0, 65.7, 0));
  made.into('cream', at.place(new THREE.CylinderGeometry(3, 3.6, 5, 8).translate(0, 69.4, 0)));
  made.into('dome', at.place(new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 71.9, 0)));
  made.into('silver', at.box(0.3, 4, 0.3, 0, 75, 0));
  // a white face with two hands on each side
  for (let side = 0; side < 4; side++) {
    const turn = (g) => at.place(g.rotateY((side * Math.PI) / 2));
    made.into('clockface', turn(new THREE.CircleGeometry(3.6, 28).translate(0, 50, 5.56)));
    made.into('hands', turn(new THREE.BoxGeometry(0.3, 2.3, 0.1).translate(0, 50.9, 5.66)));
    made.into('hands', turn(new THREE.BoxGeometry(1.7, 0.35, 0.1).translate(0.7, 50, 5.68)));
    made.into('glass', turn(new THREE.PlaneGeometry(3, 9).translate(0, 30, 6.56)));
  }
  made.build();
}

/* ---- the streets ---- */

// The road a data stretch covers, as points with the way to their right.
function runs(road) {
  return road.map((flat) => {
    const points = Array.from({ length: flat.length / 4 }, (_, i) => ({ x: flat[4 * i], y: flat[4 * i + 1], z: flat[4 * i + 2], w: flat[4 * i + 3] }));
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      [p.rx, p.rz] = [-(b.z - a.z) / l, (b.x - a.x) / l];
    });
    return points;
  });
}

// A strip along a run from `left` to `right` metres off its middle, `lift` above it.
function strip(points, left, right, lift, pos, uv) {
  const along = (i) => i * 2;
  for (let i = 0; i + 1 < points.length; i++) {
    const corner = (p, off) => [p.x + p.rx * off, p.y + lift, p.z + p.rz * off];
    const a = points[i], b = points[i + 1];
    const [l0, r0, l1, r1] = [left(a), right(a), left(b), right(b)];
    pos.push(...corner(a, l0), ...corner(a, r0), ...corner(b, r1), ...corner(a, l0), ...corner(b, r1), ...corner(b, l1));
    uv?.push(l0, along(i), r0, along(i), r1, along(i + 1), l0, along(i), r1, along(i + 1), l1, along(i + 1));
  }
}

const flatMesh = (kit, pos, material, uv) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return kit.add(g, material);
};
const painted = (factor) => ({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -factor, polygonOffsetUnits: -4 * factor });

// Lombard Street's crooked block: red bricks between the white lines, and beyond both barriers
// the banks of hydrangeas.
function crooked(kit, { road }) {
  const bricks = kit.canvasTexture(256, 256, true);
  kit.painters.push((p) => {
    const { ctx, texture } = bricks;
    const rnd = kit.random(11);
    ctx.fillStyle = p.mortar;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = p.brick;
    for (let row = 0; row < 16; row++) {
      for (let col = -1; col < 8; col++) {
        ctx.globalAlpha = 0.78 + rnd() * 0.22;
        ctx.fillRect(col * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
      }
    }
    ctx.globalAlpha = 1;
    texture.needsUpdate = true;
  });
  bricks.texture.repeat.set(1 / 3.2, 1 / 3.2);
  const pos = [], uv = [];
  const leaves = [], blooms = [], rnd = kit.random(7);
  for (const points of runs(road)) {
    strip(points, (p) => 1.25 - p.w, (p) => p.w - 1.25, 0.012, pos, uv);
    for (let i = 2; i < points.length - 2; i += 2) {
      const p = points[i];
      for (const side of [-1, 1]) {
        const off = side * (p.w + 1.6 + rnd() * 3.4);
        const x = p.x + p.rx * off + (rnd() - 0.5) * 2, z = p.z + p.rz * off + (rnd() - 0.5) * 2;
        // not on the road further round the bend
        const near = kit.track.locate(x, z);
        if (Math.abs(near.off) < kit.track.frame(near.s).w + 1.2) continue;
        const y = p.y - 0.3, size = 1 + rnd() * 0.7;
        leaves.push([x, y + size * 0.6, z, size]);
        for (let k = 0; k < 6; k++) {
          const a = rnd() * Math.PI * 2, b = rnd() * 1.1;
          blooms.push([x + Math.cos(a) * Math.cos(b) * size * 0.95, y + size * 0.6 + Math.sin(b) * size * 0.8, z + Math.sin(a) * Math.cos(b) * size * 0.95, 0.26 + rnd() * 0.18]);
        }
      }
    }
  }
  flatMesh(kit, pos, new THREE.MeshBasicMaterial({ map: bricks.texture, ...painted(1) }), uv);
  scatter(kit, new THREE.IcosahedronGeometry(1, 1).scale(1, 0.8, 1), 'hedge', leaves);
  scatter(kit, new THREE.IcosahedronGeometry(1, 0), 'bloom', blooms);
}

// One shape many times over: [x, y, z, size].
function scatter(kit, geometry, key, places) {
  if (!places.length) return;
  const set = new THREE.InstancedMesh(geometry, paint(kit, new THREE.MeshLambertMaterial(), key), places.length);
  const dummy = new THREE.Object3D();
  places.forEach(([x, y, z, size], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    set.setMatrixAt(i, dummy.matrix);
  });
  set.computeBoundingSphere();
  kit.group.add(set);
}

// The cable car's track, down the middle of the street: two rails and the slot the cable is in.
function rails(kit, { road }) {
  const pos = [];
  for (const points of runs(road)) {
    for (const off of [-0.72, 0, 0.72]) strip(points, () => off - 0.05, () => off + 0.05, 0.018, pos);
  }
  flatMesh(kit, pos, paint(kit, new THREE.MeshBasicMaterial(painted(2)), 'rail'));
}

// A cable car: maroon below, cream above, standing across the end of a side street.
function cablecar(kit, { x, z, bearing }) {
  const { track, ground } = kit;
  // never on the road: pushed out past the barrier if the map puts it nearer
  const near = track.locate(x, z);
  const room = track.frame(near.s).w + 5.2;
  if (Math.abs(near.off) < room) {
    const [rx, rz] = rightOf(track.frame(near.s).psi);
    const by = (Math.sign(near.off) || 1) * room - near.off;
    x += rx * by;
    z += rz * by;
  }
  const at = frameAt(x, ground(x, z), z, bearing);
  const made = seen(kit);
  made.into('hands', at.box(1.9, 0.5, 7.6, 0, 0.1, 0));
  made.into('cablecar', at.box(2.5, 1.2, 8.4, 0, 0.6, 0));
  made.into('cream', at.box(2.55, 0.18, 8.45, 0, 1.8, 0));
  made.into('glass', at.box(2.3, 0.9, 4.2, 0, 1.98, 0)); // the closed end in the middle
  for (let k = -4; k <= 4; k += 1) {
    for (const side of [-1.18, 1.18]) made.into('cream', at.box(0.12, 1.05, 0.12, side, 1.95, k));
  }
  made.into('cablecar', at.box(2.7, 0.22, 8.9, 0, 3, 0));
  made.into('cream', at.box(1.7, 0.42, 7.6, 0, 3.22, 0));
  made.into('cablecar', at.box(1.9, 0.12, 7.9, 0, 3.64, 0));
  made.build();
}

// Chinatown: a string of red lanterns from one side of the street to the other.
function lanterns(kit, { x, y, z, yaw, half }) {
  const [rx, rz] = rightOf(yaw);
  const span = half + 0.6, red = [], gold = [], wire = [];
  let was = null;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, off = (t * 2 - 1) * span, drop = 4 * t * (1 - t) * 0.9;
    const p = [x + rx * off, y + 8 - drop, z + rz * off];
    if (was) wire.push(...was, ...p);
    was = p;
    if (i > 0 && i < 12) {
      red.push([p[0], p[1] - 0.55, p[2], 0.42]);
      gold.push([p[0], p[1] - 0.14, p[2], 0.14], [p[0], p[1] - 0.98, p[2], 0.14]);
    }
  }
  lines(kit, 'rail', wire);
  scatter(kit, new THREE.SphereGeometry(1, 10, 8).scale(1, 0.85, 1), 'lantern', red);
  scatter(kit, new THREE.CylinderGeometry(1.6, 1.6, 1, 8), 'gold', gold);
  for (const side of [-span, span]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 8.2, 0.16), paint(kit, new THREE.MeshLambertMaterial(), 'post'));
    post.position.set(x + rx * side, y + 4, z + rz * side);
    kit.group.add(post);
  }
}

// The finger piers out over the bay.
function piers(kit, { rings }) {
  const made = seen(kit);
  for (const ring of rings) made.into('concrete', block(ring, -1, 3.2));
  made.build();
}

// Tall date palms along the waterfront: [x, y, z, height] four at a time.
function palms(kit, { at }) {
  const trunks = [], crowns = [];
  for (let i = 0; i < at.length; i += 4) {
    const [x, y, z, h] = at.slice(i, i + 4);
    trunks.push([x, y, z, h]);
    crowns.push([x, y + h, z, 1]);
  }
  // nine fronds, each rising and then drooping, and a knot of them at the head
  const fronds = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const rib = [[0, 0, 0.1], [1.3, 0.7, 0.55], [2.6, 0.55, 0.42], [3.7, -0.5, 0.02]]; // out, up, half width
    for (let j = 0; j + 1 < rib.length; j++) {
      const [r0, y0, w0] = rib[j], [r1, y1, w1] = rib[j + 1];
      const corner = (r, y, w) => [c * r - s * w, y + (k % 2) * 0.25, s * r + c * w];
      fronds.push(...corner(r0, y0, -w0), ...corner(r0, y0, w0), ...corner(r1, y1, w1), ...corner(r0, y0, -w0), ...corner(r1, y1, w1), ...corner(r1, y1, -w1));
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(fronds, 3));
  crown.computeVertexNormals();
  const set = (geometry, material, places, tall) => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    const dummy = new THREE.Object3D();
    places.forEach(([x, y, z, k], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = i * 2.4;
      dummy.scale.set(1, tall ? k : 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    kit.group.add(mesh);
  };
  set(new THREE.CylinderGeometry(0.24, 0.34, 1, 7).translate(0, 0.5, 0), paint(kit, new THREE.MeshLambertMaterial(), 'trunk'), trunks, true);
  set(crown, paint(kit, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'tree'), crowns, false);
  set(new THREE.SphereGeometry(0.55, 8, 6), paint(kit, new THREE.MeshLambertMaterial(), 'trunk'), crowns, false);
}
