// The track from the air before you go, like the broadcast's circuit intro: the lap lit up in its
// three sectors with every corner numbered, while the camera swings round it and drops to the car.
import * as THREE from 'three';
import { rightOf, clamp } from './track.js';
import { SECTORS } from './timing.js';

export const SECTOR_COLOURS = ['#ff4d5a', '#35c8ff', '#ffd23f']; // as in style.css
const ROUND = 5.5; // s circling
const DROP = 2;    // s coming down to the car
const WIDE = 8;    // m either side of the middle for the lit ribbon, more on a long circuit
const LENS = 40;   // degrees, up and down

const ease = (t) => t * t * (3 - 2 * t);

/** The corners worth a number, in the order they are met from the line. */
export const numberedCorners = (track) => (track.corners ?? []).filter((c) => c.angle > 0.35).sort((a, b) => a.from - b.from);

export function createOverview(scene, track, { calm = false } = {}) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const made = []; // to free again
  const keep = (thing) => (made.push(thing), thing);
  const overlay = (colour, extra) => keep(new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthTest: false, depthWrite: false, fog: false, ...extra }));
  const add = (object, order) => {
    object.renderOrder = order;
    group.add(object);
    return object;
  };
  const point = (s, off, lift) => {
    const f = track.frame(s);
    const [rx, rz] = rightOf(f.psi);
    return [f.x + rx * off, track.height(f, 0) + lift, f.z + rz * off];
  };
  const mesh = (positions, material, order) => {
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return add(new THREE.Mesh(geometry, material), order);
  };

  // the lap, a sector at a time
  const L = track.length;
  const half = clamp(L / 480, WIDE, 24);
  for (let k = 0; k < SECTORS; k++) {
    const from = (k * L) / SECTORS, to = ((k + 1) * L) / SECTORS;
    const positions = [];
    const count = Math.ceil((to - from) / 6);
    for (let i = 0; i < count; i++) {
      const a = from + ((to - from) * i) / count, b = from + ((to - from) * (i + 1)) / count;
      const quad = [point(a, -half, 2), point(a, half, 2), point(b, half, 2), point(b, -half, 2)];
      for (const j of [0, 1, 2, 0, 2, 3]) positions.push(...quad[j]);
    }
    mesh(positions, overlay(SECTOR_COLOURS[k], { opacity: 0.85 }), 20);
  }
  // the start line, across it: white edged in black, to show on either theme's ground
  for (const [long, wide, colour] of [[8, 33, '#070b12'], [4, 30, '#ffffff']]) {
    const bar = [point(-long, -wide, 3), point(-long, wide, 3), point(long, wide, 3), point(long, -wide, 3)];
    mesh([0, 1, 2, 0, 2, 3].flatMap((j) => bar[j]), overlay(colour), colour === '#ffffff' ? 22 : 21);
  }

  // corner numbers, outside each corner, the same size on screen wherever the camera is
  const spots = [];
  const numbers = numberedCorners(track).map((corner, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#070b12';
    ctx.beginPath();
    ctx.arc(32, 32, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px Orbitron, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), 32, 34);
    const map = keep(new THREE.CanvasTexture(canvas));
    const sprite = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false })));
    // further out again where it would sit on another number
    let out = 38;
    do {
      sprite.position.set(...point((corner.from + corner.to) / 2, corner.way * out, 6));
      out += 45;
    } while (out < 180 && spots.some((spot) => spot.distanceTo(sprite.position) < 60));
    spots.push(sprite.position);
    return add(sprite, 23);
  });

  // how big the circuit is, and where its middle is
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, height = 0, count = 0;
  for (let s = 0; s < L; s += 20) {
    const f = track.frame(s);
    minX = Math.min(minX, f.x);
    maxX = Math.max(maxX, f.x);
    minZ = Math.min(minZ, f.z);
    maxZ = Math.max(maxZ, f.z);
    height += track.height(f, 0);
    count++;
  }
  const middle = new THREE.Vector3((minX + maxX) / 2, height / count, (minZ + maxZ) / 2);
  const radius = Math.max(150, Math.hypot(maxX - minX, maxZ - minZ) / 2);
  // what has to be in the picture, from the middle: the lap and its numbers
  const seen = spots.map((spot) => spot.clone().sub(middle));
  for (let s = 0; s < L; s += 25) seen.push(new THREE.Vector3(...point(s, 0, 2)).sub(middle));

  // Everything further than a few streets from the lap fades into the page's colour: the circuit
  // sits on its own, with no square edge to the ground, no flat slabs of sea and nothing afloat.
  // A sheet seen from above, clear inside the lap and beside it, solid beyond.
  const clear = clamp(radius * 0.22, 70, 220), solid = clear * 2.2;
  const lap = [];
  for (let s = 0; s < L; s += 30) lap.push(track.frame(s));
  const inside = (x, z) => {
    let odd = false;
    for (let i = 0, j = lap.length - 1; i < lap.length; j = i++) {
      const a = lap[i], b = lap[j];
      if (a.z > z !== b.z > z && x < a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z)) odd = !odd;
    }
    return odd;
  };
  const CELLS = 120;
  const ticks = (low, high, mid) => [mid - radius * 8, ...Array.from({ length: CELLS + 1 }, (_, i) => low - solid + ((high - low + solid * 2) * i) / CELLS), mid + radius * 8];
  const xs = ticks(minX, maxX, middle.x), zs = ticks(minZ, maxZ, middle.z);
  const sheetAt = [], shade = [], index = [];
  for (const z of zs) {
    for (const x of xs) {
      let near = Infinity;
      for (const f of lap) near = Math.min(near, (f.x - x) ** 2 + (f.z - z) ** 2);
      const alpha = inside(x, z) ? 0 : ease(clamp((Math.sqrt(near) - clear) / (solid - clear), 0, 1));
      sheetAt.push(x, middle.y, z);
      shade.push(1, 1, 1, alpha);
    }
  }
  for (let row = 0; row < zs.length - 1; row++) {
    for (let col = 0; col < xs.length - 1; col++) {
      const a = row * xs.length + col, b = a + xs.length;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const sheet = keep(new THREE.BufferGeometry());
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(sheetAt, 3));
  sheet.setAttribute('color', new THREE.Float32BufferAttribute(shade, 4));
  sheet.setIndex(index);
  const backdrop = keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true }));
  add(new THREE.Mesh(sheet, backdrop), 15).frustumCulled = false; // under the lap, over the world
  let page = null; // the theme the backdrop is painted for
  const paint = () => {
    const theme = document.documentElement.dataset.theme;
    if (theme !== page) backdrop.color.set((page = theme) === 'light' ? '#f2f5f9' : '#070b12'); // style.css --bg
  };

  let t = 0, end = null, saved = null, hovered = 0; // hovered: s a menu has had it going round
  const spot = new THREE.Vector3(), aim = new THREE.Vector3();
  // where the camera circles: at `angle`, `tilt` radians down from level, just far enough off to
  // see it all in a view `wide` and `tall` (tangents of half of it). Returns how far that is.
  const out = new THREE.Vector3(), side = new THREE.Vector3(), top = new THREE.Vector3();
  function orbit(angle, tilt, wide, tall, position, target) {
    out.set(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt)); // towards the camera
    side.set(Math.cos(angle), 0, -Math.sin(angle));
    top.crossVectors(out, side);
    let back = radius;
    for (const p of seen) back = Math.max(back, p.dot(out) + Math.max(Math.abs(p.dot(side)) / (wide * 0.9), Math.abs(p.dot(top)) / (tall * 0.8)));
    position.copy(middle).addScaledVector(out, back);
    target.copy(middle);
    return back;
  }
  const remember = (camera) => (saved ??= { near: scene.fog.near, far: scene.fog.far, camNear: camera.near, camFar: camera.far });
  const tall = Math.tan((LENS * Math.PI) / 360);
  const first = 0.6 - (track.turned ? Math.PI / 2 : 0); // where round the lap the camera begins: an oval lies across the view

  return {
    group,
    get running() { return end !== null; },
    /** Starts over. `to` is the view to end on: {position, target, fov}. */
    start(to, camera) {
      end = { position: to.position.clone(), target: to.target.clone(), fov: to.fov };
      t = 0;
      remember(camera);
      group.visible = true;
      for (const sprite of numbers) sprite.visible = true;
    },
    /**
     * A frame behind a menu: the lap from the air, going slowly round, in `room` (a rectangle of a
     * screen `width` by `height`). `stop` puts things back.
     */
    hover(dt, camera, room, width, height) {
      remember(camera);
      paint();
      backdrop.opacity = 1;
      hovered += dt;
      group.visible = true;
      for (const sprite of numbers) sprite.visible = false; // no corner numbers behind a menu
      const away = orbit(first + (calm ? 0 : hovered * 0.07), 0.85, tall * camera.aspect * (room.width / width), tall * (room.height / height), spot, aim);
      camera.position.copy(spot);
      camera.up.set(0, 1, 0);
      camera.lookAt(aim);
      camera.fov = LENS;
      camera.near = 8;
      camera.far = Math.max(saved.camFar, away + radius * 12); // out to the backdrop's edge
      // the middle of the picture goes to the middle of the room (this updates the lens too)
      camera.setViewOffset(width, height, width / 2 - room.left - room.width / 2, height / 2 - room.top - room.height / 2, width, height);
      scene.fog.near = away + radius;
      scene.fog.far = away * 2 + radius * 4;
    },
    /** Moves the camera on by `dt` seconds. True once it has arrived. */
    update(dt, camera) {
      t += dt;
      const total = calm ? 3.5 : ROUND + DROP;
      const down = calm ? 0 : clamp((t - ROUND) / DROP, 0, 1);
      const u = calm ? 0.4 : Math.min(1, t / ROUND);
      orbit(first + u * Math.PI * 1.1, 0.9 - 0.25 * ease(u), tall * camera.aspect, tall, spot, aim);
      if (down > 0) {
        spot.lerp(end.position, ease(down));
        // the eyes get there first, so the car is in view on the way down
        aim.lerp(end.target, ease(Math.min(1, down * 1.6)));
      }
      camera.position.copy(spot);
      camera.up.set(0, 1, 0);
      camera.lookAt(aim);
      const fov = LENS + (end.fov - LENS) * ease(down);
      const far = Math.max(saved.camFar, radius * 12), near = 0.5 + 6 * (1 - down);
      paint();
      backdrop.opacity = 1 - ease(clamp(down * 1.8, 0, 1)); // the town comes back on the way down
      camera.fov = fov;
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
      for (const sprite of numbers) sprite.scale.setScalar(0.032 * clamp(camera.aspect / 1.2, 0.45, 1));
      // clear air from up here, closing in again on the way down
      scene.fog.near = saved.near + (radius * 2.6 - saved.near) * (1 - ease(down));
      scene.fog.far = saved.far + (radius * 8 - saved.far) * (1 - ease(down));
      group.visible = down < 0.6;
      return t >= total;
    },
    /** Puts the air and the lens back. */
    stop(camera) {
      if (!saved) return;
      scene.fog.near = saved.near;
      scene.fog.far = saved.far;
      camera.near = saved.camNear;
      camera.far = saved.camFar;
      if (hovered) camera.clearViewOffset();
      camera.updateProjectionMatrix();
      saved = end = null;
      hovered = 0;
      group.visible = false;
    },
    dispose() {
      scene.remove(group);
      for (const thing of made) thing.dispose();
    },
  };
}
