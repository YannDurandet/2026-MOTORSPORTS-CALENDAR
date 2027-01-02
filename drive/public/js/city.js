// What stands round the track: the oval's made-up city, or a real one from map data (the
// ground with its hills, the water, every building, the landmarks). The buildings are drawn
// as on durandet.studio: plain blocks with a window grid made in the shader, or half-timbered,
// or in stone with tall windows, Paris's stone fronts under zinc roofs, or Lisbon's painted and
// tiled ones under red roofs.
import * as THREE from 'three';
import { rightOf } from './track.js';
import { tower, CONCRETE, PANEL, GLASS, LOUVRE, STEEL } from './tower.js';
import { DOMAIN_LANDMARKS, trees } from './domain.js';
import { PARIS_LANDMARKS } from './paris.js';
import { SANFRANCISCO_LANDMARKS } from './sanfrancisco.js';
import { LISBON_LANDMARKS } from './lisbon.js';
import { TOKYO_LANDMARKS } from './tokyo.js';
import { RING_LANDMARKS } from './ring.js';
import { WELLINGTON_LANDMARKS } from './wellington.js';
import { LONDON_LANDMARKS } from './london.js';
import { NICE_LANDMARKS } from './nice.js';
import { NEWYORK_LANDMARKS } from './newyork.js';
import { RIO_LANDMARKS } from './rio.js';
import { EIFEL_LANDMARKS } from './eifel.js';
import { proudWalls } from './walls.js';

// Mown grass, in stripes 8 m wide: the ground of a circuit out of town.
export function grassTexture({ painters, canvasTexture }) {
  const grass = canvasTexture(64, 256, true);
  painters.push((p) => {
    grass.ctx.fillStyle = p.lawn;
    grass.ctx.fillRect(0, 0, 64, 256);
    grass.ctx.fillStyle = 'rgba(255, 255, 255, .045)';
    grass.ctx.fillRect(0, 0, 64, 128);
    grass.texture.needsUpdate = true;
  });
  return grass.texture;
}

// The blue grid on the ground, 16 m a square.
function groundTexture({ painters, canvasTexture }) {
  const grid = canvasTexture(256, 256, true);
  painters.push((p) => {
    grid.ctx.fillStyle = p.ground;
    grid.ctx.fillRect(0, 0, 256, 256);
    grid.ctx.fillStyle = p.grid;
    grid.ctx.fillRect(0, 0, 256, 4);
    grid.ctx.fillRect(0, 0, 4, 256);
    grid.texture.needsUpdate = true;
  });
  return grid.texture;
}

/* ---- the oval ---- */

export function ovalScenery(kit) {
  const { add, random, track } = kit;
  const country = Boolean(track.look); // the other two ovals stand in fields, with trees round them
  const grid = country ? grassTexture(kit) : groundTexture(kit);
  grid.repeat.set(4000 / 16, 4000 / 16);
  add(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2).translate(0, -0.03, 0), new THREE.MeshBasicMaterial({ map: grid }));
  for (const stretch of track.stands ?? [track.front]) grandstands(kit, stretch);
  floodlights(kit);
  if (country) trees(kit, woods(track, random(2029)));
  const city = solids();
  infield(kit, city, random(2027));
  if (!country) skyline(kit, city, random(2028));
  add(city.geometry(), facade(kit));
}

const TIERS = 14, DEEP = 1.5, RISE = 0.95; // m, of each row of seats

// Trees outside the wall, thicker further out, and none where the stands and floodlights are.
function woods(track, rnd) {
  const list = [], out = -track.apron.side, { length } = track;
  const wide = 420, tries = Math.round(length * 1.1);
  for (let i = 0; i < tries; i++) {
    const s = rnd() * length, far = 75 + Math.sqrt(rnd()) * wide;
    const { x, z } = track.point(s, out * (track.frame(s).w + far));
    const height = 9 + rnd() * 9;
    if (Math.abs(track.locate(x, z).off) > 70) list.push([x, 0, z, height, height * 0.32]);
  }
  return list;
}

// Full stands along a straight, outside the wall, rising and falling with its banking.
function grandstands({ add, group, painters, canvasTexture, track, random }, { from, to }) {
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

  const parts = { seats: [], steps: [], walls: [], trim: [], roof: [] };
  const uv = [];
  const quad = (into, a, b, c, d) => into.push(...a, ...b, ...c, ...a, ...c, ...d);
  const out = -track.apron.side; // the stands look in from the outside of the oval
  const long = (to - from + track.length) % track.length;
  const slices = Math.ceil(long / 8);
  // the cross-section at `s`: a point `d` metres out from the middle of the road and `y` up
  const section = (s) => {
    const f = track.frame(s);
    const wall = f.w + 0.45, lip = track.height(f, out * wall);
    const front = wall + 0.9 * lip + 2, floor = lip + 1.2; // clear of the wall and the slope behind it
    const [rx, rz] = rightOf(f.psi);
    return {
      front,
      floor,
      at: (d, y) => [f.x + rx * out * d, y, f.z + rz * out * d],
    };
  };
  const posts = [];
  for (let i = 0; i < slices; i++) {
    const s0 = from + (long * i) / slices, s1 = from + (long * (i + 1)) / slices;
    const a = section(s0), b = section(s1);
    // a strip from (d, y) to (e, z) of this slice, both measured from the front row
    const strip = (into, d, y, e, z) => quad(into, a.at(a.front + d, a.floor + y), b.at(b.front + d, b.floor + y), b.at(b.front + e, b.floor + z), a.at(a.front + e, a.floor + z));
    quad(parts.walls, a.at(a.front, 0), b.at(b.front, 0), b.at(b.front, b.floor), a.at(a.front, a.floor));
    strip(parts.trim, -0.02, -0.5, -0.02, -0.1);
    for (let k = 0; k < TIERS; k++) {
      strip(parts.seats, k * DEEP, k * RISE, k * DEEP, (k + 1) * RISE);
      uv.push(s0 / 16, 0, s1 / 16, 0, s1 / 16, 1, s0 / 16, 0, s1 / 16, 1, s0 / 16, 1);
      strip(parts.steps, k * DEEP, (k + 1) * RISE, (k + 1) * DEEP, (k + 1) * RISE);
    }
    const deep = TIERS * DEEP, top = TIERS * RISE;
    quad(parts.walls, a.at(a.front + deep, 0), b.at(b.front + deep, 0), b.at(b.front + deep, b.floor + top), a.at(a.front + deep, a.floor + top));
    strip(parts.walls, deep, top, deep, top + 4.6);
    strip(parts.roof, deep - 9, top + 4.6, deep + 0.6, top + 5.2);
    strip(parts.trim, deep - 9, top + 4.1, deep - 9, top + 4.6);
    posts.push(a.at(a.front + deep - 0.4, a.floor + top + 2.3));
  }
  // the two ends, closed by the outline of the steps
  for (const s of [from, to]) {
    const e = section(s);
    const outline = [[0, -e.floor], [0, 0]];
    for (let k = 0; k < TIERS; k++) outline.push([k * DEEP, (k + 1) * RISE], [(k + 1) * DEEP, (k + 1) * RISE]);
    outline.push([TIERS * DEEP, -e.floor]);
    const flat = outline.map(([d, y]) => new THREE.Vector2(d, y));
    for (const face of THREE.ShapeUtils.triangulateShape(flat, [])) {
      for (const i of face) parts.walls.push(...e.at(e.front + outline[i][0], e.floor + outline[i][1]));
    }
  }

  const mesh = (positions, material, uvs) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    add(g, material);
  };
  mesh(parts.seats, new THREE.MeshBasicMaterial({ map: crowd.texture, side: THREE.DoubleSide }), uv);
  for (const [name, key] of [['steps', 'post'], ['walls', 'wallB'], ['trim', 'stripe'], ['roof', 'roof']]) {
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    painters.push((p) => material.color.set(p[key]));
    mesh(parts[name], material);
  }
  const steel = new THREE.MeshLambertMaterial();
  painters.push((p) => steel.color.set(p.post));
  const set = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 4.6, 0.3), steel, posts.length);
  const dummy = new THREE.Object3D();
  posts.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    set.setMatrixAt(i, dummy.matrix);
  });
  set.computeBoundingSphere();
  group.add(set);
}

// Inside the oval: the garages behind the front stretch, motorhomes in rows and the scoring pylon.
function infield({ group, painters, track }, city, rnd) {
  const { from } = track.front;
  const inward = (s, far) => track.point(s, track.apron.side * (track.frame(s).w + track.apron.width + far));
  const short = track.look === 'paperclip'; // no room in there for more than one small garage
  for (let i = 0; i < (short ? 1 : 6); i++) {
    const s = short ? 0 : from + 180 + i * 140, deep = short ? 60 : 96;
    const p = inward(s, short ? 24 : 34);
    city.box(14, 7, deep, p.x, 3.5, p.z, p.psi, rnd());
    city.box(5, 2.4, deep, p.x, 8.2, p.z, p.psi, rnd());
  }
  const pylon = inward(short ? 50 : 0, 12);
  city.box(3, 30, 3, pylon.x, 15, pylon.z, pylon.psi, 0.9);
  city.box(1.2, 16, 7, pylon.x, 24, pylon.z, pylon.psi, 0.95);

  // motorhomes and trailers, parked in blocks with roads between them
  const ring = [];
  for (let s = 0; s < track.length; s += 20) {
    const p = track.point(s);
    ring.push(p.x, p.z);
  }
  const clear = track.frame(0).w + track.apron.width + 80;
  const homes = [];
  for (let bx = -200; bx <= 200; bx += 80) {
    for (let bz = -420; bz <= 420; bz += 105) {
      if (rnd() < 0.4) continue;
      const tidy = 0.7 + rnd() * 0.3;
      for (let x = bx - 24; x <= bx + 24; x += 16) {
        for (let z = bz - 36; z <= bz + 36; z += 6) {
          if (rnd() < tidy && inRing(ring, x, z) && Math.abs(track.locate(x, z).off) > clear) homes.push([x, z, rnd()]);
        }
      }
    }
  }
  const rows = (geometry, tint) => {
    const material = new THREE.MeshLambertMaterial();
    const set = new THREE.InstancedMesh(geometry, material, homes.length);
    const dummy = new THREE.Object3D();
    homes.forEach(([x, z, k], i) => {
      dummy.position.set(x + (k - 0.5) * 3, 0, z);
      dummy.scale.set(0.75 + k * 0.5, 1, 1);
      dummy.updateMatrix();
      set.setMatrixAt(i, dummy.matrix);
    });
    set.computeBoundingSphere();
    painters.push((p) => {
      const colour = new THREE.Color();
      homes.forEach(([, , k], i) => set.setColorAt(i, colour.set(tint(p, k))));
      if (set.instanceColor) set.instanceColor.needsUpdate = true;
    });
    group.add(set);
  };
  rows(new THREE.BoxGeometry(9, 2.8, 3).translate(0, 1.6, 0), (p, k) => (k < 0.55 ? p.wallB : k < 0.8 ? p.wall : p.roof));
  rows(new THREE.BoxGeometry(9.1, 0.45, 3.1).translate(0, 1.5, 0), (p) => p.stripe);
}

// Floodlight masts round the outside, for racing into the night.
function floodlights({ group, painters, track }) {
  const places = [];
  const { from, to } = track.front;
  const long = (to - from + track.length) % track.length;
  const out = -track.apron.side;
  const behind = (s) => (track.stands ?? []).some((st) => (s - st.from + track.length) % track.length < (st.to - st.from + track.length) % track.length);
  for (let s = to + 60; s < from - 60; s += track.look === 'paperclip' ? 75 : 150) places.push(track.point(s, out * (track.frame(s).w + (behind(s) ? 62 : 24))));
  for (let s = from + 100; s < from + long - 60; s += 180) places.push(track.point(s, out * (track.frame(s).w + 62))); // behind the stands
  const stand = (geometry, material) => {
    const set = new THREE.InstancedMesh(geometry, material, places.length);
    const dummy = new THREE.Object3D();
    places.forEach(({ x, z, psi }, i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, psi, 0);
      dummy.updateMatrix();
      set.setMatrixAt(i, dummy.matrix);
    });
    set.computeBoundingSphere();
    group.add(set);
  };
  const steel = new THREE.MeshLambertMaterial();
  painters.push((p) => steel.color.set(p.post));
  stand(new THREE.BoxGeometry(0.8, 40, 0.8).translate(0, 20, 0), steel);
  const glow = new THREE.MeshBasicMaterial({ fog: false });
  painters.push((p) => glow.color.set(p.lamp));
  stand(new THREE.BoxGeometry(1.2, 2.6, 7).translate(0, 41, 0), glow);
}

// The town a long way off.
function skyline({ track }, city, rnd) {
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, x = Math.cos(a) * (760 + rnd() * 420), z = Math.sin(a) * (1180 + rnd() * 420);
    const w = 16 + rnd() * 18, h = 14 + rnd() ** 2 * 70;
    if (Math.abs(track.locate(x, z).off) > 150) city.box(w, h, 16 + rnd() * 18, x, h / 2, z, rnd() * Math.PI, rnd());
  }
}

/* ---- a real city ---- */

// Facade styles, as the shader knows them.
const MODERN = 0, TIMBER = 1, STONE = 2, SLATE = 3, HAUSSMANN = 4, MANSARD = 5;
// Lisbon: a painted front (plus 0.0 to 0.5 for which paint), the arcades of Praça do Comércio, a tiled roof
const PAINTED = 6, ARCADE = 7, TILED = 8;
// San Francisco: a wooden house, each its own colour
const VICTORIAN = 9;
// New York: a brick front between the glass towers
const BRICK = 10;

// Landmarks are drawn by kind, from whatever the map data says about each.
const LANDMARKS = {
  // the cathedral, churches and towers, as OpenStreetMap has them in 3D: walls and their roofs
  parts(kit, { parts }, city, rnd) {
    for (const { r: ring, y0, y1, k, h = 0, g, m } of parts) {
      const eaves = y1 - h;
      city.extrude(ring, [], y0, eaves, rnd(), m ? MODERN : STONE, 0);
      if (k === 'p') city.spire(ring, eaves, y1, rnd());
      if (k === 'g') city.gable(ring, eaves, y1, g, rnd());
    }
  },
};

/** The height of the ground at (x, z), on the same triangles as the meshes are drawn with. */
export function groundHeight({ x0, z0, step, cols, rows, y }) {
  const at = (c, r) => y[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))] / 10;
  return (x, z) => {
    const c = Math.floor((x - x0) / step), r = Math.floor((z - z0) / step);
    const u = (x - x0) / step - c, v = (z - z0) / step - r;
    return u + v <= 1
      ? at(c, r) + (at(c + 1, r) - at(c, r)) * u + (at(c, r + 1) - at(c, r)) * v
      : at(c + 1, r + 1) + (at(c, r + 1) - at(c + 1, r + 1)) * (1 - u) + (at(c + 1, r) - at(c + 1, r + 1)) * (1 - v);
  };
}

// The streets that pass under a flyover, so there is something down there to look at.
function underStreets({ add, painters }, streets, height) {
  const road = [], edges = [];
  for (const flat of streets) {
    for (let k = 0; k + 3 < flat.length; k += 2) {
      const [ax, az, bx, bz] = flat.slice(k, k + 4);
      const length = Math.hypot(bx - ax, bz - az), pieces = Math.ceil(length / 2);
      const rx = -(bz - az) / length, rz = (bx - ax) / length;
      for (let i = 0; i < pieces; i++) {
        const ribbon = (into, from, to, lift) => {
          const corner = (t, off) => {
            const x = ax + (bx - ax) * t + rx * off, z = az + (bz - az) * t + rz * off;
            return [x, height(x, z) + lift, z];
          };
          const a = corner(i / pieces, from), b = corner(i / pieces, to), c = corner((i + 1) / pieces, to), d = corner((i + 1) / pieces, from);
          into.push(...a, ...b, ...c, ...a, ...c, ...d);
        };
        ribbon(road, -4.5, 4.5, 0.06);
        ribbon(edges, -4.2, -4, 0.08);
        ribbon(edges, 4, 4.2, 0.08);
      }
    }
  }
  for (const [positions, key] of [[road, 'asphalt'], [edges, 'line']]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    painters.push((p) => material.color.set(p[key]));
    add(g, material);
  }
}

export function streetScenery(kit, data) {
  const { add, painters, track, random } = kit;
  const rnd = random(2027);
  const ground = terrain(data.ground, track);
  const grid = data.country ? kit.grass : groundTexture(kit);
  const earth = new THREE.MeshBasicMaterial({ map: grid, vertexColors: true });
  for (const geometry of ground.tiles) add(geometry, earth);
  if (ground.lawns.length) {
    // the parks, on the same triangles as the ground: the polygon offset stops the two flickering
    const grass = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    painters.push((p) => grass.color.set(p.lawn));
    for (const geometry of ground.lawns) add(geometry, grass);
  }
  underStreets(kit, data.under ?? [], groundHeight(data.ground));

  const flat = (from, to, y, key, wide = 9000) => {
    const material = new THREE.MeshBasicMaterial();
    painters.push((p) => material.color.set(p[key]));
    add(new THREE.PlaneGeometry(wide, to - from).rotateX(-Math.PI / 2).translate(0, y, (from + to) / 2), material);
  };
  // as far as that land reaches: a track you drew can be a very long way across
  const { x0, z0, step, cols, rows } = data.ground;
  const reach = Math.max(4500, ...[x0, z0, x0 + cols * step, z0 + rows * step].map((v) => Math.abs(v) + 1500));
  if (data.country) { // the land runs on under it all, out of sight below the lowest of it
    flat(-reach, reach, data.ground.y.reduce((a, b) => Math.min(a, b)) / 10 - 8, 'lawn', 2 * reach); // too many to spread
  } else if (data.plain !== undefined) { // a city you drew: flat land all round
    flat(-reach, reach, data.plain, 'ground', 2 * reach);
  } else if (data.river) { // a river town: the water, and the hills that hold it
    river(kit, data.river, data.water, data.quay);
    hills(kit, data);
    flat(-4500, 4500, -6, 'ground');
  } else { // flat land to the south, the harbour to the north
    flat(ground.coast, 4500, -4, 'ground');
    flat(-4500, ground.coast, data.water, 'sea');
  }

  // Over a tunnel the walls must stop at the ground, not sink through the roof.
  const roofed = [];
  for (const tunnel of track.tunnels) {
    for (let s = tunnel.from; s <= tunnel.to; s += 3) roofed.push(track.point(s));
  }
  const overTunnel = (ring) => {
    if (!roofed.length) return false;
    const xs = ring.filter((_, i) => !(i % 2)), zs = ring.filter((_, i) => i % 2);
    const [left, right, near, far] = [Math.min(...xs) - 8, Math.max(...xs) + 8, Math.min(...zs) - 8, Math.max(...zs) + 8];
    return roofed.some((p) => p.x > left && p.x < right && p.z > near && p.z < far);
  };

  // buildings, a batch for each 220 m square so the ones behind you are skipped
  const squares = new Map();
  const square = (x, z) => {
    const key = `${Math.floor(x / 220)},${Math.floor(z / 220)}`;
    if (!squares.has(key)) squares.set(key, solids());
    return squares.get(key);
  };
  const timber = new Set(data.timber);
  const roofs = new Map(data.mansards); // building -> the flat top its roof slopes in to
  const arcades = new Set(data.arcades);
  const wooden = new Set(data.victorian); // San Francisco's houses
  const proud = proudWalls(data.buildings);
  const glazed = new Set(data.glazed); // London's towers among the stone
  const brickSet = new Set(data.brick); // New York's brick canyons among the glass
  data.buildings.forEach(([base, height, ring, ...holes], i) => {
    const batch = square(ring[0], ring[1]);
    // in Paris the seed is the height of the pavement, so the storeys line up with it
    const [seed, look] = data.haussmann && !glazed.has(i) ? [base, HAUSSMANN]
      : data.nice ? [base, PAINTED + ((i * 5) % 6) / 10]  // the old town's pastel fronts
      : data.lisbon ? [base, arcades.has(i) ? ARCADE : PAINTED + ((i * 7) % 6) / 10]
        : data.brick ? [rnd(), brickSet.has(i) ? BRICK : MODERN]
          : [rnd(), wooden.has(i) ? VICTORIAN : timber.has(i) ? TIMBER : MODERN];
    batch.extrude(ring, holes, base, base + height, seed, look, overTunnel(ring) ? 0 : 3, proud[i]);
    if (roofs.has(i)) batch.mansard(ring, roofs.get(i), base + height, base + height + ((data.lisbon || data.nice) ? 2.4 : 3.2), (data.lisbon || data.nice) ? TILED : MANSARD);
  });
  for (const spot of data.landmarks ?? []) LANDMARKS[spot.kind]?.(kit, spot, square(spot.x, spot.z), rnd);
  const walls = facade(kit);
  for (const batch of squares.values()) add(batch.geometry(), walls);

  if (data.tower) { // Auckland: the Sky Tower, and Rangitoto across the harbour
    skyTower(kit, data.tower);
    rangitoto(kit);
  }

  const height = groundHeight(data.ground);
  const drawn = { ...DOMAIN_LANDMARKS, ...PARIS_LANDMARKS, ...LISBON_LANDMARKS, ...SANFRANCISCO_LANDMARKS, ...TOKYO_LANDMARKS, ...RING_LANDMARKS, ...WELLINGTON_LANDMARKS, ...LONDON_LANDMARKS, ...NICE_LANDMARKS, ...NEWYORK_LANDMARKS, ...RIO_LANDMARKS, ...EIFEL_LANDMARKS };
  for (const spot of data.landmarks ?? []) drawn[spot.kind]?.({ ...kit, ground: height }, spot);
  if (data.trees) trees(kit, data.trees);
}

// The water, as the map outlines it ([outline, ...islands] for each piece), with a quay wall
// all along its edge.
function river({ add, painters }, pieces, level, wall = 4.4) {
  const pos = [], quay = [];
  for (const piece of pieces) {
    for (const ring of piece) {
      for (let i = 0; i < ring.length; i += 2) {
        const [ax, az, bx, bz] = [ring[i], ring[i + 1], ring[(i + 2) % ring.length], ring[(i + 3) % ring.length]];
        quay.push(ax, level - 0.5, az, bx, level - 0.5, bz, bx, level + wall, bz, ax, level - 0.5, az, bx, level + wall, bz, ax, level + wall, az);
      }
    }
    const [outline, ...islands] = piece.map((flat) => Array.from({ length: flat.length / 2 }, (_, i) => new THREE.Vector2(flat[2 * i], flat[2 * i + 1])));
    const faces = THREE.ShapeUtils.triangulateShape(outline, islands);
    const all = [outline, ...islands].flat();
    for (const face of faces) for (const i of face) pos.push(all[i].x, level, all[i].y);
  }
  const mesh = (positions, material, key) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    painters.push((p) => material.color.set(p[key]));
    add(g, material);
  };
  mesh(pos, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 'sea');
  mesh(quay, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'retaining');
}

const inRing = (flat, x, z) => {
  let odd = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    if ((flat[i + 1] > z) !== (flat[j + 1] > z) && x < flat[i] + ((z - flat[i + 1]) / (flat[j + 1] - flat[i + 1])) * (flat[j] - flat[i])) odd = !odd;
  }
  return odd;
};

// The distant ground, coarse and hazy: it meets the fine ground round the track from below.
function hills({ add, painters, scene }, data) {
  const { x0, z0, step, cols, rows, y } = data.hills;
  const fine = data.ground;
  const under = groundHeight(fine);
  const within = (x, z) => x > fine.x0 && x < fine.x0 + (fine.cols - 1) * fine.step && z > fine.z0 && z < fine.z0 + (fine.rows - 1) * fine.step;
  const water = (x, z) => data.river.some(([outline, ...islands]) => inRing(outline, x, z) && !islands.some((ring) => inRing(ring, x, z)));
  const pos = [], light = [], index = [], hidden = [];
  const height = (c, r) => y[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * step, z = z0 + r * step, near = within(x, z);
      pos.push(x, near ? under(x, z) - 3 : water(x, z) ? data.water - 3 : height(c, r), z);
      hidden.push(near);
      light.push(Math.min(1.35, Math.max(0.65, 1 + 2.2 * (height(c + 1, r) - height(c - 1, r)) / (2 * step) - 1.5 * (height(c, r + 1) - height(c, r - 1)) / (2 * step))));
    }
  }
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c + 1 < cols; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      if (!(hidden[a] && hidden[b] && hidden[d] && hidden[e])) index.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('light', new THREE.Float32BufferAttribute(light, 1));
  g.setIndex(index);
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: true, // three keeps the fog's three uniforms as the scene's are, also while the intro pushes them out
    uniforms: { land: { value: new THREE.Color() }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
    vertexShader: `
      attribute float light;
      varying float vLight, vDepth;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        vDepth = -view.z;
        vLight = light;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 land, fogColor;
      uniform float fogNear, fogFar;
      varying float vLight, vDepth;
      void main() { gl_FragColor = vec4(mix(land * vLight, fogColor, .78 * smoothstep(fogNear, fogFar * 1.4, vDepth)), 1.); }`,
  });
  painters.push((p) => material.uniforms.land.value.set(p.hill));
  add(g, material);
}

// The height grid as meshes: fine beside the road, coarse further off, with a skirt round each
// tile so the two never leave a gap.
function terrain({ x0, z0, step, cols, rows, y, holes = [], green = [] }, track) {
  const TILE = 16;
  const lawn = new Set(); // grid points in a park or garden, given as [first, how many, ...]
  for (let k = 0; k < green.length; k += 2) for (let i = 0; i < green[k + 1]; i++) lawn.add(green[k] + i);
  const open = new Set(holes); // cells a cutting runs through, row * (cols - 1) + column
  const ground = groundHeight({ x0, z0, step, cols, rows, y });
  const buried = []; // where the road runs under the ground: a cutting or a tunnel
  for (let s = 0; s < track.length; s += 3) {
    const p = track.point(s);
    if (ground(p.x, p.z) - p.y > 1.5) buried.push([p.x, p.z, track.frame(s).w + 4]);
  }
  const overRoad = (x, z) => buried.some(([px, pz, near]) => Math.hypot(x - px, z - pz) < near);
  const height = (c, r) => y[Math.min(rows - 1, r) * cols + Math.min(cols - 1, c)] / 10;
  const near = new Set(); // tiles within reach of the road
  const tileOf = (x, z) => [Math.floor((x - x0) / (step * TILE)), Math.floor((z - z0) / (step * TILE))];
  for (let s = 0; s < track.length; s += 20) {
    const p = track.point(s);
    const [c, r] = tileOf(p.x, p.z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.add(`${c + i},${r + j}`);
  }
  // shade by the lie of the land, so the hills read
  const shade = (c, r) => {
    const dx = (height(c + 1, r) - height(Math.max(0, c - 1), r)) / (2 * step);
    const dz = (height(c, r + 1) - height(c, Math.max(0, r - 1))) / (2 * step);
    return Math.min(1.25, Math.max(0.6, 1 + 1.6 * dx - 1.1 * dz));
  };

  const tiles = [], lawns = [];
  // a tile's corners and triangles as a mesh, and its park's on the same corners
  const emit = ({ pos, uv, colour, index, onGrass }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    g.setIndex(index);
    tiles.push(g);
    if (!onGrass.length) return;
    const over = new THREE.BufferGeometry();
    for (const key of ['position', 'color']) over.setAttribute(key, g.getAttribute(key));
    over.setIndex(onGrass);
    lawns.push(over);
  };
  // the far tiles have few triangles: several go in each mesh, or half the draw calls are ground
  const GROUP = 5, far = new Map();
  let coast = z0;
  for (let tr = 0; tr * TILE < rows - 1; tr++) {
    for (let tc = 0; tc * TILE < cols - 1; tc++) {
      const by = near.has(`${tc},${tr}`) ? 1 : 4;
      const n = TILE / by;
      const pos = [], uv = [], colour = [], index = [], grass = [], onGrass = [];
      const vertex = (c, r, drop = 0) => {
        const x = x0 + Math.min(cols - 1, c) * step, z = z0 + Math.min(rows - 1, r) * step, h = height(c, r);
        pos.push(x, h - drop, z);
        uv.push(x / 16, z / 16);
        const k = shade(c, r);
        colour.push(k, k, k);
        grass.push(!drop && lawn.has(Math.min(rows - 1, r) * cols + Math.min(cols - 1, c)));
        if (h < 0) coast = Math.max(coast, z);
        return pos.length / 3 - 1;
      };
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vertex(tc * TILE + i * by, tr * TILE + j * by);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          if (by === 1 && open.has((tr * TILE + j) * (cols - 1) + tc * TILE + i)) continue;
          const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
          index.push(a, c, b, b, c, d);
          if (grass[a] && grass[c] && grass[b]) onGrass.push(a, c, b);
          if (grass[b] && grass[c] && grass[d]) onGrass.push(b, c, d);
        }
      }
      // the skirt
      const rim = [];
      for (let i = 0; i < n; i++) rim.push([i, 0]);
      for (let j = 0; j < n; j++) rim.push([n, j]);
      for (let i = n; i > 0; i--) rim.push([i, n]);
      for (let j = n; j > 0; j--) rim.push([0, j]);
      const foot = rim.map(([i, j]) => vertex(tc * TILE + i * by, tr * TILE + j * by, 3));
      // ...but none where the road is below the ground: the skirt would hang in it
      rim.forEach(([i, j], k) => {
        const [i2, j2] = rim[(k + 1) % rim.length];
        if (by === 1 && overRoad(x0 + (tc * TILE + (i + i2) / 2) * step, z0 + (tr * TILE + (j + j2) / 2) * step)) return;
        const a = j * (n + 1) + i, b = j2 * (n + 1) + i2;
        index.push(a, b, foot[k], b, foot[(k + 1) % rim.length], foot[k]);
      });
      if (by === 1) {
        emit({ pos, uv, colour, index, onGrass });
        continue;
      }
      const key = `${Math.floor(tc / GROUP)},${Math.floor(tr / GROUP)}`;
      if (!far.has(key)) far.set(key, { pos: [], uv: [], colour: [], index: [], onGrass: [] });
      const block = far.get(key), base = block.pos.length / 3;
      block.pos.push(...pos);
      block.uv.push(...uv);
      block.colour.push(...colour);
      block.index.push(...index.map((i) => i + base));
      block.onGrass.push(...onGrass.map((i) => i + base));
    }
  }
  for (const block of far.values()) emit(block);
  if (holes.length) tiles.push(patches());

  // the open cells again in 1 m squares, all but what the road and its walls take up
  function patches() {
    const SUB = 5;
    const pos = [], uv = [], colour = [], index = [];
    for (const cell of holes) {
      const c = cell % (cols - 1), r = Math.floor(cell / (cols - 1));
      const hint = track.locate(x0 + (c + 0.5) * step, z0 + (r + 0.5) * step).i;
      const corners = [shade(c, r), shade(c + 1, r), shade(c, r + 1), shade(c + 1, r + 1)];
      for (let j = 0; j < SUB; j++) {
        for (let i = 0; i < SUB; i++) {
          const at = track.locate(x0 + (c + (i + 0.5) / SUB) * step, z0 + (r + (j + 0.5) / SUB) * step, hint);
          if (!track.inTunnel(at.s) && Math.abs(at.off) < at.frame.w + 1) continue;
          const first = pos.length / 3;
          for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const a = (i + u) / SUB, b = (j + v) / SUB;
            const x = x0 + (c + a) * step, z = z0 + (r + b) * step;
            pos.push(x, ground(x, z), z);
            uv.push(x / 16, z / 16);
            const k = corners[0] * (1 - a) * (1 - b) + corners[1] * a * (1 - b) + corners[2] * (1 - a) * b + corners[3] * a * b;
            colour.push(k, k, k);
          }
          index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    g.setIndex(index);
    return g;
  }
  return { tiles, lawns, coast };
}

function skyTower({ add, painters }, [x, y, z]) {
  const parts = new Map(); // part -> positions and normals
  tower((g0, part) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!parts.has(part)) parts.set(part, { pos: [], normal: [] });
    for (const v of g.attributes.position.array) parts.get(part).pos.push(v);
    for (const v of g.attributes.normal.array) parts.get(part).normal.push(v);
  });
  const colours = { [CONCRETE]: 'wallB', [PANEL]: 'wallA', [GLASS]: 'lit', [LOUVRE]: 'glass', [STEEL]: 'post' };
  for (const [part, { pos, normal }] of parts) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.translate(x, y, z);
    // no fog: it is the landmark, seen from all round the lap
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, fog: false });
    painters.push((p) => material.color.set(p[colours[part]]));
    add(g, material);
  }
}

// The volcano across the harbour, nearer and smaller than in life so that it looks right.
function rangitoto({ add, painters }) {
  const profile = [[640, 0], [430, 10], [300, 22], [170, 38], [95, 52], [60, 60], [38, 56], [0, 55]].map(([r, h]) => new THREE.Vector2(r, h));
  const material = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide });
  painters.push((p) => material.color.set(p.island));
  add(new THREE.LatheGeometry(profile.reverse(), 40).translate(1900, 0, -1500), material);
}

/* ---- blocks and their windows ---- */

// Collects walls and roofs into one geometry with a `seed` and a facade style per building.
function solids() {
  const pos = [], normal = [], seed = [], style = [];
  const push = (points, n, id, look) => {
    // the shader picks windows by fract(seed * 91) and the like: keep the seed clear of where
    // that rounds either way from one pixel to the next, or the whole wall turns to static
    const kept = (Math.floor(id * 4096) + 0.5) / 4096;
    for (const p of points) {
      pos.push(...p);
      normal.push(...n);
      seed.push(kept);
      style.push(look);
    }
  };
  // an outline [x, z, x, z, ...] raised from y0 to y1; holes are courtyards
  const extrude = (ring, holes, y0, y1, id, look = MODERN, sink = 3, proud = 0) => {
    const rings = [ring, ...holes].map((flat) => {
      const points = [];
      for (let i = 0; i < flat.length; i += 2) points.push(new THREE.Vector2(flat[i], flat[i + 1]));
      return points;
    });
    rings.forEach((points, k) => {
      // walls face out of the block: which side that is depends on which way the outline runs
      const out = (THREE.ShapeUtils.area(points) > 0) === (k === 0) ? 1 : -1;
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length];
        const dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz);
        if (!l) return;
        const n = [(dz / l) * out, 0, (-dx / l) * out];
        const low = y0 - sink; // sunk, so a slope never shows under a wall
        const ox = n[0] * proud, oz = n[2] * proud; // clear of another wall in the same place (walls.js)
        const ax = a.x + ox, az = a.y + oz, bx = b.x + ox, bz = b.y + oz;
        push([[ax, low, az], [bx, low, bz], [bx, y1, bz], [ax, low, az], [bx, y1, bz], [ax, y1, az]], n, id, look);
      });
    });
    const [outline, ...courts] = rings;
    const all = [outline, ...courts].flat();
    for (const face of THREE.ShapeUtils.triangulateShape(outline, courts)) push(face.map((i) => [all[i].x, y1, all[i].y]), [0, 1, 0], id, look);
  };
  // a sloping face of a roof, its normal turned upwards
  const slope = (a, b, c, id) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1);
    if (l) push([a, b, c], n.map((k) => k / l), id, SLATE);
  };
  const edges = (ring) => Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i], ring[2 * i + 1], ring[(2 * i + 2) % ring.length], ring[(2 * i + 3) % ring.length]]);
  // every side up to one point
  const spire = (ring, base, top, id) => {
    const mean = (odd) => ring.filter((_, i) => i % 2 === odd).reduce((sum, v) => sum + v, 0) / (ring.length / 2);
    const tip = [mean(0), top, mean(1)];
    for (const [ax, az, bx, bz] of edges(ring)) slope([ax, base, az], [bx, base, bz], tip, id);
  };
  // every side up to a ridge: [middle x, middle z, along x, along z, half its length]
  const gable = (ring, base, top, [cx, cz, ux, uz, half], id) => {
    const ridge = (x, z) => {
      const t = Math.min(half, Math.max(-half, (x - cx) * ux + (z - cz) * uz));
      return [cx + ux * t, top, cz + uz * t];
    };
    for (const [ax, az, bx, bz] of edges(ring)) {
      const a = [ax, base, az], b = [bx, base, bz], ra = ridge(ax, az), rb = ridge(bx, bz);
      slope(a, b, rb, id);
      slope(a, rb, ra, id);
    }
  };
  // a Paris roof: slopes from the eaves in to a flat top, `inner` with a corner for each of
  // `ring`'s. Its seed runs up the slope from 0 to 1, so the shader knows where the dormers go.
  const mansard = (ring, inner, base, top, look = MANSARD) => {
    const face = (points, seeds, n) => points.forEach((p, k) => {
      pos.push(...p);
      normal.push(...n);
      seed.push(seeds[k]);
      style.push(look);
    });
    const tops = edges(inner);
    edges(ring).forEach(([ax, az, bx, bz], i) => {
      const [dx, dz, cx, cz] = tops[i];
      const a = [ax, base, az], b = [bx, base, bz], c = [cx, top, cz], d = [dx, top, dz];
      const u = [bx - ax, 0, bz - az], v = [dx - ax, top - base, dz - az];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1);
      if (!l) return;
      n = n.map((k) => k / l);
      face([a, b, c], [0, 0, 1], n);
      face([a, c, d], [0, 1, 1], n);
    });
    const points = Array.from({ length: inner.length / 2 }, (_, i) => new THREE.Vector2(inner[2 * i], inner[2 * i + 1]));
    for (const f of THREE.ShapeUtils.triangulateShape(points, [])) face(f.map((i) => [points[i].x, top, points[i].y]), [1, 1, 1], [0, 1, 0]);
  };
  const box = (w, h, d, x, y, z, yaw, id) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().rotateY(yaw).translate(x, y, z);
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.normal.array) normal.push(v);
    for (let i = 0; i < g.attributes.position.count; i++) {
      seed.push(id);
      style.push(MODERN);
    }
    g.dispose();
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setAttribute('style', new THREE.Float32BufferAttribute(style, 1));
    return g;
  };
  return { box, extrude, spire, gable, mansard, geometry };
}

function facade({ scene, painters }) {
  const colour = () => ({ value: new THREE.Color() });
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: true,
    uniforms: { wall: colour(), glass: colour(), lit: colour(), roof: colour(), plaster: colour(), timber: colour(), slate: colour(), stone: colour(), trim: colour(), paints: { value: Array.from({ length: 6 }, () => new THREE.Color()) }, wallA: colour(), ochre: colour(), rose: colour(), pale: colour(), azul: colour(), tile: colour(), brick: colour(), mortar: colour(), fogColor: colour(), fogNear: { value: 1 }, fogFar: { value: 1000 }, late: { value: 0 } },
    vertexShader: `
      attribute float seed, style;
      varying vec3 vWorld, vNormal2;
      varying float vSeed, vStyle, vDepth;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vec4 view = viewMatrix * world;
        vWorld = world.xyz;
        vNormal2 = normal;
        vSeed = seed;
        vStyle = style;
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 wall, glass, lit, roof, plaster, timber, slate, stone, trim, paints[6], wallA, ochre, rose, pale, azul, tile, brick, mortar, fogColor;
      uniform float fogNear, fogFar, late; // late: 1 at night, when far more windows are lit
      varying vec3 vWorld, vNormal2;
      varying float vSeed, vStyle, vDepth;
      float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      // metres along a wall, and up it, in bays of the given size
      vec2 bays(vec3 n, vec2 size) { return vec2(dot(vWorld.xz, normalize(vec2(-n.z, n.x))), vWorld.y) / size; }
      // New York: a brick front, mortar bed joints every 75 cm and staggered verticals, tall
      // windows in stone frames between the bays
      vec3 brickwork(vec3 n) {
        float along = dot(vWorld.xz, normalize(vec2(-n.z, n.x)));
        float up = vWorld.y - vSeed;
        vec2 g = vec2(along / 2.8, up / 3.0), aw = fwidth(g);
        float x = abs(fract(g.x) - .5) * 2.8, soft = aw.x * 2.8;
        float course = fract(up / .75);
        float bed = 1. - smoothstep(.015, .06, min(course, 1. - course)); // the mortar bed
        float row = floor(up / .75);
        float vj = fract((along + mod(row, 2.) * .35) / .7);
        float joint = 1. - smoothstep(.02, .07, min(vj, 1. - vj)); // verticals, staggered by the course
        float r = hash(vec3(floor(g.x), floor(g.y), floor(vSeed * 10. + .5)));
        float window = (1. - smoothstep(.46, .46 + soft / 2.8, x / 2.8)) * smoothstep(.28, .28 + aw.y, fract(g.y)) * (1. - smoothstep(.8, .8 + aw.y, fract(g.y)));
        vec3 face = mix(brick * (.92 + .1 * hash(vec3(floor(along / .7), row, 1.))), mortar, clamp(max(bed, joint), 0., 1.));
        face = mix(face, r > .9 - .3 * late ? lit : glass, window);
        face = mix(face, stone, 1. - smoothstep(.03, .03 + aw.y, fract(g.y))); // the stone sill line
        return mix(mix(brick, glass, .12), face, clamp(1.5 - max(aw.x, aw.y) * 2., 0., 1.));
      }
      // half-timbering: posts and floor beams, a brace in some bays, a window in others
      vec3 halfTimbered(vec3 n) {
        vec2 g = bays(n, vec2(1.15, 2.9)), aw = fwidth(g), f = fract(g);
        float r = hash(vec3(floor(g), floor(vSeed * 999.)));
        float post = 1. - smoothstep(.08, .08 + aw.x, min(f.x, 1. - f.x));
        float beam = 1. - smoothstep(.06, .06 + aw.y, min(f.y, 1. - f.y));
        float brace = r < .34 ? 1. - smoothstep(.07, .07 + aw.x, abs(f.x - (r < .17 ? f.y : 1. - f.y))) : 0.;
        float pane = r > .55 ? (1. - step(.3, abs(f.x - .5))) * (1. - step(.24, abs(f.y - .55))) : 0.;
        vec3 face = mix(plaster, r > .92 - .3 * late ? lit : glass, pane);
        face = mix(face, timber, max(post, max(beam, brace)));
        return mix(mix(plaster, timber, .3), face, clamp(1.5 - max(aw.x, aw.y) * 1.6, 0., 1.));
      }
      // stone: tall pointed windows between buttresses, a string course under each row
      vec3 gothic(vec3 n) {
        vec2 g = bays(n, vec2(2.6, 8.)), aw = fwidth(g), f = fract(g);
        float x = abs(f.x - .5);
        float window = (1. - smoothstep(.16, .16 + aw.x, x)) * smoothstep(.14 - aw.y, .14, f.y) * (1. - smoothstep(.76, .76 + aw.y, f.y + x * 1.3));
        float relief = max(1. - smoothstep(.035, .035 + aw.y, f.y), smoothstep(.4 - aw.x, .4, x));
        vec3 face = mix(mix(stone, glass, window), stone * .74, relief);
        return mix(mix(stone, glass, .15), face, clamp(1.5 - max(aw.x, aw.y) * 2., 0., 1.));
      }
      // Paris: cream stone, tall windows over a floor of shops, balconies on the second and fifth
      // floors. The seed is the height of the pavement.
      vec3 haussmann(vec3 n) {
        vec2 g = vec2(dot(vWorld.xz, normalize(vec2(-n.z, n.x))) / 2.6, (vWorld.y - vSeed - 4.) / 3.1), aw = fwidth(g);
        float x = abs(fract(g.x) - .5) * 2.6, soft = aw.x * 2.6; // metres from the middle of the bay
        vec3 face;
        if (g.y < 0.) {
          float door = (1. - smoothstep(.95, .95 + soft, x)) * (1. - smoothstep(-.3, -.3 + aw.y, g.y));
          face = mix(stone * .86, glass, door);
        } else {
          float f = fract(g.y), storey = floor(g.y);
          // the pavement is given to 10 cm: rounded, not floored, so one window is one colour
          float r = hash(vec3(floor(g.x), storey, floor(vSeed * 10. + .5)));
          float window = (1. - smoothstep(.52, .52 + soft, x)) * smoothstep(.1, .1 + aw.y, f) * (1. - smoothstep(.78, .78 + aw.y, f));
          face = mix(stone, r > .88 - .3 * late ? lit : glass, window);
          face = mix(face, stone * .8, 1. - smoothstep(.04, .04 + aw.y, f)); // the string course
          if (storey == 1. || storey == 4.) face = mix(face, timber, .7 * step(.04, f) * (1. - step(.3, f))); // the rail
        }
        float detail = clamp(1.5 - max(aw.x, aw.y) * 2., 0., 1.);
        return mix(mix(stone, glass, .22), face, detail);
      }
      // the zinc slope of a mansard, with a row of dormers in stone frames
      vec3 zinc(vec3 n) {
        float u = dot(vWorld.xz, normalize(vec2(-n.z, n.x))) / 3.2, aw = fwidth(u);
        float x = abs(fract(u) - .5) * 3.2, soft = aw * 3.2;
        float frame = (1. - smoothstep(.62, .62 + soft, x)) * step(.12, vSeed) * (1. - step(.74, vSeed));
        float pane = (1. - smoothstep(.4, .4 + soft, x)) * step(.2, vSeed) * (1. - step(.62, vSeed));
        vec3 face = mix(mix(slate, stone, frame), glass, pane);
        return mix(mix(slate, stone, .12), face, clamp(1.5 - aw * 2., 0., 1.));
      }
      // Lisbon: tall windows in white frames over a floor of doors, iron balconies, and a front
      // that is painted or covered in blue and white tiles. The seed is the height of the pavement.
      vec3 painted(vec3 n) {
        float along = dot(vWorld.xz, normalize(vec2(-n.z, n.x))), up = vWorld.y - vSeed;
        float which = floor((vStyle - 6.) * 10. + .5);
        vec3 paint = which < .5 ? wallA : which < 1.5 ? ochre : which < 2.5 ? pale : which < 3.5 ? rose : wallA;
        if (which > 3.5 && which < 4.5) { // azulejos: diamonds 90 cm across, one blue when far off
          vec2 t = vec2(along, up) / .9, tw = fwidth(t), c = abs(fract(t) - .5);
          float diamond = smoothstep(.42, .42 + tw.x + tw.y, c.x + c.y);
          float dot_ = 1. - smoothstep(.14, .14 + tw.x + tw.y, c.x + c.y);
          paint = mix(wallA, azul, .72 * mix(max(diamond, dot_), .34, clamp(max(tw.x, tw.y) * 4., 0., 1.)));
        }
        vec2 g = vec2(along / 2.3, (up - 3.8) / 3.2), aw = fwidth(g);
        float x = abs(fract(g.x) - .5) * 2.3, soft = aw.x * 2.3;
        vec3 face;
        if (g.y < 0.) {
          float arch = up - 2.3 + .5 * x * x; // round-headed doors
          float door = (1. - smoothstep(.75, .75 + soft, x)) * (1. - smoothstep(0., aw.y * 3.2, arch));
          face = mix(stone * .9, glass, door);
        } else {
          float f = fract(g.y);
          float r = hash(vec3(floor(g.x), floor(g.y), floor(vSeed * 10. + .5)));
          float frame = (1. - smoothstep(.64, .64 + soft, x)) * smoothstep(.04, .04 + aw.y, f) * (1. - smoothstep(.82, .82 + aw.y, f));
          float window = (1. - smoothstep(.48, .48 + soft, x)) * smoothstep(.09, .09 + aw.y, f) * (1. - smoothstep(.76, .76 + aw.y, f));
          face = mix(mix(paint, stone, frame), r > .9 - .3 * late ? lit : glass, window);
          float rail = step(.05, f) * (1. - step(.3, f)) * (1. - step(.85, x)) * step(.4, hash(vec3(floor(g.y), floor(vSeed * 7.), 3.)));
          face = mix(face, timber, rail * (.45 + .4 * step(.6, fract(x * 6.))));
        }
        float detail = clamp(1.5 - max(aw.x, aw.y) * 2., 0., 1.);
        return mix(mix(paint, glass, .2), face, detail);
      }
      // the yellow arcades round Praça do Comércio
      vec3 arcade(vec3 n) {
        float along = dot(vWorld.xz, normalize(vec2(-n.z, n.x))), up = vWorld.y - vSeed;
        vec2 g = vec2(along / 4.2, (up - 6.8) / 3.6), aw = fwidth(g);
        float x = abs(fract(g.x) - .5) * 4.2, soft = aw.x * 4.2;
        vec3 face = ochre;
        if (g.y < 0.) {
          float arch = up - 3.6 - sqrt(max(0., 2.56 - x * x));
          float open = (1. - smoothstep(1.6, 1.6 + soft, x)) * (1. - smoothstep(0., aw.y * 3.6, arch));
          face = mix(stone, glass * .75, open);
        } else {
          float f = fract(g.y);
          float frame = (1. - smoothstep(.95, .95 + soft, x)) * smoothstep(.08, .08 + aw.y, f) * (1. - smoothstep(.84, .84 + aw.y, f));
          float window = (1. - smoothstep(.75, .75 + soft, x)) * smoothstep(.14, .14 + aw.y, f) * (1. - smoothstep(.78, .78 + aw.y, f));
          face = mix(mix(ochre, stone, frame), glass, window);
          face = mix(face, stone, 1. - smoothstep(.05, .05 + aw.y, f));
        }
        float detail = clamp(1.5 - max(aw.x, aw.y) * 2., 0., 1.);
        return mix(mix(ochre, glass, .18), face, detail);
      }
      // the red tiles of a Lisbon roof, row over row
      vec3 tiled() {
        float row = vWorld.y * 3.2, aw = fwidth(row);
        float shade = mix(.92 + .16 * step(.5, fract(row)), 1., clamp(aw * 2., 0., 1.));
        return tile * shade * (.9 + .2 * hash(vec3(floor(vWorld.xz / 9.), 1.)));
      }
      // San Francisco's wooden houses: a colour each, bay windows in white frames, a board
      // between the floors. The seed picks the colour.
      vec3 victorian(vec3 n) {
        int pick = int(floor(fract(vSeed * 13.7) * 6.));
        vec3 paint = paints[0];
        for (int i = 1; i < 6; i++) if (i == pick) paint = paints[i];
        vec2 g = bays(n, vec2(3.1, 3.3)), aw = fwidth(g), f = fract(g);
        float x = abs(f.x - .5);
        float frame = (1. - smoothstep(.3, .3 + aw.x, x)) * smoothstep(.16 - aw.y, .16, f.y) * (1. - smoothstep(.82, .82 + aw.y, f.y));
        float pane = (1. - smoothstep(.22, .22 + aw.x, x)) * smoothstep(.23, .23 + aw.y, f.y) * (1. - smoothstep(.75, .75 + aw.y, f.y));
        float side = smoothstep(.3, .3 + aw.x, f.x - .5); // the shaded flank of each bay
        float r = hash(vec3(floor(g), floor(vSeed * 999.)));
        vec3 face = mix(paint * (1. - .16 * side), trim, max(frame, 1. - smoothstep(.04, .04 + aw.y, f.y)));
        face = mix(face, r > .88 - .3 * late ? lit : glass, pane);
        float detail = clamp(1.5 - max(aw.x, aw.y) * 1.8, 0., 1.);
        return mix(mix(paint, glass, .18), face, detail);
      }
      void main() {
        vec3 n = normalize(vNormal2);
        float sun = .8 + .2 * max(dot(n, normalize(vec3(-.5, .8, .35))), 0.) + .05 * abs(n.x);
        vec3 c = vStyle > .5 ? slate : roof;
        if (vStyle > 9.5) {
          c = abs(n.y) < .5 ? brickwork(n) : roof;
        } else if (vStyle > 8.5) {
          if (abs(n.y) < .5) c = victorian(n);
        } else if (vStyle > 7.5) {
          sun = .7 + .45 * max(dot(n, normalize(vec3(-.5, .8, .35))), 0.);
          c = tiled();
        } else if (vStyle > 6.75) { // not 6.5: that is the last of Lisbon's six paints
          c = abs(n.y) < .5 ? arcade(n) : tile;
        } else if (vStyle > 5.5) {
          c = abs(n.y) < .5 ? painted(n) : tile;
        } else if (vStyle > 4.5) {
          sun = .7 + .45 * max(dot(n, normalize(vec3(-.5, .8, .35))), 0.);
          if (n.y < .9) c = zinc(n);
        } else if (vStyle > 3.5) {
          if (abs(n.y) < .5) c = haussmann(n);
        } else if (vStyle > 2.5) {
          sun = .7 + .45 * max(dot(n, normalize(vec3(-.5, .8, .35))), 0.);
        } else if (abs(n.y) < .5 && vStyle > 1.5) {
          c = gothic(n);
        } else if (abs(n.y) < .5 && vStyle > .5) {
          c = halfTimbered(n);
        } else if (abs(n.y) < .5) {
          vec2 size = vec2(1.6 + 1.8 * fract(vSeed * 37.), 3.2 + fract(vSeed * 91.));
          vec2 g = vec2(dot(vWorld.xz, vec2(-n.z, n.x)), vWorld.y) / size;
          vec2 aw = fwidth(g), e = abs(fract(g) - .5);
          float detail = clamp(1.5 - max(aw.x, aw.y) * 1.6, 0., 1.);
          float pane = (1. - smoothstep(.43, .43 + aw.x, e.x)) * (1. - smoothstep(.34, .34 + aw.y, e.y));
          float r = hash(vec3(floor(g), floor(vSeed * 999.)));
          vec3 window = mix(glass, lit, r > .86 - .3 * late ? .9 : r * .3);
          c = mix(mix(wall, glass, .45), mix(wall, window, pane), detail);
        }
        c = mix(c * sun, fogColor, smoothstep(fogNear, fogFar, vDepth));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  painters.push((p) => {
    for (const key of ['wall', 'glass', 'lit', 'roof', 'plaster', 'timber', 'slate', 'stone', 'trim', 'wallA', 'ochre', 'rose', 'pale', 'azul', 'tile', 'brick', 'mortar']) material.uniforms[key].value.set(p[key]);
    material.uniforms.paints.value.forEach((paint, i) => paint.set(p.paints[i]));
    material.uniforms.late.value = p.lamps ?? 0;
  });
  return material;
}
