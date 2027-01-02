// Everything along the track: road, kerbs, barriers, boards, catch fence, run-offs, bridges,
// tunnels, the racing line, gantry and sky. It is all generated from the track, so a new track gets the
// lot for free. city.js puts the ground and the buildings round it.
import * as THREE from 'three';
import { rightOf, forwardOf, KERB, kerbProfile, clamp, RUNOFF_EASE, APRON_BEND } from './track.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';
import { SPONSORS, stamp } from './sponsors.js';
import { ovalScenery, streetScenery, groundHeight, grassTexture } from './city.js';
import { racingLine, brakeAt } from './line.js';
import { tyreGrip } from './physics.js';
import { specOf } from './cars.js';
import { streetLamps } from './night.js';
import { edgesOf } from './edges.js';

const STRETCH = 240; // the lap is drawn in stretches this long, so what's behind you costs nothing
const CEILING = 4.8; // m of air in a tunnel
const CUT = 1.2; // m the street has to stand above the road before the side of a cutting is walled
const RUN = 280, UNIT = 14; // m of one sponsor along a barrier, and from one copy of its name to the next

// In the rain the road mirrors the sky: more the flatter you look along it, and most where the
// water lies, in patches.
const WET_HEAD = `
uniform float wetness;
uniform vec3 sheen;
varying vec3 vAt;
float patches(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 k = vec2(127.1, 311.7);
  vec4 h = fract(sin(vec4(dot(i, k), dot(i + vec2(1., 0.), k), dot(i + vec2(0., 1.), k), dot(i + 1., k))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
vec3 soaked(vec3 colour) {
  if (wetness <= 0.) return colour;
  vec3 eye = cameraPosition - vAt;
  float grazing = pow(1. - clamp(eye.y / length(eye), 0., 1.), 6.);
  float puddle = smoothstep(.55, .75, patches(vAt.xz * .085) * .7 + patches(vAt.xz * .31) * .3);
  return mix(colour, sheen, wetness * clamp(grazing * (.55 + .35 * puddle) + .28 * puddle, 0., .85));
}
`;

/** `data` is a street circuit's map data; without it the scenery is the oval's. */
export function buildWorld(scene, track, { anisotropy = 4, data, cls } = {}) {
  const painters = []; // each applies the current palette to something
  const group = new THREE.Group();
  scene.add(group);
  const { length, margin } = track;
  const edgeAt = (s) => track.frame(s).w; // centreline to barrier, where there is no run-off
  const halfAt = (s) => track.frame(s).w - margin; // centreline to white line
  // Centreline to the face of the wall on one side. A run-off pushes it back, and leaves room
  // behind the point where the car stops for the tyre wall.
  const faceAt = (s, side) => {
    const run = track.run(s, side);
    const gravel = run - (track.apron?.side === side ? track.apron.width : 0); // an apron has no tyre wall
    return edgeAt(s) + run + 0.8 * clamp(gravel / 8, 0, 1);
  };

  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  };
  // a gantry or portal: stands over the road on purpose, never cleared
  const addF = (geometry, material) => {
    const mesh = add(geometry, material);
    mesh.userData.furniture = true;
    return mesh;
  };
  const wetness = { value: 0 }, sheen = { value: new THREE.Color() };
  painters.push((p) => sheen.value.set(p.sheen ?? p.fog));
  /** Makes a road surface shine when it is wet. */
  const slick = (material) => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { wetness, sheen });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>${WET_HEAD}`)
        .replace('#include <opaque_fragment>', 'outgoingLight = soaked(outgoingLight);\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey = () => 'slick';
    return material;
  };
  // `key` names a palette colour, or picks one out of the palette
  const lambert = (key, extra) => {
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...extra });
    painters.push((p) => material.color.set(typeof key === 'function' ? key(p) : p[key]));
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

  // A point across the road at distance `s`: `off` is metres or a function of s. A function is a line
  // all along the road, and doesn't fold over itself inside a tight bend (edges.js). Its folds are
  // worked out once for each function, so make one and keep it rather than one per call.
  const edges = edgesOf(track);
  const at = (s, off, lift = 0) => {
    if (typeof off === 'function') {
      const p = edges.at(s, off);
      p[1] += lift;
      return p;
    }
    const f = track.frame(s), [rx, rz] = rightOf(f.psi);
    return [f.x + rx * off, track.height(f, off) + lift, f.z + rz * off];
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
  // A band between two edges, each [off, lift] or a function of s giving a point. Tight bends take
  // shorter steps, or the outside of one is all corners.
  const band = (into, a, b, { from = 0, to = length, step = 2, uv } = {}) => {
    const corner = (e, s) => (typeof e === 'function' ? e(s) : at(s, e[0], e[1]));
    const count = Math.max(1, Math.ceil((to - from) / step));
    for (let k = 0; k < count; k++) {
      const start = from + ((to - from) * k) / count, long = (to - from) / count;
      const parts = clamp(Math.ceil((Math.abs(track.frame(start + long / 2).kappa) * long) / 0.1), 1, 4);
      for (let i = 0; i < parts; i++) {
        const s0 = start + (long * i) / parts, s1 = start + (long * (i + 1)) / parts;
        quad(into, start, [corner(a, s0), corner(b, s0), corner(b, s1), corner(a, s1)], uv && [uv(s0, 0), uv(s0, 1), uv(s1, 1), uv(s1, 0)]);
      }
    }
  };
  // one mesh a stretch (the parts are a sparse list, one slot per stretch)
  const meshes = (into, material) => Object.values(into).map((part) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
    if (part.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv, 2));
    g.computeVertexNormals();
    const mesh = add(g, material);
    mesh.userData.furniture = true; // the road and its kerbs, walls, roofs: never cleared below
    return mesh;
  });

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
  const road = ribbon(), apron = ribbon(), lines = ribbon(), yellow = ribbon(), level = ribbon(), verge = ribbon();
  const inset = (side, by) => (s) => side * (halfAt(s) - by);
  const tiled = (a, b) => (s, k) => [(k ? b : a)(s) / 8, s / 16];
  // grass takes its stripes from the map, so they line up with the fields beyond
  const mown = (a, b) => (s, k) => {
    const [x, , z] = at(s, k ? b : a);
    return [x / 16, z / 16];
  };
  const country = data?.country;
  // up to the white line's outer edge, or beside an apron, which has no white line, right up to it
  const [left, right] = [-1, 1].map((side) => inset(side, track.apron?.side === side ? 0 : 0.25));
  band(road, [left, 0], [right, 0], { uv: tiled(left, right) });
  for (const side of [-1, 1]) {
    const edge = (s) => side * faceAt(s, side);
    const flat = track.apron?.side === side; // the banking stops here: more points across the bend
    const across = [inset(side, 0), ...(flat ? APRON_BEND.map((by) => inset(side, -by)) : []), edge];
    for (let i = 1; i < across.length; i++) {
      const [a, b] = [across[i - 1], across[i]];
      band(flat ? level : country ? verge : apron, [a, 0], [b, 0], { uv: (country ? mown : tiled)(a, b) });
    }
    if (flat) { // the double yellow line: below it you are not meant to be
      for (const by of [0.06, 0.34]) band(yellow, [inset(side, -by), 0.012], [inset(side, -by - 0.18), 0.012]);
    } else {
      band(lines, [inset(side, 0.25), 0.012], [inset(side, 0), 0.012]);
    }
  }
  const grass = country ? grassTexture({ painters, canvasTexture }) : null;
  if (grass) meshes(verge, new THREE.MeshBasicMaterial({ map: grass, side: THREE.DoubleSide }));
  meshes(road, slick(lambert('asphalt', { map: tarmac.texture })));
  meshes(apron, slick(lambert('apron', { map: tarmac.texture })));
  meshes(level, slick(lambert('flat', { map: tarmac.texture })));
  meshes(lines, slick(lambert((p) => p.roadLine ?? '#ffffff', { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))); // the road's edge line; the racing line's colours are p.line.go/stop
  meshes(yellow, slick(lambert('yellow', { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })));

  /* ---- kerbs: the same saw-toothed ramp the physics rides over ---- */

  const kerbA = ribbon(), kerbB = ribbon();
  const STRIPE = 2.8; // m of one colour, along the kerb itself
  const { pitch, inner: overlap, width: wide, crown } = KERB;
  const rows = [-1, 1].map((side) => [0, crown, 0.999, 1, 0.5].map((u) => (s) => side * (halfAt(s) - overlap + u * wide)));
  const kerbMetres = rows.map((row) => edges.ruler(row[4]));
  for (const k of track.kerbs) {
    const [foot, top, rim, drop] = rows[k.side > 0 ? 1 : 0], metres = kerbMetres[k.side > 0 ? 1 : 0];
    const stations = [k.from];
    for (let s = Math.floor(k.from / pitch) * pitch; s < k.to; s += pitch) {
      for (const tooth of [s, s + pitch * 0.7]) if (tooth > k.from && tooth < k.to) stations.push(tooth);
    }
    stations.push(k.to);
    const long = metres(k.to) - metres(k.from), stripe = long / Math.max(3, Math.round(long / STRIPE)); // three at least, so a short one still reads as a kerb
    stations.push(...edges.spaced(metres, k.from, k.to, stripe));
    stations.sort((a, b) => a - b);
    const row = (s) => {
      const ends = clamp(Math.min(s - k.from, k.to - s) / 2, 0, 1);
      return [at(s, foot, 0.014), at(s, top, 0.014 + ends * kerbProfile(crown, s)), at(s, rim, 0.014 + ends * kerbProfile(0.999, s)), at(s, drop)];
    };
    for (let i = 1; i < stations.length; i++) {
      if (stations[i] - stations[i - 1] < 1e-6) continue;
      const a = row(stations[i - 1]), b = row(stations[i]);
      const along = metres((stations[i - 1] + stations[i]) / 2) - metres(k.from);
      const into = Math.floor(along / stripe) % 2 ? kerbB : kerbA;
      for (let j = 0; j < 3; j++) quad(into, stations[i - 1] % length, [a[j], a[j + 1], b[j + 1], b[j]]);
    }
  }
  meshes(kerbA, slick(lambert('kerbA')));
  meshes(kerbB, slick(lambert('kerbB')));

  /* ---- barriers: sponsors' panels, concrete tops and the catch fence (a railing on a bridge) ---- */

  const ground = data && groundHeight(data.ground);
  const low = data?.lowBarriers; // a forest circuit: low metal barriers, no catch fence
  // the road's height above the ground, on a bridge
  const clearance = (s) => {
    const f = track.frame(s);
    return track.onDeck(s) ? f.y - ground(f.x, f.z) : 0;
  };
  // how far below the street the road runs beside one of its barriers: the way down to a tunnel
  const sunk = (s, side) => {
    if (!track.tunnels.length || track.onDeck(s) || track.inTunnel(s)) return 0;
    const [x, y, z] = at(s, side * (faceAt(s, side) + 1.6));
    return ground(x, z) - y;
  };
  const wallA = ribbon(), wallB = ribbon(), stripe = ribbon(), slope = ribbon(), mesh = ribbon(), cable = ribbon();
  const inside = ribbon(), retaining = ribbon(), strip = ribbon();
  // The whole face of a barrier is one sponsor's name over and over for a few hundred metres, then
  // the next one's; the two sides of the road are never showing the same.
  const names = Object.keys(SPONSORS), panels = names.map(ribbon);
  const panel = (s, side) => panels[(Math.floor((s + (side > 0 ? RUN / 2 : 0)) / RUN) + (side > 0 ? 1 : 0)) % names.length];
  const kart = Boolean(data?.kart); // a kart track: tyre walls with the sponsors on them, low concrete behind, no catch fence
  const tyreWall = ribbon();
  for (const side of [-1, 1]) {
    const from = (by) => (s) => side * (faceAt(s, side) + by);
    const inner = from(0), outer = from(0.45);
    const face = from(kart ? -0.07 : 0), light = from(-0.02), blue = from(0.47), post = from(0.2), lip = from(-0.35);
    const [coping, rail, kept] = [0.45, 0.7, 1.6].map(from);
    const metres = edges.ruler(inner); // along the barrier, not the road: names are as wide in a bend as on a straight
    // a sponsor's stretch holds a whole number of names
    const shift = side > 0 ? RUN / 2 : 0;
    const named = (s, t) => {
      const first = Math.floor((s + shift) / RUN) * RUN - shift;
      const a = metres(Math.max(0, first)), long = metres(Math.min(length, first + RUN)) - a;
      return ((metres(t) - a) / long) * (long < UNIT ? long / UNIT : Math.round(long / UNIT));
    };
    // one set of stations (every 4 m) for everything on the face, so no layer pokes through another in a bend
    for (let s = 0, i = 0; s < length; s += 4, i++) {
      const block = { from: s, to: Math.min(s + 4, length) };
      const deck = track.onDeck(s + 2) || low;
      const top = deck ? 0.75 : kart ? 0.85 : 1.1; // a low parapet on a bridge, a tyre wall on a kart track, to see over
      // the name reads left to right from the track, on either side; on a kart track it stands proud of the tyres
      if (kart) band(tyreWall, [inner, 0], [inner, top], { ...block, uv: (t, k) => [metres(t) / 0.5, k * 2] });
      band(panel(s + 2, side), [face, 0], [face, top], { ...block, uv: (t, k) => [side > 0 ? -named(s + 2, t) : named(s + 2, t), k] });
      if (track.inTunnel(s + 2)) { // the wall goes on up to the roof, with a line of light along it
        band(inside, [inner, top], [inner, CEILING], block);
        band(strip, [light, 3], [light, 3.12], block);
        continue;
      }
      band(wallA, [inner, top], [outer, top], block);
      if (sunk(s + 2, side) > CUT) { // below the street: a wall up to it, a coping and a rail
        const street = (by, lift) => (t) => {
          const [x, , z] = at(t, by);
          const [gx, , gz] = at(t, kept);
          return [x, ground(gx, gz) + lift, z];
        };
        band(retaining, [outer, top], street(coping, 0.12), block);
        band(wallA, street(coping, 0.12), street(kept, 0.12), block);
        band(cable, street(rail, 0.9), street(rail, 1.02), block);
        continue;
      }
      if (!deck) {
        band(wallB, [outer, top], [outer, data ? -1.8 : 0], block); // on a hill the wall runs on down into the ground
      } else if (clearance(s + 2) < 2) {
        // the ramp: solid down to the ground
        band(wallB, [outer, top], (at0) => {
          const [x, y, z] = at(at0, outer);
          return [x, Math.min(y - 1.1, ground(x, z) - 0.5), z];
        }, block);
      } else {
        // the edge of the deck, with a blue line along it
        band(wallB, [outer, top], [outer, -1.1], block);
        band(stripe, [blue, -0.12], [blue, -0.45], block);
      }

      if (deck) {
        band(cable, [post, 1.3], [post, 1.42], block);
      } else if (kart) {
        // no catch fence on a kart track: the tyre wall is the edge, low concrete behind it
      } else {
        band(mesh, [post, 1.1], [post, 3.2], { ...block, uv: (t, k) => [metres(t) / 0.5, k ? 4.2 : 0] });
        band(mesh, [post, 3.2], [lip, 3.8], { ...block, uv: (t, k) => [metres(t) / 0.5, k ? 5.9 : 4.2] });
        band(cable, [post, 3.17], [post, 3.25], block);
        band(cable, [lip, 3.76], [lip, 3.86], block);
      }
    }

    // the outside of a banked turn slopes down to the street
    if (!data) {
      band(slope, [outer, 0], (s) => {
        const run = Math.max(0, track.height(track.frame(s), outer(s))) * 0.9;
        const [x, , z] = at(s, outer(s) + side * run);
        return [x, 0, z];
      });
    }

  }
  names.forEach((name, i) => {
    const sponsor = SPONSORS[name], art = canvasTexture(1024, 80);
    art.texture.wrapS = THREE.RepeatWrapping;
    art.ctx.fillStyle = sponsor.bg;
    art.ctx.fillRect(0, 0, 1024, 80);
    stamp(art.ctx, sponsor, sponsor.ink, 0, 40 * (1 - sponsor.tall), 1024, 80 * sponsor.tall);
    const material = new THREE.MeshBasicMaterial({ map: art.texture, side: THREE.DoubleSide });
    painters.push((p) => material.color.set(p.panel));
    meshes(panels[i], material);
  });
  // a kart track's wall: a stack of tyres painted red and white in alternating rows
  const tyreArt = () => {
    const art = canvasTexture(128, 128, true);
    for (let row = 0; row < 4; row++) {
      art.ctx.fillStyle = row % 2 ? '#d8342c' : '#f2f0ea';
      art.ctx.fillRect(0, row * 32, 128, 32);
      for (let x = (row % 2) * 16 - 16; x < 128; x += 32) {
        art.ctx.fillStyle = '#1c1d20';
        art.ctx.beginPath(); art.ctx.arc(x + 16, row * 32 + 16, 13, 0, 7); art.ctx.fill();
        art.ctx.fillStyle = row % 2 ? '#d8342c' : '#f2f0ea';
        art.ctx.beginPath(); art.ctx.arc(x + 16, row * 32 + 16, 6, 0, 7); art.ctx.fill();
      }
    }
    return art;
  };
  const tyreTex = kart ? tyreArt().texture : null;
  meshes(wallA, kart ? lambert('wallA', { map: tyreTex }) : lambert('wallA'));
  meshes(wallB, lambert('wallB')); // behind the tyres: low concrete
  if (kart) {
    const material = lambert('wallA', { map: tyreTex });
    material.name = 'tyreWall';
    meshes(tyreWall, material);
  }
  meshes(stripe, lambert('stripe'));
  meshes(slope, lambert('bank'));
  meshes(cable, lambert('post'));
  const flat = (key) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    painters.push((p) => material.color.set(p[key]));
    return material;
  };
  meshes(inside, flat('tunnel'));
  meshes(strip, flat('lamp'));
  meshes(retaining, lambert('retaining'));

  const wire = canvasTexture(64, 64, true);
  wire.ctx.strokeStyle = '#fff';
  wire.ctx.lineWidth = 2.5;
  wire.ctx.beginPath();
  wire.ctx.moveTo(0, 0);
  wire.ctx.lineTo(64, 64);
  wire.ctx.moveTo(64, 0);
  wire.ctx.lineTo(0, 64);
  wire.ctx.stroke();
  const fence = new THREE.MeshBasicMaterial({ map: wire.texture, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  fence.name = 'fence';
  painters.push((p) => fence.color.set(p.fence));
  meshes(mesh, fence);

  // fence posts every 4 m along the fence; on a bridge, short ones every 2 m under the rail
  const dummy = new THREE.Object3D();
  const stand = (geometry, material, places) => {
    const set = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach(([x, y, z, turn = 0, tall = 1], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, turn, 0);
      dummy.scale.set(1, tall, 1);
      dummy.updateMatrix();
      set.setMatrixAt(i, dummy.matrix);
    });
    set.computeBoundingSphere();
    set.userData.furniture = true;
    group.add(set);
    return set;
  };
  const posts = [];
  // no post where another part of the lap drives at the same height (a level crossover)
  // the lap every 6 m, by 40 m cells: asking every post about every metre took 11 s at Eifel
  const lapCells = new Map(), cellOf = (x, z) => `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
  for (let t = 0; t < length; t += 6) {
    const p = track.point(t), key = cellOf(p.x, p.z);
    if (!lapCells.has(key)) lapCells.set(key, []);
    lapCells.get(key).push({ t, x: p.x, y: p.y, z: p.z, reach: track.frame(t).w + 3 });
  }
  const crossed = (x, y, z, s) => {
    for (let i = -40; i <= 40; i += 40) for (let j = -40; j <= 40; j += 40) {
      for (const p of lapCells.get(cellOf(x + i, z + j)) ?? []) {
        if (Math.abs(((p.t - s + length * 1.5) % length) - length / 2) < 60) continue;
        if (Math.abs(p.y - y) < 3 && Math.hypot(p.x - x, p.z - z) < p.reach) return true;
      }
    }
    return false;
  };
  for (const side of [-1, 1]) {
    const foot = (s) => side * (faceAt(s, side) + 0.24);
    for (const [i, s] of edges.spaced(edges.ruler(foot), 0, length - 2, 2).entries()) {
      const deck = track.onDeck(s) || low;
      if ((!deck && i % 2) || track.inTunnel(s) || sunk(s, side) > CUT) continue;
      const lift = deck ? 0.75 : 1.1;
      const [x, y, z] = at(s, foot, lift);
      if (crossed(x, y, z, s)) continue;
      posts.push([x, y, z, track.frame(s).psi, deck ? 0.24 : 1]);
    }
  }
  stand(new THREE.BoxGeometry(0.1, 2.7, 0.1).translate(0, 1.35, 0), lambert('post'), posts);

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
      return { metres, material: new THREE.MeshBasicMaterial({ map: sign.texture }) };
    });
    const plane = new THREE.PlaneGeometry(1.5, 0.94);
    for (const corner of corners) {
      for (const { metres, material } of signs) {
        const s = corner.from - metres;
        if (track.corners.some((c) => c !== corner && c.radius < 60 && (s - c.from + length) % length < c.to - c.from + 10)) continue;
        const f = track.frame(s);
        const sign = add(plane, material);
        sign.position.set(...at(s, corner.way * (faceAt(s, corner.way) + 0.8), 1.7));
        sign.rotation.y = f.psi + Math.PI;
      }
    }
  }

  /* ---- run-offs: blue and white stripes across to a wall of tyres ---- */

  if (track.runoffs.length) {
    const stripes = canvasTexture(64, 64, true);
    painters.push((p) => {
      stripes.ctx.fillStyle = p.runoff.a;
      stripes.ctx.fillRect(0, 0, 64, 64);
      stripes.ctx.fillStyle = p.runoff.b;
      for (const x of [-64, 0, 64]) {
        stripes.ctx.beginPath();
        stripes.ctx.moveTo(x, 0);
        stripes.ctx.lineTo(x + 26, 0);
        stripes.ctx.lineTo(x - 38, 64);
        stripes.ctx.lineTo(x - 64, 64);
        stripes.ctx.fill();
      }
      stripes.texture.needsUpdate = true;
    });
    const paint = ribbon(), trap = ribbon(), stacks = [], caps = [];
    for (const r of track.runoffs) {
      const from = r.from - RUNOFF_EASE, to = from + ((r.to - r.from + length) % length) + 2 * RUNOFF_EASE;
      const gravel = r.kind === 'gravel'; // it starts past a strip of grass
      const start = gravel ? 2.5 : 1;
      const near = (s) => r.side * (halfAt(s) + start), far = (s) => r.side * Math.max(halfAt(s) + start, faceAt(s, r.side) - 0.05);
      band(gravel ? trap : paint, [near, 0.008], [far, 0.008], { from, to, uv: gravel
        ? (s, k) => { const [x, , z] = at(s, k ? far : near); return [x / 9, z / 9]; } // stones lie as they fall, whichever way the road goes
        : (s, k) => [(k ? far : near)(s) / 9, s / 9] });
      const off = (s) => r.side * (edgeAt(s) + track.run(s, r.side) + 0.4);
      for (const [i, s] of edges.spaced(edges.ruler(off), from, to, 0.78).entries()) {
        if (track.run(s, r.side) < 6) continue;
        stacks.push(at(s, off));
        caps.push([...at(s, off, 0.88), Math.floor(i / 4) % 2]);
      }
    }
    meshes(paint, new THREE.MeshLambertMaterial({ map: stripes.texture, side: THREE.DoubleSide }));
    if (track.runoffs.some((r) => r.kind === 'gravel')) {
      const stones = canvasTexture(128, 128, true);
      painters.push((p) => {
        const rnd = random(19);
        stones.ctx.fillStyle = p.gravel;
        stones.ctx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 1400; i++) {
          stones.ctx.fillStyle = i % 2 ? 'rgba(255, 255, 255, .16)' : 'rgba(0, 0, 0, .18)';
          stones.ctx.fillRect(rnd() * 128, rnd() * 128, 2, 2);
        }
        stones.texture.needsUpdate = true;
      });
      meshes(trap, new THREE.MeshLambertMaterial({ map: stones.texture, side: THREE.DoubleSide }));
    }
    const tyre = new THREE.CylinderGeometry(0.37, 0.37, 0.27, 12).translate(0, 0.14, 0);
    const rubber = lambert((p) => p.tyres.wall);
    for (const lift of [0, 0.3, 0.6]) stand(tyre.clone().translate(0, lift, 0), rubber, stacks);
    tyre.dispose();
    const top = new THREE.MeshBasicMaterial();
    const lids = stand(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 12), top, caps.map(([x, y, z]) => [x, y, z]));
    painters.push((p) => {
      const colours = [new THREE.Color(p.tyres.capA), new THREE.Color(p.tyres.capB)];
      caps.forEach(([, , , which], i) => lids.setColorAt(i, colours[which]));
      if (lids.instanceColor) lids.instanceColor.needsUpdate = true;
    });
  }

  /* ---- bridges: the underside, piers, joints in the road and lamp posts ---- */

  for (const deck of track.decks) {
    const span = (deck.to - deck.from + length) % length;
    const under = ribbon(), joints = ribbon(), columns = [], piers = [], beams = [], lamps = [], arms = [], lights = [];
    const lower = (data.under ?? []).flatMap((flat) => Array.from({ length: flat.length / 2 - 1 }, (_, k) => flat.slice(2 * k, 2 * k + 4)));
    const nearStreet = (x, z) => lower.some(([ax, az, bx, bz]) => {
      const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
      return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < 6.5;
    });
    const arched = (x, z) => data.landmarks?.some((l) => l.noPiers && Math.hypot(x - l.x, z - l.z) < l.noPiers);
    const [port, starboard] = [-1, 1].map((side) => (t) => side * (faceAt(t, side) + 0.45));
    for (let d = 0; d < span; d += 4) {
      const s = deck.from + d;
      if (clearance(s + 2) >= 2) band(under, [port, -1.1], [starboard, -1.1], { from: s, to: deck.from + Math.min(span, d + 4) });
    }
    for (let d = 0, i = 0; d <= span; d += 18, i++) {
      const s = deck.from + d, f = track.frame(s);
      band(joints, [(t) => -faceAt(t, -1), 0.006], [(t) => faceAt(t, 1), 0.006], { from: s - 0.12, to: s + 0.12, step: 0.24 });
      const side = i % 2 ? 1 : -1, base = at(s, side * (faceAt(s, side) + 0.7));
      lamps.push([base[0], base[1] - 1, base[2], f.psi]);
      const reach = at(s, side * (faceAt(s, side) - 0.1), 6.4), mid = at(s, side * (faceAt(s, side) + 0.3), 6.45);
      arms.push([mid[0], mid[1], mid[2], f.psi]);
      lights.push([reach[0], reach[1], reach[2], f.psi]);
      if (clearance(s) < 2) continue;
      const soffit = f.y - 1.1;
      const [x, , z] = at(s, 0);
      const wet = ground(x, z) < data.water; // in the river: fewer piers, each as wide as the deck
      if (wet && i % 2 === 0 && !arched(x, z)) piers.push([x, ground(x, z), z, f.psi, soffit - ground(x, z)]);
      for (const across of wet ? [] : [-1, 1]) {
        const [cx, , cz] = at(s, across * (f.w - 1.6));
        if (nearStreet(cx, cz)) continue;
        if (arched(cx, cz)) continue; // an arch carries it
        const foot = ground(cx, cz) - 0.5;
        columns.push([cx, foot, cz, f.psi, soffit - foot]);
      }
      beams.push([x, soffit - 0.35, z, f.psi]);
    }
    // a sign over the way on, so you know what you are climbing
    const onIt = track.places.find((p) => /pont|bridge|flyover/i.test(p.name) && (p.s - deck.from + 80 + length) % length < span + 80);
    const name = onIt?.name ?? track.place(deck.from + 8);
    if (name) {
      const s = deck.from - 2, f = track.frame(s), road = track.height(f, 0);
      const board = canvasTexture(1024, 112);
      painters.push((p) => {
        board.ctx.fillStyle = p.boardA.bg;
        board.ctx.fillRect(0, 0, 1024, 112);
        board.ctx.fillStyle = p.boardA.ink;
        board.ctx.font = '900 58px Orbitron, system-ui, sans-serif';
        board.ctx.textAlign = 'center';
        board.ctx.textBaseline = 'middle';
        board.ctx.fillText(name.toUpperCase(), 512, 60, 980);
        board.texture.needsUpdate = true;
      });
      const span = f.w + 0.9;
      for (const side of [-1, 1]) {
        const [x, y, z] = at(s, side * span);
        const post = addF(new THREE.BoxGeometry(0.5, 7.2, 0.5), lambert('gantry'));
        post.position.set(x, y + 3.2, z);
        post.rotation.y = f.psi;
      }
      const plate = add(new THREE.PlaneGeometry(10.5, 1.15), new THREE.MeshBasicMaterial({ map: board.texture, side: THREE.FrontSide }));
      plate.position.set(f.x, road + 6.2, f.z);
      plate.rotation.y = f.psi + Math.PI;
      const beam = addF(new THREE.BoxGeometry(span * 2, 0.3, 0.3), lambert('gantry'));
      beam.position.set(f.x, road + 6.95, f.z);
      beam.rotation.y = f.psi;
    }
    meshes(under, lambert('wallB'));
    meshes(joints, new THREE.MeshBasicMaterial({ color: 0x05070f, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.7, depthWrite: false }));
    stand(new THREE.BoxGeometry(1.1, 1, 1.1).translate(0, 0.5, 0), lambert('wallA'), columns);
    const width = 2 * (track.frame(deck.from + span / 2).w + 0.3);
    stand(new THREE.BoxGeometry(width, 0.7, 1.4), lambert('wallA'), beams);
    if (piers.length) stand(new THREE.BoxGeometry(width * 0.8, 1, 2.6).translate(0, 0.5, 0), lambert('wallB'), piers);
    stand(new THREE.BoxGeometry(0.16, 7.5, 0.16).translate(0, 3.75, 0), lambert('post'), lamps);
    stand(new THREE.BoxGeometry(0.9, 0.09, 0.09), lambert('post'), arms);
    const glow = new THREE.MeshBasicMaterial();
    painters.push((p) => glow.color.set(p.line.go));
    stand(new THREE.BoxGeometry(0.42, 0.12, 0.24), glow, lights);
  }

  /* ---- tunnels: the roof and its lamps, the dark on the road, and the way in and out ---- */

  for (const tunnel of track.tunnels) {
    const from = tunnel.from, to = from + ((tunnel.to - tunnel.from + length) % length);
    const across = [(t) => -faceAt(t, -1), (t) => faceAt(t, 1)];
    const over = (lift) => [[across[0], lift], [across[1], lift]];
    const roof = ribbon(), lamps = ribbon(), dark = ribbon(), dusk = ribbon();
    band(roof, ...over(CEILING), { from, to, step: 4 });
    for (let s = from + 3; s < to - 5; s += 6) {
      for (const side of [-1, 1]) band(lamps, [side * 2.3, CEILING - 0.03], [side * 2.75, CEILING - 0.03], { from: s, to: s + 2.6, step: 2.6 });
    }
    band(dusk, ...over(0.004), { from, to: from + 7, step: 1.75 });
    band(dark, ...over(0.004), { from: from + 7, to: to - 7 });
    band(dusk, ...over(0.004), { from: to - 7, to, step: 1.75 });
    meshes(roof, flat('ceiling'));
    meshes(lamps, flat('lamp'));
    for (const [part, opacity] of [[dusk, 0.24], [dark, 0.46]]) {
      // offset, or the road's own slight twists would poke through it in patches
      meshes(part, new THREE.MeshBasicMaterial({ color: 0x020617, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    }

    // the portals: a frame round the hole, and the tunnel's name over the way in
    for (const [s, facing] of [[from, -1], [to, 1]]) {
      const f = track.frame(s), road = track.height(f, 0);
      const half = Math.max(faceAt(s, -1), faceAt(s, 1)) + 1.6;
      const [lx, , lz] = at(s, -half), [rx, , rz] = at(s, half);
      const bottom = road + CEILING, top = Math.max(ground(lx, lz), ground(rx, rz), bottom + 0.8) + 1.1;
      const lintel = addF(new THREE.BoxGeometry(half * 2, top - bottom, 0.6), lambert('wallB'));
      lintel.position.set(f.x, (top + bottom) / 2, f.z);
      lintel.rotation.y = f.psi;
      for (const side of [-1, 1]) {
        const [x, y, z] = at(s, side * (faceAt(s, side) + 0.9));
        const pillar = addF(new THREE.BoxGeometry(1.4, top - y + 0.6, 0.9), lambert('wallA'));
        pillar.position.set(x, (top + y - 0.6) / 2, z);
        pillar.rotation.y = f.psi;
      }
      if (facing < 0) {
        const board = canvasTexture(1024, 112);
        painters.push((p) => {
          board.ctx.fillStyle = p.boardA.bg;
          board.ctx.fillRect(0, 0, 1024, 112);
          board.ctx.fillStyle = p.boardA.ink;
          board.ctx.font = '900 58px Orbitron, system-ui, sans-serif';
          board.ctx.textAlign = 'center';
          board.ctx.textBaseline = 'middle';
          board.ctx.fillText(tunnel.name.toUpperCase(), 512, 60, 980);
          board.texture.needsUpdate = true;
        });
        const tall = Math.min(1.15, top - bottom - 0.3);
        const plate = add(new THREE.PlaneGeometry(tall * 9.2, tall), new THREE.MeshBasicMaterial({ map: board.texture }));
        plate.position.set(f.x - Math.sin(f.psi) * 0.33, (top + bottom) / 2, f.z - Math.cos(f.psi) * 0.33);
        plate.rotation.y = f.psi + Math.PI;
      }
    }
  }

  /* ---- the racing line: the path is the ideal line for the car, the colours are painted live
         ahead of it — blue where the foot stays down, yellow where it lifts, red where the
         brakes must work (brakeAt in js/line.js) ---- */

  const drawn = new THREE.Group();
  group.add(drawn);
  const lineMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const tone = { go: new THREE.Color(), warn: new THREE.Color(), stop: new THREE.Color() };
  painters.push((p) => { // only the window ahead is ever on show, and it is repainted each frame
    tone.go.set(p.line.go);
    tone.warn.set(p.yellow);
    tone.stop.set(p.line.stop);
  });
  let ideal, stationAt = null, lineSpec = null;
  // how far round the lap the line is painted: far enough to brake from top speed, and no further
  const BEHIND = 90, LOOK_MIN = 260, LOOK_TOP = 900;
  let lineMode = 'full', paintedI0 = 0, paintedCount = 0;
  // where the line runs hangs on the road; how fast it goes, and so its colours, on the car
  function drawLine(kind) {
    for (const mesh of [...drawn.children]) {
      mesh.geometry.dispose();
      drawn.remove(mesh);
    }
    ideal = racingLine(track, { cls: kind });
    lineSpec = specOf({ cls: kind });
    const part = ribbon();
    const ds = length / ideal.n;
    const edge = (by) => [(s) => ideal.near(s).off + by, 0.035];
    const corner = (e, s) => at(s, e[0], e[1]);
    const a = edge(-0.15), b = edge(0.15);
    stationAt = new Array(ideal.n);
    for (let i = 0; i < ideal.n; i++) {
      const from = i * ds, to = (i + 1) * ds;
      const home = chunk(part, from);
      stationAt[i] = { part: home, at: home.pos.length / 3 };
      quad(part, from, [corner(a, from), corner(b, from), corner(b, to), corner(a, to)]);
    }
    for (const home of Object.values(part)) {
      // three copies the array in the attribute's constructor (r188 does), so the line is painted
      // into the attribute's own array: writing to a separate one would never reach the GPU
      const attr = new THREE.Float32BufferAttribute(new Float32Array((home.pos.length / 3) * 4), 4); // rgba: invisible until painted
      home.attr = attr;
      home.col = attr.array;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(home.pos, 3));
      g.setAttribute('color', attr);
      drawn.add(add(g, lineMaterial));
    }
    paintedCount = 0;
  }
  drawLine(cls);

  const rampTo = new THREE.Color();
  /** The line's colour at `h`: blue at 0, yellow where lifting is enough, red from 85% of full brakes. */
  function ramp(h, lift) {
    const y = Math.min(lift, 0.85);
    if (h <= 0) return rampTo.copy(tone.go);
    if (h >= 0.85) return rampTo.copy(tone.stop);
    if (h <= y) return rampTo.lerpColors(tone.go, tone.warn, y > 0 ? h / y : 1);
    return rampTo.lerpColors(tone.warn, tone.stop, (h - y) / (0.85 - y));
  }
  // one span of stations: painted if it is in the window, cleared if the window has passed it
  function paintSpan(i0, count, s0, look, v0, P, grip, accel) {
    const ds = length / ideal.n;
    for (let k = 0; k < count; k++) {
      const i = (i0 + k) % ideal.n;
      let d = i * ds - s0;
      if (d > length / 2) d -= length;
      else if (d < -length / 2) d += length;
      const { part, at } = stationAt[i];
      const col = part.col;
      let r = 0, g = 0, b = 0, a = 0;
      if (d >= -BEHIND && d <= look) {
        const heat = brakeAt(ideal, track, P, s0, v0, i * ds, grip, accel);
        const c = ramp(heat.h, heat.lift);
        let fade = d <= look * 0.3 ? 1 : clamp(1 - (d - look * 0.3) / (look * 0.7), 0, 1); // out in the distance
        if (lineMode === 'braking') { // just the yellow and red: the blue is not shown
          const share = heat.lift > 0.02 ? clamp((heat.h - 0.02) / heat.lift, 0, 1) : heat.h > 0.02 ? 1 : 0;
          fade *= share;
        }
        r = c.r * fade; g = c.g * fade; b = c.b * fade; a = fade;
      }
      for (let v = 0; v < 6; v++) {
        const k4 = (at + v) * 4;
        col[k4] = r; col[k4 + 1] = g; col[k4 + 2] = b; col[k4 + 3] = a;
      }
      part.attr.needsUpdate = true;
    }
  }
  /**
   * Repaints the line in the window ahead of `car`, and clears where the window has passed:
   * only that stretch is worked out again, into buffers that were made when the line was drawn.
   */
  let vPrev = null, tPrev = 0, accel = 0;
  function paintLine(car) {
    if (!ideal || !stationAt) return;
    const v0 = Math.hypot(car.vx, car.vz);
    const now = performance.now();
    if (vPrev !== null && now > tPrev) accel = clamp(accel * 0.6 + ((v0 - vPrev) / ((now - tPrev) / 1000)) * 0.4, -40, 40); // smoothed
    vPrev = v0;
    tPrev = now;
    const s0 = car.s;
    const look = clamp(BEHIND + v0 * 4.5, LOOK_MIN, LOOK_TOP);
    const grip = tyreGrip(car.wear); // worn tyres brake earlier: the line shows it
    const i0 = Math.floor(((((s0 - BEHIND) % length) + length) % length) / (length / ideal.n));
    const count = Math.min(Math.ceil((look + BEHIND) / (length / ideal.n)) + 1, ideal.n);
    if (paintedCount) paintSpan(paintedI0, paintedCount, s0, look, v0, lineSpec, grip, accel); // clear what has passed
    paintSpan(i0, count, s0, look, v0, lineSpec, grip, accel);
    paintedI0 = i0;
    paintedCount = count;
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
  meshes(startLine, new THREE.MeshBasicMaterial({ map: check.texture, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));

  const gantry = lambert('gantry');
  const line = track.frame(0);
  const feet = [-1, 1].map((side) => side * (line.w + track.run(0, side) + 1.2)); // clear of any apron
  const top = track.height(line, 0) + 7;
  for (const off of feet) {
    const [x, y, z] = at(0, off);
    const pillar = addF(new THREE.BoxGeometry(0.7, top + 0.7 - y, 0.7), gantry);
    pillar.position.set(x, (top + 0.7 + y) / 2, z);
    pillar.rotation.y = line.psi;
  }
  const [mx, , mz] = at(0, (feet[0] + feet[1]) / 2);
  const beam = addF(new THREE.BoxGeometry(feet[1] - feet[0] + 0.7, 1.4, 0.7), gantry);
  beam.position.set(mx, top, mz);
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
    uniforms: { high: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sunAt: { value: new THREE.Vector3(0, 0.1, 1).normalize() }, sunny: { value: 0 }, stars: { value: 0 } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    // a gradient from the horizon up; at the golden hour a low sun with its glow, at night stars
    fragmentShader: `uniform vec3 high, low, glow, sunAt; uniform float sunny, stars; varying vec3 v;
void main() {
  vec3 d = normalize(v);
  vec3 c = mix(low, high, smoothstep(0., .45, d.y));
  if (sunny > 0.) {
    float near = max(dot(d, sunAt), 0.);
    c += glow * (.3 * pow(near, 10.) + .45 * pow(near, 90.));
    c = mix(c, vec3(1., .94, .82), smoothstep(.9991, .9995, near));
  }
  if (stars > 0.) {
    // one in a few hundred of the sky's little cells holds a star, brighter or fainter
    float h = fract(sin(dot(floor(d * 330.), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    c += smoothstep(.996, 1., h) * smoothstep(.04, .35, d.y) * vec3(.85, .9, 1.) * stars;
  }
  gl_FragColor = vec4(c, 1.);
}`,
  }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  sky.userData.furniture = true;
  painters.push((p) => {
    sky.material.uniforms.high.value.set(p.sky);
    sky.material.uniforms.low.value.set(p.fog);
    sky.material.uniforms.sunny.value = p.sun ? 1 : 0;
    sky.material.uniforms.stars.value = p.lamps ?? 0;
    if (p.sun) sky.material.uniforms.glow.value.set(p.sun);
  });
  // ahead and a little left of the grid, not far above the houses
  const ahead = track.frame(0).psi + 0.45;
  const sunAt = sky.material.uniforms.sunAt.value.set(Math.sin(ahead), 0.13, Math.cos(ahead)).normalize();

  const kit = { scene, group, add, painters, canvasTexture, track, random, grass };
  if (data) streetScenery(kit, data);
  else ovalScenery(kit);
  // the Tokyo night has street lamps of its own
  if (!data?.landmarks?.some((l) => l.kind === 'tokyo')) streetLamps(kit);

  // Nothing solid may stand in the way: buildings and landmarks you drive through get the road's
  // corridor (inside the white lines, 0.3 to 4 m up) punched out of them.
  clearCorridor(group, track);

  return {
    sky,
    sunAt, // where the golden hour's sun stands
    get line() { return ideal; },
    /** Draws the line again for another kind of car (cars.js) or another weather, if it is another. */
    setCar(kind) {
      if (kind !== ideal.cls || ideal.wet !== Boolean(track.wet)) drawLine(kind);
    },
    setWet(on) {
      wetness.value = on ? 1 : 0;
    },
    /** 'full', 'braking' (just the yellow and red) or 'off'. */
    setLine(mode) {
      lineMode = mode;
      drawn.visible = mode !== 'off';
    },
    /** Repaints the line's colours in the window ahead of `car`: call it each frame while driving. */
    paintLine,
    setPalette(palette) {
      for (const paint of painters) paint(palette);
    },
    /** Takes the whole track out of the scene, to make room for another. */
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose(); // frees its instances' buffers
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
}

// Punches the road corridor out of every mesh that is not road furniture: a building the lap goes
// through is hollow along the road, a landmark's part that crosses it loses those triangles.
function clearCorridor(root, track) {
  const cells = new Map(); // the centreline every 2 m, hashed by 40 m cells
  for (let s = 0; s < track.length; s += 2) {
    const f = track.frame(s), p = track.point(s, 0);
    const key = `${Math.floor(p.x / 40)},${Math.floor(p.z / 40)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ x: p.x, z: p.z, y: p.y, psi: f.psi, half: f.w - track.margin });
  }
  const near = (x0, z0, x1, z1) => { // centreline samples whose road could reach this box
    const out = [];
    for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) {
      for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) {
        for (const c of cells.get(`${i},${j}`) ?? []) {
          if (c.x > x0 - 22 && c.x < x1 + 22 && c.z > z0 - 22 && c.z < z1 + 22) out.push(c);
        }
      }
    }
    return out;
  };
  const blocked = (x, y, z, c) => { // on the road: near the centre line, inside the white lines
    if ((x - c.x) ** 2 + (z - c.z) ** 2 > (c.half + 0.3) ** 2) return false;
    const dy = y - c.y;
    return dy > 0.25 && dy < 4.2;
  };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const triBlocked = (pos, ia, ib, ic, m) => {
    _a.set(pos.getX(ia), pos.getY(ia), pos.getZ(ia));
    _b.set(pos.getX(ib), pos.getY(ib), pos.getZ(ib));
    _c.set(pos.getX(ic), pos.getY(ic), pos.getZ(ic));
    if (m) { _a.applyMatrix4(m); _b.applyMatrix4(m); _c.applyMatrix4(m); }
    const x0 = Math.min(_a.x, _b.x, _c.x), x1 = Math.max(_a.x, _b.x, _c.x);
    const z0 = Math.min(_a.z, _b.z, _c.z), z1 = Math.max(_a.z, _b.z, _c.z);
    const cands = near(x0, z0, x1, z1);
    if (!cands.length) return false;
    for (const c of cands) { // cheap: is any sample's road within reach of this triangle's box?
      const dx = Math.max(x0 - c.x, 0, c.x - x1), dz = Math.max(z0 - c.z, 0, c.z - z1);
      if (dx * dx + dz * dz > (c.half + 0.6) * (c.half + 0.6)) continue;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4 - i; j++) {
        const k = 4 - i - j;
        if (blocked((_a.x * i + _b.x * j + _c.x * k) / 4, (_a.y * i + _b.y * j + _c.y * k) / 4, (_a.z * i + _b.z * j + _c.z * k) / 4, c)) return true;
      }
    }
    return false;
  };
  root.traverse((o) => {
    if (!o.isMesh && !o.isInstancedMesh) return;
    const g = o.geometry, pos = g?.getAttribute?.('position');
    if (!pos || o.userData.furniture || o.material?.map || o.material?.transparent) return;
    const idx = g.getIndex();
    const n = idx ? idx.count : pos.count;
    if (o.isInstancedMesh) { // drop any whole instance that stands in the way
      const M = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M);
        let bad = false;
        for (let t = 0; t < n && !bad; t += 3) {
          bad = triBlocked(pos, idx ? idx.getX(t) : t, idx ? idx.getX(t + 1) : t + 1, idx ? idx.getX(t + 2) : t + 2, M);
        }
        if (bad) { M.makeScale(0, 0, 0); o.setMatrixAt(i, M); }
      }
      o.instanceMatrix.needsUpdate = true;
      return;
    }
    const keep = [];
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = idx ? [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] : [t, t + 1, t + 2];
      if (!triBlocked(pos, a, b, c, null)) keep.push(a, b, c);
    }
    if (keep.length === n) return;
    const remap = new Int32Array(pos.count).fill(-1);
    const attrs = { position: [] };
    for (const name of Object.keys(g.attributes)) if (name !== 'position') attrs[name] = [];
    for (const v of keep) {
      if (remap[v] < 0) {
        remap[v] = attrs.position.length / 3;
        attrs.position.push(pos.getX(v), pos.getY(v), pos.getZ(v));
        for (const name of Object.keys(attrs)) {
          if (name === 'position') continue;
          const a = g.attributes[name];
          for (let k = 0; k < a.itemSize; k++) attrs[name].push(a.getComponent(v, k));
        }
      }
    }
    const g2 = new THREE.BufferGeometry();
    for (const [name, arr] of Object.entries(attrs)) g2.setAttribute(name, new THREE.Float32BufferAttribute(arr, name === 'position' ? 3 : g.attributes[name].itemSize));
    g2.setIndex(keep.map((v) => remap[v])); // a plain array: three picks the width
    o.geometry.dispose?.();
    o.geometry = g2;
  });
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
