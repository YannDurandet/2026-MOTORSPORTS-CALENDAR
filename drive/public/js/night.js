// After dark: street lamps round the lap with the light they throw on the road, and your own
// headlights. The palette that turns the rest of the world to night is in theme.js.
import * as THREE from 'three';

const EVERY = 36;     // m between lamps, on alternate sides
const POST = 6.4;     // m
const REACH = 12;     // m along the road that one pool of light covers either way
const SPREAD = 10;    // m across it, either way

// A soft round spot, brightest in the middle, for the halo round a lamp.
function halo() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255, 255, 255, .85)');
  fade.addColorStop(0.25, 'rgba(255, 255, 255, .28)');
  fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Where the lamps stand: {s, side, off}, off the road behind the barrier. */
function places(track) {
  const found = [];
  const count = Math.floor(track.length / EVERY);
  // the lap's own road at a spot, as at a crossover: no post on the road another part of the lap drives
  const roofed = (at, s) => {
    for (let t = 0; t < track.length; t += 6) {
      if (Math.abs(((t - s + track.length * 1.5) % track.length) - track.length / 2) < 60) continue;
      const p = track.point(t);
      if (Math.abs(p.y - at.y) < 3 && Math.hypot(p.x - at.x, p.z - at.z) < track.frame(t).w + 3) return true;
    }
    return false;
  };
  for (let i = 0; i < count; i++) {
    const s = (i / count) * track.length, side = i % 2 ? 1 : -1;
    if (track.inTunnel(s)) continue;
    const off = side * (track.frame(s).w + track.run(s, side) + 1.2); // behind any tyre wall
    const at = track.point(s, off);
    // inside a very tight bend that is past the corner and out over the road again
    if (Math.abs(track.locate(at.x, at.z, track.indexAt(s)).off) < Math.abs(off) - 0.5) continue;
    if (!roofed(at, s)) found.push({ s, side, off });
  }
  return found;
}

/** Adds the lamps to a world (world.js): built the first time it is night, hidden by day. */
export function streetLamps({ group, painters, track }) {
  const add = (object) => {
    group.add(object);
    return object;
  };
  let built = null;
  const build = () => {
    const spots = places(track);
    const dummy = new THREE.Object3D();
    const stand = (geometry, material, lift, inward) => {
      const set = new THREE.InstancedMesh(geometry, material, spots.length);
      spots.forEach(({ s, side, off }, i) => {
        const p = track.point(s, off - side * inward);
        dummy.position.set(p.x, track.point(s, off).y + lift, p.z);
        dummy.rotation.set(0, p.psi + (side > 0 ? Math.PI : 0), 0); // local -x is towards the road
        dummy.updateMatrix();
        set.setMatrixAt(i, dummy.matrix);
      });
      set.computeBoundingSphere();
      set.userData.furniture = true; // the lamps stand beside the road on purpose
      return add(set);
    };
    // (unlit, or the posts vanish into the sky and the lamps seem to float)
    const posts = stand(new THREE.BoxGeometry(0.18, POST, 0.18).translate(0, POST / 2, 0), new THREE.MeshBasicMaterial(), 0, 0);
    // the arm that holds each lamp out over the barrier
    const arms = stand(new THREE.BoxGeometry(1.2, 0.12, 0.12).translate(-0.6, 0, 0), new THREE.MeshBasicMaterial(), POST - 0.02, 0);
    const heads = stand(new THREE.BoxGeometry(0.7, 0.16, 0.45), new THREE.MeshBasicMaterial(), POST - 0.08, 1.2);

    const at = [];
    for (const { s, side, off } of spots) {
      const p = track.point(s, off - side * 1.2);
      at.push(p.x, track.point(s, off).y + POST - 0.16, p.z);
    }
    const dots = new THREE.BufferGeometry();
    dots.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    const glow = add(new THREE.Points(dots, new THREE.PointsMaterial({ map: halo(), size: 3.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 })));

    // the pools: a patch of the road under each lamp, following its hills and banking
    const pos = [], uv = [];
    const ALONG = 8, ACROSS = 6;
    for (const { s, side } of spots) {
      const centre = side * track.frame(s).w * 0.3;
      const corner = (i, j) => {
        const ds = (i / ALONG - 0.5) * 2 * REACH;
        const t = (s + ds + track.length) % track.length;
        const f = track.frame(t);
        const off = Math.max(-f.w - track.run(t, -1), Math.min(f.w + track.run(t, 1), centre + (j / ACROSS - 0.5) * 2 * SPREAD));
        const p = track.point(t, off);
        return { at: [p.x, p.y + 0.05, p.z], uv: [0.5 + ds / (2 * REACH), 0.5 + (off - centre) / (2 * SPREAD)] };
      };
      for (let i = 0; i < ALONG; i++) {
        for (let j = 0; j < ACROSS; j++) {
          const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
          for (const v of [a, b, c, a, c, d]) {
            pos.push(...v.at);
            uv.push(...v.uv);
          }
        }
      }
    }
    const patches = new THREE.BufferGeometry();
    patches.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    patches.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const light = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, fog: true,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8,
      uniforms: { tint: { value: new THREE.Color() }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
      vertexShader: `
        varying vec2 vUv; varying float vDepth;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.);
          vUv = uv; vDepth = -view.z;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform vec3 tint; uniform float fogNear, fogFar;
        varying vec2 vUv; varying float vDepth;
        void main() {
          float a = max(1. - length(vUv * 2. - 1.), 0.);
          gl_FragColor = vec4(tint, a * a * (1. - smoothstep(fogNear, fogFar, vDepth)));
        }`,
    });
    const pools = add(new THREE.Mesh(patches, light));
    pools.renderOrder = 1;
    return { posts, arms, heads, glow, pools };
  };

  painters.push((p) => {
    if (!p.lamps) {
      if (built) for (const mesh of Object.values(built)) mesh.visible = false;
      return;
    }
    built ??= build();
    for (const mesh of Object.values(built)) mesh.visible = true;
    built.posts.material.color.set(p.post);
    built.arms.material.color.set(p.post);
    built.heads.material.color.set(p.lamp);
    built.glow.material.color.set(p.lamp);
    built.pools.material.uniforms.tint.value.set(p.lamp).multiplyScalar(0.42);
  });
}

/** A beam from the nose of your car (and of the second player's). */
export function headlights(scene) {
  const beams = [0, 1].map(() => {
    const light = new THREE.SpotLight(0xfff2dc, 110, 130, 0.46, 0.75, 1);
    light.visible = false;
    scene.add(light, light.target);
    return light;
  });
  return {
    /** Puts a beam on the nose of each of `cars` (their groups on screen); no more than two. */
    aim(cars) {
      beams.forEach((light, i) => {
        const car = cars[i];
        light.visible = Boolean(car);
        if (!car) return;
        light.position.set(0, 1.4, 1.2).applyQuaternion(car.quaternion).add(car.position);
        light.target.position.set(0, -0.4, 30).applyQuaternion(car.quaternion).add(car.position);
      });
    },
  };
}
