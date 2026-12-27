// The open-wheeler from durandet.studio and the DORD banner: a few boxes and cylinders,
// nose toward +z, wheels on y = 0. Metres.
import * as THREE from 'three';

// A box whose front and back faces can be narrowed or lowered, for noses and sidepods.
function block(x0, x1, y0, y1, z0, z1, f = {}) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const front = p.getZ(i) > (z0 + z1) / 2, high = () => p.getY(i) > (y0 + y1) / 2;
    if (front) {
      p.setX(i, p.getX(i) * (f.nx ?? 1));
      if (high()) p.setY(i, y0 + (y1 - y0) * (f.ny ?? 1));
    } else if (high()) p.setY(i, y0 + (y1 - y0) * (f.ry ?? 1));
    if (high()) p.setX(i, p.getX(i) * (f.tx ?? 1));
  }
  return g;
}

function merge(list) {
  const pos = [];
  for (const g of list) pos.push(...(g.index ? g.toNonIndexed() : g).attributes.position.array);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

export function buildCar() {
  const parts = { body: [], accent: [], dark: [], tyre: [], hub: [], helmet: [], brake: [] };

  parts.dark.push(block(-0.75, 0.75, 0.05, 0.1, -1.9, 1.3, { nx: 0.5 })); // floor
  parts.body.push(block(-0.36, 0.36, 0.12, 0.62, -0.4, 1.2, { nx: 0.62, ny: 0.8, tx: 0.8 })); // cockpit
  parts.body.push(block(-0.22, 0.22, 0.14, 0.52, 1.2, 2.75, { nx: 0.5, ny: 0.45, tx: 0.8 })); // nose
  parts.accent.push(new THREE.BoxGeometry(0.09, 0.012, 1.56).rotateX(0.134).translate(0, 0.424, 1.975)); // stripe down the nose
  for (const s of [-1, 1]) {
    const pod = block(0, 0.5, 0.1, 0.58, -1.5, 0.25, { ry: 0.45, tx: 0.9 });
    pod.scale(s, 1, 1).translate(s * 0.26, 0, 0);
    parts.body.push(pod);
    parts.accent.push(block(-0.02, 0.02, 0.06, 0.32, 2.45, 2.95).translate(s * 0.96, 0, 0)); // wing endplates
    parts.accent.push(block(-0.02, 0.02, 0.3, 0.98, -2.6, -2.05).translate(s * 0.5, 0, 0));
    parts.dark.push(block(-0.45, 0.45, -0.02, 0.02, -0.03, 0.03).rotateZ(s * 0.12).translate(s * 0.5, 0.4, 1.75)); // wishbones
    parts.dark.push(block(-0.45, 0.45, -0.02, 0.02, -0.03, 0.03).rotateZ(s * 0.1).translate(s * 0.5, 0.4, -1.65));
  }
  parts.body.push(block(-0.14, 0.14, 0.5, 1.02, -1.9, -0.25, { ry: 0.3, tx: 0.6 })); // engine cover
  parts.body.push(block(-0.95, 0.95, 0.09, 0.13, 2.55, 2.9)); // front wing
  parts.accent.push(block(-0.9, 0.9, 0.19, 0.22, 2.45, 2.62));
  parts.accent.push(block(-0.5, 0.5, 0.88, 0.93, -2.55, -2.2)); // rear wing
  parts.body.push(block(-0.5, 0.5, 0.74, 0.78, -2.6, -2.4));
  parts.dark.push(new THREE.TorusGeometry(0.3, 0.035, 6, 14, Math.PI).rotateX(-Math.PI / 2).translate(0, 0.84, 0.1)); // halo
  parts.helmet.push(new THREE.SphereGeometry(0.14, 10, 8).translate(0, 0.74, 0.02));
  parts.brake.push(block(-0.07, 0.07, 0.32, 0.46, -2.63, -2.58)); // rain light, lit under braking

  const wheel = (radius, width) => [
    new THREE.CylinderGeometry(radius, radius, width, 20).rotateZ(Math.PI / 2),
    new THREE.CylinderGeometry(0.2, 0.2, width + 0.02, 14).rotateZ(Math.PI / 2),
  ];
  for (const x of [0.78, -0.78]) {
    const [tyre, hub] = wheel(0.35, 0.38);
    parts.tyre.push(tyre.translate(x, 0.35, -1.65));
    parts.hub.push(hub.translate(x, 0.35, -1.65));
  }

  const group = new THREE.Group();
  const materials = {};
  for (const [name, list] of Object.entries(parts)) {
    materials[name] = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    group.add(new THREE.Mesh(merge(list), materials[name]));
  }
  // the front wheels turn with the steering
  const front = [0.8, -0.8].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.34, 1.75);
    const [tyre, hub] = wheel(0.34, 0.3);
    pivot.add(new THREE.Mesh(tyre, materials.tyre), new THREE.Mesh(hub, materials.hub));
    group.add(pivot);
    return pivot;
  });
  group.add(shadow());

  let palette, braking = false;
  const paintBrake = () => {
    materials.brake.color.set(braking ? '#ff3030' : palette.dark);
    materials.brake.emissive.set(braking ? '#ff3030' : '#000000');
  };
  return {
    group,
    setSteer(amount) {
      for (const pivot of front) pivot.rotation.y = amount * 0.32;
    },
    setBrake(on) {
      if (on === braking) return;
      braking = on;
      paintBrake();
    },
    setPalette(p) {
      palette = p.car;
      for (const [name, material] of Object.entries(materials)) {
        if (!palette[name]) continue;
        material.color.set(palette[name]);
        material.emissive.set(palette[name]).multiplyScalar(0.2);
      }
      paintBrake();
    },
  };
}

// A soft dark patch under the car, cheaper than real shadows.
function shadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.filter = 'blur(7px)';
  ctx.fillStyle = 'rgba(0, 0, 0, .6)';
  ctx.fillRect(12, 14, 40, 100);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 6.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  mesh.position.set(0, 0.04, 0.1);
  return mesh;
}
