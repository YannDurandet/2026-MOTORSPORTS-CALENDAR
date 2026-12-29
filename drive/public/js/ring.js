// What stands round DORD Ring (tools/build-ring.mjs): grandstands, the pits with their garages
// and tower, and a footbridge. Each is a landmark of data/ring.json, drawn by city.js.
import * as THREE from 'three';
import { rightOf } from './track.js';
import { SPONSORS, stamp } from './sponsors.js';

const DEEP = 1.5, RISE = 0.95; // m, of each row of seats
const LANE = [0.8, 9], GARAGES = 13; // m beyond the barrier: the pit lane, and how deep the pits are

function tools({ add, painters, track }) {
  const quad = (into, a, b, c, d) => into.push(...a, ...b, ...c, ...a, ...c, ...d);
  const mesh = (positions, material, uv) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return add(g, material);
  };
  const paint = (key, Kind = THREE.MeshLambertMaterial) => {
    const material = new Kind({ side: THREE.DoubleSide });
    painters.push((p) => material.color.set(p[key]));
    return material;
  };
  // `d` metres out from the middle of the road on `side` at `s`, at height `y`
  const beside = (s, side) => {
    const f = track.frame(s);
    const [rx, rz] = rightOf(f.psi);
    return { f, edge: f.w + track.run(s, side), at: (d, y) => [f.x + rx * side * d, y, f.z + rz * side * d] };
  };
  return { quad, mesh, paint, beside };
}

// A stand looking in over the barrier, under a flat roof: `tiers` rows, `gap` metres back.
function stand(kit, { from, to, side, gap, tiers }) {
  const { painters, canvasTexture, track, random, ground } = kit;
  const { quad, mesh, paint, beside } = tools(kit);
  const crowd = canvasTexture(512, 32, true); // 16 m of one row, with an aisle
  painters.push((p) => {
    const { ctx, texture } = crowd;
    const rnd = random(5);
    ctx.fillStyle = p.slate;
    ctx.fillRect(0, 0, 512, 32);
    const shirts = [p.wallA, p.wallB, p.stripe, p.lit, p.kerbA];
    for (let i = 0; i < 260; i++) {
      const x = 14 + rnd() * 490, y = 8 + rnd() * 8;
      ctx.fillStyle = shirts[Math.floor(rnd() * shirts.length)];
      ctx.fillRect(x, y + 7, 8, 17);
      ctx.fillStyle = p.wallB;
      ctx.fillRect(x + 1.5, y, 5, 6);
    }
    ctx.fillStyle = p.post;
    ctx.fillRect(0, 0, 12, 32);
    texture.needsUpdate = true;
  });
  const long = (to - from + track.length) % track.length;
  const slices = Math.ceil(long / 8), deep = tiers * DEEP, top = tiers * RISE;
  const section = (s) => {
    const { f, edge, at } = beside(s, side);
    const front = edge + gap;
    const floor = track.height(f, side * f.w) + 1.4; // above the barrier, banked or not
    const [ax, , az] = at(front, 0), [bx, , bz] = at(front + deep, 0);
    const foot = Math.min(ground(ax, az), ground(bx, bz), floor - 2) - 0.6;
    return { at, front, floor, foot };
  };
  const parts = { seats: [], steps: [], walls: [], trim: [], roof: [] }, uv = [], posts = [];
  for (let i = 0; i < slices; i++) {
    const s0 = from + (long * i) / slices, s1 = from + (long * (i + 1)) / slices;
    const a = section(s0), b = section(s1);
    // a strip from (d, y) to (e, z) of this slice, both measured from the front row
    const strip = (into, d, y, e, z) => quad(into, a.at(a.front + d, a.floor + y), b.at(b.front + d, b.floor + y), b.at(b.front + e, b.floor + z), a.at(a.front + e, a.floor + z));
    quad(parts.walls, a.at(a.front, a.foot), b.at(b.front, b.foot), b.at(b.front, b.floor), a.at(a.front, a.floor));
    strip(parts.trim, -0.02, -0.5, -0.02, -0.1);
    for (let k = 0; k < tiers; k++) {
      strip(parts.seats, k * DEEP, k * RISE, k * DEEP, (k + 1) * RISE);
      uv.push(s0 / 16, 0, s1 / 16, 0, s1 / 16, 1, s0 / 16, 0, s1 / 16, 1, s0 / 16, 1);
      strip(parts.steps, k * DEEP, (k + 1) * RISE, (k + 1) * DEEP, (k + 1) * RISE);
    }
    quad(parts.walls, a.at(a.front + deep, a.foot), b.at(b.front + deep, b.foot), b.at(b.front + deep, b.floor + top), a.at(a.front + deep, a.floor + top));
    strip(parts.walls, deep, top, deep, top + 3.8);
    strip(parts.roof, deep * 0.4, top + 4.4, deep + 0.6, top + 3.8);
    strip(parts.trim, deep * 0.4, top + 3.9, deep * 0.4, top + 4.4);
    posts.push(a.at(a.front + deep - 0.4, a.floor + top + 1.9));
  }
  for (const s of [from, to]) { // the two ends
    const e = section(s);
    const outline = [[0, e.foot - e.floor], [0, 0]];
    for (let k = 0; k < tiers; k++) outline.push([k * DEEP, (k + 1) * RISE], [(k + 1) * DEEP, (k + 1) * RISE]);
    outline.push([deep, e.foot - e.floor]);
    const flat = outline.map(([d, y]) => new THREE.Vector2(d, y));
    for (const face of THREE.ShapeUtils.triangulateShape(flat, [])) {
      for (const i of face) parts.walls.push(...e.at(e.front + outline[i][0], e.floor + outline[i][1]));
    }
  }
  mesh(parts.seats, new THREE.MeshBasicMaterial({ map: crowd.texture, side: THREE.DoubleSide }), uv);
  for (const [name, key] of [['steps', 'post'], ['walls', 'wallB'], ['trim', 'stripe'], ['roof', 'roof']]) mesh(parts[name], paint(key));
  const set = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 3.8, 0.3), paint('post'), posts.length);
  const dummy = new THREE.Object3D();
  posts.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    set.setMatrixAt(i, dummy.matrix);
  });
  set.computeBoundingSphere();
  kit.group.add(set);
}

// The pits down the inside of the straight: the lane, a garage every 8 m with glass above, the
// timing tower by the line and the teams' trucks behind.
function pits(kit, { from, to, side }) {
  const { add, painters, canvasTexture, track } = kit;
  const { quad, mesh, paint, beside } = tools(kit);
  const garage = canvasTexture(128, 128, true), glass = canvasTexture(128, 64, true);
  painters.push((p) => {
    const g = garage.ctx;
    g.fillStyle = p.wallA;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = p.tunnel; // the open door, and the car's place in the dark
    g.fillRect(10, 26, 108, 102);
    g.fillStyle = p.stripe;
    g.fillRect(0, 0, 128, 12);
    g.fillStyle = p.post;
    g.fillRect(10, 26, 108, 6);
    g.fillRect(0, 12, 4, 116);
    garage.texture.needsUpdate = true;
    const w = glass.ctx;
    w.fillStyle = p.glass;
    w.fillRect(0, 0, 128, 64);
    w.fillStyle = p.lit;
    for (let x = 4; x < 128; x += 32) w.fillRect(x, 12, 24, 40);
    w.fillStyle = p.wallB;
    w.fillRect(0, 0, 128, 6);
    w.fillRect(0, 56, 128, 8);
    for (let x = 0; x < 128; x += 16) w.fillRect(x, 6, 3, 50);
    glass.texture.needsUpdate = true;
  });
  const long = (to - from + track.length) % track.length, slices = Math.ceil(long / 8);
  const parts = { lane: [], lines: [], walls: [], trim: [], roof: [] };
  const doors = { at: [], uv: [] }, panes = { at: [], uv: [] };
  const section = (s) => {
    const { f, edge, at } = beside(s, side);
    return { at, lane: edge + LANE[0], front: edge + LANE[1], y: track.height(f, side * f.w) };
  };
  for (let i = 0; i < slices; i++) {
    const s0 = from + (long * i) / slices, s1 = from + (long * (i + 1)) / slices;
    const a = section(s0), b = section(s1);
    // from (d, y) to (e, z), `d` and `e` out from the front of the garages
    const strip = (into, d, y, e, z) => quad(into, a.at(a.front + d, a.y + y), b.at(b.front + d, b.y + y), b.at(b.front + e, b.y + z), a.at(a.front + e, a.y + z));
    const textured = (into, d, y, e, z) => {
      strip(into.at, d, y, e, z);
      const u0 = (long * i) / slices / 8, u1 = (long * (i + 1)) / slices / 8;
      const flip = side > 0; // the names read left to right from the track
      into.uv.push(flip ? -u0 : u0, 0, flip ? -u1 : u1, 0, flip ? -u1 : u1, 1, flip ? -u0 : u0, 0, flip ? -u1 : u1, 1, flip ? -u0 : u0, 1);
    };
    const back = a.lane - a.front; // the lane's inner edge, seen from the garages
    strip(parts.lane, back, -0.02, -0.02, -0.02);
    for (const d of [back, -1.2]) strip(parts.lines, d, 0, d + 0.18, 0);
    textured(doors, 0, -0.5, 0, 4.6);
    textured(panes, -1.4, 4.6, -1.4, 8.2);
    strip(parts.walls, -1.4, 4.6, 0, 4.6); // under the overhang
    strip(parts.roof, -1.6, 8.2, GARAGES, 8.2);
    strip(parts.trim, -1.6, 8.2, -1.6, 9);
    quad(parts.walls, a.at(a.front + GARAGES, a.y - 1), b.at(b.front + GARAGES, b.y - 1), b.at(b.front + GARAGES, b.y + 8.2), a.at(a.front + GARAGES, a.y + 8.2));
  }
  for (const s of [from, to]) {
    const e = section(s);
    quad(parts.walls, e.at(e.front, e.y - 1), e.at(e.front + GARAGES, e.y - 1), e.at(e.front + GARAGES, e.y + 8.2), e.at(e.front, e.y + 8.2));
    quad(parts.walls, e.at(e.front - 1.4, e.y + 4.6), e.at(e.front, e.y + 4.6), e.at(e.front, e.y + 8.2), e.at(e.front - 1.4, e.y + 8.2));
  }
  mesh(parts.lane, paint('apron'));
  mesh(parts.lines, paint('line', THREE.MeshBasicMaterial));
  mesh(parts.walls, paint('wallB'));
  mesh(parts.trim, paint('stripe'));
  mesh(parts.roof, paint('roof'));
  mesh(doors.at, new THREE.MeshBasicMaterial({ map: garage.texture, side: THREE.DoubleSide }), doors.uv);
  mesh(panes.at, new THREE.MeshBasicMaterial({ map: glass.texture, side: THREE.DoubleSide }), panes.uv);

  // the tower, with the name up where the grandstand across the road can read it
  const mid = from + long * 0.45, spot = beside(mid, side);
  const [x, , z] = spot.at(spot.edge + LANE[1] + GARAGES * 0.6, 0);
  const y = track.height(spot.f, side * spot.f.w);
  const tower = add(new THREE.BoxGeometry(8, 22, 8), paint('wallA'));
  tower.position.set(x, y + 11, z);
  tower.rotation.y = spot.f.psi;
  const top = add(new THREE.BoxGeometry(9.6, 4, 9.6), paint('glass'));
  top.position.set(x, y + 23, z);
  top.rotation.y = spot.f.psi;
  const sign = canvasTexture(512, 128);
  painters.push((p) => {
    sign.ctx.fillStyle = p.boardA.bg;
    sign.ctx.fillRect(0, 0, 512, 128);
    stamp(sign.ctx, SPONSORS.dord, p.boardA.ink, 0, 24, 512, 80);
    sign.texture.needsUpdate = true;
  });
  const face = new THREE.MeshBasicMaterial({ map: sign.texture });
  const [rx, rz] = rightOf(spot.f.psi);
  const plate = add(new THREE.PlaneGeometry(7.6, 1.9), face);
  plate.position.set(x - rx * side * 4.05, y + 19, z - rz * side * 4.05); // on the side facing the track
  plate.rotation.y = Math.atan2(-rx * side, -rz * side);
  for (const way of [-1, 1]) { // and to both ways down the straight
    const end = add(new THREE.PlaneGeometry(7.6, 1.9), face);
    const fx = Math.sin(spot.f.psi) * way, fz = Math.cos(spot.f.psi) * way;
    end.position.set(x + fx * 4.05, y + 19, z + fz * 4.05);
    end.rotation.y = Math.atan2(fx, fz);
  }

  // trucks in a row behind, two colours
  const trucks = [];
  for (let d = 20; d < long - 10; d += 14) trucks.push(from + d);
  for (const [lift, deep, key] of [[2, 3.4, 'wallA'], [3.9, 0.45, 'stripe']]) {
    const set = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, deep, 11), paint(key), trucks.length);
    const dummy = new THREE.Object3D();
    trucks.forEach((s, i) => {
      const t = beside(s, side);
      const [tx, , tz] = t.at(t.edge + LANE[1] + GARAGES + 12, 0);
      dummy.position.set(tx, track.height(t.f, side * t.f.w) + lift, tz);
      dummy.rotation.set(0, t.f.psi + Math.PI / 2, 0);
      dummy.updateMatrix();
      set.setMatrixAt(i, dummy.matrix);
    });
    set.computeBoundingSphere();
    kit.group.add(set);
  }
}

// A footbridge across the road, with the name along both faces.
function arch(kit, { s }) {
  const { add, painters, canvasTexture, track } = kit;
  const { paint } = tools(kit);
  const f = track.frame(s), [rx, rz] = rightOf(f.psi);
  const half = f.w + 1.4, road = track.height(f, 0);
  const banner = canvasTexture(1024, 64);
  painters.push((p) => {
    banner.ctx.fillStyle = p.boardA.bg;
    banner.ctx.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 3; i++) stamp(banner.ctx, SPONSORS.dord, p.boardA.ink, 40 + i * 342, 14, 260, 36);
    banner.texture.needsUpdate = true;
  });
  for (const side of [-1, 1]) {
    const tower = add(new THREE.BoxGeometry(1.4, 9.4, 2.6), paint('gantry'));
    tower.position.set(f.x + rx * side * half, road + 3.9, f.z + rz * side * half);
    tower.rotation.y = f.psi;
  }
  const deck = add(new THREE.BoxGeometry(half * 2 + 1.4, 1.9, 2.4), paint('gantry'));
  deck.position.set(f.x, road + 7.6, f.z);
  deck.rotation.y = f.psi;
  const face = new THREE.MeshBasicMaterial({ map: banner.texture });
  for (const way of [-1, 1]) {
    const plate = add(new THREE.PlaneGeometry(half * 2, 1.5), face);
    const fx = Math.sin(f.psi) * way, fz = Math.cos(f.psi) * way;
    plate.position.set(f.x + fx * 1.21, road + 7.6, f.z + fz * 1.21);
    plate.rotation.y = f.psi + (way < 0 ? Math.PI : 0);
  }
}

// Kinds are shared by every track (city.js merges them), so each needs a name of its own.
export const RING_LANDMARKS = { grandstand: stand, pits, arch };
