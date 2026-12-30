// The Wellington lap's landmarks: the Carter Fountain out in Oriental Bay, the yachts off the boat
// sheds, the Norfolk pines along Oriental Parade, the Embassy Theatre's sign, and on top of Mount
// Victoria the lookout and the Byrd memorial. data/wellington.json says where each stands
// (tools/build-wellington.py); they are drawn by hand and simplified, they are not survey drawings.
import * as THREE from 'three';
import { block, solidColours } from './domain.js';

export const WELLINGTON_LANDMARKS = { carter, yachts, pines, embassy, lookout, byrd };

// many of one shape, each where `set` puts it
function many(kit, geometry, key, list, set, flat = false) {
  const material = new THREE.MeshLambertMaterial({ flatShading: flat, side: THREE.DoubleSide });
  kit.painters.push((p) => material.color.set(p[key]));
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  const dummy = new THREE.Object3D();
  list.forEach((item, i) => {
    dummy.position.set(0, 0, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    set(dummy, item);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  kit.group.add(mesh);
}

// The Carter Fountain: a ring on the water and its plume, 16 m up, with a few lower jets round it.
function carter(kit, { x, z }) {
  const made = solidColours(kit);
  made.into('concrete', new THREE.CylinderGeometry(6, 6.6, 1.2, 14).translate(x, 0.5, z));
  made.into('silver', new THREE.CylinderGeometry(1.2, 1.8, 1.6, 8).translate(x, 1.6, z));
  made.build();
  const spray = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
  kit.painters.push((p) => spray.color.set(p.line.go).lerp(new THREE.Color(p.lit), 0.6));
  const jet = (px, pz, tall, foot, head) => {
    const g = new THREE.CylinderGeometry(head, foot, tall, 9, 4, true);
    g.translate(px, 1.6 + tall / 2, pz);
    kit.add(g, spray);
    const top = new THREE.IcosahedronGeometry(head * 1.5, 1).translate(px, 1.6 + tall, pz);
    kit.add(top, spray);
  };
  jet(x, z, 15, 0.5, 1.6);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    jet(x + 4 * Math.cos(a), z + 4 * Math.sin(a), 5.5, 0.18, 0.7);
  }
}

// Yachts at their moorings: [x, z, which way] three at a time.
function yachts(kit, { at }) {
  const list = [];
  for (let i = 0; i < at.length; i += 3) list.push(at.slice(i, i + 3));
  // a hull that comes to a point at the bow, seen from above, 7 m long
  const deck = new THREE.Shape([[-1.1, -3], [1.1, -3], [1.3, 0], [0.8, 2.6], [0, 4], [-0.8, 2.6], [-1.3, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
  const hull = new THREE.ExtrudeGeometry(deck, { depth: 0.9, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.8, 0);
  hull.computeVertexNormals();
  const turned = (dummy, [x, z, yaw]) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.y = yaw;
  };
  many(kit, hull, 'trim', list, turned);
  many(kit, new THREE.BoxGeometry(1.4, 0.45, 2.2).translate(0, 1.05, -0.6), 'silver', list, turned);
  many(kit, new THREE.CylinderGeometry(0.06, 0.09, 10, 5).translate(0, 5.8, 0.4), 'silver', list, turned);
  many(kit, new THREE.CylinderGeometry(0.16, 0.16, 3.4, 6).rotateX(Math.PI / 2).translate(0, 2.2, -1.2), 'trim', list, turned);
}

// Norfolk Island pines: a straight trunk and flat tiers, each smaller than the one below.
function pines(kit, { at }) {
  const list = [];
  for (let i = 0; i < at.length; i += 4) list.push(at.slice(i, i + 4));
  if (!list.length) return;
  many(kit, new THREE.CylinderGeometry(0.12, 0.3, 1, 6).translate(0, 0.5, 0), 'trunk', list, (d, [x, y, z, h]) => {
    d.position.set(x, y, z);
    d.scale.set(1, h, 1);
  });
  const TIERS = 7;
  for (let k = 0; k < TIERS; k++) {
    const share = 0.3 + (0.7 * k) / (TIERS - 1), wide = 2.9 * (1 - (0.82 * k) / (TIERS - 1));
    many(kit, new THREE.ConeGeometry(1, 0.9, 9, 1, true).translate(0, 0.2, 0), 'tree', list, (d, [x, y, z, h]) => {
      d.position.set(x, y + h * share, z);
      d.scale.set(wide, 1.1, wide);
      d.rotation.y = k * 1.7;
    }, true);
  }
}

// The Embassy Theatre's name, on a blade standing out from its corner towards Courtenay Place.
function embassy({ add, painters, canvasTexture }, { x, y, z, bearing = 0 }) {
  const sign = canvasTexture(64, 384);
  painters.push((p) => {
    const { ctx, texture } = sign;
    ctx.fillStyle = p.boardA.bg;
    ctx.fillRect(0, 0, 64, 384);
    ctx.strokeStyle = p.boardA.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 58, 378);
    ctx.fillStyle = p.boardA.ink;
    ctx.font = '900 40px Orbitron, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [...'EMBASSY'].forEach((letter, i) => ctx.fillText(letter, 32, 36 + i * 52));
    texture.needsUpdate = true;
  });
  const turn = Math.PI - (bearing * Math.PI) / 180;
  for (const side of [0, Math.PI]) {
    const face = new THREE.PlaneGeometry(1.6, 9.6).rotateY(turn + side);
    face.translate(x + 0.08 * Math.sin(turn + side), y + 9, z + 0.08 * Math.cos(turn + side));
    add(face, new THREE.MeshBasicMaterial({ map: sign.texture }));
  }
}

// The lookout: a paved platform with a rail round it, and the direction table in the middle.
function lookout(kit, { x, y, z }) {
  const made = solidColours(kit);
  made.into('portland', new THREE.CylinderGeometry(7, 7.4, 3, 12).translate(x, y - 0.6, z));
  made.into('portlandShade', new THREE.CylinderGeometry(0.9, 1.1, 1.1, 8).translate(x, y + 1.45, z));
  made.into('gold', new THREE.CylinderGeometry(1, 1, 0.12, 8).translate(x, y + 2.05, z));
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    made.into('silver', new THREE.BoxGeometry(0.12, 1.1, 0.12).translate(x + 6.8 * Math.cos(a), y + 1.45, z + 6.8 * Math.sin(a)));
  }
  made.into('silver', new THREE.TorusGeometry(6.8, 0.07, 4, 24).rotateX(Math.PI / 2).translate(x, y + 2, z));
  made.build();
}

// The Byrd memorial: a tall three-sided pylon of stone, with a band of tiles up each face.
function byrd(kit, { x, y, z }) {
  const made = solidColours(kit);
  const ring = [0, 1, 2].flatMap((k) => [x + 1.6 * Math.cos((k / 3) * Math.PI * 2), z + 1.6 * Math.sin((k / 3) * Math.PI * 2)]);
  made.into('stone', block(ring, y - 1, y + 8));
  made.into('portland', new THREE.ConeGeometry(1.6, 1.6, 3).rotateY(Math.PI / 2).translate(x, y + 8.8, z));
  for (let k = 0; k < 3; k++) {
    const a = ((k + 0.5) / 3) * Math.PI * 2;
    made.into('dome', new THREE.BoxGeometry(0.5, 7, 0.12).rotateY(Math.PI / 2 - a).translate(x + 0.82 * Math.cos(a), y + 4, z + 0.82 * Math.sin(a)));
  }
  made.build();
}
