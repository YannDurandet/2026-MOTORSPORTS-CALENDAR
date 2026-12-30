// After a race: the first three on their steps by the start line, confetti, and a camera that
// drifts round them. main.js puts the cars on the steps; this draws the steps, the confetti and
// decides where the camera looks from.
import * as THREE from 'three';
import { rightOf, forwardOf } from './track.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';

const BACK = 30;        // m before the start line
const WIDE = 3.4; // m, one step's top
const LONG = { kart: 3.6, truck: 7.8, bike: 3.8 }; // m, and how long, by car (6.2 for the others)
// first in the middle, second to the viewer's left, third to their right: across the road (m),
// height (m) and how far each car is turned in towards the middle
const STEPS = [{ off: 0, high: 1.15, turn: 0, medal: '#ffd23f' }, { off: 3.6, high: 0.8, turn: 0.22, medal: '#cfd8ea' }, { off: -3.6, high: 0.6, turn: -0.22, medal: '#d9905a' }];
const PIECES = 420;
const CONFETTI = ['#f5f5f5', '#f5f5f5', '#1556f2', '#5b83ff', '#35c8ff', '#ffd23f', '#ff3b4a'];

// the front of a step: its number, and a stripe in its medal's colour along the top
function face(place, medal, high) {
  const canvas = document.createElement('canvas');
  const W = 340, H = Math.round(high * 100); // the step's own shape, 100 to the metre
  canvas.width = W;
  canvas.height = H;
  const paint = () => {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1556f2';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = medal;
    ctx.fillRect(0, 0, W, 6);
    ctx.fillStyle = '#f5f5f5';
    ctx.font = `900 ${Math.round(H * 0.7)}px Orbitron, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(place), W / 2, H / 2 + 5);
    if (place !== 1) return;
    // the winner's step carries DORD's mark either side of the number
    const [x, y, w, h] = LOGO_BOX, mark = new Path2D(LOGO_PATH), k = 92 / w;
    for (const at of [24, W - 116]) {
      ctx.setTransform(k, 0, 0, k, at - x * k, (H - h * k) / 2 + 4 - y * k);
      ctx.fill(mark, 'evenodd');
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  paint();
  const texture = new THREE.CanvasTexture(canvas);
  document.fonts?.load('900 70px Orbitron').then(() => { paint(); texture.needsUpdate = true; }, () => {});
  return new THREE.MeshBasicMaterial({ map: texture });
}

export function createPodium(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const side = new THREE.MeshBasicMaterial({ color: '#0d37a8' }), top = new THREE.MeshBasicMaterial({ color: '#e8eeff' });
  const cube = new THREE.BoxGeometry(1, 1, 1), foot = new THREE.MeshBasicMaterial({ color: '#081a55' });
  const steps = STEPS.map(({ medal, high }, i) => {
    // +x, -x, +y, -y, +z (the face the camera sees), -z
    const mesh = new THREE.Mesh(cube, [side, side, top, side, face(i + 1, medal, high), side]);
    // and what holds it up where the road falls away
    const plinth = new THREE.Mesh(cube, foot);
    group.add(mesh, plinth);
    return { mesh, plinth };
  });

  const pieces = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.17), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PIECES);
  pieces.frustumCulled = false;
  group.add(pieces);
  const bits = Array.from({ length: PIECES }, (_, i) => {
    pieces.setColorAt(i, new THREE.Color(CONFETTI[i % CONFETTI.length]));
    return { x: 0, y: 0, z: 0, fall: 0, sway: 0, spin: 0, turn: 0 };
  });

  let centre = null, psi = 0, floor = 0, time = 0;
  const dummy = new THREE.Object3D(), eye = new THREE.Vector3(), target = new THREE.Vector3(), aside = new THREE.Vector3();
  const scatter = (bit, high) => Object.assign(bit, {
    x: (Math.random() - 0.5) * 16, y: high, z: (Math.random() - 0.5) * 9,
    fall: 0.7 + Math.random() * 0.9, sway: Math.random() * 6.3, spin: 2 + Math.random() * 7, turn: Math.random() * 6.3,
  });

  return {
    get on() { return group.visible; },
    /** Sets the steps up before `track`'s start line, for cars of kind `cls`. */
    show(track, cls) {
      const s = track.length - BACK, mid = track.point(s, 0);
      // level steps on a road that may be banked or on a hill: stood on its highest point there
      floor = -Infinity;
      for (let off = -5.3; off <= 5.3; off += 1.06) {
        for (let ds = -4; ds <= 4; ds += 2) floor = Math.max(floor, track.point(s + ds, off).y);
      }
      centre = { x: mid.x, z: mid.z };
      psi = mid.psi;
      const [rx, rz] = rightOf(psi);
      STEPS.forEach(({ off, high }, i) => {
        const { mesh, plinth } = steps[i], long = LONG[cls] ?? 6.2;
        mesh.scale.set(WIDE, high, long);
        mesh.position.set(centre.x + rx * off, floor + high / 2, centre.z + rz * off);
        // the plinth goes down far enough to reach a banked road
        plinth.scale.set(WIDE - 0.04, 6, long - 0.04);
        plinth.position.set(centre.x + rx * off, floor - 3, centre.z + rz * off);
        mesh.rotation.y = plinth.rotation.y = psi;
      });
      group.visible = true;
      time = 0;
      for (const bit of bits) scatter(bit, floor + 1 + Math.random() * 9);
    },
    hide() {
      group.visible = false;
    },
    /** Where the car that came `place` (0 first) stands. */
    seat(place) {
      const { off, high, turn } = STEPS[place];
      const [rx, rz] = rightOf(psi);
      return { x: centre.x + rx * off, y: floor + high, z: centre.z + rz * off, psi: psi + turn };
    },
    /** Lets the confetti fall and puts `camera` where the whole podium shows. */
    update(dt, camera) {
      time += dt;
      const [fx, fz] = forwardOf(psi), [rx, rz] = rightOf(psi);
      bits.forEach((bit, i) => {
        bit.y -= bit.fall * dt;
        bit.turn += bit.spin * dt;
        if (bit.y < floor - 0.3) scatter(bit, floor + 8 + Math.random() * 3);
        const drift = Math.sin(time * 1.7 + bit.sway) * 0.4;
        dummy.position.set(centre.x + rx * (bit.x + drift) + fx * bit.z, bit.y, centre.z + rz * (bit.x + drift) + fz * bit.z);
        dummy.rotation.set(bit.turn, bit.sway, bit.turn * 0.7);
        dummy.updateMatrix();
        pieces.setMatrixAt(i, dummy.matrix);
      });
      pieces.instanceMatrix.needsUpdate = true;

      // wide screens have the result on the right, so the podium sits left of the middle; tall ones
      // have it at the bottom, so the podium sits high and the camera stands further back
      const aspect = camera.aspect, wide = aspect > 1.15;
      const far = wide ? 13.6 : Math.min(30, 13 / aspect);
      // (the further back it stands, the less it swings, or it goes behind the barrier)
      const swing = Math.sin(time * 0.3) * 0.34 * Math.min(1, 13.6 / far);
      const a = psi + swing, [ax, az] = forwardOf(a);
      eye.set(centre.x + ax * far, floor + 2.2 + far * 0.07, centre.z + az * far);
      target.set(centre.x, floor + 0.9, centre.z);
      aside.subVectors(target, eye).normalize().cross(camera.up.set(0, 1, 0)).normalize(); // to the camera's right
      if (wide) target.addScaledVector(aside, far * 0.13);
      else target.y -= far * 0.17;
      camera.position.copy(eye);
      camera.lookAt(target);
      if (camera.fov !== 52) {
        camera.fov = 52;
        camera.updateProjectionMatrix();
      }
    },
  };
}
