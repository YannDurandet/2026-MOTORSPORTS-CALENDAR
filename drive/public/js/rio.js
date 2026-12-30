// The Rio lap's landmarks: the sand and the wave-paved promenade of Copacabana with its palms,
// and on the skyline Sugarloaf in the bay and the Christ statue on the Corcovado.
// data/rio.json says where each stands (tools/build-rio.py); they are drawn by hand and
// simplified, they are not survey drawings.
import * as THREE from 'three';
import { seen, pointsOf } from './paris.js';

export const RIO_LANDMARKS = { beach, sugarloaf, christ };

/* ---- the beach: sand, the calçadão's waves, and the palms ---- */

function fill(kit, ring, texture, lift) {
  const { add } = kit;
  const pts = pointsOf(ring);
  const faces = THREE.ShapeUtils.triangulateShape(pts, []);
  const pos = [], uv = [];
  for (const face of faces) {
    for (const i of face) {
      const p = pts[i];
      pos.push(p.x, kit.ground(p.x, p.y) + lift, p.y);
      uv.push(p.x / 16, p.y / 16);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  add(g, new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
}

function beach(kit, { ring, pave, at }) {
  const { painters, canvasTexture } = kit;
  // pale sand with a little grain
  const sand = canvasTexture(128, 128, true);
  painters.push((p) => {
    const { ctx, texture } = sand;
    ctx.fillStyle = p.sand;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(0, 0, 0, .07)';
    for (let i = 0; i < 240; i++) ctx.fillRect((i * 53) % 128, (i * 97) % 128, 2, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, .10)';
    for (let i = 0; i < 120; i++) ctx.fillRect((i * 71) % 128, (i * 31) % 128, 2, 1);
    texture.needsUpdate = true;
  });
  // the calçadão: black and white waves, as at Lisbon
  const wave = canvasTexture(256, 256, true);
  painters.push((p) => {
    const { ctx, texture } = wave;
    ctx.fillStyle = p.portland;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = p.wave;
    for (let row = 0; row < 4; row++) {
      ctx.beginPath();
      for (let px = 0; px <= 256; px += 4) ctx.lineTo(px, row * 64 + 14 * Math.sin((px / 256) * Math.PI * 4));
      for (let px = 256; px >= 0; px -= 4) ctx.lineTo(px, row * 64 + 30 + 14 * Math.sin((px / 256) * Math.PI * 4));
      ctx.fill();
    }
    texture.needsUpdate = true;
  });
  fill(kit, ring, sand.texture, 0.14);
  fill(kit, pave, wave.texture, 0.2);
  palms(kit, at);
}

// Tall date palms along the promenade: [x, y, z, height] four at a time (as at San Francisco).
function palms(kit, at) {
  const trunks = [], crowns = [];
  for (let i = 0; i < at.length; i += 4) {
    const [x, y, z, h] = at.slice(i, i + 4);
    trunks.push([x, y, z, h]);
    crowns.push([x, y + h, z, 1]);
  }
  // nine fronds, each rising and then drooping, and a knot of them at the head
  const fronds = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const rib = [[0, 0, 0.1], [1.3, 0.7, 0.55], [2.6, 0.55, 0.42], [3.7, -0.5, 0.02]]; // out, up, half width
    for (let j = 0; j + 1 < rib.length; j++) {
      const [r0, y0, w0] = rib[j], [r1, y1, w1] = rib[j + 1];
      const corner = (r, y, w) => [c * r - s * w, y + (k % 2) * 0.25, s * r + c * w];
      fronds.push(...corner(r0, y0, -w0), ...corner(r0, y0, w0), ...corner(r1, y1, w1), ...corner(r0, y0, -w0), ...corner(r1, y1, w1), ...corner(r1, y1, -w1));
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(fronds, 3));
  crown.computeVertexNormals();
  const paint = (key, material) => {
    kit.painters.push((p) => material.color.set(p[key]));
    return material;
  };
  const set = (geometry, material, places, tall) => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    const dummy = new THREE.Object3D();
    places.forEach(([x, y, z, k], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = i * 2.4;
      dummy.scale.set(1, tall ? k : 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    kit.group.add(mesh);
  };
  set(new THREE.CylinderGeometry(0.24, 0.34, 1, 7).translate(0, 0.5, 0), paint('trunk', new THREE.MeshLambertMaterial()), trunks, true);
  set(crown, paint('tree', new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })), crowns, false);
  set(new THREE.SphereGeometry(0.55, 8, 6), paint('trunk', new THREE.MeshLambertMaterial()), crowns, false);
}

/* ---- Sugarloaf and the Morro da Urca, rising out of the bay ---- */

function sugarloaf(kit, { x, z, other }) {
  const made = seen(kit, { fog: false, haze: 0.35 });
  const peak = (px, pz, profile) => {
    const lathe = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 14);
    lathe.translate(px, 0, pz);
    made.into('rock', lathe);
  };
  // Pão de Açúcar, 396 m in life, and beside it the lower Morro da Urca
  peak(x, z, [[2, 0], [58, 0], [54, 60], [42, 160], [24, 280], [10, 350], [0, 396]]);
  peak(other[0], other[2], [[2, 0], [46, 0], [44, 50], [30, 120], [12, 200], [0, 232]]);
  made.build();
}

/* ---- the Christ statue on the Corcovado, on the skyline ---- */

function christ(kit, { x, y, z }) {
  const made = seen(kit, { fog: false, haze: 0.5 });
  made.into('portland', new THREE.BoxGeometry(12, 9, 12).translate(x, y + 4.5, z)); // the pedestal
  made.into('portland', new THREE.CylinderGeometry(2.1, 3.6, 26, 8).translate(x, y + 22, z)); // the robe
  made.into('portland', new THREE.SphereGeometry(2.2, 10, 8).translate(x, y + 37, z)); // the head
  made.into('portland', new THREE.BoxGeometry(30, 3.4, 2.4).translate(x, y + 34.5, z)); // the arms, out wide
  made.build();
}
