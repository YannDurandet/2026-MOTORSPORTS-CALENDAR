// Rain: a fixed set of streaks in a box that goes about with the camera, moved in the shader, so
// it costs next to nothing. The faster the camera goes, the longer they are and the more they
// come at you.
import * as THREE from 'three';

const BOX = [56, 26, 56];   // m round the camera
const FALL = [1.2, -11, 0.7]; // m/s, down and a little with the wind
const EXPOSURE = 0.028;     // s a streak is as long as

const VERTEX = `
attribute vec3 seed;
uniform vec3 eye, streak, box, fall;
uniform float time;
varying float vFade;
void main() {
  vec3 corner = eye - box * .5;
  vec3 p = corner + mod(seed * box + fall * time - corner, box);
  p -= streak * position.x; // 0 at the head of a streak, 1 at its tail
  float d = distance(p, eye);
  vFade = smoothstep(1.5, 5., d) * (1. - smoothstep(box.x * .3, box.x * .48, d)) * (1. - .7 * position.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const FRAGMENT = `
uniform vec3 tint;
varying float vFade;
void main() {
  gl_FragColor = vec4(tint, vFade * .55);
}`;

export function createRain(scene, { calm = false } = {}) {
  const drops = calm ? 900 : 3400;
  const ends = new Float32Array(drops * 6), seeds = new Float32Array(drops * 6);
  for (let i = 0; i < drops; i++) {
    const seed = [Math.random(), Math.random(), Math.random()];
    seeds.set(seed, i * 6);
    seeds.set(seed, i * 6 + 3);
    ends[i * 6 + 3] = 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(ends, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      eye: { value: new THREE.Vector3() }, streak: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(...BOX) },
      fall: { value: new THREE.Vector3(...FALL) }, time: { value: 0 }, tint: { value: new THREE.Color('#aab8dd') },
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 4;
  lines.visible = false;
  scene.add(lines);
  const { eye, streak, time, tint } = material.uniforms;
  const moved = new THREE.Vector3();
  let on = false, seen = new WeakMap(); // camera -> where it was and how fast it goes (two, with two players)

  return {
    set(value) {
      on = value;
      seen = new WeakMap();
      lines.visible = false;
    },
    setColour(colour) {
      tint.value.set(colour);
    },
    /** Each frame, before drawing. `dry` hides it, as under a tunnel's roof; `again` draws it for
     *  a second view of the same moment. */
    update(dt, camera, dry = false, again = false) {
      lines.visible = on && !dry;
      if (!on) return;
      if (!again) time.value = (time.value + dt) % 600;
      let mine = seen.get(camera);
      const fresh = !mine;
      if (fresh) seen.set(camera, mine = { before: new THREE.Vector3(), speed: new THREE.Vector3() });
      // how fast the camera goes, smoothed; a cut to another camera is not a speed
      moved.subVectors(camera.position, mine.before).divideScalar(Math.max(dt, 1e-3));
      if (fresh || moved.length() > 150) mine.speed.set(0, 0, 0);
      else if (dt > 0) mine.speed.lerp(moved, 1 - Math.exp(-dt * 8));
      mine.before.copy(camera.position);
      eye.value.copy(camera.position);
      streak.value.set(...FALL).sub(mine.speed).multiplyScalar(EXPOSURE);
    },
  };
}
