// DORD Drive: sets up the scene, loads a track, runs the loop, moves the camera and writes the HUD.
import * as THREE from 'three';
import { clamp, wrapAngle, forwardOf, rightOf, makeOval, makeStreetTrack } from './track.js';
import { createCar, placeCar, stepCar, createLapTimer } from './physics.js';
import { createRecorder, poseAt, packLap, unpackLap } from './ghost.js';
import { createTelemetry } from './telemetry.js';
import { buildWorld } from './world.js';
import { buildCar } from './car.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { PALETTES, preferredTheme, saveTheme } from './theme.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';

THREE.ColorManagement.enabled = false; // the colours on screen are the ones written in theme.js

const $ = (id) => document.getElementById(id);
const STEP = 1 / 120;
const CAMERAS = ['chase', 'tv', 'cockpit'];
// The cameras fixed to the car, in its own metres (+z is forward): where each is and looks,
// its angle of view and how much that opens with speed, and how close it can see.
const MOUNTS = {
  tv: { at: [0, 1.22, -0.78], to: [0, 0.45, 12], fov: 60, widen: 12, near: 0.2 },
  cockpit: { at: [0, 0.805, 0.03], to: [0, -0.7, 14], fov: 62, widen: 8, near: 0.1 },
};
const GHOSTS = ['best', 'last', 'off']; // which lap the ghost car drives
const TRACKS = {
  // `rev` goes up when a track's layout changes, so that times set on the old one don't count
  auckland: { about: 'Auckland streets · 6.0 km · over the flyover, up to Karangahape Road and back', data: 'data/auckland.json', fog: [240, 1600], rev: 2 },
  domain: { about: 'Auckland Domain · 6.1 km · up past the museum and over Grafton Bridge', data: 'data/domain.json', fog: [260, 1700], rev: 1 },
  rouen: { about: 'Rouen streets · 4.3 km · two bridges over the Seine and the tunnel by the cathedral', data: 'data/rouen.json', fog: [260, 1700] },
  rouen2: { about: 'Rouen streets · 4.5 km · two roundabouts, two bridges over the Seine and the climb up Rue Jeanne d’Arc', data: 'data/rouen2.json', fog: [260, 1700], rev: 1 },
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
const debug = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
const gpu = debug ? renderer.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x000000, 160, 950);
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 4000);
const hemi = new THREE.HemisphereLight(0xffffff, 0x445588, 2.3);
const sun = new THREE.DirectionalLight(0xffffff, 1.15);
sun.position.set(-0.5, 0.8, 0.35);
scene.add(hemi, sun);
const model = buildCar();
const phantom = buildCar({ ghost: true });
phantom.group.visible = false;
scene.add(model.group, phantom.group);

// everything that changes with the track
let id, track, world, car, timer, previous, best;
let ghosts = { best: null, last: null }, ghostAt; // the laps to replay, and where the ghost last was
let clock = 0, pending = 0, started = false, shake = 0, toastUntil = 0, light = 1;
const maps = new Map(); // track id -> its map data, once downloaded
const recorder = createRecorder();

// how you like it, kept between visits
let view = Math.max(0, CAMERAS.indexOf(stored('dord-drive.camera')));
let lineOn = stored('dord-drive.line') !== 'off';
let ghostMode = GHOSTS.includes(stored('dord-drive.ghost-car')) ? stored('dord-drive.ghost-car') : 'best';
const recordKey = (kind) => `dord-drive.${kind}.${id}${TRACKS[id].rev ? `.${TRACKS[id].rev}` : ''}`;
function showChoices() {
  model.setCockpit(CAMERAS[view] === 'cockpit');
  world?.setLine(lineOn);
  $('line').setAttribute('aria-pressed', lineOn);
  $('ghost').textContent = `Ghost: ${ghostMode}`;
}

/* ---- telemetry ---- */

// Only the private playable copy has a store for laps (js/telemetry.js). Elsewhere this stays off.
let log = null, keyLayout = 'wasd';
window.claude?.use?.('db').then((db) => {
  if (!db) return;
  let writing = Promise.resolve(); // one write at a time
  log = createTelemetry((name, lap) => {
    writing = writing.then(() => db.doc(`laps/${name}`).set(lap)).catch((error) => console.warn('lap not saved', error.message));
  });
  $('logging').hidden = false;
  addEventListener('visibilitychange', () => document.hidden && log.flush());
}).catch(() => {});

// what else to know about a lap
const context = () => ({
  track: id, rev: TRACKS[id].rev ?? 1, camera: CAMERAS[view], line: lineOn, ghost: ghostMode,
  input: document.body.classList.contains('touch') ? 'touch' : keyLayout,
  calm, screen: [innerWidth, innerHeight, devicePixelRatio], gpu,
});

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
  phantom.setPalette(p);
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
      $('about').textContent = `Couldn’t download the ${next[0].toUpperCase()}${next.slice(1)} map. Check your connection, or drive the oval.`;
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
    best = Number(stored(recordKey('best'))) || null;
    ghosts = { best: unpackLap(stored(recordKey('ghost'))), last: null };
    showChoices();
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
  recorder.reset();
  log?.stop();
  ghostAt = undefined;
  phantom.group.visible = false;
  previous = pose();
  shake = toastUntil = 0;
  chase = null;
  $('toast').hidden = true;
}

/* ---- controls ---- */

const actions = {
  reset() {
    log?.note('reset', car);
    placeCar(car, track, car.s, 0);
    previous = pose();
  },
  camera() {
    view = (view + 1) % CAMERAS.length;
    store('dord-drive.camera', CAMERAS[view]);
    showChoices();
    log?.note(`camera ${CAMERAS[view]}`, car);
    chase = null;
  },
  line() {
    lineOn = !lineOn;
    store('dord-drive.line', lineOn ? 'on' : 'off');
    showChoices();
  },
  ghost() {
    ghostMode = GHOSTS[(GHOSTS.indexOf(ghostMode) + 1) % GHOSTS.length];
    store('dord-drive.ghost-car', ghostMode);
    showChoices();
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
    keyLayout = layout;
    const keys = layout === 'zqsd' ? ['Z', 'Q', 'S', 'D'] : ['W', 'A', 'S', 'D'];
    document.querySelectorAll('[data-keys]').forEach((el) => { el.textContent = keys.join(' '); });
  },
});
$('go').addEventListener('click', () => {
  start();
  $('go').blur();
});
for (const name of ['camera', 'line', 'ghost', 'theme', 'reset', 'menu']) {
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
let chase = null; // the chase camera's own heading, slope and up, which lag the car's a little

// Sits a car flat on the road, hill and banking: heights under the nose, tail and both sides.
// It leaves the car's own forward and up in the vectors given to it.
function place(group, x, z, psi, hint, forward, up) {
  const height = (px, pz) => {
    const at = track.locate(px, pz, hint);
    return track.height(at.frame, clamp(at.off, -at.frame.w, at.frame.w));
  };
  const [fx, fz] = forwardOf(psi), [rx, rz] = rightOf(psi);
  const nose = height(x + fx * 1.8, z + fz * 1.8), tail = height(x - fx * 1.8, z - fz * 1.8);
  const right = height(x + rx * 0.9, z + rz * 0.9), left = height(x - rx * 0.9, z - rz * 0.9);
  forward.set(fx * 3.6, nose - tail, fz * 3.6).normalize();
  across.set(rx * 1.8, right - left, rz * 1.8).normalize();
  up.crossVectors(across, forward).normalize();
  leftAxis.crossVectors(up, forward);
  group.position.set(x, (nose + tail + right + left) / 4, z);
  group.quaternion.setFromRotationMatrix(basis.makeBasis(leftAxis, up, forward));
}

const target = new THREE.Vector3(), ahead = new THREE.Vector3(), tilt = new THREE.Vector3();
function aimCamera(dt, speed, psi) {
  const mount = MOUNTS[CAMERAS[view]];
  const p = model.group.position, q = model.group.quaternion;
  let fov = 60, widen = 16, near = 0.5;
  if (mount) { // bolted to the car
    camera.position.fromArray(mount.at).applyQuaternion(q).add(p);
    target.fromArray(mount.to).applyQuaternion(q).add(p);
    camera.up.set(0, 1, 0).applyQuaternion(q);
    ({ fov, widen, near } = mount);
  } else {
    // The chase camera takes the heading, the slope and the banking a little late, so a change
    // of gradient is a smooth tilt and nothing in the road shows as a shake. It tilts only half
    // as much as the road does, so that a climb looks like a climb.
    tilt.copy(up).lerp(WORLD_UP, 0.25).normalize();
    const slope = forward.y / Math.hypot(forward.x, forward.z);
    chase ??= { psi, slope, up: tilt.clone() };
    chase.psi += wrapAngle(psi - chase.psi) * (1 - Math.exp(-dt * 7));
    chase.slope += (slope - chase.slope) * (1 - Math.exp(-dt * 5));
    chase.up.lerp(tilt, 1 - Math.exp(-dt * 5)).normalize();
    const [fx, fz] = forwardOf(chase.psi);
    ahead.set(fx, chase.slope / 2, fz).normalize();
    camera.position.copy(p).addScaledVector(ahead, -7.6).addScaledVector(chase.up, 2.5);
    keepInside();
    target.copy(p).addScaledVector(ahead, 5).addScaledVector(chase.up, 0.9);
    camera.up.copy(chase.up);
  }
  if (shake > 0.002 && !calm) { // only a real hit
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
  }
  camera.lookAt(target);
  // a tall phone screen needs a wider view to see the corner coming
  const next = fov + (calm ? 0 : widen * clamp(speed / 84, 0, 1)) + Math.max(0, 1 - camera.aspect) * 24;
  if (Math.abs(camera.fov - next) > 0.05 || camera.near !== near) {
    camera.fov = next;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

// The camera swings wide in hairpins; keep it this side of the barriers and above the road.
function keepInside() {
  const at = track.locate(camera.position.x, camera.position.z, car.i);
  const room = at.frame.w + track.run(at.s, Math.sign(at.off)) - 0.6;
  if (Math.abs(at.off) > room) {
    const [rx, rz] = rightOf(at.frame.psi), over = at.off - Math.sign(at.off) * room;
    camera.position.x -= rx * over;
    camera.position.z -= rz * over;
  }
  camera.position.y = Math.max(camera.position.y, track.height(at.frame, clamp(at.off, -room, room)) + 0.9);
}

// The ghost drives a recorded lap, started when you cross the line. It fades out close to you.
const ghostForward = new THREE.Vector3(), ghostUp = new THREE.Vector3();
let ghostWas = null;
function drawGhost(blend) {
  const lap = ghostMode === 'off' ? null : ghosts[ghostMode];
  const pose = lap && timer.start !== null ? poseAt(lap, Math.max(0, clock - (1 - blend) * STEP - timer.start)) : null;
  const gap = pose ? Math.hypot(pose.x - car.x, pose.z - car.z) : 0;
  const solid = 0.5 * clamp((gap - 2.5) / 10, 0, 1);
  phantom.group.visible = solid > 0.02;
  if (!pose) return;
  ghostAt = track.locate(pose.x, pose.z, ghostAt).i;
  place(phantom.group, pose.x, pose.z, pose.psi, ghostAt, ghostForward, ghostUp);
  phantom.setOpacity(solid);
  if (ghostWas) phantom.spin(Math.min(2, Math.hypot(pose.x - ghostWas.x, pose.z - ghostWas.z)));
  ghostWas = pose;
}

function draw(dt, blend) {
  const x = previous.x + (car.x - previous.x) * blend;
  const z = previous.z + (car.z - previous.z) * blend;
  const psi = previous.psi + wrapAngle(car.psi - previous.psi) * blend;
  place(model.group, x, z, psi, car.i, forward, up);
  model.setRide(car.ride);
  // the car goes into the shade of a tunnel, and comes out of it, over a few frames
  light += ((track.inTunnel(car.s) ? 0.55 : 1) - light) * (1 - Math.exp(-dt * 10));
  model.setShade(light);
  drawGhost(blend);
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
      else if (timer.start !== null) recorder.step(clock - timer.start, car.x, car.z, car.psi);
      if (log) {
        log.step(car, controls);
        if (lap) log.end(lap);
        if (!log.active && timer.start !== null) log.begin(car, context());
      }
      // kerbs and bumps move the car, never the view; only a real hit jolts it
      if (car.hit > 4) shake = Math.max(shake, Math.min(0.3, (car.hit - 4) * 0.02));
      shake *= Math.exp(-STEP * 7);
      pending -= STEP;
    }
    model.spin((car.vx * Math.sin(car.psi) + car.vz * Math.cos(car.psi)) * dt);
    log?.frame(dt);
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
    store(recordKey('best'), String(lap));
  }
  ghosts.last = recorder.finish(lap, clock - timer.start, car.x, car.z, car.psi);
  if (!ghosts.best || lap < ghosts.best.time) {
    ghosts.best = ghosts.last;
    store(recordKey('ghost'), packLap(ghosts.best));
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
    get world() { return world; },
    get camera() { return camera; },
    get ghosts() { return ghosts; },
    get model() { return model.group; },
    get ghostCar() { return phantom.group; },
    timer: () => timer,
    tick,
    load,
    restart,
    stop: () => renderer.setAnimationLoop(null),
    /** One frame from anywhere, looking at anything: [x, y, z] each. */
    peek(from, to) {
      camera.position.fromArray(from);
      camera.up.set(0, 1, 0);
      camera.lookAt(...to);
      world.sky.position.copy(camera.position);
      effects.render(scene, camera, 0, 0);
    },
  };
});
