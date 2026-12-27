// DORD Drive: sets up the scene, loads a track, runs the loop, moves the camera and writes the HUD.
import * as THREE from 'three';
import { clamp, wrapAngle, forwardOf, rightOf, makeOval, makeStreetTrack } from './track.js';
import { createCar, placeCar, stepCar, createLapTimer } from './physics.js';
import { buildWorld } from './world.js';
import { buildCar } from './car.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { PALETTES, preferredTheme, saveTheme } from './theme.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';

THREE.ColorManagement.enabled = false; // the colours on screen are the ones written in theme.js

const $ = (id) => document.getElementById(id);
const STEP = 1 / 120;
const CAMERAS = ['chase', 'far', 'onboard'];
const TRACKS = {
  auckland: { about: 'Auckland streets · 6.0 km · up to Karangahape Road and back', data: 'data/auckland.json', fog: [240, 1600] },
  oval: { about: 'Oval 01 · 1.6 km · 24° banking', fog: [160, 950] },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const stored = (key) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const store = (key, value) => {
  try { localStorage.setItem(key, value); } catch { /* storage off */ }
};

for (const el of document.querySelectorAll('[data-logo]')) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', LOGO_BOX.join(' '));
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', LOGO_PATH);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  el.replaceChildren(svg);
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
} catch (error) {
  $('fail').hidden = false;
  $('start').hidden = true;
  throw error;
}
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const effects = createEffects(renderer, { calm });

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x000000, 160, 950);
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 4000);
const hemi = new THREE.HemisphereLight(0xffffff, 0x445588, 2.3);
const sun = new THREE.DirectionalLight(0xffffff, 1.15);
sun.position.set(-0.5, 0.8, 0.35);
scene.add(hemi, sun);
const model = buildCar();
scene.add(model.group);

// everything that changes with the track
let id, track, world, car, timer, previous, best;
let clock = 0, pending = 0, started = false, shake = 0, view = 0, toastUntil = 0;
const maps = new Map(); // track id -> its map data, once downloaded

/* ---- theme ---- */

let theme;
function applyTheme(next) {
  theme = next;
  const p = PALETTES[next];
  document.documentElement.dataset.theme = next;
  document.querySelector('meta[name="theme-color"]').content = p.fog;
  renderer.setClearColor(p.fog);
  scene.fog.color.set(p.fog);
  hemi.color.set(p.hemiSky);
  hemi.groundColor.set(p.hemiGround);
  world?.setPalette(p);
  model.setPalette(p);
  const other = next === 'dark' ? 'Light' : 'Dark';
  $('theme').textContent = other;
  $('theme').setAttribute('aria-label', `${other} mode`);
}
applyTheme(preferredTheme());
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme(preferredTheme()));

/* ---- tracks ---- */

let loading = 0;
async function load(next) {
  const turn = ++loading; // a second choice made while the first downloads wins
  const spec = TRACKS[next];
  document.querySelectorAll('[data-track]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.track === next));
  $('about').textContent = spec.about;
  $('go').disabled = true;
  $('go').textContent = 'Loading';
  let data = null;
  if (spec.data) {
    try {
      if (!maps.has(next)) {
        const response = await fetch(spec.data);
        if (!response.ok) throw new Error(`${spec.data}: ${response.status}`);
        maps.set(next, await response.json());
      }
      data = maps.get(next);
    } catch (error) {
      console.error(error);
      if (turn !== loading) return;
      await load('oval');
      store('dord-drive.track', next); // still what they asked for: try it again next visit
      $('about').textContent = 'Couldn’t download the Auckland map. Check your connection, or drive the oval.';
      return;
    }
  }
  if (turn !== loading) return;
  if (next !== id) {
    id = next;
    track = data ? makeStreetTrack(data) : makeOval();
    world?.dispose();
    [scene.fog.near, scene.fog.far] = spec.fog;
    world = buildWorld(scene, track, { anisotropy: renderer.capabilities.getMaxAnisotropy(), data });
    world.setPalette(PALETTES[theme]);
    car = createCar(track, track.length - 14);
    best = Number(stored(`dord-drive.best.${id}`)) || null;
    restart();
    $('credit').hidden = !data;
    $('credit').textContent = data?.credit ?? '';
    store('dord-drive.track', id);
  }
  $('go').disabled = false;
  $('go').textContent = 'Drive';
}

/** Puts the car back behind the line (or at `s`) and starts the timing again. */
function restart(s = track.length - 14) {
  placeCar(car, track, s);
  timer = createLapTimer(track.length, car.s);
  previous = pose();
  shake = toastUntil = 0;
  chase = null;
  $('toast').hidden = true;
}

/* ---- controls ---- */

const actions = {
  reset() {
    placeCar(car, track, car.s, 0);
    previous = pose();
  },
  camera() {
    view = (view + 1) % CAMERAS.length;
    chase = null;
  },
  theme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    applyTheme(next);
  },
  menu() {
    started = false;
    $('start').hidden = false;
  },
};
function start() {
  if (started || $('go').disabled) return;
  started = true;
  $('start').hidden = true;
}
const input = createInput({
  onAction: (name) => track && actions[name](),
  onDrive: start,
  onLayout(layout) {
    const keys = layout === 'zqsd' ? ['Z', 'Q', 'S', 'D'] : ['W', 'A', 'S', 'D'];
    document.querySelectorAll('[data-keys]').forEach((el) => { el.textContent = keys.join(' '); });
  },
});
$('go').addEventListener('click', () => {
  start();
  $('go').blur();
});
for (const name of ['camera', 'theme', 'reset', 'menu']) {
  $(name).addEventListener('click', () => {
    if (track) actions[name]();
    $(name).blur(); // so Space goes back to braking
  });
}
for (const button of document.querySelectorAll('[data-track]')) {
  button.addEventListener('click', () => {
    load(button.dataset.track);
    button.blur();
  });
}
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

/* ---- frame ---- */

function pose() {
  return { x: car.x, z: car.z, psi: car.psi };
}

const forward = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(), leftAxis = new THREE.Vector3();
const basis = new THREE.Matrix4();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
let chase = null; // the camera's own heading and up, which lag the car's a little

// Sits the car flat on the road, hill and banking: heights under the nose, tail and both sides.
function place(x, z, psi) {
  const height = (px, pz) => {
    const at = track.locate(px, pz, car.i);
    return track.height(at.frame, clamp(at.off, -at.frame.w, at.frame.w));
  };
  const [fx, fz] = forwardOf(psi), [rx, rz] = rightOf(psi);
  const nose = height(x + fx * 1.8, z + fz * 1.8), tail = height(x - fx * 1.8, z - fz * 1.8);
  const right = height(x + rx * 0.9, z + rz * 0.9), left = height(x - rx * 0.9, z - rz * 0.9);
  forward.set(fx * 3.6, nose - tail, fz * 3.6).normalize();
  across.set(rx * 1.8, right - left, rz * 1.8).normalize();
  up.crossVectors(across, forward).normalize();
  leftAxis.crossVectors(up, forward);
  model.group.position.set(x, (nose + tail + right + left) / 4, z);
  model.group.quaternion.setFromRotationMatrix(basis.makeBasis(leftAxis, up, forward));
}

function aimCamera(dt, speed, psi) {
  const k = clamp(speed / 84, 0, 1);
  const onboard = CAMERAS[view] === 'onboard';
  const tilt = up.clone().lerp(WORLD_UP, onboard ? 0 : 0.25).normalize();
  if (!chase) chase = { psi, up: tilt.clone() };
  chase.psi += wrapAngle(psi - chase.psi) * (1 - Math.exp(-dt * (onboard ? 30 : 7)));
  chase.up.lerp(tilt, 1 - Math.exp(-dt * (onboard ? 20 : 5))).normalize();

  const lag = onboard ? 0 : wrapAngle(chase.psi - psi);
  const ahead = forward.clone().applyAxisAngle(up, lag).normalize();
  const p = model.group.position;
  const rig = { chase: [7.6, 2.5, 5, 0.9, 60, 16], far: [15, 6, 4, 0.5, 55, 8], onboard: [1.15, 1.7, 22, 0.5, 66, 12] }[CAMERAS[view]];
  const [back, high, lookAhead, lookUp, fov, widen] = rig;
  camera.position.copy(p).addScaledVector(ahead, -back).addScaledVector(chase.up, high);
  if (!onboard) keepInside();
  const target = p.clone().addScaledVector(ahead, lookAhead).addScaledVector(chase.up, lookUp);
  if (shake > 0.002 && !calm) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
  }
  camera.up.copy(chase.up);
  camera.lookAt(target);
  // a tall phone screen needs a wider view to see the corner coming
  const next = fov + (calm ? 0 : widen * k) + Math.max(0, 1 - camera.aspect) * 24;
  if (Math.abs(camera.fov - next) > 0.05) {
    camera.fov = next;
    camera.updateProjectionMatrix();
  }
}

// The camera swings wide in hairpins; keep it this side of the barriers and above the road.
function keepInside() {
  const at = track.locate(camera.position.x, camera.position.z, car.i);
  const room = at.frame.w - 0.6;
  if (Math.abs(at.off) > room) {
    const [rx, rz] = rightOf(at.frame.psi), over = at.off - Math.sign(at.off) * room;
    camera.position.x -= rx * over;
    camera.position.z -= rz * over;
  }
  camera.position.y = Math.max(camera.position.y, track.height(at.frame, clamp(at.off, -room, room)) + 0.9);
}

function draw(dt, blend) {
  const x = previous.x + (car.x - previous.x) * blend;
  const z = previous.z + (car.z - previous.z) * blend;
  const psi = previous.psi + wrapAngle(car.psi - previous.psi) * blend;
  place(x, z, psi);
  model.setRide(car.ride);
  const speed = Math.hypot(car.vx, car.vz);
  aimCamera(dt, speed, psi);
  world.sky.position.copy(camera.position);
  hud(speed);
  effects.render(scene, camera, started ? speed : 0, dt);
}

/** Advances the game by `dt` seconds and draws it. */
function tick(dt) {
  if (!track) return;
  if (started) {
    pending += dt;
    const controls = input.read();
    model.setSteer(car.steer);
    model.setBrake(controls.brake > 0);
    while (pending >= STEP) {
      previous = pose();
      stepCar(car, controls, track, STEP);
      clock += STEP;
      const lap = timer.update(car.s, clock, STEP);
      if (lap) finishLap(lap);
      const rumble = car.kerb && Math.hypot(car.vx, car.vz) > 8 ? 0.025 + Math.min(0.06, Math.abs(car.ride.vHeave) * 0.2) : 0;
      shake = Math.max(shake, Math.min(0.5, car.hit * 0.025), rumble);
      shake *= Math.exp(-STEP * 7);
      pending -= STEP;
    }
    model.spin((car.vx * Math.sin(car.psi) + car.vz * Math.cos(car.psi)) * dt);
  }
  draw(dt, started ? pending / STEP : 1);
}

/* ---- HUD ---- */

const GEARS = [0, 95, 135, 170, 205, 235, 265, 285, 310]; // km/h where each gear starts
const written = {};
function write(element, text) {
  if (written[element] !== text) $(element).textContent = written[element] = text;
}
const format = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`;

function hud(speed) {
  const kmh = Math.round(speed * 3.6);
  const [fx, fz] = forwardOf(car.psi);
  const backwards = car.vx * fx + car.vz * fz < -1;
  let gear = 1;
  while (gear < 8 && kmh >= GEARS[gear]) gear++;
  write('speed', String(kmh));
  write('gear', backwards ? 'R' : kmh < 2 ? 'N' : String(gear));
  $('revs').style.width = `${clamp((kmh - GEARS[gear - 1]) / (GEARS[gear] - GEARS[gear - 1]), 0, 1) * 100}%`;
  write('lap', String(timer.laps + 1));
  write('time', format(timer.start === null ? 0 : clock - timer.start));
  write('last', timer.last === null ? '–' : format(timer.last));
  write('best', best === null ? '–' : format(best));
  const street = track.place(car.s);
  $('place').hidden = !street;
  write('place', street);
  const road = track.frame(car.s);
  $('wrong').hidden = !(car.vx * Math.sin(road.psi) + car.vz * Math.cos(road.psi) < -4);
  if (toastUntil && clock > toastUntil) {
    $('toast').hidden = true;
    toastUntil = 0;
  }
}

function finishLap(lap) {
  const record = best === null || lap < best;
  if (record) {
    best = lap;
    store(`dord-drive.best.${id}`, String(lap));
  }
  $('toast').textContent = `${record ? 'Best lap' : 'Lap'} ${format(lap)}`;
  $('toast').hidden = false;
  toastUntil = clock + 3;
}

/* ---- run ---- */

function resize() {
  const w = innerWidth, h = innerHeight;
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3.7e6 / (w * h)));
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  effects.setSize(w, h, ratio);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
const frame = (now) => {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); // a hidden tab doesn't jump ahead
  last = now;
  tick(dt);
};

renderer.setAnimationLoop(frame); // draws nothing until a track is in
const asked = new URLSearchParams(location.search).get('track') ?? stored('dord-drive.track');
load(Object.hasOwn(TRACKS, asked) ? asked : 'auckland').then(() => {
  // for tests and the console
  window.drive = {
    get car() { return car; },
    get track() { return track; },
    timer: () => timer,
    tick,
    load,
    restart,
    stop: () => renderer.setAnimationLoop(null),
  };
});
