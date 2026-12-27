// What stands round the track: the oval's made-up city, or a real one from map data (the
// ground with its hills, the harbour, every building, the Sky Tower). The buildings are drawn
// as on durandet.studio: plain blocks with a window grid made in the shader.
import * as THREE from 'three';
import { tower, CONCRETE, PANEL, GLASS, LOUVRE, STEEL } from './tower.js';
import { DOMAIN_LANDMARKS, trees } from './domain.js';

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
  const { add, track } = kit;
  const grid = groundTexture(kit);
  grid.repeat.set(4000 / 16, 4000 / 16);
  add(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2).translate(0, -0.03, 0), new THREE.MeshBasicMaterial({ map: grid }));

  const city = solids();
  for (const b of cityBlocks(track, kit.random)) {
    city.box(b.w, b.h, b.d, b.x, b.h / 2, b.z, b.yaw, b.seed);
    if (b.seed > 0.55) city.box(b.w * 0.4, 2.2, b.d * 0.35, b.x, b.h + 1.1, b.z, b.yaw, b.seed); // plant room on the roof
  }
  add(city.geometry(), facade(kit));
}

/** Where the buildings stand: a street wall beside the barriers, some in the middle, a skyline. */
function cityBlocks(track, random) {
  const rnd = random(2027);
  const blocks = [];
  const { length } = track;
  const edge = track.frame(0).w;
  const slopeAt = (f, side) => Math.max(0, track.height(f, side * (edge + 0.45))) * 0.9;

  // keeps a block's whole footprint clear of the road, its barriers and its slopes
  const place = (x, z, yaw, w, d, h, keep) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [u, v] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 0], [0, 1], [1, -1], [1, 0], [1, 1]]) {
      const lx = (u * w) / 2, lz = (v * d) / 2;
      const p = track.locate(x + lx * c + lz * s, z - lx * s + lz * c);
      const margin = keep ?? edge + 2 + slopeAt(p.frame, Math.sign(p.off));
      if (Math.abs(p.off) < margin) return;
    }
    blocks.push({ x, z, yaw, w, d, h, seed: rnd() });
  };

  for (const side of [-1, 1]) {
    for (let s = 0; s < length - 6;) {
      const f = track.frame(s);
      const turning = Math.abs(f.kappa) > 0.001;
      const inside = turning && side === -Math.sign(f.kappa); // kept open, to see through the corner
      const along = 12 + rnd() * 12, depth = 12 + rnd() * 10;
      if (!inside) {
        const off = side * (edge + 0.45 + slopeAt(f, side) + (turning ? 5 + rnd() * 9 : 3 + rnd() * 3) + depth / 2);
        const p = track.point(s, off);
        place(p.x, p.z, f.psi, depth, along, turning ? 9 + rnd() * 14 : 11 + rnd() ** 2 * 30);
      }
      s += along + 2 + rnd() * (turning ? 10 : 6);
    }
  }
  for (let i = 0; i < 40; i++) { // low blocks in the middle of the oval
    place((rnd() - 0.5) * 120, (rnd() - 0.5) * 320, rnd() < 0.5 ? 0 : Math.PI / 2, 10 + rnd() * 16, 10 + rnd() * 16, 4 + rnd() * 9, 45);
  }
  for (let i = 0; i < 90; i++) { // skyline
    const a = rnd() * Math.PI * 2, far = 90 + rnd() * 240;
    place(Math.cos(a) * (130 + far), Math.sin(a) * (320 + far), rnd() * Math.PI, 16 + rnd() * 18, 16 + rnd() * 18, 22 + rnd() ** 2 * 80, 70);
  }
  return blocks;
}

/* ---- a real city ---- */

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
  const grid = groundTexture(kit);
  const earth = new THREE.MeshBasicMaterial({ map: grid, vertexColors: true });
  for (const geometry of ground.tiles) add(geometry, earth);
  underStreets(kit, data.under ?? [], groundHeight(data.ground));

  // beyond the map: flat land to the south, the harbour to the north
  const flat = (from, to, y, key) => {
    const material = new THREE.MeshBasicMaterial();
    painters.push((p) => material.color.set(p[key]));
    add(new THREE.PlaneGeometry(9000, to - from).rotateX(-Math.PI / 2).translate(0, y, (from + to) / 2), material);
  };
  flat(ground.coast, 4500, -4, 'ground');
  flat(-4500, ground.coast, data.water, 'sea');

  // buildings, a batch for each 220 m square so the ones behind you are skipped
  const squares = new Map();
  for (const [base, height, ring, ...holes] of data.buildings) {
    const key = `${Math.floor(ring[0] / 220)},${Math.floor(ring[1] / 220)}`;
    if (!squares.has(key)) squares.set(key, solids());
    squares.get(key).extrude(ring, holes, base, base + height, rnd());
  }
  const walls = facade(kit);
  for (const square of squares.values()) add(square.geometry(), walls);

  skyTower(kit, data.tower);
  rangitoto(kit);

  const height = groundHeight(data.ground);
  for (const spot of data.landmarks ?? []) DOMAIN_LANDMARKS[spot.kind]?.({ ...kit, ground: height }, spot);
  if (data.trees) trees(kit, data.trees);
}

// The height grid as meshes: fine beside the road, coarse further off, with a skirt round each
// tile so the two never leave a gap.
function terrain({ x0, z0, step, cols, rows, y }, track) {
  const TILE = 16;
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

  const tiles = [];
  let coast = z0;
  for (let tr = 0; tr * TILE < rows - 1; tr++) {
    for (let tc = 0; tc * TILE < cols - 1; tc++) {
      const by = near.has(`${tc},${tr}`) ? 1 : 4;
      const n = TILE / by;
      const pos = [], uv = [], colour = [], index = [];
      const vertex = (c, r, drop = 0) => {
        const x = x0 + Math.min(cols - 1, c) * step, z = z0 + Math.min(rows - 1, r) * step, h = height(c, r);
        pos.push(x, h - drop, z);
        uv.push(x / 16, z / 16);
        const k = shade(c, r);
        colour.push(k, k, k);
        if (h < 0) coast = Math.max(coast, z);
        return pos.length / 3 - 1;
      };
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vertex(tc * TILE + i * by, tr * TILE + j * by);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
          index.push(a, c, b, b, c, d);
        }
      }
      // the skirt
      const rim = [];
      for (let i = 0; i < n; i++) rim.push([i, 0]);
      for (let j = 0; j < n; j++) rim.push([n, j]);
      for (let i = n; i > 0; i--) rim.push([i, n]);
      for (let j = n; j > 0; j--) rim.push([0, j]);
      const foot = rim.map(([i, j]) => vertex(tc * TILE + i * by, tr * TILE + j * by, 3));
      rim.forEach(([i, j], k) => {
        const [i2, j2] = rim[(k + 1) % rim.length];
        const a = j * (n + 1) + i, b = j2 * (n + 1) + i2;
        index.push(a, b, foot[k], b, foot[(k + 1) % rim.length], foot[k]);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
      g.setIndex(index);
      tiles.push(g);
    }
  }
  return { tiles, coast };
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

// Collects walls and roofs into one geometry with a `seed` per building.
function solids() {
  const pos = [], normal = [], seed = [];
  const push = (points, n, id) => {
    for (const p of points) {
      pos.push(...p);
      normal.push(...n);
      seed.push(id);
    }
  };
  // an outline [x, z, x, z, ...] raised from y0 to y1; holes are courtyards
  const extrude = (ring, holes, y0, y1, id) => {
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
        const low = y0 - 3; // sunk, so a slope never shows under a wall
        push([[a.x, low, a.y], [b.x, low, b.y], [b.x, y1, b.y], [a.x, low, a.y], [b.x, y1, b.y], [a.x, y1, a.y]], n, id);
      });
    });
    const [outline, ...courts] = rings;
    const all = [outline, ...courts].flat();
    for (const face of THREE.ShapeUtils.triangulateShape(outline, courts)) push(face.map((i) => [all[i].x, y1, all[i].y]), [0, 1, 0], id);
  };
  const box = (w, h, d, x, y, z, yaw, id) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().rotateY(yaw).translate(x, y, z);
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.normal.array) normal.push(v);
    for (let i = 0; i < g.attributes.position.count; i++) seed.push(id);
    g.dispose();
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    return g;
  };
  return { box, extrude, geometry };
}

function facade({ scene, painters }) {
  const colour = () => ({ value: new THREE.Color() });
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { wall: colour(), glass: colour(), lit: colour(), roof: colour(), fogColor: colour(), fogNear: { value: 1 }, fogFar: { value: 1000 } },
    vertexShader: `
      attribute float seed;
      varying vec3 vWorld, vNormal2;
      varying float vSeed, vDepth;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vec4 view = viewMatrix * world;
        vWorld = world.xyz;
        vNormal2 = normal;
        vSeed = seed;
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 wall, glass, lit, roof, fogColor;
      uniform float fogNear, fogFar;
      varying vec3 vWorld, vNormal2;
      varying float vSeed, vDepth;
      float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main() {
        vec3 n = normalize(vNormal2);
        float sun = .8 + .2 * max(dot(n, normalize(vec3(-.5, .8, .35))), 0.) + .05 * abs(n.x);
        vec3 c = roof;
        if (abs(n.y) < .5) {
          vec2 size = vec2(1.6 + 1.8 * fract(vSeed * 37.), 3.2 + fract(vSeed * 91.));
          vec2 g = vec2(dot(vWorld.xz, vec2(-n.z, n.x)), vWorld.y) / size;
          vec2 aw = fwidth(g), e = abs(fract(g) - .5);
          float detail = clamp(1.5 - max(aw.x, aw.y) * 1.6, 0., 1.);
          float pane = (1. - smoothstep(.43, .43 + aw.x, e.x)) * (1. - smoothstep(.34, .34 + aw.y, e.y));
          float r = hash(vec3(floor(g), floor(vSeed * 999.)));
          vec3 window = mix(glass, lit, r > .86 ? .9 : r * .3);
          c = mix(mix(wall, glass, .45), mix(wall, window, pane), detail);
        }
        c = mix(c * sun, fogColor, smoothstep(fogNear, fogFar, vDepth));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  painters.push((p) => {
    for (const key of ['wall', 'glass', 'lit', 'roof']) material.uniforms[key].value.set(p[key]);
    material.uniforms.fogColor.value.set(p.fog);
    material.uniforms.fogNear.value = scene.fog.near;
    material.uniforms.fogFar.value = scene.fog.far;
  });
  return material;
}
