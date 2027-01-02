// The Tokyo lap at night: the lit buildings and their signs, street lamps and what they throw on
// the road, Tokyo Tower, the temple gates, the Ginza corner with its clock, the palace gate, the
// railway and expressway overhead with a bullet train, cherry trees and the sky round it all.
// data/tokyo.json says where things stand (tools/build-tokyo.py). They are drawn by hand and
// simplified, they are not survey drawings, and every sign on a wall is made up.
import * as THREE from 'three';
import { block, solidColours } from './domain.js';
import { SPONSORS, stamp } from './sponsors.js';

export const TOKYO_LANDMARKS = { tokyo };

const NEON = ['#ff2d78', '#19d3ff', '#ffc62e', '#ff5a36', '#8c5bff', '#18d690', '#2f6bff', '#ffffff'];
const JAPANESE = '"Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, "Noto Sans CJK JP", "Noto Sans JP", sans-serif';

function tokyo(kit, spot) {
  const rnd = kit.random(1964);
  const road = roadside(kit.track);
  const glow = glows(kit);
  const blocks = [...spot.blocks];
  const towerWide = tokyoTower(kit, spot.tower, road, glow);
  blocks.push(footTown(spot.tower, towerWide));
  buildings(kit, blocks, spot.wako);
  signs(kit, blocks, road, glow, rnd);
  const overhead = viaducts(kit, spot);
  lamps(kit, road, glow, overhead);
  crossings(kit, spot.crossings);
  temple(kit, spot, road, glow);
  ginza(kit, spot, glow);
  for (const gate of spot.gates) palaceGate(kit, gate, glow);
  sakura(kit, spot.sakura, rnd);
  sky(kit, glow, rnd);
  glow.build();
}

/* ---- shared ---- */

// Where the road is from anywhere near it, without searching the whole lap each time.
function roadside(track) {
  const CELL = 60, cells = new Map();
  for (let s = 0; s < track.length; s += 4) {
    const p = track.point(s), f = track.frame(s);
    const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ s, x: p.x, y: p.y, z: p.z, w: f.w, psi: f.psi });
  }
  return (x, z) => {
    const c = Math.floor(x / CELL), r = Math.floor(z / CELL);
    let best = null, far = Infinity;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const p of cells.get(`${c + i},${r + j}`) ?? []) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < far) [best, far] = [p, d];
        }
      }
    }
    return best && { ...best, d: far };
  };
}

// Paints a material with a palette colour, or with what `key` picks out of the palette.
function paint({ painters }, material, key) {
  painters.push((p) => material.color.set(typeof key === 'function' ? key(p) : p[key]));
  return material;
}

const flatGeometry = (positions, uvs, colours) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colours) g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return g;
};
// two triangles for the corners a, b, c, d in order round
const quad = (into, a, b, c, d) => into.push(...a, ...b, ...c, ...a, ...c, ...d);
const QUAD_UV = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/* ---- glows: soft additive light, stronger the darker the theme ---- */

function glows(kit) {
  const { add, painters, scene } = kit;
  const sets = new Map(); // strength -> positions, uvs and colours, in 300 m squares
  const push = (strength, a, b, c, d, colour) => {
    const key = `${strength}|${Math.floor(a[0] / 300)},${Math.floor(a[2] / 300)}`;
    if (!sets.has(key)) sets.set(key, { strength, pos: [], uv: [], col: [] });
    const set = sets.get(key), tint = rgb(colour);
    quad(set.pos, a, b, c, d);
    set.uv.push(...QUAD_UV);
    for (let i = 0; i < 6; i++) set.col.push(...tint);
  };
  const material = (strength) => {
    const made = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, vertexColors: true,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, fog: true,
      uniforms: { strength: { value: 0 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vColour; varying float vDepth;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.);
          vUv = uv; vColour = color; vDepth = -view.z;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform float strength, fogNear, fogFar;
        varying vec2 vUv; varying vec3 vColour; varying float vDepth;
        void main() {
          float a = max(1. - length(vUv * 2. - 1.), 0.);
          gl_FragColor = vec4(vColour, a * a * strength * (1. - smoothstep(fogNear, fogFar, vDepth)));
        }`,
    });
    painters.push((p) => (made.uniforms.strength.value = strength * p.night));
    return made;
  };
  const build = () => {
    const materials = new Map();
    for (const { strength, pos, uv, col } of sets.values()) {
      if (!materials.has(strength)) materials.set(strength, material(strength));
      add(flatGeometry(pos, uv, col), materials.get(strength)).renderOrder = 1;
    }
  };
  return { push, build };
}

/* ---- buildings: every window lit its own way ---- */

const OFFICE = 0, HOMES = 1, SHOPS = 2, GLASS = 3, STONE = 4;

function buildings({ add, painters, scene }, blocks, wako) {
  const squares = new Map();
  const square = (x, z) => {
    const key = `${Math.floor(x / 250)},${Math.floor(z / 250)}`;
    if (!squares.has(key)) squares.set(key, { pos: [], normal: [], info: [] });
    return squares.get(key);
  };
  const raise = (ring, y0, y1, seed, kind) => {
    const set = square(ring[0], ring[1]);
    const points = [];
    for (let i = 0; i < ring.length; i += 2) points.push(new THREE.Vector2(ring[i], ring[i + 1]));
    const out = THREE.ShapeUtils.area(points) > 0 ? 1 : -1;
    const push = (vertices, n) => {
      for (const v of vertices) {
        set.pos.push(...v);
        set.normal.push(...n);
        set.info.push(seed, y0, y1, kind);
      }
    };
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      const dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz);
      if (!l) return;
      const low = y0 - 3; // sunk, so a slope never shows under a wall
      push([[a.x, low, a.y], [b.x, low, b.y], [b.x, y1, b.y], [a.x, low, a.y], [b.x, y1, b.y], [a.x, y1, a.y]], [(dz / l) * out, 0, (-dx / l) * out]);
    });
    for (const face of THREE.ShapeUtils.triangulateShape(points, [])) push(face.map((i) => [points[i].x, y1, points[i].y]), [0, 1, 0]);
  };
  blocks.forEach(([base, tall, ring], i) => {
    const r = ((i * 2654435761) % 1000) / 1000, s = ((i * 1597334677) % 997) / 997;
    let kind = tall > 70 ? GLASS : tall < 15 ? (s < 0.6 ? SHOPS : HOMES) : s < 0.5 ? OFFICE : s < 0.72 ? HOMES : s < 0.9 ? SHOPS : GLASS;
    raise(ring, base, base + tall, r, kind);
    // a plant room on the flat roofs, so the skyline is ragged
    if (tall > 18 && tall < 70 && s > 0.35) {
      const xs = ring.filter((_, k) => !(k % 2)), zs = ring.filter((_, k) => k % 2);
      const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cz = zs.reduce((a, b) => a + b, 0) / zs.length;
      raise(ring.map((v, k) => (k % 2 ? cz : cx) + (v - (k % 2 ? cz : cx)) * 0.45), base + tall, base + tall + 2 + 3 * r, r, HOMES);
    }
  });
  raise(wako.ring, wako.y - 1, wako.y + 28, 0.5, STONE);

  const colour = () => ({ value: new THREE.Color() });
  const names = ['wall', 'wallAlt', 'glass', 'warm', 'cool', 'shop', 'roof', 'stone'];
  const keys = ['tkWall', 'tkWallAlt', 'tkGlass', 'tkWarm', 'tkCool', 'tkShop', 'tkRoof', 'tkCream'];
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: true,
    uniforms: { ...Object.fromEntries(names.map((n) => [n, colour()])), fogColor: colour(), fogNear: { value: 1 }, fogFar: { value: 1000 }, night: { value: 1 } },
    vertexShader: `
      attribute vec4 info;
      varying vec3 vWorld, vNormal2;
      varying vec4 vInfo;
      varying float vDepth;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vec4 view = viewMatrix * world;
        vWorld = world.xyz; vNormal2 = normal; vInfo = info; vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 wall, wallAlt, glass, warm, cool, shop, roof, stone, fogColor;
      uniform float fogNear, fogFar, night;
      varying vec3 vWorld, vNormal2;
      varying vec4 vInfo;
      varying float vDepth;
      float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      vec3 neon(float r) {
        return r < .2 ? vec3(1., .18, .47) : r < .4 ? vec3(.1, .83, 1.) : r < .55 ? vec3(1., .78, .18)
          : r < .7 ? vec3(.55, .36, 1.) : r < .85 ? vec3(.09, .84, .56) : vec3(1., .35, .21);
      }
      // 1 inside a window of half-width x and half-height y round the middle of its bay
      float pane(vec2 f, vec2 aw, float x, float y) {
        vec2 e = abs(f - .5);
        return (1. - smoothstep(x - aw.x, x + aw.x, e.x)) * (1. - smoothstep(y - aw.y, y + aw.y, e.y));
      }
      void main() {
        vec3 n = normalize(vNormal2);
        float seed = vInfo.x, v = vWorld.y - vInfo.y, tall = vInfo.z - vInfo.y, kind = vInfo.w;
        float u = dot(vWorld.xz, normalize(vec2(-n.z, n.x) + 1e-5));
        float side = .84 + .16 * max(dot(n, normalize(vec3(-.5, .8, .35))), 0.);
        vec3 face = seed < .5 ? wall : wallAlt;
        vec3 c;
        if (abs(n.y) > .5) {
          c = roof * (.9 + .25 * step(.93, hash(floor(vWorld * .25))));
          side = 1.;
        } else if (kind > 3.5) { // the stone corner: tall arched windows, warm
          vec2 g = vec2(u / 3.4, v / 6.5), aw = fwidth(g), f = fract(g);
          float arch = pane(f, aw, .24, .36) * (1. - smoothstep(.74, .8, f.y + abs(f.x - .5) * .9));
          c = mix(stone, warm, arch * .95);
          c = mix(c, stone * .72, 1. - smoothstep(.03, .03 + aw.y, f.y));
          c = mix(mix(stone, warm, .18), c, clamp(1.5 - max(aw.x, aw.y) * 2., 0., 1.));
          side = 1.;
        } else {
          float office = step(kind, .5), homes = step(.5, kind) * step(kind, 1.5), shops = step(1.5, kind) * step(kind, 2.5), tower = step(2.5, kind);
          vec2 size = office * vec2(2.2, 3.6) + homes * vec2(3.4, 3.1) + shops * vec2(1.7, 3.3) + tower * vec2(1.8, 3.9);
          vec2 g = vec2(u, v) / size, aw = fwidth(g), f = fract(g);
          float detail = clamp(1.5 - max(aw.x, aw.y) * 1.5, 0., 1.);
          float floorNo = floor(g.y), r = hash(vec3(floor(g.x), floorNo, floor(seed * 997.)));
          float busy = hash(vec3(floorNo, floor(seed * 997.), 3.)); // whole floors still at work
          vec3 light = hash(vec3(floor(seed * 997.), 7., 1.)) < .6 ? cool : warm;
          float lit; vec3 window;
          if (office > .5) { // blinds half down, and no two desks lit alike
            lit = busy > .56 ? step(.2, r) : step(.9, r);
            float shine = hash(vec3(floor(g.x), floorNo, 5.));
            vec3 room = light * (.5 + .45 * shine) * (1. - .3 * step(.66 - .3 * fract(shine * 7.), f.y));
            window = mix(face, mix(glass, room, lit), pane(f, aw, .46, .3));
          }
          else if (homes > .5) { lit = step(.66, r); window = mix(face, mix(glass, warm * (.7 + .3 * r), lit), pane(f, aw, .29, .27)); window = mix(window, face * 1.45, step(f.y, .12)); }
          else if (shops > .5) { lit = step(.55, r); window = mix(face, mix(glass, r > .9 ? neon(hash(vec3(floorNo, seed, 2.))) : light, lit), pane(f, aw, .42, .34)); }
          else { lit = busy > .7 ? step(.3, r) : step(.93, r); window = mix(mix(glass, face, .35), mix(glass, light, lit), pane(f, aw, .45, .4)); }
          vec3 far = mix(mix(face, glass, .45), light, office * .16 + homes * .08 + shops * .14 + tower * .12);
          c = mix(far, window, detail);
          // shop windows along the pavement, a coloured fascia over them
          if (v < 3.3) {
            float door = step(.07, fract(u / 2.6)) * step(.35, v);
            float which = hash(vec3(floor(u / 7.8), floor(seed * 997.), 9.));
            vec3 inside = mix(shop, warm, step(.6, which)) * (which < .25 ? .25 : .55 + .35 * fract(which * 9.)) * (.7 + .3 * step(1.6, v));
            c = mix(face * .7, inside, door);
          } else if (v < 4.3 && kind < 2.5 && hash(vec3(floor(seed * 997.), 4., 4.)) < .7) {
            c = mix(neon(hash(vec3(floor(u / 7.8), floor(seed * 997.), 6.))), face, hash(vec3(floor(u / 7.8), floor(seed * 997.), 1.)) < .45 ? .82 : .3);
          } else if (v > tall - 1.1) {
            float crown = hash(vec3(floor(seed * 997.), 8., 2.));
            c = crown > .72 ? mix(face, neon(fract(crown * 17.)), v > tall - .55 ? night : 0.) : face * .8;
          }
          if (tower > .5) { // lines of light up the corners of the tall ones
            float fin = 1. - smoothstep(.012, .012 + aw.x * .2, abs(fract(u / 26.) - .5));
            c = mix(c, neon(fract(seed * 13.)), fin * step(.62, fract(seed * 7.)) * .7 * night);
          }
          side = mix(side, 1., .5);
        }
        c = mix(c * side, fogColor, smoothstep(fogNear, fogFar, vDepth) * (1. - .25 * night * step(.8, dot(c, vec3(.33)))));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  painters.push((p) => {
    names.forEach((n, i) => material.uniforms[n].value.set(p[keys[i]]));
    material.uniforms.night.value = p.night;
  });
  for (const { pos, normal, info } of squares.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
    add(g, material);
  }
}

/* ---- signs ---- */

// One picture holds every sign: sixteen standing ones along the top, twelve lying ones under them.
const TALL = ['寿司', 'ラーメン', 'カラオケ', '居酒屋', '喫茶店', '焼鳥', 'ホテル', '天ぷら', '書店', '時計店', '珈琲', '酒場', 'うどん', '麻雀', 'DORD', 'ドライブ'];
const WIDE = ['銀座ドライブ', '東京の夜', 'らーめん横丁', '新橋酒場', 'ネオン電機', '夜間営業中', 'SHIBA 芝公園', 'TOKYO NIGHT LAP', '大門通り', 'dord', 'drndt', 'vantage'];
const INKS = [['#ff2d78', '#ffffff'], ['#0b1030', '#19d3ff'], ['#ffc62e', '#231600'], ['#ffffff', '#d7263d'], ['#1556f2', '#ffffff'], ['#0d8f62', '#eafff5'], ['#e2402a', '#fff3d6'], ['#2a0f52', '#ff8ce0'], ['#0b1030', '#ffc62e'], ['#ffffff', '#1556f2']];
const SHEET = 1024;

function signSheet({ canvasTexture }) {
  const sheet = canvasTexture(SHEET, SHEET);
  const { ctx } = sheet;
  const tall = [], wide = [];
  const frame = (x, y, w, h, bg, ink) => {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  };
  TALL.forEach((text, i) => {
    const [bg, ink] = INKS[(i * 3 + 1) % INKS.length];
    const x = i * 64, letters = [...text], each = Math.min(88, 470 / letters.length);
    frame(x, 0, 64, 512, bg, ink);
    ctx.font = `900 ${Math.min(48, each * 0.86)}px ${JAPANESE}`;
    letters.forEach((letter, k) => ctx.fillText(letter === 'ー' ? '丨' : letter, x + 32, 256 + (k - (letters.length - 1) / 2) * each));
    tall.push({ x, y: 0, w: 64, h: 512, colour: bg === '#0b1030' || bg === '#ffffff' || bg === '#2a0f52' ? ink : bg });
  });
  WIDE.forEach((text, i) => {
    const x = (i % 2) * 512, y = 512 + Math.floor(i / 2) * 84;
    const sponsor = SPONSORS[text];
    const [bg, ink] = sponsor ? [sponsor.bg, sponsor.ink] : INKS[(i * 7 + 2) % INKS.length];
    frame(x, y, 512, 80, bg, ink);
    if (sponsor) stamp(ctx, sponsor, ink, x + 30, y + 40 * (1 - sponsor.tall), 452, 80 * sponsor.tall);
    else {
      ctx.font = `900 50px ${JAPANESE}`;
      ctx.fillText(text, x + 256, y + 43, 470);
    }
    wide.push({ x, y, w: 512, h: 80, colour: bg === '#0b1030' || bg === '#ffffff' || bg === '#2a0f52' || bg === '#f5f5f5' ? ink : bg });
  });
  sheet.texture.needsUpdate = true;
  return { texture: sheet.texture, tall, wide };
}

// how thick with signs each street is
const BUSY = { 'Chuo-dori': 1, 'Daiichi Keihin': 0.85, 'Daimon-dori': 0.75, 'Hibiya-dori': 0.3, 'Shiba-koen': 0.15, 'Tokyo Tower-dori': 0.25, 'Sakurada-dori': 0.35, 'Harumi-dori': 0.55 };

function signs(kit, blocks, road, glow, rnd) {
  const { add, painters, track } = kit;
  const sheet = signSheet(kit);
  const squares = new Map();
  // a sign facing along `n`, its bottom middle at (x, y, z)
  const face = (cell, x, y, z, nx, nz, w, h) => {
    const key = `${Math.floor(x / 300)},${Math.floor(z / 300)}`;
    if (!squares.has(key)) squares.set(key, { pos: [], uv: [] });
    const set = squares.get(key);
    const rx = nz, rz = -nx; // to the right, as seen from in front
    const at = (a, b) => [x + rx * a, y + b, z + rz * a];
    quad(set.pos, at(-w / 2, 0), at(w / 2, 0), at(w / 2, h), at(-w / 2, h));
    const u0 = cell.x / SHEET, u1 = (cell.x + cell.w) / SHEET, v1 = 1 - cell.y / SHEET, v0 = 1 - (cell.y + cell.h) / SHEET;
    set.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };
  const halo = (strength, x, y, z, nx, nz, w, h, colour) => {
    const rx = nz * w / 2, rz = -nx * w / 2;
    glow.push(strength, [x - rx, y - h / 2, z - rz], [x + rx, y - h / 2, z + rz], [x + rx, y + h / 2, z + rz], [x - rx, y + h / 2, z - rz], colour);
  };
  // the light a sign throws on the road beside it, drawn out along it
  const spill = (s, side, colour) => {
    const edge = (along, inwards) => {
      const f = track.frame(s + along), off = side * (f.w - track.margin + 0.6 - inwards), p = track.point(s + along, off);
      return [p.x, p.y + 0.03, p.z];
    };
    glow.push(0.34, edge(-12, -0.6), edge(12, -0.6), edge(12, 8), edge(-12, 8), colour);
  };
  let spills = 0;

  blocks.forEach(([base, tall, ring]) => {
    let area = 0;
    for (let i = 0; i < ring.length; i += 2) area += ring[i] * ring[(i + 3) % ring.length] - ring[(i + 2) % ring.length] * ring[i + 1];
    const out = area > 0 ? 1 : -1;
    for (let i = 0; i < ring.length; i += 2) {
      const ax = ring[i], az = ring[i + 1], bx = ring[(i + 2) % ring.length], bz = ring[(i + 3) % ring.length];
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 3.5) continue;
      const nx = ((bz - az) / l) * out, nz = (-(bx - ax) / l) * out;
      const near = road((ax + bx) / 2, (az + bz) / 2);
      if (!near || near.d - near.w > 16) continue;
      const towards = ((near.x - (ax + bx) / 2) * nx + (near.z - (az + bz) / 2) * nz) / (near.d || 1);
      const busy = BUSY[track.place(near.s)] ?? 0.4;
      const foot = Math.max(base, near.y), roof = base + tall;
      const point = (t, out2) => [ax + (bx - ax) * t + nx * out2, az + (bz - az) * t + nz * out2];
      const tx = (bx - ax) / l, tz = (bz - az) / l;
      if (towards > 0.6) {
        // lying signs over the shop fronts and higher up the wall
        for (let d = 3; d < l - 2; d += 9) {
          if (rnd() > busy * 0.75) continue;
          const cell = sheet.wide[Math.floor(rnd() * sheet.wide.length)];
          const w = Math.min(7, l - 1, 2 * Math.min(d, l - d)), h = w * (80 / 512);
          const y = foot + (rnd() < 0.6 ? 4.4 : 8 + rnd() * 9);
          if (w < 3 || y + h > roof - 0.3) continue;
          const [x, z] = point(d / l, 0.18);
          face(cell, x, y, z, nx, nz, w, h);
          halo(0.34, x + nx * 0.1, y + h / 2, z + nz * 0.1, nx, nz, w * 1.7, h * 3.6, cell.colour);
          // which side of the road it hangs on: the right is (-cos, sin) of the heading
          if (spills++ % 2 === 0 && y < foot + 6) spill(near.s, Math.sign((z - near.z) * Math.sin(near.psi) - (x - near.x) * Math.cos(near.psi)) || 1, cell.colour);
        }
        // a billboard on the roof of a low block
        if (tall < 34 && tall > 9 && l > 9 && rnd() < busy * 0.22) {
          const cell = sheet.wide[rnd() < 0.3 ? 9 + Math.floor(rnd() * 3) : Math.floor(rnd() * 9)];
          const w = Math.min(14, l - 1), [x, z] = point(0.5, -0.2);
          face(cell, x, roof + 0.6, z, nx, nz, w, w * (80 / 512) * 1.6);
          halo(0.3, x + nx * 0.1, roof + 0.6 + w * 0.12, z + nz * 0.1, nx, nz, w * 1.5, w * 0.55, cell.colour);
        }
      }
      // standing signs stick out from the wall, to be read as you come up to them
      if (towards > 0.75) {
        for (let d = 1.5 + rnd() * 4; d < l - 1; d += 5 + rnd() * 6) {
          if (rnd() > busy * 0.8) continue;
          const cell = sheet.tall[Math.floor(rnd() * sheet.tall.length)];
          const h = Math.min(3.6 + rnd() * 4.5, roof - foot - 4.8), w = h / 8 + 0.35;
          if (h < 2.6) continue;
          const y = foot + 4.5 + rnd() * Math.max(0, Math.min(5, roof - foot - 4.8 - h));
          const [x, z] = point(d / l, w / 2 + 0.25);
          face(cell, x + tx * 0.08, y, z + tz * 0.08, tx, tz, w, h);
          face(cell, x - tx * 0.08, y, z - tz * 0.08, -tx, -tz, w, h);
          halo(0.42, x, y + h / 2, z, tx, tz, w * 3.4, h * 1.35, cell.colour);
        }
      }
    }
  });
  const material = new THREE.MeshBasicMaterial({ map: sheet.texture });
  painters.push((p) => material.color.setScalar(0.9 + 0.1 * p.night));
  for (const { pos, uv } of squares.values()) add(flatGeometry(pos, uv), material);
}

/* ---- street lamps, and their pools on the road ---- */

const inside = (ring, x, z) => {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > z) !== (ring[j + 1] > z) && x < ring[i] + ((z - ring[i + 1]) / (ring[j + 1] - ring[i + 1])) * (ring[j] - ring[i])) odd = !odd;
  }
  return odd;
};

function lamps(kit, road, glow, overhead) {
  const { add, painters, track, group } = kit;
  const posts = [], arms = [], heads = [];
  const EVERY = 34;
  for (let s = 8, i = 0; s < track.length - 8; s += EVERY / 2, i++) {
    const side = i % 2 ? 1 : -1, f = track.frame(s);
    const wall = f.w + track.run(s, side);
    const foot = track.point(s, side * (wall + 0.9)), head = track.point(s, side * (wall - 1.4));
    if (track.run(s, side) > 3 || overhead(foot.x, foot.z) || overhead(head.x, head.z)) continue;
    // inside a very tight bend the foot is past the corner and out over the road again
    if (Math.abs(track.locate(foot.x, foot.z, track.indexAt(s)).off) < wall + 0.4) continue;
    const y = track.height(f, 0);
    posts.push([foot.x, y - 1, foot.z, f.psi]);
    arms.push([(foot.x + head.x) / 2, y + 9.4, (foot.z + head.z) / 2, f.psi]);
    heads.push([head.x, y + 9.25, head.z, f.psi]);
    // the pool it throws, on the road
    const corner = (along, off) => {
      const p = track.point(s + along, side * (track.frame(s + along).w - off));
      return [p.x, p.y + 0.028, p.z];
    };
    glow.push(0.34, corner(-10, -1), corner(10, -1), corner(10, 12), corner(-10, 12), '#ffd08a');
    // and the halo round the lamp, seen from along the road
    const [fx, fz] = [Math.sin(f.psi) * 2.2, Math.cos(f.psi) * 2.2], [rx, rz] = [-Math.cos(f.psi) * 2.2, Math.sin(f.psi) * 2.2];
    glow.push(0.6, [head.x - rx, y + 7.2, head.z - rz], [head.x + rx, y + 7.2, head.z + rz], [head.x + rx, y + 11.4, head.z + rz], [head.x - rx, y + 11.4, head.z - rz], '#ffd9a0');
    glow.push(0.25, [head.x - fx - rx, y + 9.2, head.z - fz - rz], [head.x - fx + rx, y + 9.2, head.z - fz + rz], [head.x + fx + rx, y + 9.2, head.z + fz + rz], [head.x + fx - rx, y + 9.2, head.z + fz - rz], '#ffd9a0');
  }
  const stand = (geometry, material, places) => {
    const set = new THREE.InstancedMesh(geometry, material, places.length);
    const dummy = new THREE.Object3D();
    places.forEach(([x, y, z, yaw], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      set.setMatrixAt(i, dummy.matrix);
    });
    set.computeBoundingSphere();
    group.add(set);
  };
  const steel = paint(kit, new THREE.MeshLambertMaterial(), 'post');
  stand(new THREE.BoxGeometry(0.22, 10.5, 0.22).translate(0, 5.25, 0), steel, posts);
  stand(new THREE.BoxGeometry(2.4, 0.12, 0.12), steel, arms);
  stand(new THREE.BoxGeometry(0.75, 0.16, 0.4), paint(kit, new THREE.MeshBasicMaterial(), 'lamp'), heads);
}

/* ---- zebra crossings at the junctions ---- */

function crossings(kit, list) {
  const { add, track } = kit;
  const pos = [];
  for (const i of list) {
    for (const along of [-24, 24]) {
      const s = i * track.ds + along, f = track.frame(s);
      if (Math.abs(f.kappa) > 1 / 120) continue;
      const half = f.w - track.margin - 0.4;
      for (let off = -half; off < half - 0.5; off += 1.25) {
        const corner = (a, b) => {
          const p = track.point(s + a, off + b);
          return [p.x, p.y + 0.014, p.z];
        };
        quad(pos, corner(-2.2, 0), corner(2.2, 0), corner(2.2, 0.55), corner(-2.2, 0.55));
      }
    }
  }
  const material = paint(kit, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 'wallA');
  add(flatGeometry(pos), material);
}

/* ---- Tokyo Tower ---- */

// A leg's distance from the middle at each height, as a share of the base.
const TAPER = [[0, 1], [22, 0.76], [48, 0.57], [82, 0.41], [118, 0.3], [150, 0.24], [188, 0.16], [222, 0.11], [250, 0.09]];

function footTown({ x, y, z, yaw }, wide) {
  const h = wide * 0.62, c = Math.cos(yaw), s = Math.sin(yaw);
  const ring = [[-h, -h], [h, -h], [h, h], [-h, h]].flatMap(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
  return [y, 13, ring];
}

/** Draws the tower, and returns how far its legs stand from the middle. */
function tokyoTower(kit, { x, y, z, yaw }, road, glow) {
  const { add, group, painters } = kit;
  const near = road(x, z);
  // the legs keep clear of the road, whichever way they are turned
  const base = Math.min(40, Math.max(22, near ? (near.d - near.w - 5) / 1.3 : 40));
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (a, h, b) => new THREE.Vector3(x + a * c + b * s, y + h, z - a * s + b * c);
  const parts = { tkTower: [], tkTowerAlt: [], tkTowerBand: [] };
  const put = (key, geometry) => {
    const g = geometry.toNonIndexed();
    parts[key].push(...g.attributes.position.array);
    g.dispose();
    geometry.dispose();
  };
  const beam = (key, a, b, thick) => {
    const d = b.clone().sub(a), mid = a.clone().add(b).multiplyScalar(0.5);
    put(key, new THREE.BoxGeometry(thick, thick, d.length()).lookAt(d).translate(mid.x, mid.y, mid.z));
  };
  const lattice = [];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i + 1 < TAPER.length; i++) {
    const [h0, k0] = TAPER[i], [h1, k1] = TAPER[i + 1];
    const a0 = base * k0, a1 = base * k1, key = i % 2 ? 'tkTowerAlt' : 'tkTower';
    corners.forEach(([sx, sz], j) => {
      const [nx, nz] = corners[(j + 1) % 4];
      beam(key, at(sx * a0, h0, sz * a0), at(sx * a1, h1, sz * a1), Math.max(0.9, 4.2 * k0));
      beam(key, at(sx * a1, h1, sz * a1), at(nx * a1, h1, nz * a1), Math.max(0.5, 2 * k1));
      // the lattice: crosses, two to a face, and the line between them
      const low = [at(sx * a0, h0, sz * a0), at(nx * a0, h0, nz * a0)], high = [at(sx * a1, h1, sz * a1), at(nx * a1, h1, nz * a1)];
      const mid = [low[0].clone().lerp(high[0], 0.5), low[1].clone().lerp(high[1], 0.5)];
      for (const [from, to] of [[low, mid], [mid, high]]) {
        for (const [p, q] of [[from[0], to[1]], [from[1], to[0]], [to[0], to[1]]]) lattice.push(...p.toArray(), ...q.toArray());
        const half = from[0].clone().lerp(from[1], 0.5), top = to[0].clone().lerp(to[1], 0.5);
        lattice.push(...half.toArray(), ...top.toArray());
      }
    });
  }
  // the arch under the first braces, between each pair of legs
  corners.forEach(([sx, sz], j) => {
    const [nx, nz] = corners[(j + 1) % 4];
    let last = at(sx * base * 0.86, 12, sz * base * 0.86);
    for (let k = 1; k <= 10; k++) {
      const t = k / 10, span = base * (0.86 - 0.1 * Math.sin(Math.PI * t));
      const next = at((sx + (nx - sx) * t) * span, 12 + 24 * Math.sin(Math.PI * t), (sz + (nz - sz) * t) * span);
      beam('tkTower', last, next, 1.4);
      last = next;
    }
  });
  const box = (key, w, h, a, turn = 0) => put(key, new THREE.BoxGeometry(w, h, w).rotateY(yaw + turn).translate(x, y + a, z));
  const deck = base * 0.24 * 2;
  box('tkTowerBand', deck + 7, 9, 150);
  box('tkTower', deck + 9, 1.4, 144.8);
  box('tkTower', deck + 9, 1.4, 155.2);
  box('tkTowerBand', 11, 8, 249);
  box('tkTower', 13, 1.2, 254);
  // the mast, banded
  [[258, 3.6], [276, 2.8], [294, 2], [312, 1.4]].forEach(([h, w], i) => box(i % 2 ? 'tkTowerAlt' : 'tkTower', w, 18, h + 6));
  beam('tkTowerBand', at(0, 327, 0), at(0, 345, 0), 0.5);
  for (const [key, pos] of Object.entries(parts)) add(flatGeometry(pos), paint(kit, new THREE.MeshBasicMaterial({ fog: false }), key));
  const lines = new THREE.LineSegments(flatGeometry(lattice), paint(kit, new THREE.LineBasicMaterial({ fog: false, transparent: true, opacity: 0.75 }), 'tkTower'));
  group.add(lines);
  // the windows of the two decks
  const windows = [];
  for (const [w, h] of [[deck + 7.2, 150], [11.2, 249]]) {
    corners.forEach(([sx, sz], j) => {
      const [nx, nz] = corners[(j + 1) % 4];
      quad(windows, at(sx * w / 2, h - 1.5, sz * w / 2).toArray(), at(nx * w / 2, h - 1.5, nz * w / 2).toArray(),
        at(nx * w / 2, h + 1.5, nz * w / 2).toArray(), at(sx * w / 2, h + 1.5, sz * w / 2).toArray());
    });
  }
  add(flatGeometry(windows), paint(kit, new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide }), 'tkCool'));

  // its own glow in the night air
  const halo = canvasGlow(kit);
  for (const [h, wide, strength] of [[70, 230, 0.3], [150, 110, 0.45], [250, 80, 0.35]]) {
    const material = new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    painters.push((p) => {
      material.color.set(p.tkTower);
      material.opacity = strength * p.night;
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y + h, z);
    sprite.scale.set(wide, wide * 1.2, 1);
    group.add(sprite);
  }
  // uplights at the feet
  for (const [sx, sz] of corners) {
    const p = at(sx * base, 0.5, sz * base);
    for (const turn of [0, Math.PI / 2]) {
      const rx = Math.cos(yaw + turn) * 9, rz = -Math.sin(yaw + turn) * 9;
      glow.push(0.55, [p.x - rx, p.y - 2, p.z - rz], [p.x + rx, p.y - 2, p.z + rz], [p.x + rx, p.y + 18, p.z + rz], [p.x - rx, p.y + 18, p.z - rz], '#ff8c3a');
    }
  }
  return base;
}

// A soft round spot, for sprites.
function canvasGlow({ canvasTexture }) {
  const spot = canvasTexture(128, 128);
  const gradient = spot.ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  spot.ctx.fillStyle = gradient;
  spot.ctx.fillRect(0, 0, 128, 128);
  return spot.texture;
}

/* ---- the temple: the gate over the road, the red gate and the great hall ---- */

// A tiled roof w by d with its ridge along x, the eaves flicking up at the corners.
function roof(w, d, rise, ridge = w * 0.55, lift = rise * 0.22) {
  const pos = [];
  const N = 8, M = 4;
  // one side of it: along the eaves from a to b, up to the ridge from ra to rb
  const slope = (a, b, ra, rb) => {
    const at = (i, j) => {
      const t = i / N, up = j / M;
      const eave = a.map((v, k) => v + (b[k] - v) * t), top = ra.map((v, k) => v + (rb[k] - v) * t);
      const p = eave.map((v, k) => v + (top[k] - v) * up);
      p[1] = rise * up ** 1.55 + lift * (1 - up) ** 2 * (2 * t - 1) ** 4;
      return p;
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) quad(pos, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  };
  const x = w / 2, z = d / 2, r = ridge / 2;
  slope([-x, 0, z], [x, 0, z], [-r, 0, 0], [r, 0, 0]);
  slope([x, 0, -z], [-x, 0, -z], [r, 0, 0], [-r, 0, 0]);
  slope([x, 0, z], [x, 0, -z], [r, 0, 0], [r, 0, 0]);
  slope([-x, 0, -z], [-x, 0, z], [-r, 0, 0], [-r, 0, 0]);
  const g = flatGeometry(pos);
  g.computeVertexNormals();
  return g;
}

// A frame at (x, y, z) facing `yaw` (local z forward), filling one mesh a colour.
function builder(kit, { x, y, z, yaw }) {
  const made = solidColours(kit);
  const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const put = (key, geometry) => made.into(key, geometry.applyMatrix4(turn));
  return {
    put,
    box: (key, w, h, d, px, py, pz) => put(key, new THREE.BoxGeometry(w, h, d).translate(px, py + h / 2, pz)),
    point: (px, py, pz) => new THREE.Vector3(px, py, pz).applyMatrix4(turn),
    build: made.build,
  };
}

// Red paper lanterns, which light themselves.
function lanterns(kit, glow, places, size) {
  const { group, painters } = kit;
  const material = new THREE.MeshBasicMaterial();
  painters.push((p) => material.color.set(p.tkRed).lerp(new THREE.Color('#ffb070'), 0.45 * p.night));
  const set = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 10, 8), material, places.length);
  const dummy = new THREE.Object3D();
  places.forEach((v, i) => {
    dummy.position.copy(v);
    dummy.scale.set(0.82, 1.15, 0.82);
    dummy.updateMatrix();
    set.setMatrixAt(i, dummy.matrix);
    for (const [rx, rz] of [[size * 3, 0], [0, size * 3]]) {
      glow.push(0.45, [v.x - rx, v.y - size * 3, v.z - rz], [v.x + rx, v.y - size * 3, v.z + rz], [v.x + rx, v.y + size * 3, v.z + rz], [v.x - rx, v.y + size * 3, v.z - rz], '#ff7040');
    }
  });
  set.computeBoundingSphere();
  group.add(set);
}

// Warm light from below on a wall, in the dark.
function uplight(glow, frame, w, h, z) {
  glow.push(0.5, frame.point(-w / 2, -h, z).toArray(), frame.point(w / 2, -h, z).toArray(), frame.point(w / 2, h, z).toArray(), frame.point(-w / 2, h, z).toArray(), '#ffb56b');
}

function temple(kit, { daimon, sanmon, daiden }, road, glow) {
  // the Daimon: a gate right over the road, on posts outside the barriers
  {
    const gate = builder(kit, daimon);
    const half = daimon.half + 1.9;
    for (const side of [-1, 1]) {
      gate.box('tkRed', 1.3, 9.5, 2.6, side * half, -1, 0);
      gate.box('tkStone', 1.9, 1.2, 3.2, side * half, -1, 0);
      gate.box('tkRedDeep', 0.7, 0.8, 2.2, side * (half - 0.9), 6.4, 0);
    }
    gate.box('tkRed', half * 2 + 3, 1.2, 1.6, 0, 7.3, 0);
    gate.box('tkRedDeep', half * 2 + 1.4, 0.6, 3, 0, 8.5, 0);
    gate.put('tkTile', roof(half * 2 + 7, 8, 3.4, half * 2 + 1).translate(0, 9.1, 0));
    gate.box('tkStone', half * 2 + 1.4, 0.45, 0.8, 0, 12.4, 0);
    gate.build();
    lanterns(kit, glow, [-1, 1].map((side) => gate.point(side * (daimon.half - 0.6), 6.2, 0)), 0.75);
  }
  // Sangedatsumon: two storeys of red posts under two great roofs
  {
    const gate = builder(kit, sanmon);
    gate.box('tkStone', 26, 2, 14, 0, -1, 0);
    for (let i = 0; i < 6; i++) {
      for (const z of [-4.4, 0, 4.4]) gate.put('tkRed', new THREE.CylinderGeometry(0.55, 0.62, 7.6, 10).translate(-11 + i * 4.4, 4.8, z));
    }
    for (const x of [-8.8, 8.8]) gate.box('tkRedDeep', 4.4, 6.4, 8.4, x, 1, 0);
    gate.box('tkRed', 24, 1.1, 10.4, 0, 8.4, 0);
    gate.put('tkTile', roof(30, 17, 3.2, 22).translate(0, 9.4, 0));
    gate.box('tkRedDeep', 20, 4.6, 7.4, 0, 11.6, 0);
    for (let i = 0; i < 11; i++) gate.box('tkRed', 0.35, 4.6, 7.7, -10 + i * 2, 11.6, 0);
    gate.box('tkRed', 22.5, 0.35, 10, 0, 13.6, 0);
    gate.box('tkRed', 22, 0.8, 9, 0, 16, 0);
    gate.put('tkTile', roof(29, 16, 6, 18).translate(0, 16.7, 0));
    gate.box('tkStone', 18.6, 0.7, 0.9, 0, 22.5, 0);
    gate.build();
    uplight(glow, gate, 30, 13, 7.6);
    lanterns(kit, glow, [-6.6, -2.2, 2.2, 6.6].map((x) => gate.point(x, 6.4, 6.2)), 0.6);
  }
  // the great hall behind, and the lanterns strung across its forecourt
  {
    const hall = builder(kit, daiden);
    hall.box('tkStone', 50, 4.5, 34, 0, -1.5, 0);
    hall.box('tkStone', 18, 2, 8, 0, -1, 20);
    hall.box('tkWood', 38, 10, 24, 0, 3, -1);
    for (let i = 0; i < 8; i++) hall.put('tkRed', new THREE.CylinderGeometry(0.6, 0.66, 10, 10).translate(-19 + i * (38 / 7), 8, 12.4));
    hall.box('tkRed', 42, 1.3, 28, 0, 13, 0);
    hall.put('tkTile', roof(54, 40, 14, 34, 3).translate(0, 14.2, 0));
    hall.box('tkStone', 35, 1.1, 1.3, 0, 27.9, 0);
    hall.build();
    uplight(glow, hall, 56, 20, 15);
    const strung = [];
    for (let z = 26; z <= 38; z += 6) for (let x = -12; x <= 12; x += 3) strung.push(hall.point(x, 4.6 - 0.5 * Math.cos(x / 8), z));
    lanterns(kit, glow, strung, 0.42);
  }
}

/* ---- the Ginza corner: the clock on the stone store, and the round glass tower across from it ---- */

function ginza(kit, { wako, sanai }, glow) {
  const { add, group, painters, canvasTexture } = kit;
  const [x, z] = wako.clock, y = wako.y + 28;
  {
    const tower = builder(kit, { x, y, z, yaw: wako.face });
    tower.box('tkCream', 10, 7, 10, 0, -0.5, 0);
    tower.box('tkStone', 11, 0.6, 11, 0, 6.3, 0);
    tower.box('tkCream', 7, 5, 7, 0, 6.9, 0);
    tower.put('tkTile', new THREE.ConeGeometry(4.6, 4, 4).rotateY(Math.PI / 4).translate(0, 13.9, 0));
    tower.put('tkStone', new THREE.CylinderGeometry(0.1, 0.18, 5, 6).translate(0, 18, 0));
    tower.build();
    const dial = canvasTexture(128, 128);
    const { ctx } = dial;
    ctx.fillStyle = '#fff6da';
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b2040';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46);
      ctx.lineTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55);
    }
    ctx.stroke();
    // ten past ten
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(64 - 28, 64 - 17);
    ctx.lineTo(64, 64);
    ctx.lineTo(64 + 37, 64 - 22);
    ctx.stroke();
    dial.texture.needsUpdate = true;
    const material = new THREE.MeshBasicMaterial({ map: dial.texture, transparent: true, alphaTest: 0.5 });
    for (let i = 0; i < 4; i++) {
      const a = wako.face + (i * Math.PI) / 2;
      const plate = add(new THREE.PlaneGeometry(5.4, 5.4), material);
      plate.position.set(x + Math.sin(a) * 5.06, y + 3, z + Math.cos(a) * 5.06);
      plate.rotation.y = a;
      const [nx, nz] = [Math.sin(a), Math.cos(a)], [rx, rz] = [nz * 6, -nx * 6];
      glow.push(0.45, [plate.position.x - rx + nx, y - 3, plate.position.z - rz + nz], [plate.position.x + rx + nx, y - 3, plate.position.z + rz + nz],
        [plate.position.x + rx + nx, y + 9, plate.position.z + rz + nz], [plate.position.x - rx + nx, y + 9, plate.position.z - rz + nz], '#ffdf9a');
    }
  }
  // the glass cylinder: a band of light at every floor
  const R = 9, FLOORS = 10, TALL = 3.6;
  const glass = paint(kit, new THREE.MeshBasicMaterial(), 'tkGlass');
  const body = add(new THREE.CylinderGeometry(R, R, FLOORS * TALL + 3, 32, 1), glass);
  body.position.set(sanai.x, sanai.y - 1.5 + (FLOORS * TALL + 3) / 2, sanai.z);
  for (let i = 0; i < FLOORS; i++) {
    const colour = NEON[[1, 1, 7, 1, 6, 6, 4, 0, 0, 2][i]];
    const band = add(new THREE.CylinderGeometry(R + 0.12, R + 0.12, 1.5, 32, 1, true), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }));
    band.position.set(sanai.x, sanai.y + i * TALL + 2.4, sanai.z);
  }
  const crown = signSheet(kit);
  const ring = new THREE.CylinderGeometry(R + 0.3, R + 0.3, 3.4, 32, 1, true);
  const uv = ring.attributes.uv, cell = crown.wide[9];
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (cell.x + ((uv.getX(i) * 3) % 1.0001) * cell.w) / SHEET, 1 - (cell.y + (1 - uv.getY(i)) * cell.h) / SHEET);
  }
  const sign = add(ring, new THREE.MeshBasicMaterial({ map: crown.texture }));
  sign.position.set(sanai.x, sanai.y + FLOORS * TALL + 3.2, sanai.z);
  for (const [rx, rz] of [[24, 0], [0, 24]]) {
    glow.push(0.3, [sanai.x - rx, sanai.y - 4, sanai.z - rz], [sanai.x + rx, sanai.y - 4, sanai.z + rz], [sanai.x + rx, sanai.y + 48, sanai.z + rz], [sanai.x - rx, sanai.y + 48, sanai.z - rz], '#4ab8ff');
  }
}

/* ---- the palace gate across the moat ---- */

function palaceGate(kit, { x, y, z, ring }, glow) {
  let along = [1, 0], longest = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const dx = ring[(i + 2) % ring.length] - ring[i], dz = ring[(i + 3) % ring.length] - ring[i + 1], l = Math.hypot(dx, dz);
    if (l > longest) [along, longest] = [[dx / l, dz / l], l];
  }
  const span = (ax, az) => {
    const all = Array.from({ length: ring.length / 2 }, (_, i) => (ring[2 * i] - x) * ax + (ring[2 * i + 1] - z) * az);
    return Math.max(...all) - Math.min(...all);
  };
  const w = span(...along), d = span(-along[1], along[0]);
  const gate = builder(kit, { x, y, z, yaw: Math.atan2(-along[1], along[0]) });
  gate.box('tkStone', w, 4, d, 0, -1, 0);
  gate.box('tkCream', w * 0.94, 5, d * 0.9, 0, 3, 0);
  gate.box('tkWood', w * 0.3, 5, d * 0.92, 0, -0.5, 0);
  gate.put('tkTile', roof(w + 4, d + 4, 4.5, w * 0.7).translate(0, 8, 0));
  gate.build();
  for (const side of [-1, 1]) uplight(glow, gate, w * 0.9, 6, side * (d * 0.45 + 0.2)); // floodlit, as the palace walls are
}

/* ---- the railway and the expressway overhead ---- */

/** Draws the decks, their pillars and the train. Returns whether (x, z) is under a deck. */
function viaducts(kit, { decks, pillars, train }) {
  const { add, group, painters } = kit;
  const made = solidColours(kit);
  const edges = [];
  for (const { r, y } of decks) {
    made.into('tkConcrete', block(r, y - 1.3, y));
    for (let i = 0; i < r.length; i += 2) {
      const [ax, az, bx, bz] = [r[i], r[i + 1], r[(i + 2) % r.length], r[(i + 3) % r.length]];
      edges.push(ax, y + 0.9, az, bx, y + 0.9, bz, ax, y - 1.25, az, bx, y - 1.25, bz);
      if (Math.hypot(bx - ax, bz - az) > 2) edges.push(ax, y, az, ax, y + 0.9, az);
    }
  }
  made.build();
  group.add(new THREE.LineSegments(flatGeometry(edges), paint(kit, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 }), 'lamp')));
  const column = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1, 1.5).translate(0, 0.5, 0), paint(kit, new THREE.MeshLambertMaterial(), 'tkConcrete'), pillars.length);
  const dummy = new THREE.Object3D();
  pillars.forEach(([x, y, z, top], i) => {
    dummy.position.set(x, y - 1, z);
    dummy.scale.set(1, top - y + 1, 1);
    dummy.updateMatrix();
    column.setMatrixAt(i, dummy.matrix);
  });
  column.computeBoundingSphere();
  group.add(column);
  const rails = decks.filter((d) => d.k === 'rail');
  if (train.length >= 4 && rails.length) bulletTrain(kit, train, rails);

  const boxes = decks.map(({ r }) => {
    const xs = r.filter((_, i) => !(i % 2)), zs = r.filter((_, i) => i % 2);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), r];
  });
  return (x, z) => boxes.some(([x0, x1, z0, z1, r]) => x > x0 && x < x1 && z > z0 && z < z1 && inside(r, x, z));
}

// A white train with a blue stripe, running up and down the line. It stands still for anyone who
// asks for less motion.
function bulletTrain(kit, path, rails) {
  const { add, group, painters } = kit;
  const points = Array.from({ length: path.length / 2 }, (_, i) => [path[2 * i], path[2 * i + 1]]);
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = along.at(-1);
  // the deck under each point of the line
  const heights = points.map(([x, z]) => {
    let best = rails[0].y, far = Infinity;
    for (const { r, y } of rails) {
      for (let i = 0; i < r.length; i += 2) {
        const d = Math.hypot(r[i] - x, r[i + 1] - z);
        if (d < far) [best, far] = [y, d];
      }
    }
    return best;
  });
  const at = (s) => {
    let i = 1;
    while (i < points.length - 1 && along[i] < s) i++;
    const t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    return [ax + (bx - ax) * t, heights[i - 1] + (heights[i] - heights[i - 1]) * t, az + (bz - az) * t, Math.atan2(bx - ax, bz - az)];
  };
  const CARS = 8, EACH = 25;
  const white = new THREE.MeshLambertMaterial({ color: 0xeef2ff, emissive: 0x30364f });
  const blue = new THREE.MeshBasicMaterial({ color: 0x1556f2 });
  const lit = paint(kit, new THREE.MeshBasicMaterial(), 'tkWarm');
  const shape = {
    body: new THREE.BoxGeometry(3.2, 2.7, EACH - 0.7).translate(0, 1.95, 0),
    stripe: new THREE.BoxGeometry(3.26, 0.3, EACH - 0.7).translate(0, 1.45, 0),
    windows: new THREE.BoxGeometry(3.28, 0.55, EACH - 4).translate(0, 2.45, 0),
    nose: new THREE.ConeGeometry(1.6, 7, 12).rotateX(Math.PI / 2).scale(1, 0.85, 1).translate(0, 1.95, EACH / 2 + 3.1),
  };
  const cars = Array.from({ length: CARS }, (_, i) => {
    const car = new THREE.Group();
    car.add(new THREE.Mesh(shape.body, white), new THREE.Mesh(shape.stripe, blue), new THREE.Mesh(shape.windows, lit));
    if (i === 0 || i === CARS - 1) {
      const nose = new THREE.Mesh(shape.nose, white);
      if (i) nose.rotation.y = Math.PI;
      car.add(nose);
    }
    group.add(car);
    return car;
  });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const place = (head) => {
    cars.forEach((car, i) => {
      const s = head - i * EACH;
      car.visible = s > 0 && s < length;
      if (!car.visible) return;
      const [x, y, z, yaw] = at(s);
      car.position.set(x, y + 0.2, z);
      car.rotation.y = yaw;
      car.updateMatrixWorld();
    });
  };
  place(length * 0.6);
  if (calm) return;
  // something that is always drawn, to move the train by
  const clock = add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, -50, 0, 0, -50, 0, 0, -50, 0], 3)), new THREE.MeshBasicMaterial());
  clock.frustumCulled = false;
  clock.onBeforeRender = () => place(((performance.now() / 1000) * 46) % (length + CARS * EACH + 400));
}

/* ---- cherry trees ---- */

function sakura({ group, painters, random }, list, rnd) {
  const crown = new THREE.IcosahedronGeometry(1, 1), corner = crown.attributes.position;
  for (let i = 0; i < corner.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(corner, i);
    const noise = Math.abs(Math.sin(p.x * 12.9898 + p.y * 78.233 + p.z * 37.719) * 43758.5453) % 1;
    corner.setXYZ(i, ...p.multiplyScalar(0.72 + 0.55 * noise).toArray());
  }
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 1, 6).translate(0, 0.5, 0);
  const blossom = new THREE.MeshLambertMaterial({ flatShading: true });
  const bark = new THREE.MeshLambertMaterial();
  painters.push((p) => {
    blossom.color.set(p.tkSakura);
    blossom.emissive.set(p.tkSakura).multiplyScalar(0.18 * p.night); // lit from below
    bark.color.set(p.tkWood);
  });
  const squares = new Map();
  for (const tree of list) {
    const key = `${Math.floor(tree[0] / 250)},${Math.floor(tree[2] / 250)}`;
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key).push(tree);
  }
  const dummy = new THREE.Object3D(), tint = new THREE.Color(), CLUMPS = 7;
  for (const set of squares.values()) {
    const tops = new THREE.InstancedMesh(crown, blossom, set.length * CLUMPS), stems = new THREE.InstancedMesh(trunk, bark, set.length);
    set.forEach(([x, y, z, height, radius], i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(x, y - 0.3, z);
      dummy.scale.set(1, height * 0.55, 1);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < CLUMPS; k++) { // a wide head of small clumps, pale and deeper pink
        const a = (k / (CLUMPS - 1)) * 6.28 + rnd(), out = k ? radius * (0.45 + rnd() * 0.35) : 0, size = radius * (k ? 0.36 + rnd() * 0.2 : 0.62);
        dummy.position.set(x + Math.cos(a) * out, y + height - radius * (k ? 0.55 + rnd() * 0.5 : 0.35), z + Math.sin(a) * out);
        dummy.rotation.set(rnd(), rnd() * 6.28, rnd());
        dummy.scale.set(size, size * 0.72, size);
        dummy.updateMatrix();
        tops.setMatrixAt(i * CLUMPS + k, dummy.matrix);
        tops.setColorAt(i * CLUMPS + k, tint.setScalar(0.72 + rnd() * 0.42));
      }
    });
    for (const mesh of [tops, stems]) {
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
}

/* ---- the sky: stars and a moon, Mount Fuji, the Skytree, the far towers and the bay bridge ---- */

function sky(kit, glow, rnd) {
  const { add, group, painters } = kit;
  // stars and the moon go along with the camera, behind everything else
  const overhead = new THREE.Group();
  group.add(overhead);
  const stars = [];
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, up = 0.1 + rnd() ** 0.8 * 0.9, flat = Math.sqrt(1 - up * up);
    stars.push(Math.cos(a) * flat * 1000, up * 1000, Math.sin(a) * flat * 1000);
  }
  const dots = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false, depthTest: false });
  painters.push((p) => {
    dots.color.set(p.sky).lerp(new THREE.Color('#dfe6ff'), 0.8 * p.night ** 2);
  });
  const points = new THREE.Points(flatGeometry(stars), dots);
  const moonMaterial = new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, depthTest: false });
  painters.push((p) => moonMaterial.color.set(p.night > 0.5 ? '#f3f0dc' : '#fff4ee'));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(30, 32), moonMaterial);
  moon.position.set(520, 440, -700);
  moon.lookAt(0, 0, 0);
  const follow = (renderer, scene, camera) => {
    overhead.position.copy(camera.position);
    overhead.updateMatrixWorld();
  };
  for (const object of [points, moon]) {
    object.frustumCulled = false;
    object.renderOrder = -0.5;
    object.onBeforeRender = follow;
    overhead.add(object);
  }

  // far things keep their outline through the haze: their colour is set part of the way to it
  const hazy = (key, haze) => {
    const material = new THREE.MeshBasicMaterial({ fog: false });
    painters.push((p) => material.color.set(p[key]).lerp(new THREE.Color(p.fog), haze));
    return material;
  };
  // Fuji, west-south-west
  {
    const [x, z, h, r] = [-2500, 800, 420, 950];
    const profile = (from, to) => [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const u = from + (to - from) * t;
      return new THREE.Vector2(r * (1 - u) ** 1.35 + 70 * u, h * u);
    });
    add(new THREE.LatheGeometry(profile(0, 0.72), 48).translate(x, -20, z), hazy('tkFuji', 0.25)).material.side = THREE.DoubleSide;
    add(new THREE.LatheGeometry([...profile(0.72, 1), new THREE.Vector2(0, h - 12)], 48).translate(x, -20, z), hazy('tkSnow', 0.3)).material.side = THREE.DoubleSide;
  }
  // the Skytree, north-east, ringed with light
  {
    const [x, z] = [2000, -2000];
    const mast = hazy('tkRoof', 0.35), lit = hazy('tkSkytree', 0.12);
    add(new THREE.CylinderGeometry(9, 34, 360, 10).translate(x, 180, z), mast);
    add(new THREE.CylinderGeometry(3, 6, 110, 8).translate(x, 415, z), lit);
    for (const [y, r, t] of [[250, 34, 22], [320, 24, 14], [365, 15, 6]]) add(new THREE.CylinderGeometry(r, r * 0.8, t, 14).translate(x, y, z), lit);
    for (let y = 40; y < 240; y += 40) add(new THREE.CylinderGeometry(35 - y * 0.07, 35 - y * 0.07, 2.5, 10, 1, true).translate(x, y, z), lit);
  }
  // towers on the horizon: Shinjuku to the north-west, the bay's to the east
  const windows = [], reds = [];
  const towers = hazy('tkRoof', 0.2);
  for (const [cx, cz, count, spread, high] of [[-2100, -1500, 26, 380, 250], [-1500, -2200, 16, 420, 160], [2200, 200, 22, 600, 170], [-2000, 1900, 14, 500, 140], [200, -2500, 20, 800, 150]]) {
    for (let i = 0; i < count; i++) {
      const x = cx + (rnd() - 0.5) * spread * 2, z = cz + (rnd() - 0.5) * spread * 2;
      const h = 50 + rnd() ** 1.7 * high, w = 26 + rnd() * 34, a = Math.atan2(x, z);
      add(new THREE.BoxGeometry(w, h, w).rotateY(a).translate(x, h / 2, z), towers);
      for (let k = 0; k < h / 9; k++) {
        const u = (rnd() - 0.5) * w * 0.8;
        windows.push(x - Math.sin(a) * (w / 2 + 1) + Math.cos(a) * u, 8 + rnd() * (h - 14), z - Math.cos(a) * (w / 2 + 1) - Math.sin(a) * u);
      }
      if (h > 140) reds.push(x, h + 3, z);
    }
  }
  // the bay bridge, south-east: two white towers, their cables and the lights along the deck
  {
    const ends = [new THREE.Vector3(1500, 0, 1900), new THREE.Vector3(2500, 0, 1100)];
    const at = (t, y) => ends[0].clone().lerp(ends[1], t).setY(y);
    const white = hazy('tkStone', 0.2);
    const cables = [];
    for (const t of [0.3, 0.7]) {
      const p = at(t, 0);
      add(new THREE.BoxGeometry(14, 150, 14).translate(p.x, 75, p.z), white);
      reds.push(p.x, 154, p.z);
    }
    const sag = (t) => (t < 0.3 ? 46 + 100 * (t / 0.3) ** 2 : t > 0.7 ? 46 + 100 * ((1 - t) / 0.3) ** 2 : 62 + 84 * ((t - 0.5) / 0.2) ** 2);
    for (let i = 0; i < 60; i++) {
      const a = at(i / 60, sag(i / 60)), b = at((i + 1) / 60, sag((i + 1) / 60));
      cables.push(...a.toArray(), ...b.toArray(), a.x, 46, a.z, a.x, a.y, a.z);
      windows.push(a.x, 48, a.z, ...at((i + 0.5) / 60, sag((i + 0.5) / 60)).toArray());
    }
    const deck = ends[0].clone().add(ends[1]).multiplyScalar(0.5);
    add(new THREE.BoxGeometry(ends[0].distanceTo(ends[1]), 7, 12).rotateY(Math.atan2(-(ends[1].z - ends[0].z), ends[1].x - ends[0].x)).translate(deck.x, 42, deck.z), white);
    const material = new THREE.LineBasicMaterial({ fog: false });
    painters.push((p) => material.color.set(p.tkStone).lerp(new THREE.Color(p.fog), 0.25));
    group.add(new THREE.LineSegments(flatGeometry(cables), material));
  }
  for (const [places, key, size] of [[windows, 'tkWarm', 1.8], [reds, 'tkRed', 3]]) {
    const material = new THREE.PointsMaterial({ size, sizeAttenuation: false, fog: false });
    painters.push((p) => material.color.set(p[key]).lerp(new THREE.Color(p.fog), 0.25));
    group.add(new THREE.Points(flatGeometry(places), material));
  }
}
