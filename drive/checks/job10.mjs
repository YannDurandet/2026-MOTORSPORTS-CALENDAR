// Queue round 3, job 10 — buildings, tunnels, floating things. `node drive/checks/job10.mjs`.
//   1. the scene: no triangle in the road corridor (inside the white lines, 0.3 to 4 m up) on any
//      track - buildings and landmarks you drive through are hollow along the road (world.js
//      clearCorridor); the road's own furniture (kerbs, walls, gantries, lamps, tunnel roofs) is
//      marked and exempt
//   2. Rio: the terrain is opened at the tunnel portals (build-rio.py opens the ground a few
//      metres either side of each tunnel end), so no wall of terrain at the mouth
//   3. Paris and San Francisco: no footprint stands more than 1 m over the ground it is drawn on
//      (build-auckland.py building_list samples the grid corners under each footprint), and no
//      footprint sits inside another (doubled OSM outlines are dropped)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetTrack, makeOval } from '../public/js/track.js';
import { TRACKS, onMenu } from '../public/js/tracks.js';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

/* ---- 1. the scene on every track ---- */
// world.js needs a page's canvas, so stub the little it uses (as test.mjs does)
{
  const ctx = () => new Proxy({}, {
    get(t, p) {
      if (p === 'createImageData' || p === 'getImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (typeof p === 'string') return t[p] ?? (() => {});
      return undefined;
    },
    set(t, p, v) { t[p] = v; return true; },
  });
  const canvas = () => { const c = { width: 0, height: 0, style: {} }; c.getContext = () => (c._c ??= ctx()); return c; };
  globalThis.document = { createElement: (t) => (t === 'canvas' ? canvas() : { style: {}, setAttribute() {}, getContext: () => ctx() }), createElementNS: () => ({ style: {}, setAttribute() {} }), documentElement: { dataset: {}, style: {} }, querySelector: () => ({ content: '', dataset: {} }), querySelectorAll: () => [], addEventListener() {}, body: { classList: { toggle() {}, add() {}, remove() {} }, appendChild() {} } };
  globalThis.window = globalThis;
  globalThis.Path2D = class { addPath() {} };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

  const THREE = await import('three');
  const worldMod = await import('../public/js/world.js');

  // the centreline every 2 m, hashed by 40 m cells: { s, x, z, y, psi, half }
  const centreline = (track) => {
    const cells = new Map();
    for (let s = 0; s < track.length; s += 2) {
      const f = track.frame(s), p = track.point(s, 0);
      const key = `${Math.floor(p.x / 40)},${Math.floor(p.z / 40)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ s, x: p.x, z: p.z, y: p.y, psi: f.psi, half: f.w - track.margin });
    }
    const near = (x0, z0, x1, z1) => {
      const out = [];
      for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) {
        for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) {
          for (const c of cells.get(`${i},${j}`) ?? []) {
            if (c.x > x0 - 12 && c.x < x1 + 12 && c.z > z0 - 12 && c.z < z1 + 12) out.push(c);
          }
        }
      }
      return out;
    };
    return { cells, near };
  };

  let worst = 0;
  const fails = [];
  for (const id of onMenu()) {
    const spec = TRACKS[id];
    const data = spec.data ? readJson(`../public/${spec.data}`) : null;
    const track = data ? makeStreetTrack(data) : makeOval();
    const scene = new THREE.Scene();
    const world = worldMod.buildWorld(scene, track, { anisotropy: 1, data, cls: 'gt' });
    const cl = centreline(track);
    // a point stands in the way if it is inside the white lines and 0.3 to 4 m over the road,
    // and no other part of the lap drives over it (under a bridge)
    const hit = (x, y, z) => {
      const cands = cl.near(x - 25, z - 25, x + 25, z + 25);
      let best = null, bd = Infinity; // the nearest stretch of centre line: on the road means near it
      for (const c of cands) {
        const d = (c.x - x) ** 2 + (c.z - z) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      if (!best || bd > (best.half - 0.2) ** 2) return null;
      const dy = y - best.y;
      if (dy < 0.3 || dy > 4) return null;
      for (const q of cands) { // under another stretch of road (a bridge) is not on this one
        if (q !== best && (q.x - x) ** 2 + (q.z - z) ** 2 < (q.half + 3) ** 2 && q.y > y + 0.3) return null;
      }
      return { s: best.s, off: Math.sqrt(bd), dy };
    };
    let bad = 0, example = null;
    const M = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    scene.traverse((o) => {
      const g = o.geometry;
      if (!g?.getAttribute || !o.isMesh) return;
      if (o.material?.map || o.userData.furniture || o.material?.transparent) return; // tarmac, ground, kerbs, walls, gantries, lamps, overlays
      const pos = g.getAttribute('position');
      const idx = g.getIndex();
      const mats = o.isInstancedMesh ? Array.from({ length: o.count }, (_, i) => o.getMatrixAt(i, M.clone())) : [null];
      for (const m of mats) {
        const tri = (a, b, c) => {
          A.set(pos.getX(a), pos.getY(a), pos.getZ(a));
          B.set(pos.getX(b), pos.getY(b), pos.getZ(b));
          C.set(pos.getX(c), pos.getY(c), pos.getZ(c));
          if (m) { A.applyMatrix4(m); B.applyMatrix4(m); C.applyMatrix4(m); }
          const x0 = Math.min(A.x, B.x, C.x) - 25, x1 = Math.max(A.x, B.x, C.x) + 25;
          const z0 = Math.min(A.z, B.z, C.z) - 25, z1 = Math.max(A.z, B.z, C.z) + 25;
          if (!cl.near(x0, z0, x1, z1).length) return;
          for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4 - i; j++) {
            const k = 4 - i - j;
            const h = hit((A.x * i + B.x * j + C.x * k) / 4, (A.y * i + B.y * j + C.y * k) / 4, (A.z * i + B.z * j + C.z * k) / 4);
            if (h) { bad++; if (!example) example = `s=${h.s.toFixed(0)} off=${h.off.toFixed(1)} dy=${h.dy.toFixed(1)}`; return; }
          }
        };
        if (idx) for (let t = 0; t < idx.count; t += 3) tri(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
        else for (let t = 0; t < pos.count; t += 3) tri(t, t + 1, t + 2);
      }
    });
    worst = Math.max(worst, bad);
    if (bad) fails.push(`${id}: ${bad} triangles stand in the road corridor${example ? `, e.g. ${example}` : ''}`);
    console.log(`  ${id}: ${bad ? `${bad} IN THE WAY (${example})` : 'clear'}`);
    world.dispose?.();
  }
  assert.deepEqual(fails, [], 'triangles in the road corridor');
  console.log(`1. the scene: no triangle in the road corridor 0.3-4 m up on any of ${onMenu().length} tracks (worst ${worst})`);
}

/* ---- 2. Rio's tunnel portals: the ground is open at each mouth ---- */
{
  const data = readJson('../public/data/rio.json');
  const track = makeStreetTrack(data);
  const g = data.ground;
  const holes = new Set(g.holes);
  const cellAt = (x, z) => {
    const col = Math.min(Math.max(Math.floor((x - g.x0) / g.step), 0), g.cols - 2);
    const row = Math.min(Math.max(Math.floor((z - g.z0) / g.step), 0), g.rows - 2);
    return row * (g.cols - 1) + col;
  };
  let opened = 0;
  for (const { from, to, name } of track.tunnels) {
    for (const s of [from - 6, from, from + 6, to - 6, to, to + 6]) {
      const p = track.point(((s % track.length) + track.length) % track.length, 0);
      assert.ok(holes.has(cellAt(p.x, p.z)), `${name}: the terrain is not opened at s=${s.toFixed(0)} (portal ${from}-${to})`);
      opened++;
    }
    console.log(`  ${name} (${from}-${to} m): ground open at both portals`);
  }
  console.log(`2. rio: terrain opened at all ${opened} portal samples of ${track.tunnels.length} tunnels (${g.holes.length} hole cells)`);
}

/* ---- 3. Paris and San Francisco: nothing floats, nothing doubled ---- */
{
  const groundHeight = (g) => (x, z) => {
    const fx = Math.min(Math.max((x - g.x0) / g.step, 0), g.cols - 1.001);
    const fz = Math.min(Math.max((z - g.z0) / g.step, 0), g.rows - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
    return (g.y[j * g.cols + i] * (1 - a) * (1 - b) + g.y[j * g.cols + i + 1] * a * (1 - b)
         + g.y[(j + 1) * g.cols + i] * (1 - a) * b + g.y[(j + 1) * g.cols + i + 1] * a * b) / 10; // y is stored in decimetres
  };
  const inside = (ring, x, z) => { // ray casting, ring flat [x, z, ...]
    let c = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if ((ring[i + 1] > z) !== (ring[j + 1] > z)
          && x < (ring[j] - ring[i]) * (z - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) c = !c;
    }
    return c;
  };
  for (const id of ['paris', 'sanfrancisco']) {
    const data = readJson(`../public/data/${id}.json`);
    const g = data.ground, ground = groundHeight(g);
    let worst = 0, worstAt = null;
    const rings = [];
    for (const [base, , ring] of data.buildings) {
      const pts = [];
      for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], ring[i + 1]]);
      pts.push([pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]);
      // every grid corner under the footprint too, as building_list now samples them
      const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
      for (let c = Math.max(0, Math.floor((Math.min(...xs) - g.x0) / g.step) - 1); c <= Math.min(g.cols - 1, Math.ceil((Math.max(...xs) - g.x0) / g.step) + 1); c++) {
        for (let r = Math.max(0, Math.floor((Math.min(...zs) - g.z0) / g.step) - 1); r <= Math.min(g.rows - 1, Math.ceil((Math.max(...zs) - g.z0) / g.step) + 1); r++) {
          const x = g.x0 + c * g.step, z = g.z0 + r * g.step;
          if (inside(ring, x, z)) pts.push([x, z]);
        }
      }
      for (const [x, z] of pts) {
        const gAt = ground(x, z);
        if (gAt < (data.water ?? -1e9)) continue; // under water is not floating
        const float = base - gAt;
        if (float > worst) { worst = float; worstAt = [Math.round(x), Math.round(z)]; }
      }
      rings.push(pts);
    }
    assert.ok(worst <= 1, `${id}: a footprint stands ${worst.toFixed(2)} m over the ground at ${worstAt}`);
    // no footprint inside another: bboxes overlap and every corner of one is inside the other
    const boxes = rings.map((pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]);
    let doubled = 0;
    for (let i = 0; i < rings.length; i++) {
      for (let j = 0; j < rings.length; j++) {
        if (i === j) continue;
        const [ax0, az0, ax1, az1] = boxes[i], [bx0, bz0, bx1, bz1] = boxes[j];
        if (ax0 < bx0 - 0.5 || ax1 > bx1 + 0.5 || az0 < bz0 - 0.5 || az1 > bz1 + 0.5) continue; // i not inside j's box
        if (rings[i].every(([x, z]) => inside(data.buildings[j][2], x, z))) { doubled++; break; }
      }
    }
    assert.equal(doubled, 0, `${id}: ${doubled} footprints sit inside another`);
    console.log(`3. ${id}: worst float ${worst.toFixed(2)} m (<= 1), ${doubled} footprints inside another, ${data.buildings.length} footprints`);
  }
}

console.log('job 10 ok');
