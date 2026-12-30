// The last pass over the picture: the edges streak with speed, the corners darken a little and
// there is film grain over it all. The middle, where the road is going, stays sharp.
import * as THREE from 'three';

const FRAGMENT = `
uniform sampler2D picture;
uniform float rush, time, aspect;
varying vec2 vUv;
float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 from = vUv - vec2(.5, .52);
  float r = length(from * vec2(clamp(aspect, .6, 1.5), 1.));
  float edge = smoothstep(.24, .85, r);
  vec2 streak = from * edge * rush * .11;
  vec2 fringe = from * edge * rush * .006; // red and blue part a touch at speed
  vec3 c;
  if (rush * edge < .002) { // nothing to streak (standing still, or the middle): one read, not thirty
    c = texture2D(picture, vUv).rgb;
  } else {
    float jitter = noise(vUv * 913. + time);
    c = vec3(0.);
    for (int i = 0; i < 10; i++) {
      vec2 uv = vUv - streak * ((float(i) + jitter) / 10.);
      c += vec3(texture2D(picture, uv + fringe).r, texture2D(picture, uv).g, texture2D(picture, uv - fringe).b);
    }
    c /= 10.;
  }
  c *= 1. - .3 * smoothstep(.42, 1.05, r);
  c += (noise(gl_FragCoord.xy * .7 + time * 61.) - .5) * .07;
  gl_FragColor = vec4(c, 1.);
}`;

/** `calm` is for people who asked their system for less motion: no streaks, still grain. */
export function createEffects(renderer, { calm = false } = {}) {
  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const uniforms = { picture: { value: target.texture }, rush: { value: 0 }, time: { value: 0 }, aspect: { value: 1 } };
  const screen = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
    }),
  );
  screen.frustumCulled = false;
  const flat = new THREE.Camera();
  let second = null; // the other half's picture, with two players
  let size = [1, 1, 1];
  const streaks = (speed) => {
    const rush = Math.min(1, Math.max(0, (speed - 25) / 55));
    return calm ? 0 : rush * rush * (3 - 2 * rush);
  };
  const tick = (dt) => {
    if (!calm) uniforms.time.value = (uniforms.time.value + dt) % 10;
  };
  const fit = (into, height) => into.setSize(Math.floor(size[0] * size[2]), Math.floor(height * size[2]));
  return {
    setSize(width, height, ratio) {
      size = [width, height, ratio];
    },
    /** `speed` in m/s. */
    render(scene, camera, speed, dt) {
      fit(target, size[1]); // as it was, after a split
      uniforms.picture.value = target.texture;
      uniforms.aspect.value = size[0] / size[1];
      uniforms.rush.value = streaks(speed);
      tick(dt);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(screen, flat);
    },
    /** Two views, one above the other: each {camera, speed, ready}, where `ready()` sets the scene
     *  up for that view just before it is drawn. */
    split(scene, views, dt) {
      const [width, height] = size, half = Math.floor(height / 2);
      second ??= new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
      const into = [target, second];
      views.forEach(({ camera, ready }, i) => {
        fit(into[i], half);
        ready();
        renderer.setRenderTarget(into[i]);
        renderer.render(scene, camera);
      });
      renderer.setRenderTarget(null);
      renderer.setScissorTest(true);
      tick(dt);
      uniforms.aspect.value = width / half;
      views.forEach(({ speed }, i) => {
        renderer.setViewport(0, i ? 0 : height - half, width, half);
        renderer.setScissor(0, i ? 0 : height - half, width, half);
        uniforms.picture.value = into[i].texture;
        uniforms.rush.value = streaks(speed);
        renderer.render(screen, flat);
      });
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
    },
  };
}
