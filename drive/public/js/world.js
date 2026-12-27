// Everything along the track: road, kerbs, barriers, boards, catch fence, gantry and sky.
// It is all generated from the track, so a new track gets the lot for free. city.js puts the
// ground and the buildings round it.
import * as THREE from 'three';
import { rightOf, forwardOf, KERB, kerbProfile, clamp } from './track.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';
import { DRNDT_BOX, DRNDT_PATHS } from './drndt.js';
import { ovalScenery, streetScenery } from './city.js';

const STRETCH = 240; // the lap is drawn in stretches this long, so what's behind you costs nothing

/** `data` is a street circuit's map data; without it the scenery is the oval's. */
export function buildWorld(scene, track, { anisotropy = 4, data } = {}) {
  const painters = []; // each applies the current palette to something
  const group = new THREE.Group();
  scene.add(group);
  const { length, margin } = track;
  const edgeAt = (s) => track.frame(s).w; // centreline to barrier
  const halfAt = (s) => track.frame(s).w - margin; // centreline to white line

  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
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

  // A point across the road at distance `s`: `off` is metres or a function of s.
  const at = (s, off, lift = 0) => {
    const f = track.frame(s);
    const o = typeof off === 'function' ? off(s) : off;
    const [rx, rz] = rightOf(f.psi);
    return [f.x + rx * o, track.height(f, o) + lift, f.z + rz * o];
  };
  const ribbon = () => [];
  const chunk = (into, s) => (into[Math.floor(s / STRETCH)] ??= { pos: [], uv: [] });
  const quad = (into, s, corners, uvs) => {
    const part = chunk(into, s);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      part.pos.push(...corners[i]);
      if (uvs) part.uv.push(...uvs[i]);
    }
  };
  // A band between two edges, each [off, lift] or a function of s giving a point.
  const band = (into, a, b, { from = 0, to = length, step = 2, uv } = {}) => {
    const corner = (e, s) => (typeof e === 'function' ? e(s) : at(s, e[0], e[1]));
    const count = Math.max(1, Math.ceil((to - from) / step));
    for (let k = 0; k < count; k++) {
      const s0 = from + ((to - from) * k) / count, s1 = from + ((to - from) * (k + 1)) / count;
      quad(into, s0, [corner(a, s0), corner(b, s0), corner(b, s1), corner(a, s1)], uv && [uv(s0, 0), uv(s0, 1), uv(s1, 1), uv(s1, 0)]);
    }
  };
  const meshes = (into, material) => {
    for (const part of into) {
      if (!part) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
      if (part.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv, 2));
      g.computeVertexNormals();
      add(g, material);
    }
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
  const road = ribbon(), apron = ribbon(), lines = ribbon();
  const inset = (side, by) => (s) => side * (halfAt(s) - by);
  const tiled = (a, b) => (s, k) => [(k ? b : a)(s) / 8, s / 16];
  band(road, [inset(-1, 0.25), 0], [inset(1, 0.25), 0], { uv: tiled(inset(-1, 0.25), inset(1, 0.25)) });
  for (const side of [-1, 1]) {
    const edge = (s) => side * edgeAt(s);
    band(apron, [inset(side, 0), 0], [edge, 0], { uv: tiled(inset(side, 0), edge) });
    band(lines, [inset(side, 0.25), 0.012], [inset(side, 0), 0.012]);
  }
  meshes(road, lambert('asphalt', { map: tarmac.texture }));
  meshes(apron, lambert('apron', { map: tarmac.texture }));
  meshes(lines, lambert('line'));

  /* ---- kerbs: the same saw-toothed ramp the physics rides over ---- */

  const kerbA = ribbon(), kerbB = ribbon();
  for (const k of track.kerbs) {
    const { pitch, inner, width, crown } = KERB;
    const stations = [k.from];
    for (let s = Math.floor(k.from / pitch) * pitch; s < k.to; s += pitch) {
      for (const tooth of [s, s + pitch * 0.7]) if (tooth > k.from && tooth < k.to) stations.push(tooth);
    }
    stations.push(k.to);
    const row = (s) => {
      const ends = clamp(Math.min(s - k.from, k.to - s) / 2, 0, 1);
      const point = (u, lift) => at(s, k.side * (halfAt(s) - inner + u * width), lift);
      return [point(0, 0.014), point(crown, 0.014 + ends * kerbProfile(crown, s)), point(0.999, 0.014 + ends * kerbProfile(0.999, s)), point(1, 0)];
    };
    for (let i = 1; i < stations.length; i++) {
      const a = row(stations[i - 1]), b = row(stations[i]);
      const into = Math.floor((stations[i - 1] - k.from) / (pitch * 2)) % 2 ? kerbB : kerbA;
      for (let j = 0; j < 3; j++) quad(into, stations[i - 1] % length, [a[j], a[j + 1], b[j + 1], b[j]]);
    }
  }
  meshes(kerbA, lambert('kerbA'));
  meshes(kerbB, lambert('kerbB'));

  /* ---- barriers: concrete blocks, a blue line, sponsor boards and the catch fence ---- */

  const wallA = ribbon(), wallB = ribbon(), stripe = ribbon(), slope = ribbon(), mesh = ribbon(), cable = ribbon();
  for (const side of [-1, 1]) {
    const from = (by) => (s) => side * (edgeAt(s) + by);
    const inner = from(0), outer = from(0.45);
    // one set of stations (every 2 m) for everything on the face, so no layer pokes through another in a bend
    for (let s = 0, i = 0; s < length; s += 4, i++) {
      const block = { from: s, to: Math.min(s + 4, length) };
      band(i % 2 ? wallB : wallA, [inner, 0], [inner, 1.1], block);
      band(wallA, [inner, 1.1], [outer, 1.1], block);
      band(wallB, [outer, 1.1], [outer, data ? -1.8 : 0], block); // on a hill the wall runs on down into the ground
      band(stripe, [from(-0.02), 0.42], [from(-0.02), 0.72], block);
    }

    // the outside of a banked turn slopes down to the street
    if (!data) {
      band(slope, [outer, 0], (s) => {
        const run = Math.max(0, track.height(track.frame(s), outer(s))) * 0.9;
        const [x, , z] = at(s, outer(s) + side * run);
        return [x, 0, z];
      });
    }

    const post = from(0.2), lip = from(-0.35);
    band(mesh, [post, 1.1], [post, 3.2], { uv: (s, k) => [s / 0.5, k ? 4.2 : 0] });
    band(mesh, [post, 3.2], [lip, 3.8], { uv: (s, k) => [s / 0.5, k ? 5.9 : 4.2] });
    band(cable, [post, 3.17], [post, 3.25]);
    band(cable, [lip, 3.76], [lip, 3.86]);
  }
  meshes(wallA, lambert('wallA'));
  meshes(wallB, lambert('wallB'));
  meshes(stripe, lambert('stripe'));
  meshes(slope, lambert('bank'));
  meshes(cable, lambert('post'));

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
  meshes(mesh, fence);

  const spacing = 4;
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 2.7, 0.1).translate(0, 1.35, 0), lambert('post'), Math.floor(length / spacing) * 2);
  {
    const dummy = new THREE.Object3D();
    let i = 0;
    for (const side of [-1, 1]) {
      for (let s = 0; s + spacing <= length; s += spacing) {
        dummy.position.set(...at(s, side * (edgeAt(s) + 0.24), 1.1));
        dummy.rotation.y = track.frame(s).psi;
        dummy.updateMatrix();
        posts.setMatrixAt(i++, dummy.matrix);
      }
    }
    posts.count = i;
  }
  group.add(posts);

  // boards: DORD and DRNDT Studio turn and turn about
  const boards = [canvasTexture(768, 96), canvasTexture(768, 96), canvasTexture(768, 96)];
  const boardRuns = [ribbon(), ribbon(), ribbon()];
  const order = [0, 2, 1, 2];
  for (const side of [-1, 1]) {
    for (let s = side > 0 ? 8 : 22, i = side > 0 ? 0 : 1; s + 6 < length; s += 30, i++) {
      const off = (t) => side * (edgeAt(t) - 0.04), start = s;
      // text runs left to right as seen from the track, on both sides
      band(boardRuns[order[i % 4]], [off, 0.2], [off, 1], { from: s, to: s + 6, uv: (t, k) => [side > 0 ? 1 - (t - start) / 6 : (t - start) / 6, k] });
    }
  }
  boards.forEach((board, i) => meshes(boardRuns[i], new THREE.MeshBasicMaterial({ map: board.texture, side: THREE.DoubleSide })));
  painters.push((p) => {
    drawLogo(boards[0], p.boardA);
    drawLogo(boards[1], p.boardB);
    drawDrndt(boards[2], p.boardC);
  });

  /* ---- braking markers before the tight corners ---- */

  const corners = (track.corners ?? []).filter((c) => c.radius < 45 && c.angle > 0.5);
  if (corners.length) {
    const signs = [50, 100, 150].map((metres) => {
      const sign = canvasTexture(128, 80);
      painters.push((p) => {
        sign.ctx.fillStyle = p.boardA.bg;
        sign.ctx.fillRect(0, 0, 128, 80);
        sign.ctx.fillStyle = p.boardA.ink;
        sign.ctx.font = '900 52px Orbitron, system-ui, sans-serif';
        sign.ctx.textAlign = 'center';
        sign.ctx.textBaseline = 'middle';
        sign.ctx.fillText(String(metres), 64, 43);
        sign.texture.needsUpdate = true;
      });
      return { metres, material: new THREE.MeshBasicMaterial({ map: sign.texture, side: THREE.DoubleSide }) };
    });
    const plane = new THREE.PlaneGeometry(1.5, 0.94);
    for (const corner of corners) {
      for (const { metres, material } of signs) {
        const s = corner.from - metres;
        if (track.corners.some((c) => c !== corner && c.radius < 60 && (s - c.from + length) % length < c.to - c.from + 10)) continue;
        const f = track.frame(s);
        const sign = add(plane, material);
        sign.position.set(...at(s, corner.way * (f.w - 0.8), 1.7));
        sign.rotation.y = f.psi + Math.PI;
      }
    }
  }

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
  const startLine = ribbon();
  band(startLine, [inset(-1, 0), 0.02], [inset(1, 0), 0.02], { from: -1, to: 1, step: 1, uv: (s, k) => [(k ? 1 : -1) * halfAt(0) / 2, s / 2] });
  meshes(startLine, new THREE.MeshBasicMaterial({ map: check.texture, side: THREE.DoubleSide }));

  const gantry = lambert('gantry');
  const line = track.frame(0);
  const span = line.w + 1.2;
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

  /* ---- sky ---- */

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

  const kit = { scene, group, add, painters, canvasTexture, track, random };
  if (data) streetScenery(kit, data);
  else ovalScenery(kit);

  return {
    sky,
    setPalette(palette) {
      for (const paint of painters) paint(palette);
    },
    /** Takes the whole track out of the scene, to make room for another. */
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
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

function board({ ctx, w, h }, [x, y, width, height], bg, tall) {
  const k = (h * tall) / height;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.translate((w - width * k) / 2 - x * k, (h - height * k) / 2 - y * k);
  ctx.scale(k, k);
}

function drawLogo(target, { bg, ink }) {
  const { ctx, texture } = target;
  ctx.save();
  board(target, LOGO_BOX, bg, 0.62);
  ctx.fillStyle = ink;
  ctx.fill(new Path2D(LOGO_PATH), 'evenodd');
  ctx.restore();
  texture.needsUpdate = true;
}

function drawDrndt(target, { bg, ink }) {
  const { ctx, texture } = target;
  ctx.save();
  board(target, DRNDT_BOX, bg, 0.64);
  ctx.fillStyle = ink;
  for (const [path, rule] of DRNDT_PATHS) ctx.fill(new Path2D(path), rule);
  ctx.restore();
  texture.needsUpdate = true;
}
