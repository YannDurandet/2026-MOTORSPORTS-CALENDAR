// Everything except the car: road, kerbs, barriers, catch fence, gantry, ground, sky and
// buildings. It is all generated from the track, so a new track gets the lot for free.
import * as THREE from 'three';
import { rightOf, forwardOf } from './track.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';

export function buildWorld(scene, track, { anisotropy = 4 } = {}) {
  const painters = []; // each applies the current palette to something
  const { length, half, edge } = track;

  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    return mesh;
  };
  const lambert = (key, extra) => {
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...extra });
    painters.push((p) => material.color.set(p[key]));
    return material;
  };
  const canvasTexture = (w, h, repeat) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = anisotropy;
    if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return { canvas, texture, ctx: canvas.getContext('2d'), w, h };
  };

  /* ---- ribbons along the track ---- */

  // A point `off` metres across the road at distance `s`, `lift` above the road surface.
  const at = (s, off, lift = 0) => {
    const f = track.frame(s);
    const [rx, rz] = rightOf(f.psi);
    return [f.x + rx * off, track.height(f, off) + lift, f.z + rz * off];
  };
  const buffer = () => ({ pos: [], uv: [] });
  // A band between two edges, each either [off, lift] or a function of s.
  const band = (into, a, b, { from = 0, to = length, step = 2, uv } = {}) => {
    const corner = (e, s) => (typeof e === 'function' ? e(s) : at(s, e[0], e[1]));
    const count = Math.max(1, Math.ceil((to - from) / step));
    for (let k = 0; k < count; k++) {
      const s0 = from + ((to - from) * k) / count, s1 = from + ((to - from) * (k + 1)) / count;
      const quad = [corner(a, s0), corner(b, s0), corner(b, s1), corner(a, s1)];
      const uvs = uv && [uv(s0, 0), uv(s0, 1), uv(s1, 1), uv(s1, 0)];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        into.pos.push(...quad[i]);
        if (uv) into.uv.push(...uvs[i]);
      }
    }
  };
  const geometry = ({ pos, uv }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };

  /* ---- road ---- */

  const tarmac = canvasTexture(128, 256, true);
  {
    const image = tarmac.ctx.createImageData(tarmac.w, tarmac.h);
    const noise = random(7);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = 228 + noise() * 27 - (noise() < 0.03 ? 45 : 0);
      image.data.set([v, v, v, 255], i);
    }
    tarmac.ctx.putImageData(image, 0, 0);
    tarmac.ctx.fillStyle = 'rgba(0, 0, 0, .16)';
    tarmac.ctx.fillRect(0, 0, tarmac.w, 3); // a seam every 16 m, so speed shows
  }
  const road = buffer(), apron = buffer(), lines = buffer();
  const tiled = (a, b) => (s, k) => [(k ? b : a) / 8, s / 16];
  band(road, [-half + 0.25, 0], [half - 0.25, 0], { uv: tiled(-half + 0.25, half - 0.25) });
  for (const side of [-1, 1]) {
    band(apron, [side * half, 0], [side * edge, 0], { uv: tiled(side * half, side * edge) });
    band(lines, [side * (half - 0.25), 0.01], [side * half, 0.01]);
  }
  add(geometry(road), lambert('asphalt', { map: tarmac.texture }));
  add(geometry(apron), lambert('apron', { map: tarmac.texture }));
  add(geometry(lines), lambert('line'));

  const kerbA = buffer(), kerbB = buffer();
  for (const k of track.kerbs) {
    for (let s = k.from, i = 0; s < k.to; s += 2, i++) {
      band(i % 2 ? kerbB : kerbA, [k.side * half, 0.02], [k.side * (half + 1.3), 0.09], { from: s, to: Math.min(s + 2, k.to), step: 1 });
    }
  }
  add(geometry(kerbA), lambert('kerbA'));
  add(geometry(kerbB), lambert('kerbB'));

  /* ---- barriers: concrete blocks, a blue line, sponsor boards and the catch fence ---- */

  const wallA = buffer(), wallB = buffer(), stripe = buffer(), slope = buffer(), mesh = buffer(), cable = buffer();
  for (const side of [-1, 1]) {
    const inner = side * edge, outer = side * (edge + 0.45);
    for (let s = 0, i = 0; s < length; s += 4, i++) {
      band(i % 2 ? wallB : wallA, [inner, 0], [inner, 1.1], { from: s, to: Math.min(s + 4, length) });
    }
    band(wallA, [inner, 1.1], [outer, 1.1]);
    band(wallB, [outer, 1.1], [outer, 0]);
    band(stripe, [side * (edge - 0.02), 0.42], [side * (edge - 0.02), 0.72]);

    // the outside of a banked turn slopes down to the street
    band(slope, [outer, 0], (s) => {
      const run = Math.max(0, track.height(track.frame(s), outer)) * 0.9;
      const [x, , z] = at(s, outer + side * run);
      return [x, 0, z];
    });

    const post = side * (edge + 0.2), lip = side * (edge - 0.35);
    band(mesh, [post, 1.1], [post, 3.2], { uv: (s, k) => [s / 0.5, k ? 4.2 : 0] });
    band(mesh, [post, 3.2], [lip, 3.8], { uv: (s, k) => [s / 0.5, k ? 5.9 : 4.2] });
    band(cable, [post, 3.17], [post, 3.25]);
    band(cable, [lip, 3.76], [lip, 3.86]);
  }
  add(geometry(wallA), lambert('wallA'));
  add(geometry(wallB), lambert('wallB'));
  add(geometry(stripe), lambert('stripe'));
  add(geometry(slope), lambert('bank'));
  add(geometry(cable), lambert('post'));

  const wire = canvasTexture(64, 64, true);
  wire.ctx.strokeStyle = '#fff';
  wire.ctx.lineWidth = 2.5;
  wire.ctx.beginPath();
  wire.ctx.moveTo(0, 0);
  wire.ctx.lineTo(64, 64);
  wire.ctx.moveTo(64, 0);
  wire.ctx.lineTo(0, 64);
  wire.ctx.stroke();
  const fence = new THREE.MeshBasicMaterial({ map: wire.texture, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
  painters.push((p) => fence.color.set(p.fence));
  add(geometry(mesh), fence);

  const spacing = 4;
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 2.7, 0.1).translate(0, 1.35, 0), lambert('post'), Math.floor(length / spacing) * 2);
  {
    const dummy = new THREE.Object3D();
    let i = 0;
    for (const side of [-1, 1]) {
      for (let s = 0; s + spacing <= length; s += spacing) {
        dummy.position.set(...at(s, side * (edge + 0.24), 1.1));
        dummy.rotation.y = track.frame(s).psi;
        dummy.updateMatrix();
        posts.setMatrixAt(i++, dummy.matrix);
      }
    }
    posts.count = i;
  }
  scene.add(posts);

  const boards = [canvasTexture(768, 96), canvasTexture(768, 96)];
  const boardGeo = [buffer(), buffer()];
  for (const side of [-1, 1]) {
    for (let s = side > 0 ? 8 : 23, i = 0; s + 6 < length; s += 30, i++) {
      const off = side * (edge - 0.04), start = s;
      // text runs left to right as seen from the track, on both sides
      band(boardGeo[i % 2], [off, 0.2], [off, 1], { from: s, to: s + 6, step: 1.5, uv: (t, k) => [side > 0 ? 1 - (t - start) / 6 : (t - start) / 6, k] });
    }
  }
  boards.forEach((board, i) => add(geometry(boardGeo[i]), new THREE.MeshBasicMaterial({ map: board.texture, side: THREE.DoubleSide })));
  painters.push((p) => {
    drawLogo(boards[0], p.boardA);
    drawLogo(boards[1], p.boardB);
  });

  /* ---- start line and gantry ---- */

  const check = canvasTexture(64, 64, true);
  check.texture.magFilter = THREE.NearestFilter;
  painters.push((p) => {
    p.check.forEach((colour, i) => {
      check.ctx.fillStyle = colour;
      check.ctx.fillRect(i * 32, 0, 32, 32);
      check.ctx.fillRect(32 - i * 32, 32, 32, 32);
    });
    check.texture.needsUpdate = true;
  });
  const startLine = buffer();
  band(startLine, [-half, 0.02], [half, 0.02], { from: -1, to: 1, step: 1, uv: (s, k) => [(k ? half : -half) / 2, s / 2] });
  add(geometry(startLine), new THREE.MeshBasicMaterial({ map: check.texture, side: THREE.DoubleSide }));

  const gantry = lambert('gantry');
  const line = track.frame(0);
  const span = edge + 1.2;
  const top = track.height(line, 0) + 7;
  for (const side of [-1, 1]) {
    const [x, y, z] = at(0, side * span);
    const pillar = add(new THREE.BoxGeometry(0.7, top + 0.7 - y, 0.7), gantry);
    pillar.position.set(x, (top + 0.7 + y) / 2, z);
    pillar.rotation.y = line.psi;
  }
  const beam = add(new THREE.BoxGeometry(span * 2 + 0.7, 1.4, 0.7), gantry);
  beam.position.set(line.x, top, line.z);
  beam.rotation.y = line.psi;
  const sign = canvasTexture(768, 128);
  const signMaterial = new THREE.MeshBasicMaterial({ map: sign.texture });
  painters.push((p) => drawLogo(sign, p.boardA));
  const [fx, fz] = forwardOf(line.psi);
  for (const face of [-1, 1]) {
    const plate = add(new THREE.PlaneGeometry(7.2, 1.2), signMaterial);
    plate.position.set(line.x + fx * face * 0.36, top, line.z + fz * face * 0.36);
    plate.rotation.y = line.psi + (face < 0 ? Math.PI : 0);
  }

  /* ---- ground and sky ---- */

  const grid = canvasTexture(256, 256, true);
  grid.texture.repeat.set(4000 / 16, 4000 / 16);
  painters.push((p) => {
    grid.ctx.fillStyle = p.ground;
    grid.ctx.fillRect(0, 0, 256, 256);
    grid.ctx.fillStyle = p.grid;
    grid.ctx.fillRect(0, 0, 256, 4);
    grid.ctx.fillRect(0, 0, 4, 256);
    grid.texture.needsUpdate = true;
  });
  add(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2).translate(0, -0.03, 0), new THREE.MeshBasicMaterial({ map: grid.texture }));

  const sky = add(new THREE.SphereGeometry(1400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { high: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 high, low; varying vec3 v; void main(){ gl_FragColor = vec4(mix(low, high, smoothstep(0., .45, normalize(v).y)), 1.); }',
  }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  painters.push((p) => {
    sky.material.uniforms.high.value.set(p.sky);
    sky.material.uniforms.low.value.set(p.fog);
  });

  /* ---- buildings, as on durandet.studio: plain blocks with a window grid drawn in the shader ---- */

  const city = buildingMaterial();
  painters.push((p) => {
    for (const key of ['wall', 'glass', 'lit', 'roof']) city.uniforms[key].value.set(p[key]);
    city.uniforms.fogColor.value.set(p.fog);
    city.uniforms.fogNear.value = scene.fog.near;
    city.uniforms.fogFar.value = scene.fog.far;
  });
  add(cityGeometry(track), city);

  return {
    sky,
    setPalette(palette) {
      for (const paint of painters) paint(palette);
    },
  };
}

// Small seeded generator, so the city is the same every time.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawLogo({ ctx, texture, w, h }, { bg, ink }) {
  const [x, y, width, height] = LOGO_BOX;
  const k = (h * 0.62) / height;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate((w - width * k) / 2 - x * k, (h - height * k) / 2 - y * k);
  ctx.scale(k, k);
  ctx.fillStyle = ink;
  ctx.fill(new Path2D(LOGO_PATH), 'evenodd');
  ctx.restore();
  texture.needsUpdate = true;
}

/** Where the buildings stand: a street wall beside the barriers, some in the middle, a skyline. */
function cityBlocks(track) {
  const rnd = random(2027);
  const blocks = [];
  const { length, edge } = track;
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

function cityGeometry(track) {
  const pos = [], normal = [], seed = [];
  const box = (w, h, d, x, y, z, yaw, id) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().rotateY(yaw).translate(x, y, z);
    pos.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) seed.push(id);
    g.dispose();
  };
  for (const b of cityBlocks(track)) {
    box(b.w, b.h, b.d, b.x, b.h / 2, b.z, b.yaw, b.seed);
    if (b.seed > 0.55) box(b.w * 0.4, 2.2, b.d * 0.35, b.x, b.h + 1.1, b.z, b.yaw, b.seed); // plant room on the roof
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  return g;
}

function buildingMaterial() {
  const colour = () => ({ value: new THREE.Color() });
  return new THREE.ShaderMaterial({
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
}
