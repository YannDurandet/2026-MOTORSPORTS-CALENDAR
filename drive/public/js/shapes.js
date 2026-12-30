// The shapes the cars are made of: lists of triangles [a, b, c, paint] with points as [x, y, z]
// in metres, nose toward +z and +x the car's left, gathered into one geometry that keeps a paint
// number per vertex. Shared by the open-wheeler (car.js) and the closed cars (closed.js).
import * as THREE from 'three';

// the paints every car is made with; car.js holds their colours and finishes
export const [BODY, ACCENT, DARK, TYRE, HUB, HELMET, GLASS, METAL, LAMP, LIGHT] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/* ---- shapes are lists of triangles [a, b, c, paint], with points as [x, y, z] ---- */

export const quad = (a, b, c, d, paint) => [[a, b, c, paint], [a, c, d, paint]];

export const span = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

// a surface of n by m cells; point(i, j) gives the corners, paint may depend on the cell
export function grid(n, m, point, paint) {
  const tris = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const colour = typeof paint === 'function' ? paint(i, j) : paint;
      tris.push(...quad(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1), colour));
    }
  }
  return tris;
}

// a skin over a run of closed rings, and the fan that closes one
export const skin = (rings, paint) => grid(rings.length - 1, rings[0].length, (i, j) => rings[i][j % rings[0].length], paint);
export function cap(ring, paint) {
  const mid = [0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
  return ring.map((p, j) => [mid, p, ring[(j + 1) % ring.length], paint]);
}

// a ring facing z: n = 2 is an ellipse, higher is squarer
export const oval = (x, y, z, a, b, n = 2, count = 12) => Array.from({ length: count }, (_, k) => {
  const c = Math.cos((k / count) * Math.PI * 2), s = Math.sin((k / count) * Math.PI * 2);
  return [x + a * Math.sign(c) * Math.abs(c) ** (2 / n), y + b * Math.sign(s) * Math.abs(s) ** (2 / n), z];
});

// an egg shape about (x, y, z) with half sizes (a, b, c)
export const ball = ([x, y, z], [a, b, c], paint, down = 8, round = 12) => grid(down, round, (i, j) => {
  const v = (Math.PI * i) / down, u = (Math.PI * 2 * j) / round;
  return [x + a * Math.sin(v) * Math.sin(u), y + b * Math.cos(v), z + c * Math.sin(v) * Math.cos(u)];
}, paint);

// a flat face with a hole in it, both facing z
export function holed(outline, hole, paint) {
  const flat = (ring) => ring.map(([x, y]) => new THREE.Vector2(x, y));
  const points = [...outline, ...hole];
  return THREE.ShapeUtils.triangulateShape(flat(outline), [flat(hole)]).map((f) => [...f.map((i) => points[i]), paint]);
}

// a flat outline of [u, v] given a thickness; place(u, v, w) puts it in the car
export function plate(outline, place, thick, paint) {
  const at = (i, w) => place(outline[i][0], outline[i][1], w);
  const faces = THREE.ShapeUtils.triangulateShape(outline.map(([u, v]) => new THREE.Vector2(u, v)), []);
  const tris = [];
  for (const w of [thick / 2, -thick / 2]) for (const [a, b, c] of faces) tris.push([at(a, w), at(b, w), at(c, w), paint]);
  outline.forEach((_, i) => {
    const j = (i + 1) % outline.length;
    tris.push(...quad(at(i, thick / 2), at(j, thick / 2), at(j, -thick / 2), at(i, -thick / 2), paint));
  });
  return tris;
}

export function solid(geometry, paint) {
  const p = (geometry.index ? geometry.toNonIndexed() : geometry).attributes.position;
  const point = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
  return Array.from({ length: p.count / 3 }, (_, t) => [point(3 * t), point(3 * t + 1), point(3 * t + 2), paint]);
}

// a bar along a smooth curve through the points, `wide` and `tall` being its level and upright half sizes
export function bar(points, wide, tall, paint, sides = 8, steps = points.length > 2 ? 12 : 1) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const sky = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(), up = new THREE.Vector3();
  const rings = span(0, 1, steps).map((t) => {
    const at = curve.getPointAt(t), along = curve.getTangentAt(t);
    across.crossVectors(along, sky).normalize();
    up.crossVectors(across, along).normalize();
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      return at.clone().addScaledVector(across, Math.cos(a) * wide).addScaledVector(up, Math.sin(a) * tall).toArray();
    });
  });
  return skin(rings, paint);
}

// a point on an upside-down aerofoil: u along the chord, face +1 on top and -1 underneath.
// A section is [x, y, z] of its leading edge, the chord, and how far the back is tipped up.
export function foil([x, y, z, chord, angle], u, face) {
  const thick = 0.5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
  const v = (face * thick - 0.32 * u * (1 - u)) * chord, d = u * chord;
  return [x, y + d * Math.sin(angle) + v * Math.cos(angle), z - d * Math.cos(angle) + v * Math.sin(angle)];
}
export const CHORD = [0, 0.04, 0.14, 0.32, 0.56, 0.8, 1];
export function wing(sections, paint) {
  const rings = sections.map((s) => [...CHORD.map((u) => foil(s, u, 1)), ...CHORD.slice(1, -1).reverse().map((u) => foil(s, u, -1))]);
  return [...skin(rings, paint), ...cap(rings[0], paint), ...cap(rings.at(-1), paint)];
}

// smooth curves through rows of [z, a, b, …], listed from the back
export function spline(rows) {
  const slope = (i, k) => {
    const p = rows[Math.max(i - 1, 0)], n = rows[Math.min(i + 1, rows.length - 1)];
    return (n[k] - p[k]) / (n[0] - p[0]);
  };
  return (z) => {
    let i = 0;
    while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
    const a = rows[i], b = rows[i + 1], h = b[0] - a[0];
    const t = Math.min(1, Math.max(0, (z - a[0]) / h)), t2 = t * t, t3 = t2 * t;
    return a.slice(1).map((v, j) => (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * h * slope(i, j + 1)
      + (3 * t2 - 2 * t3) * b[j + 1] + (t3 - t2) * h * slope(i + 1, j + 1));
  };
}

/* ---- from triangles to geometry ---- */

// Normals are shared where the surface bends gently and split where it folds.
export function smooth(tris) {
  const faces = [];
  for (const [a, b, c, paint] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...n);
    if (size > 1e-9) faces.push({ points: [a, b, c], n, size, paint });
  }
  const key = ([x, y, z]) => `${Math.round(x * 1e4)} ${Math.round(y * 1e4)} ${Math.round(z * 1e4)}`;
  const meeting = new Map();
  for (const face of faces) {
    for (const p of face.points) {
      const k = key(p);
      if (!meeting.has(k)) meeting.set(k, []);
      meeting.get(k).push(face);
    }
  }
  return faces.map((face) => [face.points.map((p) => {
    const sum = [0, 0, 0];
    for (const other of meeting.get(key(p))) {
      const same = face.n[0] * other.n[0] + face.n[1] * other.n[1] + face.n[2] * other.n[2];
      if (same > 0.7 * face.size * other.size) for (let k = 0; k < 3; k++) sum[k] += other.n[k];
    }
    const length = Math.hypot(...sum);
    return { p, n: sum.map((x) => x / length) };
  }), face.paint]);
}

// Paints what lies where f(point) > 0, cutting the triangles that cross, so livery lines are sharp.
export function repaint(faces, f, paint) {
  const out = [];
  for (const [corners, old] of faces) {
    const inside = corners.map((c) => f(c.p) > 0);
    const count = inside.filter(Boolean).length;
    if (count === 0 || count === 3) {
      out.push([corners, count ? paint : old]);
      continue;
    }
    const lone = inside.indexOf(count === 1);
    const [a, b, c] = [0, 1, 2].map((k) => corners[(lone + k) % 3]);
    const cut = (from, to) => {
      const t = f(from.p) / (f(from.p) - f(to.p));
      const mix = (x, y) => x.map((v, k) => v + (y[k] - v) * t);
      return { p: mix(from.p, to.p), n: mix(from.n, to.n) };
    };
    const ab = cut(a, b), ac = cut(a, c);
    const alone = inside[lone] ? paint : old, rest = inside[lone] ? old : paint;
    out.push([[a, ab, ac], alone], [[ab, b, c], rest], [[ab, c, ac], rest]);
  }
  return out;
}

// Smoothing a part is most of the work of building a car, and a grid of forty is forty of the
// same one: each part is worked out once and kept, under a fingerprint of its triangles.
const worked = new Map();
function fingerprint(tris, livery) {
  // each triangle as a set of its corners, the part as a set of its triangles: winding and
  // order do not matter, so a mirrored rebuild hashes differently only in the sign of x
  // the part as its set of corners (rounded to a micrometre — a mirrored rebuild can differ in
  // the last float bits, and rounding is exact under x-negation) plus its paint multiset:
  // connectivity does not matter, so a mirrored rebuild hashes as the x-negation of the part
  // already built even if its triangulation picked different diagonals
  const canon = [...new Set(tris.flatMap(([a, b, c]) => [a, b, c].map((q) => q.map((x) => Math.round(x * 1e6)).join(','))))].sort().join(';')
    + '|' + tris.map((t) => t[3]).sort().join(',');
  let a = 2166136261, b = 5381;
  for (let i = 0; i < canon.length; i++) {
    const ch = canon.charCodeAt(i);
    a = Math.imul(a ^ ch, 16777619);
    b = (Math.imul(b, 33) + ch) | 0;
  }
  return `${tris.length} ${a} ${b}${livery.map(([f, paint]) => ` ${paint} ${f}`).join('')}`;
}
function faced(tris, livery) {
  const key = fingerprint(tris, livery);
  let part = worked.get(key);
  if (part) return part;
  // a part built mirrored (`side * x` with side -1) is the x-negation of one already built:
  // reuse that one mirrored, so a mirrored pair's normals mirror each other
  const mirrored = worked.get(fingerprint(tris.map(([a, b, c, p]) => [[-a[0], a[1], a[2]], [-b[0], b[1], b[2]], [-c[0], c[1], c[2]], p]), livery));
  if (mirrored) {
    const position = new Float32Array(mirrored.position), normal = new Float32Array(mirrored.normal);
    for (let i = 0; i < position.length; i += 3) position[i] = -position[i];
    for (let i = 0; i < normal.length; i += 3) normal[i] = -normal[i];
    const paint = new Float32Array(mirrored.paint);
    // a mirror turns every triangle inside out: swap two of its corners to face it outwards again
    for (let t = 0; t < paint.length; t += 3) {
      for (const [all, n] of [[position, 3], [normal, 3], [paint, 1]]) {
        for (let k = 0; k < n; k++) [all[(t + 1) * n + k], all[(t + 2) * n + k]] = [all[(t + 2) * n + k], all[(t + 1) * n + k]];
      }
    }
    part = { position, normal, paint };
    worked.set(key, part);
    return part;
  }
  let faces = smooth(tris);
  for (const [f, paint] of livery) faces = repaint(faces, f, paint);
  const corners = faces.length * 3;
  part = { position: new Float32Array(corners * 3), normal: new Float32Array(corners * 3), paint: new Float32Array(corners) };
  faces.forEach(([three, paint], i) => three.forEach(({ p, n }, j) => {
    part.position.set(p, (i * 3 + j) * 3);
    part.normal.set(n, (i * 3 + j) * 3);
    part.paint[i * 3 + j] = paint;
  }));
  worked.set(key, part);
  return part;
}

// Collects parts into one geometry, each smoothed on its own. `livery` is [f, paint] pairs.
export function sculpt() {
  const parts = [];
  let count = 0;
  return {
    /** Corners so far. */
    get count() {
      return count;
    },
    add(tris, ...livery) {
      const part = faced(tris, livery);
      parts.push(part);
      count += part.paint.length;
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['paint', 1]]) {
        const all = new Float32Array(count * size); // its own copy: some are bent out of shape later
        let at = 0;
        for (const part of parts) {
          all.set(part[name], at);
          at += part[name].length;
        }
        g.setAttribute(name, new THREE.BufferAttribute(all, size));
      }
      return g;
    },
  };
}

// turned about the axle: the profile is [distance out along it, radius]
export const turned = (side, profile, steps, paint) => grid(steps, profile.length - 1, (i, j) => {
  const a = (i / steps) * Math.PI * 2, [x, r] = profile[j];
  return [side * x, r * Math.cos(a), r * Math.sin(a)];
}, paint);
