// Queue round 3, job 11 — the Formula car's right side. `node drive/checks/job11.mjs`.
// Mirrored parts are built as `side * x` with side -1, which flips the triangle winding, so the
// smoothed normals point inwards and the whole right side shades wrong. The fix: faced() in
// shapes.js recognises a part as the x-mirror of one already built and reuses it mirrored, so
// every mirrored pair's normals mirror each other. This builds every car and checks exactly that.
import assert from 'node:assert/strict';
import { CARS } from '../public/js/cars.js';

// car.js needs a page's canvas for its decals, so stub the little it uses (as test.mjs does)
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
const { buildCar } = await import('../public/js/car.js');

// Positions mirror exactly (x is negated in IEEE), so corner keys are exact; smoothed normals
// are copied mirrored, so they agree exactly too — compare with a small tolerance anyway.
const ckey = (c) => c[0] + ',' + c[1] + ',' + c[2];
const NEPS = 0.03;
for (const cls of Object.keys(CARS)) {
  const car = buildCar({ cls });
  // every paint-carrying triangle in the car, whatever mesh it is in: a mirrored pair can sit
  // in two meshes (the two wheels, say)
  const tris = [];
  car.group.traverse((o) => {
    const g = o.geometry;
    if (!o.isMesh || !g?.getAttribute || !g.getAttribute('paint')) return;
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), paint = g.getAttribute('paint');
    for (let i = 0; i + 2 < pos.count; i += 3) tris.push({
      v: [0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]),
      n: [0, 1, 2].map((k) => [nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k)]),
      p: paint.getX(i),
    });
  });
  // far off it is one plain shape and its lights, and back near it is all there again
  const meshes = () => { let n = 0; car.group.traverse((o) => { if (o.isMesh) n++; }); return n; };
  const full = meshes();
  car.setFar(true);
  assert.ok(cls === 'bike' ? meshes() === full : meshes() <= 3, `${cls}: ${meshes()} meshes far off`);
  car.setFar(false);
  assert.equal(meshes(), full, `${cls}: something went missing far off`);
  // and every triangle faces the way its normals say: a mirrored one with its corners in the old
  // order is inside out, which drew the right side dull and the tyres grey
  const insideOut = tris.filter(({ v, n }) => {
    const u = v[1].map((x, k) => x - v[0][k]), w = v[2].map((x, k) => x - v[0][k]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    return f[0] * n[0][0] + f[1] * n[0][1] + f[2] * n[0][2] < 0;
  });
  assert.equal(insideOut.length, 0, `${cls}: ${insideOut.length} triangles are inside out`);
  // group triangles into connected parts (sharing a corner); a part built mirrored (`side * x`)
  // appears as two parts whose corner sets are exact x-negations of each other
  const byCorner = new Map();
  const addTo = (map, key, t) => { const l = map.get(key); if (l) l.push(t); else map.set(key, [t]); };
  for (const t of tris) for (const c of t.v) addTo(byCorner, ckey(c), t);
  const compOf = new Map();
  const comps = [];
  for (const t of tris) {
    if (compOf.has(t)) continue;
    const comp = []; const stack = [t]; compOf.set(t, comps.length);
    while (stack.length) {
      const u = stack.pop(); comp.push(u);
      for (const c of u.v) for (const w of (byCorner.get(ckey(c)) || [])) if (!compOf.has(w)) { compOf.set(w, comps.length); stack.push(w); }
    }
    comps.push(comp);
  }
  // pair each part with the part holding its x-negated corners
  const cornerSet = (comp) => [...new Set(comp.flatMap((t) => t.v.map(ckey)))].sort().join(';');
  const negSet = (comp) => [...new Set(comp.flatMap((t) => t.v.map((c) => ckey([-c[0], c[1], c[2]]))))].sort().join(';');
  const bySet = new Map();
  comps.forEach((comp, i) => { const k = cornerSet(comp); if (!bySet.has(k)) bySet.set(k, i); });
  const near = (a, b) => Math.abs(a - b) <= NEPS;
  let pairs = 0, wrong = 0, example = null;
  comps.forEach((comp, i) => {
    const other = bySet.get(negSet(comp));
    if (other === undefined || other === i) return; // not a mirrored pair of parts
    const byCornerB = new Map();
    for (const t of comps[other]) for (const c of t.v) addTo(byCornerB, ckey(c), t);
    const match = (t, u) => {
      if (t.p !== u.p) return false;
      const used = [false, false, false];
      for (const [ci, c] of t.v.entries()) {
        const mc = [-c[0], c[1], c[2]];
        let ok = false;
        for (let k = 0; k < 3; k++) {
          if (used[k]) continue;
          if (Math.abs(u.v[k][0] - mc[0]) > 1e-9 || Math.abs(u.v[k][1] - mc[1]) > 1e-9 || Math.abs(u.v[k][2] - mc[2]) > 1e-9) continue;
          if (near(u.n[k][0], -t.n[ci][0]) && near(u.n[k][1], t.n[ci][1]) && near(u.n[k][2], t.n[ci][2])) { used[k] = true; ok = true; break; }
        }
        if (!ok) return false;
      }
      return true;
    };
    for (const t of comp) {
      const cands = (byCornerB.get(ckey([-t.v[0][0], t.v[0][1], t.v[0][2]])) || []).filter((u) =>
        (byCornerB.get(ckey([-t.v[1][0], t.v[1][1], t.v[1][2]])) || []).includes(u) &&
        (byCornerB.get(ckey([-t.v[2][0], t.v[2][1], t.v[2][2]])) || []).includes(u));
      if (!cands.length) continue;
      pairs++;
      if (!cands.some((u) => match(t, u))) {
        wrong++;
        if (!example) example = `at ${t.v[0].map((v) => v.toFixed(2))} normal ${t.n[0].map((v) => v.toFixed(2))}`;
      }
    }
  });
  assert.ok(pairs >= 100, `${cls}: only ${pairs} mirrored triangles found — the test is not looking at mirrored parts`);
  assert.equal(wrong, 0, `${cls}: ${wrong} triangles have a mirror corner but non-mirrored normals${example ? `, e.g. ${example}` : ''}`);
  console.log(`  ${cls}: ${pairs} mirrored triangles in mirrored part-pairs, all normals mirror (${wrong} wrong)`);
  car.group.traverse((o) => { o.geometry?.dispose?.(); });
}

console.log('job 11 ok');
