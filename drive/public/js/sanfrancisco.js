// The San Francisco lap's landmarks: the Golden Gate Bridge the lap crosses both ways, and Alcatraz
// out in the bay (and finger piers, which Wellington's lap has too). data/sanfrancisco.json says where each stands (tools/build-sanfrancisco.py); they
// are drawn by hand and simplified, they are not survey drawings.
import * as THREE from 'three';
import { block } from './domain.js';

export const SANFRANCISCO_LANDMARKS = { goldengate, alcatraz, piers };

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

/* ---- the bridge ---- */

const WIDE = 21; // m from the middle of the bridge to its cables: outside both carriageways

// The Golden Gate: two towers 1280 m apart and 227 m out of the water, all of it in International
// Orange. The road is the lap itself; this is what holds it up. `deck` is the road's height along
// the bridge, [metres north of its middle, metres above the water] from end to end.
function goldengate(kit, { x, z, bearing, deck }) {
  const at = frameAt(x, 0, z, bearing);
  const made = seen(kit, { fog: false, haze: 0.18 });
  const main = 640, end = 983, top = 227;
  const road = (d) => {
    const i = Math.max(1, deck.findIndex(([s]) => s >= d));
    const [[a, ya], [b, yb]] = d > deck.at(-1)[0] ? deck.slice(-2) : [deck[i - 1], deck[i]];
    return ya + ((yb - ya) * (d - a)) / (b - a);
  };
  for (const k of [-1, 1]) {
    for (const side of [-1, 1]) {
      // each leg steps in as it climbs
      made.into('bridge', at.box(9, 90, 14, side * WIDE, 0, k * main));
      made.into('bridge', at.box(7.5, 70, 11, side * WIDE, 90, k * main));
      made.into('bridge', at.box(6, 67, 9, side * WIDE, 160, k * main));
    }
    for (const h of [30, 112, 150, 186, 216]) made.into('bridge', at.box(2 * WIDE, 9, 6, 0, h, k * main));
  }
  // the stiffening girders either side, and the beams under the road between them
  const first = deck[0][0], last = deck.at(-1)[0];
  for (let d = first; d < last; d += 40) {
    const e = Math.min(last, d + 40);
    for (const side of [-WIDE, WIDE]) {
      made.into('bridge', beam(at.point(side, road(d) - 2, d), at.point(side, road(e) - 2, e), 1.6));
      made.into('bridge', beam(at.point(side, road(d) - 9, d), at.point(side, road(e) - 9, e), 1.2));
      made.into('bridge', beam(at.point(side, road(d) - 9, d), at.point(side, road(e) - 2, e), 0.7));
    }
    made.into('bridge', beam(at.point(-WIDE, road(d) - 3, d), at.point(WIDE, road(d) - 3, d), 1.2));
  }
  const out = { cables: [], hangers: [], deck: road(0) };
  for (const side of [-WIDE, WIDE]) {
    cable(out, at, -main, main, top, road(0) + 3, side);
    cable(out, at, main, end, top, [road(end), -18], side);
    cable(out, at, -main, -end, top, [road(-end), -18], side);
  }
  lines(kit, 'bridge', out.cables, { fog: false, haze: 0.1 });
  lines(kit, 'bridge', out.hangers, { fog: false, haze: 0.35 });
  made.build();
}

/* ---- out in the bay ---- */

// The finger piers out over the bay.
function piers(kit, { rings }) {
  const made = seen(kit);
  for (const ring of rings) made.into('concrete', block(ring, -1, 3.2));
  made.build();
}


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
