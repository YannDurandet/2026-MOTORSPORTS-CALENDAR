// Tyre smoke, skid marks and sparks, for your car and the others, out of fixed pools: the oldest
// make way for the newest.
import * as THREE from 'three';
import { forwardOf, rightOf, clamp } from './track.js';
import { specOf } from './cars.js';

const SKIDS = 2400; // marks kept: a few laps' worth of sliding
const SPARKS = 420;

const SPARK_VERTEX = `
attribute vec3 head;
attribute vec3 tail;
attribute float fade;
varying float vAlong, vFade;
void main() {
  vec3 a = (modelViewMatrix * vec4(head, 1.)).xyz;
  vec3 b = (modelViewMatrix * vec4(tail, 1.)).xyz;
  vec3 p = mix(a, b, position.x);
  vec3 side = cross(b - a, p); // square to the streak and to the way we are looking at it
  side /= max(length(side), 1e-5);
  p += side * position.y * (.017 - .0013 * p.z); // never much thinner than a pixel
  vAlong = position.x;
  vFade = fade;
  gl_Position = projectionMatrix * vec4(p, 1.);
}`;
const SPARK_FRAGMENT = `
varying float vAlong, vFade;
void main() {
  gl_FragColor = vec4(mix(vec3(1., .93, .68), vec3(1., .4, .07), vAlong), vFade * (1. - .85 * vAlong));
}`;

const SMOKE_VERTEX = `
attribute vec3 centre;
attribute vec3 puff; // size, strength, turn
varying vec2 vUv;
varying float vStrength, vTurn;
void main() {
  vUv = position.xy;
  vStrength = puff.y;
  vTurn = puff.z;
  vec4 mv = modelViewMatrix * vec4(centre, 1.);
  mv.xy += position.xy * puff.x;
  gl_Position = projectionMatrix * mv;
}`;
const SMOKE_FRAGMENT = `
uniform vec3 tint;
varying vec2 vUv;
varying float vStrength, vTurn;
void main() {
  float c = cos(vTurn), s = sin(vTurn);
  vec2 p = mat2(c, -s, s, c) * vUv;
  float r = length(p);
  float lumps = .75 + .25 * sin(p.x * 11. + vTurn * 3.) * sin(p.y * 13. - vTurn * 2.);
  float a = smoothstep(1., .25, r) * lumps * vStrength;
  if (a < .004) discard;
  gl_FragColor = vec4(tint, a);
}`;

/** `calm` is for people who asked their system for less motion: thinner smoke, fewer sparks. */
export function createFx(scene, { calm = false } = {}) {
  const group = new THREE.Group();
  scene.add(group);

  /* ---- smoke: soft discs that always face the camera ---- */
  const puffs = calm ? 140 : 360;
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const centre = new THREE.InstancedBufferAttribute(new Float32Array(puffs * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const puff = new THREE.InstancedBufferAttribute(new Float32Array(puffs * 3), 3).setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('centre', centre);
  quad.setAttribute('puff', puff);
  quad.instanceCount = puffs;
  const tint = new THREE.Color();
  const smoke = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: { tint: { value: tint } }, vertexShader: SMOKE_VERTEX, fragmentShader: SMOKE_FRAGMENT, transparent: true, depthWrite: false,
  }));
  smoke.frustumCulled = false;
  smoke.renderOrder = 2;
  const cloud = Array.from({ length: puffs }, () => ({ age: 1, life: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, size: 0, strength: 0, turn: 0, spin: 0 }));
  let nextPuff = 0;

  /* ---- skid marks: a ring of little quads laid on the road ---- */
  const marks = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3).setUsage(THREE.DynamicDrawUsage);
  const shade = new THREE.BufferAttribute(new Float32Array(SKIDS * 24), 4).setUsage(THREE.DynamicDrawUsage);
  marks.setAttribute('position', at);
  marks.setAttribute('color', shade);
  const rubber = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const skids = new THREE.Mesh(marks, rubber);
  skids.frustumCulled = false;
  skids.renderOrder = 1;
  let nextMark = 0;

  /* ---- sparks: hot streaks, each a ribbon turned toward the eye, that fall and die ---- */
  const streak = new THREE.InstancedBufferGeometry();
  streak.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  const head = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const tail = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS), 1).setUsage(THREE.DynamicDrawUsage);
  streak.setAttribute('head', head);
  streak.setAttribute('tail', tail);
  streak.setAttribute('fade', fade);
  streak.instanceCount = SPARKS;
  const flash = new THREE.Mesh(streak, new THREE.ShaderMaterial({
    vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  flash.frustumCulled = false;
  flash.renderOrder = 3;
  const sparks = Array.from({ length: SPARKS }, () => ({ age: 1, life: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, fromX: 0, fromZ: 0, floor: 0 }));
  let nextSpark = 0;

  group.add(skids, smoke, flash);
  const last = new WeakMap(); // car -> where each of its tyres left off marking, and how long its floor still drags

  const ground = (track, x, z, hint) => {
    const p = track.locate(x, z, hint);
    return track.height(p.frame, p.off) + track.kerbHeight(p.s, p.off, p.frame);
  };

  function addPuff(x, y, z, vx, vz, size, strength) {
    const p = cloud[nextPuff];
    nextPuff = (nextPuff + 1) % puffs;
    Object.assign(p, {
      age: 0, life: 1 + Math.random(), x, y: y + 0.3, z, strength, size,
      vx: vx * 0.12 + (Math.random() - 0.5) * 1.2, vy: 0.6 + Math.random() * 0.9, vz: vz * 0.12 + (Math.random() - 0.5) * 1.2,
      turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 1.6,
    });
  }

  // thrown off the car going `vx, vz`: each keeps most of that, and `spread` m/s of its own
  function addSpark(x, y, z, vx, vz, floor, spread) {
    const s = sparks[nextSpark];
    nextSpark = (nextSpark + 1) % SPARKS;
    const keep = 0.6 + Math.random() * 0.34;
    Object.assign(s, {
      age: 0, life: 0.15 + Math.random() * 0.35, x, y, z, floor, fromX: vx, fromZ: vz,
      vx: vx * keep + (Math.random() - 0.5) * spread,
      vy: 0.5 + Math.random() * spread * 0.4,
      vz: vz * keep + (Math.random() - 0.5) * spread,
    });
  }

  // one quad from the last pair of edge points to the new pair
  function mark(a, b, strength) {
    const o = nextMark * 18, c = nextMark * 24;
    nextMark = (nextMark + 1) % SKIDS;
    at.array.set([...a.left, ...a.right, ...b.right, ...a.left, ...b.right, ...b.left], o);
    for (let v = 0; v < 6; v++) shade.array.set([0, 0, 0, v === 0 || v === 1 || v === 3 ? a.strength : strength], c + v * 4);
    at.addUpdateRange(o, 18);
    shade.addUpdateRange(c, 24);
    at.needsUpdate = shade.needsUpdate = true;
  }

  function emit(dt, track, car) {
    const speed = Math.hypot(car.vx, car.vz);
    const spinning = car.spin > 0 && speed > 3;
    const sliding = spinning ? 1 : speed > 8 ? clamp((car.slide - 2.6) / 5, 0, 1) : 0;
    const [fx, fz] = forwardOf(car.psi), [rx, rz] = rightOf(car.psi);
    let memo = last.get(car);
    if (!memo) last.set(car, (memo = { tyres: [null, null, null, null], drag: 0 }));
    const state = memo.tyres;
    // the rear tyres mark, and all four in a spin: [metres left of the middle, metres ahead]
    const [frontLeft, frontRight, rearLeft, rearRight] = specOf(car).wheels;
    const tyres = spinning ? [rearLeft, rearRight, frontLeft, frontRight] : [rearLeft, rearRight];
    for (let w = 0; w < state.length; w++) {
      if (w >= tyres.length || !sliding) {
        state[w] = null;
        continue;
      }
      const [left, ahead] = tyres[w];
      const x = car.x + fx * ahead - rx * left, z = car.z + fz * ahead - rz * left;
      const y = ground(track, x, z, car.i);
      // the mark: two points across the tyre, square to the way it is going
      const [vx, vz] = speed > 1 ? [car.vx / speed, car.vz / speed] : [fx, fz];
      const point = {
        x, z,
        left: [x + vz * 0.17, y + 0.025, z - vx * 0.17],
        right: [x - vz * 0.17, y + 0.025, z + vx * 0.17],
        strength: 0.25 + 0.3 * sliding,
      };
      const from = state[w];
      const gap = from ? Math.hypot(x - from.x, z - from.z) : Infinity;
      if (gap >= 0.6) { // a short step is left for the next frame to make longer
        if (gap < 6) mark(from, point, point.strength); // a long one is a car that was put back
        state[w] = point;
      }
      if (Math.random() < dt * (calm ? 16 : 42) * sliding) addPuff(x, y, z, car.vx, car.vz, 0.55, (calm ? 0.26 : 0.46) * (0.6 + 0.4 * sliding));
    }
    // sparks where the car meets a wall, from the side the wall is on
    if (car.struck > 0 && speed > 4) {
      const frame = track.frame(car.s);
      const side = Math.sign(car.off) || 1;
      const [wx, wz] = rightOf(frame.psi);
      const x = car.x + wx * side * 0.95 + fx * 0.4, z = car.z + wz * side * 0.95 + fz * 0.4;
      const floor = track.height(frame, car.off);
      const n = Math.min(calm ? 8 : 30, Math.round((car.struck * 2 + speed * 0.25) * Math.min(1, dt * 40)));
      for (let k = 0; k < n; k++) addSpark(x, floor + 0.15 + Math.random() * 0.5, z, car.vx, car.vz, floor, 9);
    }
    car.struck = 0;
    // the floor touches down, in a dip taken fast and now and then flat out, and throws sparks back
    if (memo.drag > 0) memo.drag -= dt;
    else if (speed > 55 && !(car.spin > 0)) {
      const dip = track.frame(car.s).crest * speed * speed; // m/s² the road turns up under the car
      if (dip > 2.5 || (speed > 76 && Math.random() < dt * 0.45)) memo.drag = 0.1 + Math.random() * (dip > 2.5 ? 0.25 : 0.12);
    }
    if (memo.drag > 0 && speed > 40 && Math.random() < dt * (calm ? 30 : 140)) {
      const across = (Math.random() - 0.5) * 1.1;
      const x = car.x - fx * 1.7 + rx * across, z = car.z - fz * 1.7 + rz * across;
      const floor = ground(track, x, z, car.i);
      addSpark(x, floor + 0.05, z, car.vx, car.vz, floor, 14);
      addSpark(x, floor + 0.12, z, car.vx, car.vz, floor, 20);
    }
  }

  return {
    group,
    /** How much is in the air now, for the tests. */
    get live() {
      return { sparks: sparks.filter((s) => s.age < s.life).length, smoke: cloud.filter((p) => p.age < p.life).length };
    },
    setPalette(theme) {
      tint.set(theme === 'light' ? '#dfe4ee' : '#b9c2d8');
      rubber.color.set(theme === 'light' ? '#1b2234' : '#000000');
      rubber.opacity = theme === 'light' ? 0.75 : 1;
    },
    clear() {
      for (const p of cloud) p.age = p.life;
      for (const s of sparks) s.age = s.life;
      at.array.fill(0);
      shade.array.fill(0);
      at.clearUpdateRanges();
      shade.clearUpdateRanges();
      at.needsUpdate = shade.needsUpdate = true;
      nextMark = 0;
    },
    /** Once a frame: what the `cars` leave behind them, and everything moved on by `dt`. */
    update(dt, track, cars) {
      for (const car of cars) emit(dt, track, car);
      for (let i = 0; i < puffs; i++) {
        const p = cloud[i];
        if (p.age >= p.life) {
          puff.array[i * 3] = 0;
          continue;
        }
        p.age += dt;
        const t = p.age / p.life;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 1 - 1.6 * dt;
        p.vz *= 1 - 1.6 * dt;
        p.turn += p.spin * dt;
        centre.array.set([p.x, p.y, p.z], i * 3);
        puff.array.set([p.size + 3 * t, p.strength * Math.min(1, t * 9) * Math.max(0, 1 - t) ** 1.3, p.turn], i * 3);
      }
      centre.needsUpdate = puff.needsUpdate = true;
      for (let i = 0; i < SPARKS; i++) {
        const s = sparks[i];
        if (s.age >= s.life) {
          fade.array[i] = 0;
          continue;
        }
        s.age += dt;
        s.vy -= 14 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.y < s.floor) {
          s.y = s.floor;
          s.vy *= -0.4;
        }
        fade.array[i] = Math.max(0, 1 - s.age / s.life);
        head.array.set([s.x, s.y, s.z], i * 3);
        // streaked along the way it moves against the car it left, which is what the eye follows
        tail.array.set([s.x - (s.vx - s.fromX) * 0.03, s.y - s.vy * 0.03, s.z - (s.vz - s.fromZ) * 0.03], i * 3);
      }
      head.needsUpdate = tail.needsUpdate = fade.needsUpdate = true;
    },
  };
}
