// DORD Drive: sets up the scene, loads a track, runs the loop, moves the camera and writes the HUD.
import * as THREE from 'three';
import { clamp, wrapAngle, forwardOf, rightOf, buildTrack } from './track.js';
import { createCar, placeCar, stepCar, createLapTimer, flyingStart } from './physics.js';
import { createRecorder, poseAt, packLap, unpackLap } from './ghost.js';
import { createPaceLap, stretched } from './pacelap.js';
import { createTelemetry } from './telemetry.js';
import { buildWorld } from './world.js';
import { buildCar } from './car.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { PALETTES, rainy, golden, moonlit, preferredTheme, saveTheme } from './theme.js';
import { LOGO_BOX, LOGO_PATH } from './logo.js';
import { pilot, assist } from './pilot.js';
import { LAPS, FIELD, FIELDS, SKILLS, COOL, MIXES, qualifyingTimes, adaptPace } from './race.js';
import { createDash } from './dash.js';
import { createRaceDay, chipOf } from './raceday.js';
import { createOverview, numberedCorners } from './overview.js';
import { arrowOf, callOf, createCoDriver, paceNotes } from './notes.js';
import { TRACKS, HOME, onMenu, raceMenu, fits, tracksFor } from './tracks.js';
import { CARS, DEFAULT_CAR, carMenu } from './cars.js';
import { createSound } from './sound.js';
import { createFx } from './fx.js';
import { createGovernor } from './governor.js';
import { dayOf, challengeFor, fill } from './cabinet.js';
import { RESUME, keepCar, keepTimer, keepField, resumable, restoreField } from './resume.js';
import { createRain } from './rain.js';
import { createMinimap } from './minimap.js';
import { createGamepad } from './gamepad.js';
import { targets, medalFor, nextTarget, nameOf } from './medals.js';
import { createSeason, nextTrack, standings, restore, lapsAt } from './season.js';
import { STAGES, createCareer, restoreCareer, nextRound as careerNextRound, rulesOf as careerRules, tableOf as careerTable, placeOf as careerPlace, scoreOnce } from './career.js';
import { createReplayer } from './replayer.js';
import { createRewind } from './rewind.js';
import { createPhoto } from './photo.js';
import { createGarage } from './garage.js';
import { painted } from './livery.js';
import { solids } from './replay.js';
import { createDrift } from './drift.js';
import { createEditor, savedTracks } from './editor.js';
import { trace, stamp } from './draw.js';
import { shape } from './outline.js';
import { headlights } from './night.js';
import { createPodium } from './podium.js';
import { createTilt } from './tilt.js';
import { createMenu, createChoice } from './menu.js';

THREE.ColorManagement.enabled = false; // the colours on screen are the ones written in theme.js

const $ = (id) => document.getElementById(id);
const written = {}; // id -> what it says, so that the page is only touched when that changes
function write(element, text) {
  if (written[element] !== text) $(element).textContent = written[element] = text;
}
const STEP = 1 / 120;
const CAMERAS = ['chase', 'tv', 'cockpit']; // tv and cockpit are fixed to the car (cars.js)
const CAMERA_NAMES = { chase: 'chase', tv: 'TV pod', cockpit: 'cockpit' };
const REVS = 14; // lights on the dash
const touch = matchMedia('(pointer: coarse)').matches; // a phone or a tablet
const GHOSTS = ['best', 'last', 'medal', 'off']; // which lap the ghost car drives
/** The gear for a speed, and how far through it (0 to 1). */
function gearAt(kmh) {
  const gears = CARS[cls].gears;
  let gear = 1;
  while (gear < gears.length - 1 && kmh >= gears[gear]) gear++;
  return [gear, clamp((kmh - gears[gear - 1]) / (gears[gear] - gears[gear - 1]), 0, 1)];
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const stored = (key) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const store = (key, value) => {
  try { localStorage.setItem(key, value); } catch { /* storage off */ }
};
// the car you are in (cars.js)
const linked = new URLSearchParams(location.search).get('car'), wanted = linked ?? stored('dord-drive.car');
let cls = Object.hasOwn(CARS, wanted) && (!CARS[wanted].parked || wanted === linked) ? wanted : DEFAULT_CAR;
// dry, the same at sunset or at night, or in the rain: less grip (physics.js), spray and a darker sky
const forecast = new URLSearchParams(location.search).get('weather') ?? stored('dord-drive.weather');
let wet = forecast === 'wet', sunset = forecast === 'sunset', night = forecast === 'night';
const weather = () => (wet ? 'wet' : sunset ? 'sunset' : night ? 'night' : 'dry');
const skyName = () => (wet ? 'Rain' : sunset ? 'Sunset' : night ? 'Night' : null);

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
  $('start').hidden = $('hud').hidden = true;
  throw error;
}
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const effects = createEffects(renderer, { calm });
const sound = createSound({ on: stored('dord-drive.sound') !== 'off', gearAt });
sound.setEngine(CARS[cls].engine);
const debug = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
const gpu = debug ? renderer.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x000000, 160, 950);
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 4000);
const lamps = headlights(scene);
const podium = createPodium(scene);
let winners = []; // the first three of the race just run, by name
let cheered = false; // and whether they have had their fanfare
const hemi = new THREE.HemisphereLight(0xffffff, 0x445588, 2.3);
const sun = new THREE.DirectionalLight(0xffffff, 1.15);
sun.position.set(-0.5, 0.8, 0.35);
scene.add(hemi, sun);
const builds = new Map(); // kind of car -> yours and its ghost, built the first time it is picked
function modelsFor(kind) {
  if (!builds.has(kind)) {
    const made = { model: buildCar({ cls: kind }), phantom: buildCar({ cls: kind, ghost: true }) };
    made.phantom.group.visible = false;
    scene.add(made.model.group, made.phantom.group);
    builds.set(kind, made);
  }
  return builds.get(kind);
}
let { model, phantom } = modelsFor(cls);
const fx = createFx(scene, { calm }); // tyre smoke, skid marks, sparks and spray
const rain = createRain(scene, { calm });
rain.set(wet);
const minimap = createMinimap($('minimap'));
for (let i = 0; i < REVS; i++) $('revs').append(document.createElement('i'));
const revLights = [...$('revs').children];

// everything that changes with the track
let id, track, world, overview, car, timer, previous, best;
let ghosts = { best: null, last: null }, ghostAt, ghostOf; // the laps to replay, where the ghost last was and on which
// 'menu', 'garage', 'intro' (the circuit from the air), 'drive' (on your own), 'race' or 'result'
let mode = 'menu';
let clock = 0, pending = 0, shake = 0, toastUntil = 0, light = 1;
// on your own you can take back a mistake; a lap with some of it taken back does not count
const rewinder = createRewind();
let rewinding = false, rewound = false;
let voided = 'Rewound'; // why this lap does not count, while `rewound` says it does not
const drift = createDrift();
let drifted = null; // how your last chain of slides ended, while that is up
// With two players: the second one's entry in the race, their camera and its chase. Else null.
let duel = null;
let raceKind = 'race';  // what the race on screen was started as, to start it again after a reload
let quali = null;       // a qualifying lap on: {lap, sheet} — the timesheet waits for a key until it is gone
let paused = false; // in a drive or a race: everything stands still until you carry on
const camera2 = new THREE.PerspectiveCamera(62, 1, 0.5, 4000);
const split = () => duel !== null && (mode === 'race' || mode === 'result');
let raceTime = null, resultAt = 0, resultNext = 0; // raceTime is null until the lights go out
let scoredAt = null; // the raceTime the result was scored at the flag (null until then)
let pedals = { throttle: 0, brake: 0, steer: 0 };   // as they were last held, for the sound
let then = null, introAt = 0;                      // what follows the intro, and when it began
const seen = new Set(); // tracks already shown from the air this visit
const maps = new Map(); // track id -> its map data, once downloaded
const recorder = createRecorder();

// how you like it, kept between visits
let view = Math.max(0, CAMERAS.indexOf(stored('dord-drive.camera')));
let lineMode = stored('dord-drive.line');
if (lineMode === 'on') lineMode = 'full'; // it used to be just on or off
if (!['full', 'braking', 'off'].includes(lineMode)) lineMode = 'full';
const LINE_MODES = { full: 'Full', braking: 'Braking only', off: 'Off' };
let mapNear = stored('dord-drive.map') === 'near'; // the map close up round your car, or the whole lap
minimap.setNear(mapNear);
let ghostMode = GHOSTS.includes(stored('dord-drive.ghost-car')) ? stored('dord-drive.ghost-car') : 'best';
// records are kept per track, layout, car and weather (the dry formula's under its old names)
const recordKey = (kind, track = id, car = cls, rain = wet) => `dord-drive.${kind}.${track}${TRACKS[track].rev ? `.${TRACKS[track].rev}` : ''}${car === DEFAULT_CAR ? '' : `.${car}`}${rain ? '.wet' : ''}`;
// the next race: how long, and where you start ('quali' is wherever your best lap puts you)
let laps = clamp(Math.round(Number(stored('dord-drive.laps'))) || LAPS, 1, 20);
// or a time and a lap more, in minutes (stored as '30m'); 0 for a number of laps
const TIMES = [5, 10, 15, 20, 30, 60, 1440];
let minutes = TIMES.find((m) => stored('dord-drive.laps') === `${m}m`) ?? 0;
const lengthName = (time, n) => (time ? `${time < 60 ? `${time} min` : `${time / 60} h`} + 1 lap` : `${n} lap${n === 1 ? '' : 's'}`);
let grid = stored('dord-drive.grid') ?? 'quali';
let field = FIELDS.includes(Number(stored('dord-drive.field'))) ? Number(stored('dord-drive.field')) : FIELD;
let mix = stored('dord-drive.mix') ?? '';
const mixMenu = Object.entries(MIXES).filter(([, pair]) => pair.every((c) => !CARS[c].parked)); // both classes on the menu
if (!['', ...mixMenu.map(([value]) => value)].includes(mix)) mix = '';
for (let n = 1; n <= 20; n++) $('laps').add(new Option(lengthName(0, n), n, false, !minutes && n === laps));
for (const m of TIMES) $('laps').add(new Option(lengthName(m), `${m}m`, false, m === minutes));
for (const n of FIELDS) $('field').add(new Option(n, n, false, n === field));
$('mix').add(new Option('Single class', '', false, mix === ''));
for (const [value, pair] of mixMenu) $('mix').add(new Option(pair.map((c) => CARS[c].name).join(' + '), value, false, value === mix));
// a pair of classes is only raced from one of its own cars; otherwise it is a single-class race,
// and your pick is kept for when you are back in one of them
const mixOf = () => (MIXES[mix]?.includes(cls) ? MIXES[mix] : null);
// the places to start from: the first ten, every fifth after them and the back of the grid
function fillGrid() {
  const places = Array.from({ length: field }, (_, i) => i + 1).filter((n) => n <= 10 || n % 5 === 0 || n === field).map(String);
  if (!['quali', 'qualifying', 'random', ...places].includes(grid)) grid = 'quali';
  $('grid').replaceChildren(...[['quali', 'On pace'], ['qualifying', 'Qualifying'], ['random', 'Random'], ...places.map((n) => [n, `P${n}`])].map(([value, text]) => new Option(text, value, false, value === grid)));
}
fillGrid();
let skill = stored('dord-drive.skill') ?? 'pro';
if (!Object.hasOwn(SKILLS, skill)) skill = 'pro';
for (const value of Object.keys(SKILLS)) $('skill').add(new Option(value[0].toUpperCase() + value.slice(1), value, false, value === skill));
for (const id of ['laps', 'field', 'grid', 'skill', 'mix']) {
  $(id).addEventListener('change', () => {
    if (id === 'laps') {
      const value = $(id).value;
      minutes = value.endsWith('m') ? parseInt(value, 10) : 0;
      if (!minutes) laps = Number(value);
    }
    else if (id === 'field') {
      field = Number($(id).value);
      fillGrid();
      for (const row of $('setup-choices').children) row.show(); // the start may have moved
    } else if (id === 'grid') grid = $(id).value;
    else if (id === 'mix') mix = $(id).value;
    else skill = $(id).value;
    store(`dord-drive.${id}`, $(id).value);
    $(id).blur(); // so the keys go back to driving
  });
}
// the co-driver: notes on screen, spoken too, or neither
const speech = window.speechSynthesis;
if (!speech) $('codriver').querySelector('[value="voice"]').remove();
let codriver = stored('dord-drive.codriver') ?? 'off';
if (![...$('codriver').options].some((o) => o.value === codriver)) codriver = 'off';
let coDriver = null, noted = null; // the notes of the track loaded, and the one on screen
$('codriver').value = codriver;
$('codriver').addEventListener('change', () => {
  codriver = $('codriver').value;
  store('dord-drive.codriver', codriver);
  if (codriver === 'voice') say('Co-driver ready'); // some browsers only speak once asked by hand
  $('codriver').blur();
});
$('weather').value = weather();
$('weather').addEventListener('change', () => {
  setWeather($('weather').value);
  $('weather').blur();
});
/** What the pause menu's buttons say. */
function showChoices() {
  showSound();
  model.setCockpit(CAMERAS[view] === 'cockpit');
  world?.setLine(lineMode);
  $('line').setAttribute('aria-pressed', lineMode !== 'off');
  write('line', `Racing line: ${LINE_MODES[lineMode]}`);
  write('camera', `Camera: ${CAMERA_NAMES[CAMERAS[view]]}`);
  write('ghost', `Ghost: ${ghostName()}`);
  write('map-zoom', `Map: ${mapNear ? 'close up' : 'whole lap'}`);
  repaint();
}
function showSound() {
  $('sound').setAttribute('aria-pressed', sound.on);
  write('sound', `Sound: ${sound.on ? 'on' : 'off'}`);
}
// the menu's rows of choices say what is so, however it was changed. The season's track ticks
// share the .choice class for their looks but are plain buttons with no show, so call it only
// where it exists — calling it on a tick threw inside load(), leaving the menu on "Loading"
function repaint() {
  for (const row of $('start').querySelectorAll('.choice')) row.show?.();
}

const format = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`;
const formatShort = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; // for targets
const dash = createDash(
  { delta: $('delta'), cells: $('cells'), sectors: $('sectors') },
  { read: () => stored(recordKey('splits')), write: (value) => store(recordKey('splits'), value) },
);
const raceday = createRaceDay({ scene, place, format, elements: { lights: $('lights'), top: $('order-top'), roll: $('roll'), order: $('order'), title: $('result-title'), result: $('result-list'), below: $('map-panel'), dash: $('cluster') } });
const racing = () => Boolean(raceday.race);
const alone = () => Boolean(quali && !quali.sheet); // your qualifying lap: the others wait on the grid until the timesheet
const replayer = createReplayer({
  format: formatShort,
  elements: Object.fromEntries(Object.entries({
    lap: 'replay-lap', chip: 'replay-chip', name: 'replay-name', place: 'replay-place', speed: 'replay-kmh',
    seek: 'replay-seek', play: 'replay-play', rate: 'replay-rate', camera: 'replay-camera', follow: 'replay-follow',
  }).map(([key, id]) => [key, $(id)])),
});
let watched = null; // what to go back to after a replay
let flagged = 0;    // when you took the flag, on the game's clock
let shown = { car: 0, rush: true }; // the car the replay's last shot was of, and whether it streaked
let snapped = false; // photo mode was opened from the driving, so Done goes straight back to it
// low down, a camera walking round your car stays this side of the barriers, so no fence gets in
// the way, and above the road; high up, it may go where it likes
function confine(position) {
  const near = Math.hypot(position.x - car.x, position.z - car.z) < 50;
  const at = track.locate(position.x, position.z, near ? car.i : undefined);
  const room = at.frame.w + track.run(at.s, Math.sign(at.off)) - 0.6, off = clamp(at.off, -room, room);
  const ground = track.height(at.frame, off);
  if (position.y > ground + 7 || Math.abs(at.off) > room + 40) return;
  const [rx, rz] = rightOf(at.frame.psi);
  position.x -= rx * (at.off - off);
  position.z -= rz * (at.off - off);
  position.y = Math.max(position.y, ground + 0.35);
}
const garageRoom = createGarage({
  camera, canvas: $('view'), confine,
  elements: Object.fromEntries(Object.entries({
    root: 'garage', bar: 'garage-bar', swatches: 'swatches', body: 'paint-body', accent: 'paint-accent', number: 'paint-number', team: 'paint-team', button: 'paint-open',
  }).map(([key, id]) => [key, $(id)])),
  change: () => paintCar(),
});
const photo = createPhoto({
  renderer, scene, camera, effects, canvas: $('view'),
  elements: Object.fromEntries(Object.entries({
    root: 'photo', frame: 'photo-frame', bar: 'photo-bar', credit: 'credit', format: 'photo-format', lens: 'photo-lens',
    caption: 'photo-caption', blur: 'photo-blur', save: 'photo-save',
  }).map(([key, id]) => [key, $(id)])),
  resize: () => resize(),
  confine,
  step: (seconds) => replayer.on && replayer.nudge(seconds),
  words() {
    const line = [TRACKS[id].name, CARS[cls].name, skyName(), shown.car === 0 && best !== null && `Best ${format(best)}`]
      .filter(Boolean).join(' · ').toUpperCase();
    const stamp = new Date().toISOString().slice(0, 19).replace(/\D/g, '');
    return {
      line,
      credit: $('credit').hidden ? '' : $('credit').textContent,
      filename: `dord-drive-${TRACKS[id].short.toLowerCase().replace(/ /g, '-')}-${stamp}.jpg`,
    };
  },
});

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
  mode: !racing() ? 'drive' : inSeason ? 'season' : inCareer ? 'career' : duel ? 'duel' : 'race', // of two players, the first
  track: id, rev: TRACKS[id].rev ?? 1, car: cls, wet, camera: CAMERAS[view], line: lineMode !== 'off', ghost: ghostMode,
  input: document.body.classList.contains('touch') ? 'touch' : keyLayout,
  calm, screen: [innerWidth, innerHeight, devicePixelRatio], gpu,
  // a drawn track is nowhere else to be found: its curve (curve.js lays it out as the line), or
  // for one with no curve the line itself, x z x z …, goes with the lap
  ...(id === 'yours' && { drawn: { ...(drawing.curve ? { curve: drawing.curve } : { line: drawing.line.flat() }), city: drawing.city, hills: drawing.hills, kart: drawing.kart, fine: Boolean(drawing.fine), swap: Boolean(drawing.swap), ...(drawing.startAt && { startAt: drawing.startAt }) } }),
});

/* ---- theme ---- */

let theme;
// a track may lay its own colours over the theme's (the Tokyo night)
const paletteFor = (name) => {
  const by = sunset ? 'light' : night ? 'dark' : name; // the golden hour and the night look the same in either theme
  const p = { ...PALETTES[by], ...TRACKS[id]?.palette?.[by] };
  // a track palette's `line` is the road's edge line (a colour); the racing line's go/stop live in
  // the same key of the theme's palette — keep both, or the line's red turns white (seen at sunset)
  if (typeof p.line === 'string') { p.roadLine = p.line; p.line = PALETTES[by].line; }
  return wet ? rainy(p, name) : sunset ? golden(p) : night ? moonlit(p) : p;
};
function applyTheme(next) {
  theme = next;
  const p = paletteFor(next);
  document.documentElement.dataset.theme = next;
  document.querySelector('meta[name="theme-color"]').content = p.fog;
  renderer.setClearColor(p.fog);
  scene.fog.color.set(p.fog);
  hemi.color.set(p.hemiSky);
  hemi.groundColor.set(p.hemiGround);
  // the low sun lights from where it is drawn, a little higher so that the road still catches it;
  // at night it is a faint moon
  sun.color.set(p.sun ?? (p.lamps ? 0x9fb0ff : 0xffffff));
  sun.intensity = p.sun ? 1.6 : p.lamps ? 0.45 : 1.15;
  if (p.sun && world) sun.position.set(world.sunAt.x, 0.35, world.sunAt.z);
  else sun.position.set(-0.5, 0.8, 0.35);
  world?.setPalette(p);
  paintCar(p);
  paintPhantom(p);
  fx.setPalette(next);
  if (p.rain) rain.setColour(p.rain);
  if (mode === 'draw') editor.render();
  raceday.paint(p);
  write('theme', `Theme: ${next}`);
}
let ghostCoat = ''; // what the ghost car was last painted as: it wears the colour of its medal
/** The ghost car in the theme's colours; drawGhost tints a medal ghost again. */
function paintPhantom(palette) {
  phantom.setPalette(palette);
  ghostCoat = '';
}

/** Your car in your colours; the ghost stays the theme's. */
function paintCar(palette = paletteFor(theme)) {
  const p = painted(palette, garageRoom.paint);
  model.setPalette(p);
  garageRoom.show(p.car);
}
applyTheme(preferredTheme());
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme(preferredTheme()));

/* ---- the menu's track cards ---- */

const SVG = 'http://www.w3.org/2000/svg';
const cards = new Map(); // track id -> its card on the menu
function makeCard(key) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'track';
  card.dataset.track = key;
  card.setAttribute('aria-pressed', 'false');
  card.hidden = !fits(key, cls); // showCar keeps it so
  const picture = document.createElementNS(SVG, 'svg');
  picture.setAttribute('viewBox', '0 0 100 100');
  picture.setAttribute('aria-hidden', 'true');
  const name = document.createElement('b');
  name.textContent = TRACKS[key].short;
  card.append(picture, name);
  card.addEventListener('click', () => (key === asking ? menu.next() : load(key))); // a second press goes on
  cards.set(key, { card, shape: picture, name, km: null });
  return card;
}
// the track's outline and where it starts, on its card (js/outline.js)
function picture({ shape: svg }, d, start) {
  const path = document.createElementNS(SVG, 'path'), dot = document.createElementNS(SVG, 'circle');
  path.setAttribute('d', d);
  dot.setAttribute('cx', start[0]);
  dot.setAttribute('cy', start[1]);
  dot.setAttribute('r', 5);
  svg.append(path, dot);
}
for (const key of onMenu()) $('draw').before(makeCard(key));

/* ---- the track you draw ---- */

const DRAWING = 'dord-drive.drawing';
// what is on the drawing board: {line, city, hills, km, d, start} and the curve the line was laid
// from (curve.js), unless it was drawn before there were curves
let drawing = (() => {
  try {
    const saved = JSON.parse(stored(DRAWING));
    return saved?.line?.length > 2 && saved.d && Array.isArray(saved.start) ? saved : null; // its card is drawn from `d` and `start`
  } catch {
    return null;
  }
})();
/** Puts the drawn track on the list, with a card of its own under the others. */
function enrol(drawn) {
  const { line, city, hills, kart, km, d, start } = drawn;
  TRACKS.yours = {
    name: 'Your track', short: 'Your track', data: 'yours', parked: true, kart: Boolean(kart), // parked: not in a season
    about: `Your track · ${km} km · ${city ? 'city streets' : kart ? 'kart track' : 'countryside'}${hills ? ' over hills' : ''}`,
    fog: city ? [260, 1700] : kart ? [200, 1200] : [320, 2000], rev: stamp(line, drawn), // another line, other records
  };
  cards.get('yours')?.card.remove();
  const card = makeCard('yours');
  card.classList.add('yours');
  picture(cards.get('yours'), d, start);
  cards.get('yours').km = km;
  $('draw').before(card);
  $('draw-name').textContent = 'Draw another';
}
if (drawing) enrol(drawing);
const listed = () => [...tracksFor(cls), ...(TRACKS.yours && fits('yours', cls) ? ['yours'] : [])];
// what the medals are measured against, per track and car (drive/tools/medals.mjs)
let pars = {};
fetch('data/medals.json').then((response) => response.json()).then((all) => {
  pars = { ...all, ...(pars.yours && { yours: pars.yours }) };
  showRecords();
}).catch((error) => console.warn('no medal times', error.message));
const parOf = (track = id, car = cls, rain = wet) => (rain ? pars[track]?.wet : pars[track])?.[car];

/** A medal's dot: gold, silver, bronze, or a ring for none yet. */
function medalDot(medal, dot = document.createElement('i')) {
  dot.className = medal ? `medal ${medal}` : 'medal';
  if (medal) dot.title = `${nameOf(medal)} medal`;
  return dot;
}

// their shapes are worked out ahead of time (drive/tools/outlines.mjs): the maps are big
fetch('data/outlines.json').then((response) => response.json()).then((all) => {
  for (const [key, { km, d, start }] of Object.entries(all)) {
    const entry = cards.get(key);
    if (!entry) continue;
    picture(entry, d, start);
    entry.km = km;
  }
  showRecords();
}).catch((error) => console.warn('no track outlines', error.message));
const recordOf = (track) => Number(stored(recordKey('best', track))) || null;
function showRecords() {
  for (const [key, { name }] of cards) {
    const medal = medalFor(recordOf(key), parOf(key));
    name.replaceChildren(TRACKS[key].short, ...(medal ? [medalDot(medal)] : []));
  }
  showTrack();
  showTargets();
  $('medals-open').toggleAttribute('data-new', !dailyBest(today().day));
}
// the track picked: its name, what it is like, and your best lap of it in the car you are in
function showTrack() {
  const { name, about } = TRACKS[asking], record = recordOf(asking), medal = medalFor(record, parOf(asking));
  $('track-name').textContent = name;
  $('about').textContent = about.split(' · ').slice(1).join(' · '); // the name is above it
  $('track-best').replaceChildren(...(record ? [`Your best ${format(record)} `, ...(medal ? [medalDot(medal)] : [])] : []));
}
// the next medal to go for, on a lap of your own
function showTargets() {
  const par = menu.mode === 'drive' ? parOf(asking) : null, record = recordOf(asking);
  if (!par) return $('targets').replaceChildren();
  const next = nextTarget(record, par);
  $('targets').replaceChildren(
    ...(record ? [`Best ${format(record)} · `] : []), medalDot(next ? next.name : 'gold'),
    next ? `${nameOf(next.name)} ${formatShort(next.time)}${wet ? ' in the rain' : ''}` : 'Gold won');
}
// the next card along, for the arrow keys
function choose(step) {
  const list = listed();
  const at = list.indexOf(asking);
  const next = list[(at + step + list.length) % list.length];
  load(next);
  cards.get(next).card.focus({ preventScroll: true });
  cards.get(next).card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/* ---- tracks ---- */

// the last track and car you picked among the karts' and among the others', to go back to
const kindOf = (kart) => (kart ? 'kart' : 'car');
const trackFor = (kind) => {
  const last = stored(`dord-drive.track.${kindOf(CARS[kind].kart)}`);
  return Object.hasOwn(TRACKS, last) && (!TRACKS[last].parked || last === 'yours') && fits(last, kind) ? last : tracksFor(kind)[0];
};
const carFor = (key) => {
  const last = stored(`dord-drive.car.${kindOf(TRACKS[key].kart)}`), kinds = carMenu().filter((kind) => fits(key, kind));
  return kinds.includes(last) ? last : kinds[0];
};
/** Off a track your car doesn't race on, to one it does. */
function matchTrack() {
  if (!fits(asking, cls)) load(trackFor(cls));
}

let loading = 0, asking = HOME; // the track last asked for
async function load(next) {
  const turn = ++loading; // a second choice made while the first downloads wins
  const spec = TRACKS[next];
  asking = next;
  for (const [key, { card }] of cards) card.setAttribute('aria-pressed', key === next);
  showTrack();
  showTargets();
  $('go').disabled = $('season-go').disabled = $('career-go').disabled = true;
  $('go').textContent = 'Loading';
  let data = null;
  if (spec.data) {
    try {
      if (next === 'yours' && !maps.has(next)) {
        await new Promise((done) => setTimeout(done, 30)); // "Loading" shows before the work
        const made = trace(drawing.line, { ...drawing, bends: true });
        if (made.error) throw new Error(made.error);
        maps.set(next, made.data);
      }
      if (!maps.has(next)) {
        const response = await fetch(spec.data);
        if (!response.ok) throw new Error(`${spec.data}: ${response.status}`);
        maps.set(next, await response.json());
      }
      data = maps.get(next);
    } catch (error) {
      console.error(error);
      if (turn !== loading) return;
      // the oval needs no map; a kart stays where it is, and only leaves the kart if that is no kart track
      const back = !fits('oval', cls) && id && fits(id, cls) ? id : 'oval';
      if (!fits(back, cls)) useCar(carFor(back));
      await load(back);
      store('dord-drive.track', next); // still what they asked for: try it again next visit
      $('about').textContent = next === 'yours' ? 'Your track no longer builds. Draw it again.' : `Couldn’t download the ${spec.name} map. Check your connection, or ${back === 'oval' ? 'drive the oval' : 'pick another track'}.`;
      return;
    }
  }
  if (turn !== loading) return;
  if (next !== id) {
    if (mode === 'intro') endIntro(); // M pressed while this was downloading: it was showing the old track
    id = next;
    track = buildTrack(id, data);
    world?.dispose();
    overview?.stop(camera);
    overview?.dispose();
    track.wet = wet; // before the world: the line to drive brakes earlier in the rain
    world = buildWorld(scene, track, { anisotropy: renderer.capabilities.getMaxAnisotropy(), data, cls });
    lookOf(spec);
    applyTheme(theme); // the world's colours, and the sky and fog the track may have of its own
    overview = createOverview(scene, track, { calm });
    minimap.load(track);
    coDriver = createCoDriver(paceNotes(track), track.length);
    noted = null;
    replayer.load(track, solids(data));
    car = createCar(track, track.length - 14, 0, cls);
    loadRecords();
    showChoices();
    restart();
    $('credit').hidden = !data;
    $('credit').textContent = $('paused-credit').textContent = $('menu-credit').textContent = data?.credit ?? '';
    store('dord-drive.track', id);
    store(`dord-drive.track.${kindOf(spec.kart)}`, id);
  }
  $('go').disabled = $('season-go').disabled = $('career-go').disabled = false;
  $('go').textContent = goName();
}
const goName = () => ({ drive: 'Drive', race: 'Start race', duel: 'Start race', season: 'Start season', career: 'Race' })[menu.mode];

// how far you see, and whether the road shines: rain closes it in
function lookOf({ fog: [near, far] }) {
  [scene.fog.near, scene.fog.far] = wet ? [near * 0.4, far * 0.6] : [near, far];
  world.setWet(wet);
}

/** 'dry', 'sunset', 'night' or 'wet' (or true or false for rain or not, as a season has it). Only
 *  from the menu. Rain changes the grip, so it has records of its own; sunset and night share the
 *  dry ones. */
function setWeather(next) {
  if (typeof next === 'boolean') next = next ? 'wet' : wet ? 'dry' : weather();
  if (mode !== 'menu' || next === weather()) return;
  wet = next === 'wet';
  sunset = next === 'sunset';
  night = next === 'night';
  store('dord-drive.weather', weather());
  $('weather').value = weather();
  rain.set(wet);
  showRecords();
  if (!track) return;
  track.wet = wet;
  world.setCar(cls);
  lookOf(TRACKS[id]);
  applyTheme(theme);
  loadRecords();
  showChoices();
  restart();
}

// your best lap, its ghost and splits, on this track in this car
function loadRecords() {
  parYours();
  best = Number(stored(recordKey('best'))) || null;
  ghosts = { best: unpackLap(stored(recordKey('ghost'))), last: null };
  dash.load(track, ghosts.best);
}

// A drawn track has no medal times worked out ahead: the pilot drives it when you pick it.
function parYours() {
  if (id !== 'yours') return;
  pars.yours ??= {};
  const par = wet ? (pars.yours.wet ??= {}) : pars.yours;
  if (par[cls] !== undefined) return;
  try {
    par[cls] = Math.round(createPaceLap(track, cls).run().time * 100) / 100;
  } catch (error) {
    console.warn(error.message);
    par[cls] = null; // no medals
  }
  showRecords();
}

/* ---- the drawing board ---- */

const editor = createEditor({
  onClose: closeEditor,
  onDrive(drawn, { data, length }) {
    const { d, start } = shape(makeStreetTrack(data));
    const old = TRACKS.yours?.rev;
    drawing = { ...drawn, km: (length / 1000).toFixed(1), d, start };
    store(DRAWING, JSON.stringify(drawing));
    enrol(drawing);
    // a track kept by name keeps its records
    if (old !== undefined && old !== TRACKS.yours.rev && !savedTracks().some((t) => stamp(t.line, t) === old)) forget(old);
    seen.delete('yours'); // another track: from the air first
    maps.set('yours', data);
    delete pars.yours;
    if (id === 'yours') id = null; // the same name, another road
    closeEditor();
    if (!fits('yours', cls)) useCar(carFor('yours')); // a kart track drawn from a car, or the other way
    load('yours').then(() => begin('drive'));
  },
});
// the records and ghosts of a drawing nobody can drive again, so that they do not fill the store
function forget(rev) {
  try {
    const gone = new RegExp(`\\.yours\\.${rev}(\\.|$)`);
    for (const key of Object.keys(localStorage)) if (gone.test(key)) localStorage.removeItem(key);
  } catch { /* storage off */ }
}
function openEditor() {
  if (mode !== 'menu') return;
  sound.hush();
  setMode('draw');
  editor.open(drawing);
}
function closeEditor() {
  editor.close();
  setMode('menu');
}
$('draw').addEventListener('click', () => {
  $('draw').blur();
  openEditor();
});

/* ---- the medal cabinet, and the day's challenge ---- */

const today = () => challengeFor(dayOf(new Date()), raceMenu(), carMenu().filter((kind) => !CARS[kind].kart));
// your best lap on the day's challenge, kept for that day alone
function dailyBest(day) {
  try {
    const kept = JSON.parse(stored('dord-drive.daily'));
    return kept?.day === day ? kept.time : null;
  } catch {
    return null;
  }
}
function dailyLap(lap) {
  const c = today();
  if (id !== c.track || cls !== c.cls || weather() !== c.weather) return;
  const was = dailyBest(c.day);
  if (!was || lap < was) store('dord-drive.daily', JSON.stringify({ day: c.day, time: lap }));
}
const cabinetOpen = () => !$('cabinet').hidden;
function openCabinet() {
  const c = today(), par = parOf(c.track, c.cls, c.weather === 'wet'), best = dailyBest(c.day), medal = medalFor(best, par);
  const sky = c.weather === 'wet' ? 'rain' : c.weather;
  $('daily').textContent = `Today: ${TRACKS[c.track].short} · ${CARS[c.cls].name} · ${sky}${par ? ` · gold ${formatShort(targets(par)[0].time)}` : ''}${best ? ` · your best ${format(best)}${medal ? ` (${medal})` : ''}` : ''}`;
  const tracks = onMenu().map((key) => [key, TRACKS[key].short]), cars = carMenu().map((key) => [key, CARS[key].name]);
  const count = fill($('cabinet-table'), {
    tracks, cars, format, dot: medalDot,
    cell(track, car) {
      if (!fits(track, car)) return null;
      const time = Number(stored(recordKey('best', track, car, false))) || null;
      return { time, medal: medalFor(time, parOf(track, car, false)) };
    },
    pick(track, car) {
      closeCabinet();
      useCar(car);
      load(track);
      menu.open('setup', 'drive');
    },
  });
  $('cabinet-count').textContent = `${count.gold} gold · ${count.silver} silver · ${count.bronze} bronze of ${cars.reduce((n, [car]) => n + tracksFor(car).length, 0)}, in the dry`;
  $('start').hidden = true;
  $('cabinet').hidden = false;
  $('cabinet').scrollTop = 0;
  $('cabinet-close').focus({ preventScroll: true });
}
function closeCabinet() {
  if (!cabinetOpen()) return;
  $('cabinet').hidden = true;
  $('start').hidden = false;
  menu.focus();
}
$('medals-open').addEventListener('click', openCabinet);
$('cabinet-close').addEventListener('click', closeCabinet);
$('daily-go').addEventListener('click', async () => {
  const c = today();
  closeCabinet();
  if (touch) await tipping.enable();
  setWeather(c.weather);
  useCar(c.cls);
  await load(c.track);
  if (mode === 'menu' && asking === c.track && !$('go').disabled) begin('drive');
});

/* ---- cars ---- */

const garage = new Map(); // kind -> its button on the menu
for (const [i, kind] of carMenu().entries()) {
  if (i && CARS[kind].group !== CARS[carMenu()[i - 1]].group) {
    const line = document.createElement('i');
    line.className = 'divider';
    line.setAttribute('aria-hidden', 'true');
    $('cars').append(line);
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = CARS[kind].name;
  button.addEventListener('click', () => (kind === cls ? menu.next() : useCar(kind))); // a second press goes on
  $('cars').append(button);
  garage.set(kind, button);
}
function showCar() {
  for (const [kind, button] of garage) button.setAttribute('aria-pressed', kind === cls);
  for (const [key, { card }] of cards) card.hidden = !fits(key, cls);
  $('car-name').textContent = CARS[cls].name;
  $('car-about').textContent = CARS[cls].about;
  const hand = Boolean(CARS[cls].handbrake);
  for (const el of document.querySelectorAll('[data-handbrake]')) el.hidden = !hand;
  for (const el of document.querySelectorAll('[data-horn]')) el.hidden = !CARS[cls].engine.horn;
}
showCar();

/** Gets you into another kind of car. Only from the menu. */
function useCar(next) {
  if (mode !== 'menu' || next === cls || !Object.hasOwn(CARS, next)) return;
  model.group.visible = phantom.group.visible = false;
  cls = next;
  store('dord-drive.car', cls);
  store(`dord-drive.car.${kindOf(CARS[cls].kart)}`, cls);
  ({ model, phantom } = modelsFor(cls));
  model.group.visible = true;
  const p = paletteFor(theme);
  paintCar(p);
  paintPhantom(p);
  sound.setEngine(CARS[cls].engine);
  showCar();
  showRecords();
  if (!track) return;
  car.cls = cls;
  world.setCar(cls);
  loadRecords();
  showChoices();
  restart();
}

/** Out of a parked car, left over from a season begun in one, unless a link asked for it. */
function leaveParked() {
  if (CARS[cls].parked && cls !== linked) useCar(DEFAULT_CAR);
}

/** Puts the car back before the line, already rolling at the speed a good lap carries over it
 * (a flying start, so the first lap counts), and starts the timing again. Races re-grid the car standing. */
function restart(back) {
  flyingStart(car, track, world.line, back);
  car.wear = 0; car.wearOn = false; // a fresh start: no tyres worn outside a race that stops
  timer = createLapTimer(track.length, car.s);
  recorder.reset();
  replayer.clear();
  rewinder.clear();
  rewinding = rewound = false;
  document.body.classList.remove('rewinding');
  coDriver?.reset();
  speech?.cancel();
  dash.reset();
  drift.reset();
  drifted = null;
  log?.stop();
  ghostAt = undefined;
  phantom.group.visible = false;
  previous = pose();
  fx.clear();
  shake = toastUntil = pending = 0;
  chase = null;
  if (duel) duel.chase = null;
  $('toast').hidden = true;
}

/* ---- modes ---- */

/** Which parts of the screen belong to the mode we are in. */
function show() {
  const inRace = racing();
  $('start').hidden = mode !== 'menu';
  document.body.classList.toggle('in-menu', mode === 'menu');
  if (mode !== 'menu' && $('start').contains(document.activeElement)) document.activeElement.blur(); // Space brakes
  $('editor').hidden = mode !== 'draw';
  $('hud').hidden = mode === 'intro' || mode === 'draw';
  const driving = mode === 'drive' || mode === 'race';
  document.body.classList.toggle('driving', driving); // the map's credit moves to the pause menu
  $('pause').hidden = !driving;
  document.querySelector('.left').hidden = mode === 'menu';
  $('cluster').hidden = mode === 'menu' || mode === 'result';
  $('cluster').classList.toggle('racing', inRace);
  $('replay').hidden = mode !== 'replay';
  document.body.classList.toggle('watching', mode === 'replay');
  document.body.classList.toggle('split', split());
  $('duel-hud').hidden = !split();
  frameCameras();
  if (mode !== 'drive') $('watch').hidden = $('drift').hidden = true; // the frames of a drive bring them back (hud)
  $('intro').hidden = mode !== 'intro';
  $('notes').hidden = true; // the next frame driven brings it back
  $('tower').hidden = !inRace || mode === 'result' || Boolean(quali); // alone while qualifying
  $('box').hidden = !(inRace && raceday.race?.pits); // the box button, only in a race with stops
  for (const el of document.querySelectorAll('[data-solo]')) el.hidden = inRace;
  $('wrong').hidden = true;
  document.body.classList.toggle('garaging', mode === 'garage');
  $('results').hidden = mode !== 'result';
  stage();
  $('table-title').hidden = $('table-list').hidden = !inSeason && !inCareer;
  if (!inSeason && !inCareer) $('again').textContent = 'Race again';
  document.querySelector('.map').hidden = mode === 'menu'; // the menu has the track's picture
  $('position').hidden = !inRace;
  $('ghost').hidden = inRace;
  document.querySelector('.pads').hidden = mode === 'menu' || mode === 'draw'; // they have their own buttons
}
function setMode(next) {
  mode = next;
  if (next === 'drive' || next === 'race') drivingSince = performance.now();
  pause(false);
  shake = 0;
  if (mode !== 'drive') {
    rewinding = false;
    document.body.classList.remove('rewinding');
  }
  if (mode !== 'drive' && mode !== 'race') speech?.cancel();
  if (mode === 'menu') { // the game's clock stops here, so a message would stay up
    $('toast').hidden = true;
    toastUntil = 0;
    showRecords();
  } else {
    camera.clearViewOffset(); // the menu had the car, or the lap, to one side
    if (mode !== 'intro') overview?.stop(camera);
    if (mode !== 'replay' && mode !== 'garage') model.setCockpit(CAMERAS[view] === 'cockpit');
  }
  show();
  if (mode === 'menu') menu.open(menu.screen);
}

function pause(on = !paused) {
  if (on && mode !== 'drive' && mode !== 'race') return;
  paused = on;
  $('paused').hidden = !on;
  $('paused-restart').hidden = inSeason || inCareer; // a season's or a career's race is run once
  $('paused-skip').hidden = !(quali && !quali.sheet); // skip the qualifying lap: start last
  if (on) {
    sound.hush();
    speech?.cancel();
    shake = 0; // it only dies down while the game runs
  }
}
// a call, or another tab: it waits for you
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
/** The same race or drive from the start. */
function startOver() {
  if (!paused || inSeason || inCareer) return;
  pause(false);
  if (!racing()) return restart();
  const kind = duel ? 'duel' : 'race';
  actions.menu();
  begin(kind);
  endIntro();
}

/** Shows the circuit from the air, then carries on with `after`. */
function intro(after) {
  then = after;
  introAt = performance.now();
  // end where the camera will be looking from: behind the car
  overview.stop(camera); // the menu may have had it going round, with the camera to one side
  camera.clearViewOffset();
  chase = null;
  place(model.group, car.x, car.z, car.psi, car.i, forward, up);
  aimCamera(0, 0, car.psi);
  overview.start({ position: camera.position, target, fov: camera.fov }, camera);
  const corners = numberedCorners(track).length;
  $('intro-name').textContent = TRACKS[id].name;
  $('intro-stats').textContent = [inSeason && `Round ${roundAt + 1} of ${season.tracks.length}`, inCareer && `Stage ${career.at + 1} · round ${roundAt + 1} of ${STAGES[career.at].rounds.length}`, `${(track.length / 1000).toFixed(1)} km`, corners > 4 && `${corners} corners`, racing() && lengthName(raceday.race.minutes, raceday.race.laps), skyName(), duel && `P1 above on ${keyLayout === 'zqsd' ? 'ZQSD' : 'WASD'} and Space, P2 below on the arrows and right Shift`].filter(Boolean).join(' · ');
  setMode('intro');
}
function endIntro() {
  if (mode !== 'intro') return;
  overview.stop(camera);
  chase = null;
  const next = then;
  then = null;
  next();
}

/** From the menu, to paint the car: it waits behind the line while the camera goes round it. */
function openGarage() {
  if (mode !== 'menu' || !track) return;
  chase = null;
  model.setCockpit(false);
  garageRoom.enter();
  setMode('garage');
}
function closeGarage() {
  if (mode !== 'garage') return;
  garageRoom.exit();
  chase = null;
  showChoices(); // back in your seat
  setMode('menu');
}

/** From the menu: out on your own, into a race, or into the season's next one. */
function begin(kind) {
  if ((mode !== 'menu' && mode !== 'result') || !track || $('go').disabled) return;
  menu.left(kind);
  if (kind === 'race' || kind === 'season' || kind === 'duel' || kind === 'career') {
    inSeason = kind === 'season';
    inCareer = kind === 'career' && Boolean(career);
    raceKind = kind;
    roundAt = inSeason ? season.results.length : inCareer ? career.results[career.at].length : 0;
    restart();
    log?.stop();
    // a season round is run by the season's rules, a career round by its stage's, gridded by
    // pace unless qualifying was picked
    const rules = inSeason ? { laps: lapsAt(id, season.laps), minutes: season.minutes, skill: season.skill, cars: season.field, grid: Number(grid) || grid, off: season.pace ?? 0 } : inCareer ? { ...(careerRules(career, grid) ?? { laps, skill, cars: field, grid: Number(grid) || grid }), off: career.pace ?? 0 } : { laps, minutes, skill, cars: field, grid: Number(grid) || grid, two: kind === 'duel', mix: mixOf() };
    const wantQuali = rules.grid === 'qualifying' && !rules.two;
    const race = raceday.setup(track, world.line, car, best, paletteFor(theme), wantQuali ? { ...rules, grid: 'quali', alone: true, grudges } : { ...rules, grudges });
    const mate = race.entries.find((e) => e.human);
    duel = mate ? { entry: mate, chase: null, laps: 0 } : null;
    timer = race.you.timer;
    previous = pose();
    raceTime = null;
    resultAt = resultNext = flagged = 0;
    scoredAt = null;
    winners = [];
    cheered = false;
    if (wantQuali) {
      // one timed lap alone, from a standing start 600 m back: five red lights while the car
      // drives itself up to the line's speed, then it is yours before the line. The rivals'
      // times are drawn now, before the lap, and the grid comes off the timesheet.
      placeCar(car, track, track.length - 600, world.line.near(track.length - 600).off);
      race.you.timer = timer = createLapTimer(track.length, car.s);
      quali = { lap: null, sheet: false, auto: true, out: false, times: qualifyingTimes(race.entries, null, Math.random) };
      raceTime = 0;
      intro(() => {
        raceday.lights();
        setMode('race');
      });
      return;
    }
    intro(() => {
      raceday.lights();
      setMode('race');
    });
    return;
  }
  if (racing()) endRace();
  if (seen.has(id)) setMode('drive');
  else {
    seen.add(id);
    intro(() => setMode('drive'));
  }
}
function endRace() {
  raceday.end();
  duel = null;
  quali = null;
  showChoices(); // two players leave the cockpit as the second one's view had it
  raceTime = null;
  inSeason = false;
  inCareer = false;
  restart();
}

/* ---- watching it back ---- */

const others = () => (racing() ? raceday.race.entries.filter((e) => !e.you) : []); // P2 among them

/**
 * From a drive or a race's result: the last lap, or the whole race, from beside the road. `still`
 * holds the moment you are at instead, for a photo.
 */
function watch({ still = false } = {}) {
  if ((mode !== 'drive' && mode !== 'result') || replayer.length < 3) return;
  const rivals = others();
  watched = { mode, keys: rivals.map((e) => e.keys) };
  replayer.start([car, ...rivals.map((e) => e.car)], {
    names: [duel ? 'Player 1' : 'YOU', ...rivals.map((e) => (e.human ? 'Player 2' : e.name))],
    colours: ['var(--accent)', ...rivals.map((e) => chipOf(e.name))],
    lap: !racing(),
    to: racing() && flagged ? flagged + 8 : Infinity, // a few seconds past your flag
    still,
  });
  model.setCockpit(false);
  if (duel) raceday.cockpit('P2', false);
  world.setLine('off'); // the line to drive is not part of the picture
  shown = { car: 0, rush: true };
  if (!still) fx.clear();
  chase = null;
  shake = toastUntil = 0;
  $('toast').hidden = true;
  setMode('replay');
}
function leaveReplay({ keep = false } = {}) {
  if (mode !== 'replay') return;
  shutPhoto();
  replayer.stop();
  others().forEach((e, i) => { e.keys = watched.keys[i]; });
  previous = pose();
  if (!keep) fx.clear();
  chase = null;
  showChoices(); // the line and the seat as they were
  setMode(watched.mode);
}
/** Stops on a moment and lets you walk round the car: from a replay, or straight from a drive. */
function openPhoto() {
  if (photo.on || !track) return;
  const direct = mode !== 'replay';
  if (direct) watch({ still: true });
  if (mode !== 'replay') return;
  snapped = direct;
  replayer.pause();
  const shot = shown.car ? others()[shown.car - 1] : null;
  const followed = shot ? shot.car : car;
  document.body.classList.add('photographing');
  photo.enter({ car: (shot ? raceday.group(shot.name) : model.group).position, psi: followed.psi, moving: shown.rush, size: CARS[cls].size });
}
function shutPhoto() {
  if (!photo.on) return;
  photo.exit();
  document.body.classList.remove('photographing');
  chase = null;
}
function closePhoto() {
  if (!photo.on) return;
  shutPhoto();
  if (snapped) leaveReplay({ keep: true });
}
$('replay-seek').addEventListener('input', () => replayer.on && replayer.at($('replay-seek').value / 1000));
$('replay-seek').addEventListener('change', () => $('replay-seek').blur()); // so the arrows go back to seeking

/* ---- the season ---- */

const SEASON = 'dord-drive.season';
// grudges the rivals hold against you, kept through a season or a career (`dord-drive.grudges`):
// contact in a race adds to them, a clean one lets them fade (race.js's settle())
let grudges = (() => {
  try {
    const kept = JSON.parse(stored('dord-drive.grudges'));
    return kept && typeof kept === 'object' && !Array.isArray(kept)
      ? Object.fromEntries(Object.entries(kept).filter(([, v]) => Number.isInteger(v) && v > 0 && v <= 3)) : {};
  } catch { return {}; }
})();
const keepGrudges = () => store('dord-drive.grudges', JSON.stringify(grudges));
// a season begun in a car since parked can still be finished in it, so every car counts here
let season = restore(stored(SEASON), { tracks: onMenu(), parked: Object.keys(TRACKS).filter((id) => TRACKS[id].parked && id !== 'yours'), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: FIELDS });
let inSeason = false, roundAt = 0; // whether the race on screen counts, and which round it is
// the tracks ticked for a season on the setup screen, karts' and cars' alike, kept between visits;
// a new season runs the ones its car races on, or all the menu has for it if none is ticked
let seasonTracks = (() => {
  try {
    const list = JSON.parse(stored('dord-drive.season-tracks') ?? 'null')?.filter((id) => !TRACKS[id]?.parked); // one parked since goes, the other ticks stay
    return list?.length && new Set(list).size === list.length && list.every((id) => TRACKS[id]) ? list : null;
  } catch { return null; }
})();
const ticked = () => {
  const mine = seasonTracks?.filter((key) => fits(key, cls));
  return mine?.length ? mine : tracksFor(cls);
};

function keepSeason() {
  store(SEASON, season ? JSON.stringify(season) : '');
  showSeason();
}
const underway = () => Boolean(season?.results.length && nextTrack(season));
function showSeason() {
  const run = season?.results.length ?? 0, next = season && nextTrack(season);
  const table = run ? standings(season) : [];
  const place = table.findIndex((e) => e.name === 'YOU') + 1;
  $('season-line').hidden = !run;
  $('season-line').textContent = next ? `Round ${run + 1} of ${season.tracks.length}` : `Last one: P${place}`;
  $('season-state').textContent = next ? `Round ${run + 1} of ${season.tracks.length} · ${TRACKS[next].short}${season.wet ? ' in the rain' : ''}` : run ? `You finished P${place}` : '';
  raceday.table($('season-table'), table);
  $('season-go').textContent = next ? 'Race' : 'New season';
  $('season-new').hidden = !next;
}
showSeason();

/** The season's next race (a new season once the last is over), from the menu or a result. */
async function seasonRound() {
  if (mode === 'result') actions.menu();
  if (mode !== 'menu') return;
  // one not started yet takes what is picked now: car, weather, laps and rivals
  if (!season?.results.length || !nextTrack(season)) {
    leaveParked();
    season = createSeason({ tracks: ticked(), car: cls, skill, laps, minutes, wet, field });
    keepSeason();
  }
  const where = nextTrack(season);
  await load(where);
  // unless something else was picked, or the season given up, while the track was on its way
  if (mode !== 'menu' || !season || id !== where || asking !== where) return;
  useCar(season.car); // only now: the car can be changed on the menu while a track downloads
  setWeather(Boolean(season.wet)); // and so can the weather
  begin('season');
}

// after a season or career race: its order scores (again, as the last cars come in), and the table shows
function score(order) {
  // called at the flag (scoredAt above) and again at the result screen as the last cars come in;
  // a career round is scored once (scoreOnce), a season round's order is the latest
  if (inCareer) {
    const r = scoreOnce(career, raceday.race, order);
    keepCareer();
    const next = careerNextRound(career);
    $('table-title').textContent = r.what === 'round'
      ? `Career · stage ${career.at + 1} after ${career.results[career.at].length} of ${STAGES[career.at].rounds.length}`
      : r.what === 'unlocked' ? `Stage ${r.stage + 1} made P${r.place} — stage ${career.at + 1} is open`
      : r.what === 'won' ? `Career complete — P${r.place} in the last stage` : `Stage ${r.stage + 1} missed at P${r.place} — it starts over`;
    raceday.table($('table-list'), r.table);
    $('again').textContent = next ? `Next: ${TRACKS[next.track].short}` : 'Career';
    return;
  }
  season.results[roundAt] = order;
  keepSeason();
  const table = standings(season), next = nextTrack(season);
  const leader = table[0].name;
  $('table-title').textContent = next ? `Season after ${season.results.length} of ${season.tracks.length}` : leader === 'YOU' ? 'You are champion' : `${leader} is champion`;
  raceday.table($('table-list'), table);
  $('again').textContent = next ? `Next: ${TRACKS[next].short}` : 'New season';
}

let sureUntil = 0; // "Start over" asks twice
$('season-new').addEventListener('click', () => {
  if (performance.now() > sureUntil) {
    sureUntil = performance.now() + 4000;
    $('season-new').textContent = 'Sure? Start over';
    setTimeout(() => { $('season-new').textContent = 'Start over'; }, 4000);
    return;
  }
  sureUntil = 0;
  $('season-new').textContent = 'Start over';
  season = null;
  keepSeason();
  menu.open('car', 'season');
});

/* ---- the career ---- */

const CAREER = 'dord-drive.career';
let career = restoreCareer(stored(CAREER), { tracks: onMenu(), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: FIELDS });
let inCareer = false; // whether the race on screen counts for the career

function keepCareer() {
  store(CAREER, career ? JSON.stringify(career) : '');
  showCareer();
}
function showCareer() {
  const at = career?.at ?? 0, next = career && careerNextRound(career);
  $('career-line').hidden = !(career && next);
  $('career-line').textContent = career && next ? `Stage ${at + 1} of ${STAGES.length}` : '';
  $('career-state').textContent = !career || !next
    ? 'Four stages, from karts to Formula Sr · top three in a stage opens the next'
    : `Stage ${at + 1} of ${STAGES.length} · ${STAGES[at].name} · round ${career.results[at].length + 1} of ${STAGES[at].rounds.length} · ${TRACKS[next.track].short}${next.wet ? ' in the rain' : ''} · ${next.laps} laps`;
  $('career-stages').replaceChildren(...STAGES.map((stage, i) => {
    const li = document.createElement('li');
    const state = !career || i > at ? 'locked' : i < at || !next ? 'done' : `round ${career.results[i].length + 1} of ${stage.rounds.length}`;
    li.textContent = `${i + 1}. ${stage.name} — ${CARS[stage.car].name} · ${state}`;
    if (career && i === at) li.classList.add('you');
    return li;
  }));
  // a missed stage keeps its table on show (career.missed) until its next race starts
  const table = career?.missed ? standings({ results: career.missed.results }) : career && career.results[at].length ? careerTable(career) : [];
  raceday.table($('career-table'), table);
  $('career-go').textContent = next ? 'Race' : 'Start over';
  $('career-new').hidden = !next;
}
showCareer();

/** The career's next race, from the menu or a result. */
async function careerRound() {
  if (mode === 'result') actions.menu();
  if (mode !== 'menu') return;
  const round = career && careerNextRound(career);
  if (!round) return;
  await load(round.track);
  // unless something else was picked, or the career given up, while the track was on its way
  if (mode !== 'menu' || !career || id !== round.track || asking !== round.track) return;
  useCar(STAGES[career.at].car); // only now: the car can be changed on the menu while a track downloads
  setWeather(Boolean(round.wet)); // and so can the weather
  if (career.missed) { delete career.missed; keepCareer(); } // the missed stage's table was on show until now
  begin('career');
}

let careerSureUntil = 0; // the career's "Start over" asks twice too
function careerStartOver() {
  if (performance.now() > careerSureUntil) {
    careerSureUntil = performance.now() + 4000;
    $('career-new').textContent = 'Sure? Start over';
    setTimeout(() => { $('career-new').textContent = 'Start over'; }, 4000);
    return;
  }
  careerSureUntil = 0;
  $('career-new').textContent = 'Start over';
  career = createCareer();
  keepCareer();
}
$('career-go').addEventListener('click', () => (career && careerNextRound(career) ? withTilt(careerRound) : careerStartOver()));
$('career-new').addEventListener('click', careerStartOver);

/* ---- the start menu: what each screen holds ---- */

// a select's choices as a row that steps through them
const fromSelect = (id, name) => ({
  name,
  values: () => [...$(id).options].map((option) => [option.value, option.text]),
  get: () => $(id).value,
  set: (value) => {
    $(id).value = value;
    $(id).dispatchEvent(new Event('change'));
  },
});
const onOff = () => [[true, 'On'], [false, 'Off']];
const CHOICES = {
  weather: fromSelect('weather', 'Weather'),
  laps: fromSelect('laps', 'Length'),
  skill: fromSelect('skill', 'Rivals'),
  field: fromSelect('field', 'Cars'),
  grid: { // no qualifying with two players
    ...fromSelect('grid', 'Start'),
    values: () => fromSelect('grid').values().filter(([value]) => value !== 'qualifying' || menu.mode !== 'duel'),
  },
  mix: { // only the pairs your car belongs to
    ...fromSelect('mix', 'Classes'),
    values: () => fromSelect('mix').values().filter(([value]) => !value || MIXES[value].includes(cls)),
    get: () => (mixOf() ? mix : ''),
  },
  codriver: fromSelect('codriver', 'Co-driver'),
  assists: {
    name: 'Driving help', values: onOff, get: () => assists,
    set: (value) => {
      assists = value;
      store('dord-drive.assists', value ? 'on' : 'off');
      showChoices();
    },
  },
  ghost: {
    name: 'Ghost',
    values: () => [['best', 'Best lap'], ['last', 'Last lap'], ['medal', 'Medal pace'], ['off', 'Off']],
    get: () => ghostMode,
    set: (value) => {
      ghostMode = value;
      store('dord-drive.ghost-car', value);
      showChoices();
    },
  },
  sound: { name: 'Sound', values: onOff, get: () => sound.on, set: () => actions.sound() },
  theme: { name: 'Theme', values: () => [['dark', 'Dark'], ['light', 'Light']], get: () => theme, set: () => actions.theme() },
  camera: {
    name: 'Camera',
    values: () => CAMERAS.map((name) => [name, name === 'tv' ? 'TV pod' : `${name[0].toUpperCase()}${name.slice(1)}`]),
    get: () => CAMERAS[view],
    set: (value) => {
      view = CAMERAS.indexOf(value);
      store('dord-drive.camera', value);
      showChoices();
    },
  },
  line: {
    name: 'Racing line',
    values: () => [['full', 'Full'], ['braking', 'Braking only'], ['off', 'Off']],
    get: () => lineMode,
    set: (value) => {
      lineMode = value;
      store('dord-drive.line', value);
      showChoices();
    },
  },
};
// what there is to set before the off depends on what you are doing
const SETUP = { drive: ['weather', 'ghost'], race: ['weather', 'laps', 'skill', 'field', 'grid', 'mix'], duel: ['weather', 'laps', 'skill', 'field', 'grid', 'mix'], season: ['weather', 'laps', 'skill', 'field', 'grid'] };
const SETTINGS = ['sound', 'theme', 'camera', 'line', 'codriver', ...(touch ? ['assists'] : [])];
const rows = (element, list) => $(element).replaceChildren(...list.map((key) => createChoice(CHOICES[key])));
// the keys that matter on each screen
function hint(screen) {
  const keys = keyLayout === 'zqsd' ? 'Z Q S D' : 'W A S D';
  return {
    home: '↑ ↓ choose · Enter',
    track: '← → track · Enter next · Esc back',
    car: '← → car · Enter next · Esc back',
    setup: `Drive with ${keys} or arrows · Space ${CARS[cls].handbrake ? 'handbrake' : 'brakes'} · Esc pauses`,
    season: `Enter ${underway() ? 'race' : 'new season'} · Esc back`,
    career: 'Enter race · Esc back',
    settings: '↑ ↓ row · ← → change · Esc back',
  }[screen];
}
const menu = createMenu({
  root: $('start'),
  trail: $('trail'),
  underway,
  label: (step, picked) => (step === 'track' ? (picked ? TRACKS[asking].short : 'Track')
    : step === 'car' ? (picked ? CARS[cls].name : 'Car') : step === 'setup' ? 'Setup' : step === 'career' ? 'Career' : 'Standings'),
  entered(screen, what) {
    if (screen === 'car') {
      leaveParked();
      $('car-next').textContent = what === 'season' ? 'Next' : 'Choose track';
    }
    if (screen === 'track' || (screen === 'setup' && what !== 'season')) matchTrack();
    if (screen === 'setup') {
      if (what === 'duel' && grid === 'qualifying') { grid = 'quali'; store('dord-drive.grid', grid); $('grid').value = grid; }
      rows('setup-choices', SETUP[what].filter((key) => key !== 'mix' || CHOICES.mix.values().length > 1)); // no classes to mix, no row
      const ticks = $('season-tracks');
      if (what === 'season') {
        ticks.hidden = false;
        const on = new Set(ticked());
        ticks.replaceChildren(...tracksFor(cls).map((id) => {
          const tick = document.createElement('button');
          tick.type = 'button';
          tick.className = 'choice tick';
          tick.dataset.nav = '';
          const draw = (inList) => {
            tick.setAttribute('aria-pressed', String(inList));
            tick.setAttribute('aria-label', `${TRACKS[id].name} ${inList ? 'in the season' : 'not in the season'}`);
            tick.textContent = `${inList ? '☑' : '☐'} ${TRACKS[id].short}`;
          };
          const flip = () => {
            const now = new Set(ticked());
            if (now.has(id) && now.size === 1) return; // a season needs a track
            if (now.has(id)) now.delete(id); else now.add(id);
            seasonTracks = [...(seasonTracks ?? []).filter((key) => !fits(key, cls)), ...now];
            store('dord-drive.season-tracks', JSON.stringify(seasonTracks));
            draw(now.has(id));
            tick.focus({ preventScroll: true });
          };
          tick.step = flip; // ← → tick as well as Enter
          tick.addEventListener('click', flip);
          draw(on.has(id));
          return tick;
        }));
      } else ticks.hidden = true;
      if (!$('go').disabled) $('go').textContent = goName();
      showTargets();
    }
    if (screen === 'season') {
      showSeason();
      // in a big field your row can be well down the table: bring it into the middle
      const table = $('season-table'), you = table.querySelector('.you');
      if (you) table.scrollTop = you.offsetTop - table.clientHeight / 2;
    }
    if (screen === 'career') {
      showCareer();
      const table = $('career-table'), you = table.querySelector('.you');
      if (you) table.scrollTop = you.offsetTop - table.clientHeight / 2;
    }
    if (screen === 'settings') {
      rows('settings-choices', SETTINGS);
      $('settings-choices').firstElementChild.dataset.focus = '';
    }
    $('menu-keys').textContent = screen === 'setup' && what === 'season'
      ? '↑ ↓ row · ← → change or tick · Enter go · Esc back'
      : hint(screen);
    $('menu-touch').hidden = screen !== 'setup';
  },
});

/* ---- controls ---- */

// with two players the result can show while one of them is still on their way round
const stillRacing = (entry) => mode === 'result' && duel !== null && entry.finished === null;
const actions = {
  reset() {
    if (photo.on || paused) return;
    if (mode === 'replay') return replayer.restart();
    if (mode !== 'drive' && mode !== 'race' && !(duel && stillRacing(raceday.race.you))) return;
    drift.reset(); // the slide you were on does not count
    log?.note('reset', car);
    placeCar(car, track, car.s, 0);
    previous = pose();
  },
  // the second player back on the road
  reset2() {
    if (paused || !duel || (mode !== 'race' && !stillRacing(duel.entry))) return;
    placeCar(duel.entry.car, track, duel.entry.car.s, 0);
  },
  camera() {
    if (photo.on) return photo.press.lens();
    if (mode === 'replay') return replayer.camera();
    view = (view + 1) % CAMERAS.length;
    store('dord-drive.camera', CAMERAS[view]);
    showChoices();
    notify(`Camera: ${CAMERA_NAMES[CAMERAS[view]]}`);
    log?.note(`camera ${CAMERAS[view]}`, car);
    chase = null;
    if (duel) duel.chase = null;
  },
  line() {
    if (mode === 'replay') return;
    const modes = Object.keys(LINE_MODES);
    lineMode = modes[(modes.indexOf(lineMode) + 1) % modes.length];
    store('dord-drive.line', lineMode);
    showChoices();
    notify(`Racing line: ${LINE_MODES[lineMode]}`);
  },
  // "box this lap": pull in at the line (X; the second player on Period)
  box() {
    const race = raceday.race;
    if (mode !== 'race' || paused || !race?.pits) return;
    race.box(race.you);
    notify('Box this lap');
  },
  box2() {
    const race = raceday.race;
    if (mode !== 'race' || paused || !duel || !race?.pits) return;
    race.box(duel.entry);
    notify('P2: box this lap');
  },
  ghost() {
    if (photo.on) return;
    if (mode === 'replay') return replayer.follow();
    ghostMode = GHOSTS[(GHOSTS.indexOf(ghostMode) + 1) % GHOSTS.length];
    store('dord-drive.ghost-car', ghostMode);
    showChoices();
    if (!racing()) notify(`Ghost: ${ghostName()}`);
  },
  sound() {
    sound.set(!sound.on);
    if (!sound.on) speech?.cancel();
    store('dord-drive.sound', sound.on ? 'on' : 'off');
    showSound();
    repaint();
    notify(`Sound ${sound.on ? 'on' : 'off'}`);
  },
  theme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    applyTheme(next);
    repaint();
  },
  /** The map in the corner: the whole lap, or close up round your car. */
  map() {
    mapNear = !mapNear;
    store('dord-drive.map', mapNear ? 'near' : 'full');
    minimap.setNear(mapNear);
    showChoices();
  },
  // the circuit again, with everything stopped while you look
  aerial() {
    if (paused || $('go').disabled || mode === 'replay' || mode === 'garage') return; // the next track may still be on its way
    const back = mode;
    if (back !== 'intro') intro(() => setMode(back));
  },
  replay: () => (paused ? null : photo.on ? closePhoto() : mode === 'replay' ? leaveReplay() : watch()),
  photo: () => (paused ? null : photo.on ? closePhoto() : openPhoto()),
  exit: () => (cabinetOpen() ? closeCabinet() : mode === 'draw' ? closeEditor() : photo.on ? closePhoto() : mode === 'garage' ? closeGarage() : mode === 'replay' ? leaveReplay() : mode === 'menu' ? menu.back() : mode === 'result' ? actions.menu() : pause()),
  menu() {
    closeGarage();
    leaveReplay();
    if (mode === 'intro') endIntro();
    if (racing()) endRace();
    setMode('menu');
  },
};
const gamepad = createGamepad(padPress);
const nextCar = (step) => {
  const kinds = carMenu();
  useCar(kinds[(kinds.indexOf(cls) + step + kinds.length) % kinds.length]);
  menu.focus();
};
// left and right in the menu: the next track, the next car, or the next choice on a row
function sideways(by) {
  if (menu.screen === 'track') choose(by);
  else if (menu.screen === 'car') nextCar(by);
  else menu.turn(by);
}
// after a race: the season's or career's next one, or the same again
const again = () => (inSeason ? seasonRound() : inCareer ? careerRound() : begin(duel ? 'duel' : 'race'));
// what a gamepad's buttons do depends on where you are
function padPress(name) {
  if (!track) return;
  if (quali?.sheet) return dismissQuali();
  if (cabinetOpen()) {
    if (name === 'b' || name === 'start') closeCabinet();
  } else if (mode === 'intro') {
    if (performance.now() - introAt > 400) endIntro();
  } else if (mode === 'draw') {
    if (name === 'a') editor.drive();
    else if (name === 'b' || name === 'start') closeEditor();
  } else if (mode === 'garage') {
    const way = name.replace('stick-', '');
    if (way === 'left' || way === 'right') garageRoom.turn(way === 'left' ? -0.3 : 0.3);
    else if (name === 'a' || name === 'b' || name === 'start') closeGarage();
  } else if (mode === 'menu') {
    const way = name.replace('stick-', '');
    if (way === 'left' || way === 'right') sideways(way === 'left' ? -1 : 1);
    else if (way === 'up' || way === 'down') menu.move(way === 'up' ? -1 : 1);
    else if (name === 'a' || name === 'start') menu.confirm();
    else if (name === 'b' || name === 'back') menu.back();
  } else if (mode === 'result') {
    // the second player's A and B are their pedals: they do nothing else until they are home
    if (duel && (duel.entry.finished === null || raceTime - duel.entry.finished < 2)) {
      if (name === 'x') actions.reset2();
      else if (name === 'start') actions.menu();
    } else if (name === 'a') again();
    else if (name === 'x') watch();
    else if (name === 'b' || name === 'start') actions.menu();
  } else if (photo.on) {
    const way = name.replace('stick-', '');
    if (way === 'left' || way === 'right') photo.turn(way === 'left' ? -0.25 : 0.25, 0);
    else if (way === 'up' || way === 'down') photo.turn(0, way === 'up' ? 0.12 : -0.12);
    else if (name === 'a') photo.press.save();
    else if (name === 'y') photo.press.lens();
    else if (name === 'x') photo.press.format();
    else if (name === 'b' || name === 'start' || name === 'back') closePhoto();
  } else if (mode === 'replay') {
    const way = name.replace('stick-', '');
    if (name === 'a') replayer.toggle();
    else if (name === 'back') openPhoto();
    else if (name === 'b' || name === 'start') leaveReplay();
    else if (name === 'y') replayer.camera();
    else if (name === 'x') replayer.follow();
    else if (way === 'left' || way === 'right') replayer.seek(way === 'left' ? -5 : 5);
    else if (way === 'up' || way === 'down') replayer.faster(way === 'up' ? 1 : -1);
  } else if (paused) {
    if (name === 'a' || name === 'start') pause(false);
    else if (name === 'b') actions.menu();
  } else if (name === 'start') pause(true);
  else {
    const action = { y: 'camera', x: duel ? 'reset2' : 'reset', up: 'line', down: 'ghost', back: 'map', b: 'replay' }[name];
    if (action) actions[action]();
  }
}
const tipping = createTilt(); // a phone tipped like a wheel
const input = createInput({
  pad: gamepad.state,
  tilt: tipping.state,
  onAction: (name) => track && ((mode !== 'draw' && !cabinetOpen()) || ['exit', 'theme', 'sound'].includes(name)) && actions[name](),
  // in the menu, left and right pick a track and forward drives it
  onDrive(what, repeat, code) {
    if (cabinetOpen()) return; // the arrows don't pick a car behind it
    if (photo.on) { // the driving keys walk round the car
      if (what === 'left' || what === 'right') photo.turn(what === 'left' ? -0.09 : 0.09, 0);
      else if (what === 'throttle') photo.turn(0, 0.05);
      else if (what === 'brake' && code !== 'Space') photo.turn(0, -0.05);
      return;
    }
    if (mode === 'replay') { // the driving keys work the tape
      if (what === 'left' || what === 'right') replayer.seek(what === 'left' ? -5 : 5);
      else if (repeat) return;
      else if (what === 'throttle') replayer.faster(1);
      else if (code === 'Space') replayer.toggle();
      else if (what === 'brake') replayer.faster(-1);
      return;
    }
    if (mode === 'garage') {
      if (what === 'left' || what === 'right') garageRoom.turn(what === 'left' ? -0.12 : 0.12);
      return;
    }
    if (mode === 'draw') {
      if (code.endsWith('Enter') && !repeat) editor.drive();
      return;
    }
    if (mode !== 'menu' || repeat) return; // a key still held from the race does nothing
    if (code === 'Space' || code.endsWith('Enter')) menu.confirm();
    else if (what === 'left' || what === 'right') sideways(what === 'left' ? -1 : 1);
    else menu.move(what === 'throttle' ? -1 : 1);
  },
  onLayout(layout) {
    keyLayout = layout;
    const keys = layout === 'zqsd' ? ['Z', 'Q', 'S', 'D'] : ['W', 'A', 'S', 'D'];
    document.querySelectorAll('[data-keys]').forEach((el) => { el.textContent = keys.join(' '); });
  },
});
// any key or tap skips the circuit intro, and does nothing else
function skip(e) {
  if (mode !== 'intro' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(F\d+|Tab)$/.test(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  if (performance.now() - introAt <= 400) return;
  if (e.type === 'pointerdown') swallowClick();
  endIntro();
}
// the click that ends a tap would press whatever the intro was covering
function swallowClick() {
  const eat = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', eat, true), 600);
}
addEventListener('keydown', skip, true);
addEventListener('pointerdown', skip, true);

// on a phone, the tap that starts you also asks for the sensors that tilting steers by
const withTilt = (start) => (touch ? tipping.enable().then(start) : start());
$('go').addEventListener('click', () => withTilt(() => (menu.mode === 'season' ? seasonRound() : begin(menu.mode))));
$('season-go').addEventListener('click', () => (underway() ? withTilt(seasonRound) : menu.open('car', 'season')));
for (const button of $('start').querySelectorAll('[data-next]')) button.addEventListener('click', () => menu.next());
$('menu-back').addEventListener('click', () => menu.back());
$('settings-open').addEventListener('click', () => menu.open('settings'));
// The buttons on screen while you drive. A second finger (one already on a pad) gets no click
// from the browser, so it acts as it lifts, if it is still on the button.
function onPress(button, act) {
  let finger = null, acted = -Infinity;
  button.addEventListener('pointerdown', (e) => { finger = e.isPrimary ? null : e.pointerId; });
  button.addEventListener('pointerup', (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    const box = button.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) return;
    acted = performance.now();
    act();
  });
  button.addEventListener('click', () => {
    button.blur(); // so Space goes back to braking
    if (performance.now() - acted > 500) act(); // not twice, should a browser click too
  });
}
onPress($('again'), again);
onPress($('resume'), () => pause(false));
onPress($('paused-restart'), startOver);
onPress($('paused-quit'), () => actions.menu());
onPress($('paused-skip'), () => { if (quali && !quali.sheet) { pause(false); endQualifying(null); } });
$('quali').addEventListener('pointerdown', (e) => { e.preventDefault(); dismissQuali(); });
for (const [button, name] of [['camera', 'camera'], ['line', 'line'], ['ghost', 'ghost'], ['sound', 'sound'], ['theme', 'theme'], ['map-zoom', 'map'], ['back', 'menu'], ['watch-race', 'replay'], ['replay-camera', 'camera'], ['replay-follow', 'ghost'], ['replay-exit', 'exit']]) {
  onPress($(button), () => track && actions[name]());
}
// from the pause menu, the ones that need the game running again
for (const [button, name] of [['reset', 'reset'], ['aerial', 'aerial'], ['watch', 'replay'], ['snap', 'photo']]) {
  onPress($(button), () => {
    if (!track) return;
    pause(false);
    actions[name]();
  });
}
onPress($('pause'), () => pause(true));
onPress($('box'), () => track && actions.box()); // the touch button for "box this lap"
$('map-panel').addEventListener('click', () => !touch && actions.map());
for (const [button, act] of [['replay-back', () => replayer.seek(-5)], ['replay-play', () => replayer.toggle()], ['replay-forward', () => replayer.seek(5)], ['replay-rate', () => replayer.faster()]]) {
  onPress($(button), () => replayer.on && act());
}
for (const button of ['replay-photo', 'photo-exit']) onPress($(button), () => track && actions.photo());
onPress($('paint-open'), openGarage);
onPress($('garage-done'), closeGarage);
for (const name of Object.keys(photo.press)) onPress($(`photo-${name}`), () => photo.on && photo.press[name]());
// on a phone the map credit sits at the top, and the panels start under it, however long it is
new ResizeObserver(() => $('hud').style.setProperty('--credit', `${$('credit').offsetHeight}px`)).observe($('credit'));
if (touch) document.body.classList.add('touch');
// a phone held upright is asked to turn (style.css); turning it upright mid-drive pauses
$('rotate-anyway').addEventListener('click', () => document.body.classList.add('upright'));
matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
  if (e.matches && touch && !document.body.classList.contains('upright')) pause(true);
});

/* ---- frame ---- */

// in the rain the light on the back of a car flashes, braking or not
const flashing = () => wet && performance.now() % 320 < 160;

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
const AHEAD = new THREE.Vector3(0, 0, 1); // the way a car points, in its own measures
// held B: from just behind your car, at whoever is following
const LOOK_BACK = { at: [0, 1.75, -3.4], to: [0, 1, -24], fov: 68, widen: 6, near: 0.5 };
// the camera that follows: m behind the car and above it, and how high it looks (a car's `chase`)
const CHASE = { back: 7.6, up: 2.5, aim: 0.9 };
const nose = new THREE.Vector3(), roof = new THREE.Vector3();
// `group` is the car on screen the camera goes with and `body` its physics: yours unless a replay
// is following another. `seat` names one of the car's own viewpoints, or is 'chase'.
function aimCamera(dt, speed, psi, group = model.group, body = car, seat = CAMERAS[view], eye = camera, look = input.read(split() ? 'one' : undefined).look) {
  const back = (mode === 'drive' || mode === 'race') && look;
  const spec = CARS[body.cls] ?? CARS[DEFAULT_CAR];
  const mount = back ? spec.look ?? LOOK_BACK : spec.views[seat];
  const p = group.position, q = group.quaternion;
  nose.set(0, 0, 1).applyQuaternion(q);
  roof.set(0, 1, 0).applyQuaternion(q);
  let fov = 60, widen = 16, near = 0.5;
  if (mount) { // bolted to the car
    // on a bike the eye goes over with the rider, but the horizon only rolls a third as far
    const over = back ? 0 : group.userData.lean ?? 0;
    eye.position.fromArray(mount.at).applyAxisAngle(AHEAD, -over).applyQuaternion(q).add(p);
    target.fromArray(mount.to).applyAxisAngle(AHEAD, -over).applyQuaternion(q).add(p);
    eye.up.set(0, 1, 0).applyAxisAngle(AHEAD, calm ? 0 : -over / 3).applyQuaternion(q);
    ({ fov, widen, near } = mount);
    if (back) {
      chase = null; // and it is straight behind you again when you let go
      keepInside(body, eye);
    }
  } else {
    // The chase camera takes the heading, the slope and the banking a little late, so a change
    // of gradient is a smooth tilt and nothing in the road shows as a shake. It tilts only half
    // as much as the road does, so that a climb looks like a climb.
    tilt.copy(roof).lerp(WORLD_UP, 0.25).normalize();
    const slope = nose.y / Math.hypot(nose.x, nose.z);
    chase ??= { psi, slope, up: tilt.clone(), settle: 0 };
    // a car that is spinning turns under the camera, which keeps looking where it is sliding, and
    // swings round behind it gently once it has been caught
    chase.settle = body.spin > 0 ? 1 : Math.max(0, chase.settle - dt / 1.2);
    let heading = psi;
    if (body.spin > 0) heading = speed > 4 ? Math.atan2(body.vx, body.vz) : chase.psi;
    chase.psi += wrapAngle(heading - chase.psi) * (1 - Math.exp(-dt * (7 - 5 * chase.settle)));
    chase.slope += (slope - chase.slope) * (1 - Math.exp(-dt * 5));
    chase.up.lerp(tilt, 1 - Math.exp(-dt * 5)).normalize();
    const [fx, fz] = forwardOf(chase.psi);
    ahead.set(fx, chase.slope / 2, fz).normalize();
    const { back: behind, up: above, aim } = spec.chase ?? CHASE;
    eye.position.copy(p).addScaledVector(ahead, -behind).addScaledVector(chase.up, above);
    keepInside(body, eye);
    target.copy(p).addScaledVector(ahead, 5).addScaledVector(chase.up, aim);
    eye.up.copy(chase.up);
  }
  if (shake > 0.002 && !calm && eye === camera) { // only a real hit
    eye.position.x += (Math.random() - 0.5) * shake;
    eye.position.y += (Math.random() - 0.5) * shake;
  }
  eye.lookAt(target);
  // a tall phone screen needs a wider view to see the corner coming; half a screen, a narrower one
  const half = split() ? Math.min(17, Math.max(0, eye.aspect - 2) * 11) : 0;
  lens(fov + (calm ? 0 : widen * clamp(speed / 84, 0, 1)) + Math.max(0, 1 - eye.aspect) * 24 - half, near, eye);
}
function lens(fov, near, eye = camera) {
  if (Math.abs(eye.fov - fov) > 0.05 || eye.near !== near) {
    eye.fov = fov;
    eye.near = near;
    eye.updateProjectionMatrix();
  }
}

// The camera swings wide in hairpins; keep it this side of the barriers and above the road.
function keepInside(body, eye) {
  const at = track.locate(eye.position.x, eye.position.z, body.i);
  const room = at.frame.w + track.run(at.s, Math.sign(at.off)) - 0.6;
  if (Math.abs(at.off) > room) {
    const [rx, rz] = rightOf(at.frame.psi), over = at.off - Math.sign(at.off) * room;
    eye.position.x -= rx * over;
    eye.position.z -= rz * over;
  }
  eye.position.y = Math.max(eye.position.y, track.height(at.frame, clamp(at.off, -room, room)) + 0.9);
}

// The medal ghost drives the pilot's lap (pacelap.js) in the time of the next medal you have not
// got, and as the pilot drove it ("ace") once you have gold. The lap is worked out over the first
// frames it is wanted in.
let chased = null; // { key, job, lap, runs: the lap stretched to each time asked for }
function tintGhost() {
  const name = ghostName();
  if (name === ghostCoat) return;
  ghostCoat = name;
  const palette = paletteFor(theme);
  // the theme's medal colours (style.css); the pilot's own lap is the purple of a fastest time
  const medal = ghostMode === 'medal' && getComputedStyle(document.documentElement).getPropertyValue(`--${name === 'ace' ? 'purple' : name}`).trim();
  phantom.setPalette({ ...palette, car: { ...palette.car, ghost: medal || palette.car.ghost } });
}
const ghostName = () => (ghostMode !== 'medal' || !parOf() ? ghostMode : nextTarget(best, parOf())?.name ?? 'ace');
function medalGhost(steps = 0) {
  const par = parOf();
  if (!par) return null;
  const key = recordKey('pace'); // this track, this car, this weather
  if (chased?.key !== key) chased = { key, job: createPaceLap(track, cls, world.line), lap: null, runs: new Map() };
  if (!chased.lap && steps) chased.lap = chased.job.run(steps);
  if (!chased.lap) return null;
  const time = nextTarget(best, par)?.time ?? chased.lap.time;
  if (!chased.runs.has(time)) chased.runs.set(time, stretched(chased.lap, time));
  return chased.runs.get(time);
}
// while you qualify there is a ghost of the pole lap: the rivals' times were drawn before your
// lap, so the pilot's lap stretched to the best of them is the one to chase
function qualiGhost(steps = 0) {
  const key = recordKey('pace') + '.quali';
  if (chased?.key !== key) chased = { key, job: createPaceLap(track, cls, world.line), lap: null, runs: new Map() };
  if (!chased.lap && steps) chased.lap = chased.job.run(steps);
  if (!chased.lap || !quali?.times) return null;
  const pole = Math.min(...quali.times.filter((t) => !t.entry.you && t.time != null).map((t) => t.time));
  if (!Number.isFinite(pole)) return null;
  if (!chased.runs.has(pole)) chased.runs.set(pole, stretched(chased.lap, pole));
  return chased.runs.get(pole);
}

// The ghost drives a recorded lap, started when you cross the line. It fades out close to you.
const ghostForward = new THREE.Vector3(), ghostUp = new THREE.Vector3();
let ghostWas = null, ghostNow = null; // where it was last frame, and is (null: there is none)
function drawGhost(blend, dt) {
  const lap = ghostMode === 'off' ? null : racing() ? (quali && !quali.sheet ? qualiGhost() : null) : ghostMode === 'medal' ? medalGhost() : ghosts[ghostMode];
  const pose = lap && timer.start !== null ? poseAt(lap, Math.max(0, clock - (1 - blend) * STEP - timer.start)) : null;
  // the place it was last on the track only helps while it is the same lap, still being driven
  if (!pose || lap !== ghostOf) [ghostOf, ghostAt] = [lap, undefined];
  ghostNow = pose;
  const gap = pose ? Math.hypot(pose.x - car.x, pose.z - car.z) : 0;
  const solid = 0.5 * clamp((gap - 2.5) / 10, 0, 1);
  phantom.group.visible = solid > 0.02;
  if (!pose) return;
  tintGhost();
  ghostAt = track.locate(pose.x, pose.z, ghostAt).i;
  place(phantom.group, pose.x, pose.z, pose.psi, ghostAt, ghostForward, ghostUp);
  phantom.setOpacity(solid);
  if (ghostWas) {
    const moved = Math.min(2, Math.hypot(pose.x - ghostWas.x, pose.z - ghostWas.z));
    phantom.spin(moved);
    if (dt > 0) phantom.setLean(pose.psi, moved / dt, dt);
  }
  ghostWas = pose;
}

// the car goes into the shade of a tunnel, and comes out of it, over a few frames
function shade(dt) {
  light += ((track.inTunnel(car.s) ? 0.55 : 1) - light) * (1 - Math.exp(-dt * 10));
  model.setShade(light);
}

const eyes = () => (split() ? [camera, camera2] : [camera]);
function draw(dt, blend) {
  const x = previous.x + (car.x - previous.x) * blend;
  const z = previous.z + (car.z - previous.z) * blend;
  const psi = previous.psi + wrapAngle(car.psi - previous.psi) * blend;
  place(model.group, x, z, psi, car.i, forward, up);
  model.setRide(car.ride);
  model.setLean(psi, Math.hypot(car.vx, car.vz), dt);
  shade(dt);
  drawGhost(blend, dt);
  if (racing()) raceday.draw(blend, podium.on ? 0 : dt, flashing(), eyes());
  if (podium.on && winners.length) return drawPodium(dt);
  shine();
  const speed = Math.hypot(car.vx, car.vz);
  if (split()) return drawSplit(dt, speed, psi);
  aimCamera(dt, speed, psi);
  world.sky.position.copy(camera.position);
  rain.update(dt, camera, track.inTunnel(car.s));
  hud(speed);
  effects.render(scene, camera, speed, dt);
}

// a race on your own ends on the podium (two players keep their two views)
function stage() {
  const up = mode === 'result' && !duel;
  if (up === podium.on) return;
  if (up) {
    podium.show(track, cls);
    if (!cheered) sound.fanfare(); // once: not again on the way back from the replay
    cheered = true;
  } else {
    podium.hide();
    model.group.visible = true;
    for (const e of raceday.race?.entries ?? []) if (!e.you) raceday.group(e.name).visible = true;
  }
  document.body.classList.toggle('podium', up);
}
// the first three stand on their steps; everyone else is put away
const AT_REST = { wheels: [0, 0, 0, 0], heave: 0, pitch: 0, roll: 0 };
function drawPodium(dt) {
  for (const entry of raceday.race.entries) {
    const shown = entry.you ? model : raceday.car(entry.name), place = winners.indexOf(entry.you ? 'YOU' : entry.name);
    shown.group.visible = place >= 0;
    if (place < 0) continue;
    const { x, y, z, psi } = podium.seat(place);
    shown.group.position.set(x, y, z);
    shown.group.rotation.set(0, psi, 0);
    shown.setFar(false);
    shown.setRide(AT_REST);
    shown.setLean(psi, 0, 1);
    shown.setSteer(0, 0);
    shown.setBrake(false);
    shown.setCockpit(false);
    shown.setShade(1);
  }
  podium.update(dt, camera);
  shine();
  world.sky.position.copy(camera.position);
  rain.update(dt, camera, false);
  effects.render(scene, camera, 0, dt);
}

// at night the headlights go where your car (and the second player's) goes
function shine() {
  lamps.aim(night ? [model.group, ...(split() ? [raceday.group('P2')] : [])] : []);
}

// Two players: the first above, the second below, each from their own camera.
function drawSplit(dt, speed, psi) {
  const two = duel.entry.car, group = raceday.group('P2'), theirs = Math.hypot(two.vx, two.vz);
  aimCamera(dt, speed, psi, model.group, car, CAMERAS[view], camera, input.read('one').look);
  const mine = chase;
  chase = duel.chase;
  aimCamera(dt, theirs, two.psi, group, two, CAMERAS[view], camera2, input.read('two').look);
  duel.chase = chase;
  chase = mine;
  hud(speed);
  // before a view is drawn: only its own car is seen from the cockpit, and the sky and the rain
  // go round its camera
  const ready = (eye, body) => () => {
    model.setCockpit(CAMERAS[view] === 'cockpit' && body === car);
    raceday.cockpit('P2', CAMERAS[view] === 'cockpit' && body === two);
    world.sky.position.copy(eye.position);
    rain.update(dt, eye, track.inTunnel(body.s), body === two);
  };
  effects.split(scene, [{ camera, speed, ready: ready(camera, car) }, { camera: camera2, speed: theirs, ready: ready(camera2, two) }], dt);
}

// your car, parked, with the camera going round it: in the paint shop, and behind the menu (in
// `room`, the part of the screen it leaves clear). While you pick a track, the lap from the air.
function drawGarage(dt, room) {
  place(model.group, car.x, car.z, car.psi, car.i, forward, up);
  model.setRide(car.ride);
  model.setLean(car.psi, 0, dt);
  shade(dt);
  shine();
  phantom.group.visible = false;
  if (mode === 'menu' && menu.screen === 'track') overview.hover(dt, camera, room, innerWidth, innerHeight);
  else {
    overview.stop(camera);
    model.setCockpit(false); // seen from outside
    garageRoom.aim(model.group.position, car.psi, dt, calm, CARS[cls].size, CARS[cls].high, room);
  }
  world.sky.position.copy(camera.position);
  rain.update(dt, camera);
  effects.render(scene, camera, 0, dt);
}

// the circuit from the air, with everyone waiting where they are
function drawIntro(dt) {
  place(model.group, car.x, car.z, car.psi, car.i, forward, up);
  model.setRide(car.ride);
  phantom.group.visible = false;
  if (racing()) raceday.draw(1, 0, flashing(), eyes());
  world.sky.position.copy(camera.position);
  rain.update(dt, camera);
  effects.render(scene, camera, 0, dt);
}

function jolt(speed) { // only a real hit moves the view
  sound.hit(speed);
  if (speed > 2 && !duel) gamepad.rumble(Math.min(1, speed / 14), 180);
  if (speed > 4) shake = Math.max(shake, Math.min(0.3, (speed - 4) * 0.02));
}

// how far into the lap you are
const lapDistance = () => clamp(timer.progress - (timer.line - track.length), 0, track.length);

// What is held now. Space is the handbrake of a car that has one, and the brake of one that hasn't.
// With two players, `who` is 'one' or 'two' (input.js).
function keysNow(who) {
  const keys = input.read(who), has = Boolean(CARS[cls].handbrake);
  if (keys.space && !has) keys.brake = 1;
  keys.handbrake = has && (keys.space || keys.handbrake) ? 1 : 0;
  return keys;
}

// On a phone the driving help steers and brakes along with you, unless turned off in Settings.
let assists = stored('dord-drive.assists') !== 'off';
function helped(keys) {
  if (!touch || !assists || Math.hypot(car.vx, car.vz) < 6) return keys; // slow: yours, to turn round or back up
  return assist(keys, car, track, world.line);
}

// the first step of a rewind: what this lap has so far is given up
function takeBack() {
  rewinding = rewound = true;
  voided = 'Rewound';
  recorder.reset();
  dash.reset();
  drift.reset();
  drifted = null;
  log?.stop();
  toast('◀◀ Rewind');
}

function drive(dt) {
  pending += dt;
  const controls = keysNow();
  pedals = controls;
  model.setSteer(car.steer, Math.hypot(car.vx, car.vz));
  model.setBrake(pedals.brake > 0 || flashing());
  while (pending >= STEP) {
    previous = pose();
    const taken = controls.rewind ? rewinder.back(STEP, car, timer, clock + STEP) : null;
    if (taken !== null) { // the car goes back the way it came, and nothing drives it
      if (!rewinding) takeBack();
      replayer.cut(taken);
      clock += STEP;
      toastUntil = clock + 0.4;
      shake *= Math.exp(-STEP * 7);
      pending -= STEP;
      continue;
    }
    if (rewinding) {
      rewinding = false;
      coDriver?.reset(); // the corners ahead are called again
    }
    const keys = (pedals = helped(controls));
    stepCar(car, keys, track, STEP);
    clock += STEP;
    const slid = drift.step(car, track.surface(car.s, car.off) !== 'road', STEP);
    if (slid) bankDrift(slid);
    replayer.record(clock, [car], [keys]);
    const began = timer.start;
    const lap = timer.update(car.s, clock, STEP);
    if (lap) finishLap(lap);
    else if (timer.start !== null) recorder.step(clock - timer.start, car.x, car.z, car.psi);
    if (timer.start !== began) rewound = false; // over the line: a new lap, a clean one
    if (timer.start !== null && !rewound) dash.step(lapDistance(), clock - timer.start);
    if (log) {
      log.step(car, keys);
      if (lap) log.end(lap);
      if (!log.active && timer.start !== null && !rewound) log.begin(car, context());
    }
    rewinder.record(STEP, car, timer, timer.start === null ? null : clock - timer.start);
    // kerbs and bumps move the car, never the view
    jolt(car.hit);
    shake *= Math.exp(-STEP * 7);
    pending -= STEP;
  }
  model.spin((car.vx * Math.sin(car.psi) + car.vz * Math.cos(car.psi)) * (rewinding ? -2 : 1) * dt);
  document.body.classList.toggle('rewinding', rewinding);
  log?.frame(dt);
}

// one qualifying lap, alone: the lights while the car drives itself up to speed, then you take
// it before the line; no rivals moving, and no record (finishLap is drive mode's)
function qualiDrive(dt) {
  pending += dt;
  const held = keysNow();
  if (quali.auto) {
    // the five red lights: the pilot drives until they are out and the car carries the speed a
    // good lap has over the line — but it always hands over before the line, or the lap would
    // time itself
    if (raceday.wait(dt)) quali.out = true;
    if (quali.out) raceday.hideLights();
    const keys = pilot(car, track, world.line, { pace: 1 });
    pedals = keys;
    model.setSteer(car.steer, Math.hypot(car.vx, car.vz));
    model.setBrake(keys.brake > 0 || flashing());
    while (pending >= STEP) {
      previous = pose();
      stepCar(car, keys, track, STEP);
      clock += STEP;
      if (timer.update(car.s, clock, STEP)) { endQualifying(timer.last); return; }
      pending -= STEP;
    }
    const v = world.line.near(0).speed;
    if (timer.start === null && ((quali.out && Math.hypot(car.vx, car.vz) >= 0.9 * v) || timer.line - timer.progress < 60)) quali.auto = false;
    return;
  }
  pedals = held;
  model.setSteer(car.steer, Math.hypot(car.vx, car.vz));
  model.setBrake(held.brake > 0 || flashing());
  while (pending >= STEP) {
    previous = pose();
    stepCar(car, (pedals = helped(held)), track, STEP);
    clock += STEP;
    if (timer.update(car.s, clock, STEP)) { endQualifying(timer.last); break; }
    pending -= STEP;
  }
}

// the lap is in (null if skipped from the pause menu): the timesheet, and the grid it gives
function endQualifying(lap) {
  const race = raceday.race;
  // the rivals' times were drawn before the lap (quali.times); your lap joins them now
  const times = [...(quali?.times ?? qualifyingTimes(race.entries, null, Math.random)).filter((t) => !t.entry.you), { entry: race.you, time: lap }]
    .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  race.grid(times);
  raceday.reveal();
  previous = pose(); // the car has been moved to its slot
  pending = 0;
  timer = race.you.timer;
  raceTime = 0;
  quali = { lap, sheet: true };
  $('quali-list').replaceChildren(...times.map(({ entry, time }, i) => {
    const li = document.createElement('li');
    if (entry.you) li.className = 'you';
    const chip = Object.assign(document.createElement('i'), { style: `background:${entry.you ? 'var(--accent)' : chipOf(entry.name)}` });
    // each in a span: in the li's grid, bare text nodes merge into one cell ("YOU1:12.934")
    const cell = (text) => Object.assign(document.createElement('span'), { textContent: text });
    li.append(String(i + 1), chip, cell(entry.name), cell(time == null ? '–' : format(time)));
    return li;
  }));
  $('quali').hidden = false;
}

// any key, tap or gamepad button: the lights, and the race
function dismissQuali() {
  if (!quali?.sheet) return;
  quali = null; // qualifying is over: race() goes on to the lights
  $('quali').hidden = true;
  show(); // the running order comes back
  raceday.lights();
  raceTime = null;
}
addEventListener('keydown', (e) => { if (quali?.sheet) { e.preventDefault(); dismissQuali(); } }, true);

function race(dt) {
  const { race: running } = raceday;
  if (quali) return quali.sheet ? undefined : qualiDrive(dt); // nobody drives on under the timesheet
  if (raceTime === null) { // the lights: nobody moves, though you may rev
    pedals = input.read(duel ? 'one' : undefined);
    const lit = raceday.lit, go = raceday.wait(dt);
    if (raceday.lit > lit) sound.lamp(false);
    if (!go) return;
    sound.lamp(true);
    raceTime = 0;
    pending = 0;
  }
  if (raceTime > 1) raceday.hideLights();
  pending += dt;
  const held = keysNow(duel ? 'one' : undefined), theirs = duel && keysNow('two');
  const rivals = others(), taped = [car, ...rivals.map((e) => e.car)];
  // after the flag a car drives itself round
  const cruise = (body) => pilot(body, track, world.line, { pace: 0.8, limit: COOL });
  while (pending >= STEP) {
    previous = pose();
    raceday.remember();
    const mine = running.you.finished === null && !running.you.pitting; // your laps are kept until your flag; in the pits the crew drives
    const keys = mine ? helped(held) : running.you.pitting ? running.auto(running.you, STEP, raceTime) : cruise(car);
    pedals = keys;
    model.setSteer(car.steer, Math.hypot(car.vx, car.vz));
    model.setBrake(keys.brake > 0 || flashing());
    stepCar(car, keys, track, STEP);
    if (duel) {
      const two = duel.entry;
      two.keys = two.finished === null && !two.pitting ? theirs : two.pitting ? running.auto(two, STEP, raceTime) : cruise(two.car);
      stepCar(two.car, two.keys, track, STEP);
    }
    clock += STEP;
    raceTime += STEP;
    const began = timer.start;
    const lap = timer.update(car.s, raceTime, STEP);
    if (lap) running.crossed(running.you, raceTime); // the line: a stop begins for whoever asked
    if (lap && (running.you.best === null || lap < running.you.best)) running.you.best = lap; // your race laps count for the tower's fastest-lap mark
    const bumped = running.step(STEP, raceTime);
    // in a timed race the last lap is not counted down to: it is said
    const last = running.minutes && timer.laps === running.laps - 1 ? ' · last lap' : '';
    if (lap && running.you.finished === null) toast(`${duel ? 'P1 lap' : 'Lap'} ${format(lap)}${last}`);
    // the result is scored the moment you cross the line — not 2.5 s later at the result screen,
    // which quitting before that would drop it
    if ((inSeason || inCareer) && running.you.finished !== null && scoredAt === null) {
      scoredAt = raceTime;
      const rivals = running.entries.filter((e) => !e.you && !e.human && e.finished !== null);
      if (rivals.length) adaptPace(inCareer ? career : season, Math.min(...rivals.map((e) => e.finished)) / running.laps - running.you.finished / running.you.done); // per lap: you may be flagged a lap short
      score(raceday.result(raceTime));
    }
    if (log && mine) {
      log.step(car, keys, bumped);
      if (lap) log.end(lap);
      // whole laps only: from the line, so one resumed half way round is not passed off as one
      if (timer.start !== began && running.you.finished === null) log.begin(car, context());
    }
    if (duel && duel.entry.timer.laps > duel.laps) { // their timer is the race's to run
      duel.laps = duel.entry.timer.laps;
      if (duel.laps <= running.laps) toast(`P2 lap ${format(duel.entry.timer.last)}`);
    }
    replayer.record(clock, taped, [keys, ...rivals.map((e) => e.keys)]);
    if (!podium.on) jolt(Math.max(car.hit, bumped * 1.5));
    if (duel) { // their walls are heard too, and felt in the gamepad, which is theirs
      const theirs = Math.max(duel.entry.car.hit, (duel.entry.bumped ?? 0) * 1.5);
      sound.hit(theirs);
      if (theirs > 2) gamepad.rumble(Math.min(1, theirs / 14), 180);
    }
    shake *= Math.exp(-STEP * 7);
    pending -= STEP;
  }
  if (!podium.on) model.spin((car.vx * Math.sin(car.psi) + car.vz * Math.cos(car.psi)) * dt);
  log?.frame(dt);
  // the result comes a moment after you finish; with two, after both, or a while after the first
  const home = [running.you, ...(duel ? [duel.entry] : [])].map((e) => e.finished !== null);
  if (home.includes(true) && mode === 'race') {
    if (!resultAt) {
      resultAt = raceTime + (duel ? 30 : 2.5);
      toast('Chequered flag');
      sound.flag();
    }
    if (!home.includes(false)) {
      resultAt = Math.min(resultAt, raceTime + 2.5);
      flagged ||= clock; // where the replay ends
    }
    if (raceTime >= resultAt) {
      flagged ||= clock;
      setMode('result');
    }
  }
  if (mode === 'result' && raceTime >= resultNext) {
    resultNext = raceTime + 1;
    const order = raceday.result(raceTime);
    winners = order.slice(0, 3);
    if (raceday.race) { grudges = raceday.race.settle(); keepGrudges(); }
    if (inSeason || inCareer) score(order);
  }
}

/** Advances the game by `dt` seconds and draws it. */
function tick(dt) {
  gamepad.poll();
  document.body.classList.toggle('pad', gamepad.connected);
  if (mode === 'draw') return sound.hush(); // the board covers the lot
  if (!track) return;
  if (world && lineMode !== 'off' && mode !== 'replay') world.paintLine(car); // the line ahead is repainted from how fast you are now
  if (ghostMode === 'medal' && (mode === 'intro' || mode === 'drive') && !racing()) medalGhost(1500);
  if (quali && !quali.sheet && ghostMode !== 'off') qualiGhost(1500); // the pole ghost is worked out over the first frames
  if (mode === 'intro') {
    sound.hush();
    if (!overview.update(dt, camera)) return drawIntro(dt);
    endIntro();
  }
  if (mode === 'replay') return replay(dt);
  if (mode === 'garage') {
    sound.hush();
    fx.update(dt, track, []);
    return drawGarage(dt);
  }
  if (paused) { // drawn again as it is, with nothing moving
    sound.hush();
    return draw(0, clamp(pending / STEP, 0, 1));
  }
  if (mode === 'menu') {
    sound.hush();
    fx.update(dt, track, []); // what is in the air settles
    return drawGarage(dt, menu.stage());
  }
  if (mode === 'drive') drive(dt);
  else if (mode === 'race' || mode === 'result') race(dt);
  const rivals = racing() && !alone() ? raceday.race.entries.filter((e) => !e.you).map((e) => e.car) : []; // no engines or map dots while qualifying
  if (podium.on) { // your engine idles on the step, and the smoke settles
    sound.update(dt, { car: { ...car, vx: 0, vz: 0, slide: 0, spin: 0 }, controls: { throttle: 0, brake: 0 }, wet });
    fx.update(dt, track, []);
  } else {
    const controls = duel?.entry.keys?.horn ? { ...pedals, horn: 1 } : pedals; // either player's horn
    sound.update(dt, { car, controls, tunnel: track.inTunnel(car.s), rivals, wet, rough: track.surface(car.s, car.off) !== 'road' });
    fx.update(dt, track, [car, ...rivals]);
  }
  draw(dt, racing() && raceTime === null ? 1 : clamp(pending / STEP, 0, 1));
}

// A frame of the replay: the tape puts the cars back, and they are drawn as ever.
function replay(dt) {
  const show = replayer.step(dt, camera.aspect);
  const rivals = others();
  rivals.forEach((e, i) => { e.keys = show.pedals[i + 1]; });
  const cars = [car, ...rivals.map((e) => e.car)];
  const followed = cars[show.car], speed = Math.hypot(followed.vx, followed.vz);
  if (show.jumped) {
    fx.clear();
    chase = null;
  }
  if (show.playing) {
    sound.update(dt, {
      car: followed, controls: show.pedals[show.car], tunnel: track.inTunnel(followed.s),
      rivals: cars.filter((c) => c !== followed), level: show.level, pitch: show.pitch, outside: Boolean(show.shot.from), wet,
      rough: track.surface(followed.s, followed.off) !== 'road',
    });
  } else sound.hush();
  fx.update(show.ran, track, cars);
  place(model.group, car.x, car.z, car.psi, car.i, forward, up);
  model.setRide(car.ride);
  model.setLean(car.psi, Math.hypot(car.vx, car.vz), dt);
  model.setSteer(car.steer, Math.hypot(car.vx, car.vz));
  model.setBrake(show.pedals[0].brake > 0 || flashing());
  model.spin((car.vx * Math.sin(car.psi) + car.vz * Math.cos(car.psi)) * show.ran);
  shade(dt);
  phantom.group.visible = false;
  if (rivals.length) raceday.draw(1, show.ran, flashing(), eyes());
  const { shot } = show;
  shown = { car: show.car, rush: !shot.from };
  const group = show.car ? raceday.group(rivals[show.car - 1].name) : model.group;
  if (photo.on) {
    photo.aim(group.position, speed);
  } else if (shot.from) {
    camera.position.fromArray(shot.from);
    camera.up.set(0, 1, 0);
    camera.lookAt(...shot.to);
    lens(shot.fov, 0.5);
    chase = null;
  } else {
    aimCamera(show.ran, speed, followed.psi, group, followed, shot.kind === 'onboard' ? 'tv' : 'chase');
  }
  world.sky.position.copy(camera.position);
  rain.update(show.playing ? dt : 0, camera, track.inTunnel(followed.s));
  minimap.update(car, rivals.map(({ name, car }) => ({ name, x: car.x, z: car.z, colour: chipOf(name) })), null);
  shine();
  effects.render(scene, camera, photo.on ? photo.rush() : shot.from ? 0 : speed, dt);
}

/* ---- HUD ---- */

function bankDrift({ points, kept }) {
  const record = kept && points > (Number(stored(recordKey('drift'))) || 0);
  if (record) store(recordKey('drift'), String(points));
  drifted = { title: !kept ? 'Drift lost' : record ? 'Best drift' : 'Banked', points, kept, until: clock + 2 };
}
/** The chain you are on while you drive on your own, or how the last one ended. */
function showDrift() {
  const live = mode === 'drive' ? drift.chain : null;
  const shown = live ?? (drifted && clock < drifted.until && mode === 'drive' ? drifted : null);
  $('drift').hidden = !shown;
  if (!shown) return;
  write('drift-title', live ? `Drift${live.times > 1 ? ` ×${live.times}` : ''}` : shown.title);
  write('drift-points', `${!live && shown.kept ? '+' : ''}${shown.points.toLocaleString('en-US')}`);
  $('drift').classList.toggle('sliding', Boolean(live?.sliding));
  $('drift').classList.toggle('lost', !live && !shown.kept);
}

/** Lap `n` of the race, as the screen writes it: out of how many, or the time still to run. */
function lapOf(race, n) {
  if (race.laps !== Infinity) return `${Math.min(race.laps, n)}/${race.laps}`;
  const left = Math.max(0, Math.ceil(race.minutes * 60 - (raceTime ?? 0))), h = Math.floor(left / 3600);
  const two = (v) => String(v).padStart(2, '0');
  return `${n} · ${h ? `${h}:${two(Math.floor(left / 60) % 60)}` : Math.floor(left / 60)}:${two(left % 60)} left`;
}
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 < 4 && Math.floor(n / 10) !== 1 ? n % 10 : 0]}`;
/** Each player's place, lap and speed, in their half of the screen. */
function showDuel() {
  const { race: running } = raceday, order = running.standings();
  for (const [key, entry, body, laps] of [['p1', running.you, car, timer], ['p2', duel.entry, duel.entry.car, duel.entry.timer]]) {
    write(`${key}-place`, ordinal(order.indexOf(entry) + 1));
    write(`${key}-lap`, entry.finished === null ? `Lap ${lapOf(running, laps.laps + 1)}` : 'Finished');
    write(`${key}-speed`, String(Math.round(Math.hypot(body.vx, body.vz) * 3.6)));
  }
}

function say(words) {
  if (!speech || !sound.on) return;
  if (speech.pending) speech.cancel(); // fallen behind: what is stale is dropped
  const line = new SpeechSynthesisUtterance(words);
  line.lang = 'en-GB';
  line.rate = 1.3;
  speech.speak(line);
}
// what is coming: the corner, how far off, and the one after
function codrive(speed) {
  const on = !rewinding && codriver !== 'off' && coDriver && !split() && (mode === 'drive' || (mode === 'race' && raceTime !== null));
  const now = on ? coDriver.step(car.s, speed) : null;
  $('notes').hidden = !now;
  if (!now) return;
  if (noted !== now.note) {
    noted = now.note;
    $('note-arrow').setAttribute('d', arrowOf(noted));
    $('note-after').setAttribute('d', now.then ? arrowOf(now.then) : '');
    $('notes').classList.toggle('tight', noted.grade <= 2 || Boolean(noted.shape));
    write('note-call', callOf(noted));
  }
  write('note-away', now.away > 5 ? `${Math.round(now.away / 10) * 10 || 5} m` : 'now');
  if (now.call && codriver === 'voice') say(now.call);
}
const notify = (text) => !paused && (mode === 'drive' || mode === 'race') && toast(text);
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastUntil = clock + 3;
}

function hud(speed) {
  const kmh = Math.round(speed * 3.6);
  const [fx, fz] = forwardOf(car.psi);
  const backwards = !car.spin && car.vx * fx + car.vz * fz < -1;
  const [gear, through] = gearAt(kmh);
  write('speed', String(kmh));
  write('gear', backwards ? 'R' : kmh < 2 ? 'N' : String(gear));
  const lit = Math.round(through * REVS);
  revLights.forEach((light, i) => { light.className = i >= lit ? '' : i >= REVS - 3 ? 'on shift' : i >= REVS - 6 ? 'on high' : 'on'; });
  const race = raceday.race, flag = race?.you.finished ?? null; // your time at the chequered flag
  const qualifying = alone(); // the timed qualifying lap: its clock is the drive's own, not the race's
  write('lap', race ? (flag === null ? lapOf(race, timer.laps + 1) : `${race.you.done ?? race.laps}/${race.laps} · finished`) : String(timer.laps + 1));
  write('time', format(flag ?? (timer.start === null ? 0 : Math.max(0, (qualifying ? clock : race ? raceTime ?? 0 : clock) - timer.start))));
  write('last', timer.last === null ? '–' : format(timer.last));
  const quickest = race ? race.you.best : best; // in a race, the quickest lap of this race; else the track record
  write('best', quickest === null ? '–' : format(quickest));
  // qualifying: no last or best to show and no place yet — the pole to beat instead
  $('last-line').hidden = $('best-line').hidden = qualifying;
  $('pole').hidden = !qualifying;
  if (qualifying) {
    const pole = Math.min(...quali.times.filter((t) => !t.entry.you && t.time != null).map((t) => t.time));
    write('pole-time', Number.isFinite(pole) ? format(pole) : '–');
  }
  write('ghost', `Ghost: ${ghostName()}`); // a medal won moves it on to the next
  if (racing()) {
    const place = raceday.order(raceTime ?? 0);
    write('position', `P${place} of ${raceday.race.entries.length}`);
    $('position').hidden = qualifying;
    showGaps();
  }
  // tyre condition, in a race long enough to stop for them, and the box button
  $('tyres').hidden = !(racing() && race?.pits);
  if (racing() && race?.pits) {
    const wear = car.wear ?? 0;
    write('tyre-wear', `${Math.round(100 * (1 - wear))}%`);
    $('tyre-wear').className = wear > 0.66 ? 'bad' : wear > 0.33 ? 'yellow' : '';
    $('box').classList.toggle('armed', Boolean(race.you.box || race.you.pitting));
  }
  $('watch').hidden = !(mode === 'drive' && replayer.length >= 3);
  $('rewound').hidden = !(mode === 'drive' && rewound && timer.start !== null);
  write('rewound', `${voided}: lap won’t count`);
  const par = parOf(), show = mode === 'drive' && par;
  $('target').hidden = !show;
  if (show) {
    const next = nextTarget(best, par), won = next ? medalFor(best, par) : 'gold';
    medalDot(next ? next.name : won, $('target-medal'));
    write('target-text', next ? `${nameOf(next.name)} ${formatShort(next.time)}` : 'Gold won');
  }
  if (mode === 'drive' && !racing()) {
    const reference = ghostMode === 'medal' ? medalGhost() : ghostMode === 'last' ? ghosts.last ?? ghosts.best : ghosts.best;
    const delta = dash.gap(reference, lapDistance(), timer.start === null ? null : clock - timer.start);
    write('predict', delta === null || rewound ? '–' : format(reference.time + delta));
  }
  const street = track.place(car.s);
  $('place').hidden = !street;
  write('place', street);
  if (mode !== 'menu') {
    const rivals = race && !alone() ? race.entries.filter((e) => !e.you).map(({ name, car }) => ({ name, x: car.x, z: car.z, colour: chipOf(name) })) : [];
    minimap.update(car, rivals, ghostNow);
  }
  if (split()) showDuel();
  if (touch) showTilt();
  showDrift();
  codrive(speed);
  const road = track.frame(car.s);
  $('wrong').hidden = mode === 'menu' || !(car.vx * Math.sin(road.psi) + car.vz * Math.cos(road.psi) < -4);
  if (toastUntil && clock > toastUntil) {
    $('toast').hidden = true;
    toastUntil = 0;
  }
}

/** A race's dash: the car ahead and the car behind, and your last three sectors. */
function showGaps() {
  const { ahead, behind } = raceday.gaps;
  for (const [side, near, last] of [['ahead', ahead, 'Leading'], ['behind', behind, 'Last']]) {
    write(`${side}-name`, near ? near.name : last);
    write(`${side}-gap`, raceday.gapOf(side));
    // green while it goes your way: catching the one ahead, pulling away from the one behind
    $(`${side}-gap`).className = near?.trend ? (near.trend > 0 ? 'green' : 'yellow') : '';
  }
  const mine = raceday.sectors.get(raceday.race.you.name) ?? [];
  [...$('sectors').children].forEach((el, k) => {
    const sector = mine[k];
    el.textContent = sector ? sector.seconds.toFixed(2) : `S${k + 1}`;
    el.className = sector?.colour ?? '';
  });
}

let drivingSince = 0, toldTilt = false;
/** A phone that sends nothing when tipped gets arrows and pedals to press instead. */
function showTilt() {
  const none = !tipping.seen && (mode === 'drive' || mode === 'race') && performance.now() - drivingSince > 1500;
  document.body.classList.toggle('no-tilt', none);
  if (none && !toldTilt) {
    toldTilt = true;
    toast('No tilt steering here: use the arrows');
  }
}

function finishLap(lap) {
  if (rewound) { // some of it was taken back: no record, ghost, sector times or medal
    recorder.finish(lap, clock - timer.start, car.x, car.z, car.psi);
    dash.reset();
    toast(`Lap ${format(lap)}: ${voided.toLowerCase()}, not counted`);
    return;
  }
  dailyLap(lap);
  const record = best === null || lap < best;
  const before = medalFor(best, parOf());
  dash.finish(lap, record);
  if (record) {
    best = lap;
    store(recordKey('best'), String(lap));
  }
  ghosts.last = recorder.finish(lap, clock - timer.start, car.x, car.z, car.psi);
  if (!ghosts.best || lap < ghosts.best.time) {
    ghosts.best = ghosts.last;
    store(recordKey('ghost'), packLap(ghosts.best));
  }
  const after = medalFor(best, parOf());
  toast(`${after !== before ? `${nameOf(after)} medal` : record ? 'Best lap' : 'Lap'} ${format(lap)}`);
}

/* ---- over a reload ---- */

// The viewer the game is shared in reloads the page when a new version arrives. This is what is
// kept across it (resume.js): the drive or the race you were in.
function keep() {
  if (mode !== 'drive' && mode !== 'race' && mode !== 'intro') return { v: RESUME };
  const state = { v: RESUME, at: Date.now(), mode: racing() ? 'race' : 'drive', track: id, cls, weather: weather(), clock };
  if (!racing()) return { ...state, car: keepCar(car), timer: keepTimer(timer) };
  return { ...state, kind: raceKind, raceTime, resultAt, flagged, laps: duel?.laps, field: keepField(raceday.race), flagLap: raceday.race.minutes && raceday.race.laps !== Infinity ? raceday.race.laps : undefined };
}

// And back to it, paused. Nothing happens if you have got going again before the map is in.
async function resume(kept) {
  if (!resumable(kept, Date.now()) || mode !== 'menu') return;
  setWeather(kept.weather);
  useCar(kept.cls);
  if (kept.track !== id) await load(kept.track);
  if (mode !== 'menu' || id !== kept.track || cls !== kept.cls) return;
  if (kept.mode === 'race') {
    begin(kept.kind);
    if (!racing()) return;
    endIntro(); // to the lights
    if (kept.raceTime !== null) { // the race was under way: every car back where it was
      restoreField(raceday.race, kept.field);
      if (kept.flagLap) raceday.race.finalLap(kept.flagLap);
      raceday.hideLights();
      raceday.remember();
      ({ raceTime, resultAt, flagged } = kept);
      if (duel) duel.laps = kept.laps;
    }
  } else {
    seen.add(id); // no view from the air first
    begin('drive');
    Object.assign(car, kept.car);
    Object.assign(timer, kept.timer);
    rewound = timer.start !== null; // the first part of this lap did not come across: not counted
    voided = 'Updated';
  }
  clock = kept.clock;
  previous = pose();
  pause(true);
  toast('Updated. You are where you were.');
}

/* ---- run ---- */

const governor = createGovernor(); // fewer pixels on a machine that can't keep up
function resize() {
  const w = innerWidth, h = innerHeight;
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3.7e6 / (w * h))) * governor.scale;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  effects.setSize(w, h, ratio);
  frameCameras();
}
// the whole screen, or with two players each camera its half
function frameCameras() {
  const aspect = innerWidth / (split() ? Math.floor(innerHeight / 2) : innerHeight);
  for (const eye of [camera, camera2]) {
    if (eye.aspect === aspect) continue;
    eye.aspect = aspect;
    eye.updateProjectionMatrix();
  }
}
addEventListener('resize', resize);
resize();
show();
menu.open('home');

let last = performance.now();
const showFps = new URLSearchParams(location.search).has('fps'); // ...?fps shows the frame rate
let fpsFrames = 0, fpsAt = performance.now();
if (showFps) $('fps').hidden = false;
const frame = (now) => {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); // a hidden tab doesn't jump ahead
  if (showFps && ++fpsFrames >= 30 && now - fpsAt >= 500) { // read twice a second
    $('fps').textContent = `${Math.round((fpsFrames * 1000) / (now - fpsAt))} fps`;
    fpsFrames = 0;
    fpsAt = now;
  }
  // only driving and watching are what to go by: not a menu, the view from the air or the garage
  if (mode === 'drive' || mode === 'race' || mode === 'replay') {
    if (governor.frame((now - last) / 1000)) resize();
  } else governor.rest();
  last = now;
  tick(dt);
};

renderer.setAnimationLoop(frame); // draws nothing until a track is in
const asked = new URLSearchParams(location.search).get('track'), kept = stored('dord-drive.track');
let first = Object.hasOwn(TRACKS, asked) ? asked : Object.hasOwn(TRACKS, kept) && (!TRACKS[kept].parked || kept === 'yours') ? kept : HOME;
// a car and a track from last time that don't go together: the track gives way, unless a link asked for it
if (!fits(first, cls)) {
  if (first !== asked) first = trackFor(cls);
  else if (!linked) useCar(carFor(first));
}
load(first).then(() => {
  window.claude?.hot?.snapshot?.(keep);
  const back = (kept) => resume(kept).catch((error) => console.error(error));
  if (window.claude?.hot?.ready) window.claude.hot.ready(back);
  else back(window.claude?.hot?.data);
  // for tests and the console
  window.drive = {
    get car() { return car; },
    get track() { return track; },
    get world() { return world; },
    get camera() { return camera; },
    get ghosts() { return ghosts; },
    get model() { return model.group; },
    get ghostCar() { return phantom.group; },
    get mode() { return mode; },
    get race() { return raceday.race; },
    get sound() { return sound; },
    get cls() { return cls; },
    useCar,
    setWeather,
    get wet() { return wet; },
    get fx() { return fx; },
    get raceTime() { return raceTime; },
    get replayer() { return replayer; },
    timer: () => timer,
    tick,
    load,
    restart,
    begin,
    skipIntro: endIntro,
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
