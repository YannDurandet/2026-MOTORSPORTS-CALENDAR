// The Sky Tower, taken as it is from durandet.studio (next/tower.js): built from its published
// dimensions (12 m shaft, 8 raked legs, 33 m deck, 90 m mast in five tubes) and the level heights
// in OpenStreetMap. tower(put) calls put(geometry, part) with the tower standing on the origin.
import * as THREE from 'three';
export const CONCRETE = 8.1, PANEL = 8.3, GLASS = 8.5, LOUVRE = 8.7, STEEL = 8.9;

const strip = (r0, y0, r1, y1, n) => {                       // one ring of a turned shape, with true normals
  const v = [], m = [], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l;
  for (let i = 0; i < n; i++) { const [a, b] = [i, i + 1].map((k) => k / n * Math.PI * 2), P = (r, y, t) => [Math.cos(t) * r, y, Math.sin(t) * r], N = (t) => [Math.cos(t) * nr, ny, Math.sin(t) * nr];
    v.push(...P(r0, y0, a), ...P(r1, y1, a), ...P(r1, y1, b), ...P(r0, y0, a), ...P(r1, y1, b), ...P(r0, y0, b)); m.push(...N(a), ...N(a), ...N(b), ...N(a), ...N(b), ...N(b)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(m, 3)); return g;
};
export function tower(put) {
  const turn = (id, pts, n = 72) => { for (let i = 1; i < pts.length; i++) put(strip(...pts[i - 1], ...pts[i], n), id); };
  const rod = (a, b, r0, r1, id, n = 6) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), n, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate(...a.clone().add(b).multiplyScalar(.5)); put(g, id); };
  const at = (r, y, t) => new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r), round = (n, f, o = 0) => { for (let i = 0; i < n; i++) f((i + o) / n * Math.PI * 2, i); };
  const slab = (r0, r1, y0, y1, id) => turn(id, [[r0, y0], [r1, y0], [r1, y1], [r0, y1], [r0, y0]]);
  // shaft, legs and the collar that clamps them
  turn(CONCRETE, [[6, 0], [6, 160]]);
  round(8, (t) => { rod(at(15.5, -4, t), at(8.6, 34, t), 1.7, 1.6, CONCRETE, 16); rod(at(8.4, 38, t), at(5.2, 56, t), 1.75, 1.3, CONCRETE, 16); }, .5);
  turn(CONCRETE, [[6, 31], [9.6, 31.4], [10.5, 32], [9.4, 40], [6, 40.6]]);
  // fins carrying the pod
  round(8, (t) => { const s = new THREE.Shape([[5.8, 136], [6.3, 138], [7.4, 148], [10.2, 159.4], [5.8, 159.4]].map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(s, { depth: .5, bevelEnabled: false }).translate(0, 0, -.25); put(g.rotateY(-t), CONCRETE); }, .5);
  // lower drum: white aluminium, a dark louvred band, white again
  turn(PANEL, [[6, 158.8], [9.9, 159.4], [10.3, 162], [10.7, 168.4]]); turn(LOUVRE, [[10.62, 168.4], [10.72, 175]]); turn(PANEL, [[10.8, 175], [10.8, 178.6], [10.2, 179]]);
  // main pod: three glazed decks stepping outwards
  turn(GLASS, [[10.1, 179], [11.4, 183]]); round(24, (t) => rod(at(10.8, 178.6, t), at(13, 183.2, t), .16, .16, STEEL));
  slab(11, 13.6, 183, 183.7, STEEL); turn(GLASS, [[12.4, 183.7], [13.9, 187]]);
  slab(13.5, 16.3, 187, 187.8, STEEL); slab(16.1, 16.3, 187.8, 189, STEEL); turn(GLASS, [[14.6, 187.8], [16, 191.8]]); turn(PANEL, [[16, 191.8], [16.2, 192.6], [13, 194], [9, 194.8]]);
  // the walk round the outside
  slab(18.2, 19.4, 191.3, 192.5, STEEL); round(36, (t) => { rod(at(15.6, 192, t), at(18.4, 192, t), .2, .16, STEEL); rod(at(15.4, 189.4, t), at(18.6, 191.6, t), .1, .1, STEEL, 4); rod(at(19.2, 192.4, t), at(18.7, 196, t), .07, .06, STEEL, 4); });
  slab(18.64, 18.76, 195.95, 196.1, STEEL); round(8, (t) => rod(at(9, 195.5, t), at(18.6, 196, t), .08, .08, STEEL, 4), .5);
  // upper drum and the Sky Deck under its brim
  turn(PANEL, [[8.6, 194.6], [8.2, 199], [7.6, 206], [7.2, 212.6]]); slab(7, 9.4, 212.6, 213.3, STEEL); slab(9.3, 9.45, 213.3, 214.4, STEEL);
  turn(GLASS, [[8.3, 213.3], [9.4, 218.6]]); turn(STEEL, [[9.3, 218.6], [11.7, 217.6], [12.1, 218.2], [11.8, 219.2], [6, 221]]); round(20, (t) => rod(at(9.2, 213.8, t), at(11.6, 217.8, t), .08, .08, STEEL, 4));
  turn(PANEL, [[5.4, 220.6], [4.6, 226]]); turn(STEEL, [[4.6, 225.6], [6.3, 225.2], [6.6, 225.8], [6.2, 226.6], [2.2, 227.6]]);
  // mast: five tubes, a platform where each one starts, and the aerials
  const tube = (r, y0, y1) => turn(STEEL, [[r, y0], [r, y1]], 20), deck = (r, y) => { slab(.3, r, y, y + .35, STEEL); slab(r - .1, r, y + .9, y + 1.05, STEEL); turn(STEEL, [[r * .4, y - 1.4], [r, y]], 20); };
  tube(2, 227, 246); tube(1.5, 246, 268); tube(1.1, 268, 285); tube(.75, 285, 300); tube(.32, 300, 328);
  deck(3, 267); deck(2.5, 284); deck(1.9, 299);
  round(6, (t) => { for (let y = 246; y < 265; y += 2.4) { rod(at(1.4, y, t), at(2.7, y, t), .07, .07, STEEL, 4); } rod(at(2.7, 245, t), at(2.7, 265, t), .11, .11, STEEL, 4); });
  round(4, (t) => { rod(at(1.8, 274, t), at(1.8, 283, t), .1, .1, STEEL, 4); for (let y = 275; y < 283; y += 2.6) rod(at(1, y, t), at(1.8, y, t), .06, .06, STEEL, 4); rod(at(2.4, 284.6, t), at(3.9, 286.6, t), .07, .06, STEEL, 4); rod(at(1.3, 288, t), at(1.3, 296, t), .1, .1, STEEL, 4); });
  for (let y = 303; y < 325; y += 2.6) for (const t of [0, Math.PI / 2]) rod(at(1.25, y, t), at(-1.25, y, t), .06, .06, STEEL, 4);
}
