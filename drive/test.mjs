// Drives the tracks without a browser and checks the basics: `node drive/test.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, makeOval, makeStreetTrack, wrapAngle, clamp, KERB, rightOf } from './public/js/track.js';
import { CAR, createCar, placeCar, stepCar, createLapTimer, flyingStart } from './public/js/physics.js';
import { racingLine } from './public/js/line.js';
import { createRecorder, poseAt, packLap, unpackLap } from './public/js/ghost.js';
import { createTelemetry, replay as driveAgain } from './public/js/telemetry.js';
import { pilot } from './public/js/pilot.js';
import { profileOf, timeAt, partsOf, sectorOf, createSplitClock, colourOf, SPLITS } from './public/js/timing.js';
import { createRace, calibrate, lineTime, sectorColours, neighbours, rowsShown, LAPS, FIELDS, RIVALS, qualifyingTimes, SKILLS, BOOST, styleOf, gustoOf, diveOf, tagOf } from './public/js/race.js';
import { tiltSteer, createTilt } from './public/js/tilt.js';
import { outlines } from './tools/outlines.mjs';
import { shape as outlineOf } from './public/js/outline.js';
import { CARS, carMenu } from './public/js/cars.js';
import { medals, flyingLap } from './tools/medals.mjs';
import { createPaceLap, stretched } from './public/js/pacelap.js';
import { targets, medalFor, nextTarget } from './public/js/medals.js';
import { createSeason, nextTrack, standings, restore, POINTS, pointsFor, lapsAt } from './public/js/season.js';
import { STAGES, TOP, createCareer, nextRound as careerNext, rulesOf as careerRules, tableOf as careerTable, placeOf as careerPlace, scoreRound, scoreOnce, restoreCareer } from './public/js/career.js';
import { createTape, cameraSpots, spotAt, zoomFor, solids, EVERY, KEEP } from './public/js/replay.js';
import { createReplayer } from './public/js/replayer.js';
import { TRACKS, onMenu, raceMenu, fits, tracksFor } from './public/js/tracks.js';
import { ring } from './tools/build-ring.mjs';
import { sotteville } from './tools/build-sotteville.mjs';
import { KARTS, kartTrack } from './tools/build-kart.mjs';
import { proudWalls, PROUD } from './public/js/walls.js';
import { PRESETS, TEAMS, cleanPaint, painted, presetOf, readPaint } from './public/js/livery.js';
import { createDrift, DRIFT } from './public/js/drift.js';
import { createRewind, REWIND } from './public/js/rewind.js';
import { createGovernor } from './public/js/governor.js';
import { dayOf, challengeFor } from './public/js/cabinet.js';
import { RESUME, keepField, resumable, restoreField } from './public/js/resume.js';
import { PALETTES, golden, moonlit } from './public/js/theme.js';
import { trace } from './public/js/draw.js';
import { edgesOf } from './public/js/edges.js';
import { fit, lay, nearest, split, remove, move, pull } from './public/js/curve.js';
import { arrowOf, callOf, createCoDriver, paceNotes } from './public/js/notes.js';
import { MODES, flowOf, screenBefore, screenAfter } from './public/js/menu.js';
import { engineLoop, revs, limiter, firingRate } from './public/js/sound.js';

const DT = 1 / 120;

// Keeps to the middle of the road, braking for what is coming.
function autopilot(car, track) {
  const speed = Math.hypot(car.vx, car.vz);
  let limit = 90;
  for (let d = 0; d < 260; d += 4) {
    const turn = Math.abs(track.frame(car.s + d).kappa);
    if (turn > 0.004) limit = Math.min(limit, Math.sqrt(12 / turn + 2 * 14 * d));
  }
  const look = 7 + speed * 0.22;
  const aim = track.point(car.s + look, 0);
  const off = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - car.psi);
  return { throttle: speed < limit ? 1 : 0, brake: speed > limit + 1 ? 1 : 0, steer: clamp(off * 5, -1, 1) };
}

function run(track, seconds, drive = autopilot) {
  const car = createCar(track, track.length - 14);
  const timer = createLapTimer(track.length, car.s);
  const out = { laps: [], top: 0, hits: 0, wide: 0, slowest: Infinity, kerbs: 0, heave: 0 };
  for (let t = 0; t < seconds; t += DT) {
    stepCar(car, drive(car, track), track, DT);
    assert.ok([car.x, car.z, car.psi, car.vx, car.vz, car.ride.heave, car.ride.roll].every(Number.isFinite), `bad number at ${t.toFixed(1)}s`);
    const lap = timer.update(car.s, t, DT);
    if (lap) out.laps.push(lap);
    const speed = Math.hypot(car.vx, car.vz);
    out.top = Math.max(out.top, speed);
    if (car.hit > 1) out.hits++;
    if (car.kerb) out.kerbs++;
    out.heave = Math.max(out.heave, Math.abs(car.ride.heave));
    out.wide = Math.max(out.wide, Math.abs(car.off));
    if (t > 10) out.slowest = Math.min(out.slowest, speed);
  }
  return out;
}

const flatOut = (car, track) => ({ ...autopilot(car, track), throttle: 1, brake: 0 });
const summary = (r, track) => ({
  length: Math.round(track.length), laps: r.laps.map((l) => +l.toFixed(2)), topKmh: Math.round(r.top * 3.6),
  slowestKmh: Math.round(r.slowest * 3.6), hits: r.hits, widest: +r.wide.toFixed(2), kerbSteps: r.kerbs,
});
function closes(track) {
  const a = track.point(0), b = track.point(track.length - 0.001);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01, 'the loop does not close');
}
// Full speed straight at each side, at places all round the lap.
function barriersHold(track, every) {
  for (let s = 0; s < track.length; s += every) {
    for (const sign of [-1, 1]) {
      const car = createCar(track, s);
      car.psi = wrapAngle(car.psi - sign * 1.1);
      car.vx = Math.sin(car.psi) * 80;
      car.vz = Math.cos(car.psi) * 80;
      for (let i = 0; i < 240; i++) {
        stepCar(car, { throttle: 1, brake: 0, steer: 0 }, track, DT);
        // the barriers themselves: the wall stands at the road's edge plus any run-off
        const room = track.frame(car.s).w + track.run(car.s, Math.sign(car.off)) - CAR.radius;
        assert.ok(Math.abs(car.off) <= room + 0.15, `through the barrier at s=${s}: off=${car.off}, room=${room}`);
      }
    }
  }
}

/* ---- the oval ---- */

const oval = makeOval();
closes(oval);
assert.ok(Math.abs(oval.length - 4013) < 20, `a 2.5 mile oval, not ${Math.round(oval.length)} m`);
const banks = [0, oval.length / 4, oval.length / 2].map((s) => Math.round((oval.frame(s).bank * 180) / Math.PI));
assert.deepEqual(banks, [18, 31, 3], `banking at the dogleg, in the turn and on the back straight: ${banks}`);

const banked = run(oval, 200, flatOut);
console.log('oval', summary(banked, oval));
assert.ok(banked.laps.length >= 3, 'laps were not counted');
assert.ok(banked.laps.slice(1).every((l) => l > 45 && l < 50), 'a flying lap takes about 48 s, two and a half times the first oval');
assert.ok(banked.top * 3.6 > 280, 'too slow on the straight');
assert.equal(banked.hits, 0, 'the middle of the road should not reach a barrier');
assert.equal(oval.kerbs.length, 0, 'no kerbs on this oval');

// Banking has to earn its keep: flat, the same corners can't be taken flat out.
const flat = run(makeOval({ turnBank: 0, doglegBank: 0, straightBank: 0 }), 200, flatOut);
console.log('oval without banking', { laps: flat.laps.map((l) => +l.toFixed(2)), hits: flat.hits });
assert.ok(flat.hits > 0 || flat.laps[1] > banked.laps[1] + 2, 'banking makes no difference');
barriersHold(oval, 97);

// The apron inside the yellow line is flat, stands level with the infield and slows you down.
{
  for (const s of [0, oval.length / 4, oval.length / 2]) {
    const f = oval.frame(s);
    const edge = -(f.w - oval.margin); // the inside edge of the racing surface
    for (const off of [edge - 2, edge - 5, edge - 9]) {
      assert.equal(oval.height(f, off), 0, `the apron is not flat at ${s.toFixed(0)} m, ${off.toFixed(1)} m across`);
      assert.equal(oval.bankAt(f, off), 0, 'no banking out on the apron');
    }
    assert.ok(Math.abs(oval.bankAt(f, 0) - f.bank) < 1e-9, 'the road itself keeps its banking');
    assert.equal(oval.run(s, -1), 9, 'the wall stands back beyond the apron');
    assert.equal(oval.run(s, 1), 0, 'the outside wall is at the edge of the road');
  }
  const coast = (off) => {
    const car = createCar(oval, oval.length / 2, off);
    car.vx = Math.sin(car.psi) * 60;
    car.vz = Math.cos(car.psi) * 60;
    for (let i = 0; i < 120; i++) stepCar(car, { throttle: 0, brake: 0, steer: 0 }, oval, DT);
    return Math.hypot(car.vx, car.vz);
  };
  assert.ok(coast(0) - coast(-14) > 2, 'the apron should cost speed');
}

// The other two ovals: a paperclip after Martinsville and a triangle after Pocono, for the stock cars.
for (const [id, metres, turns, slowest, lap] of [['oval2', 880, [12, 12], [27, 32], [18.5, 20.5]], ['oval3', 4020, [14, 8, 6], [55, 65], [51, 55]]]) {
  const track = buildTrack(id);
  closes(track);
  barriersHold(track, 97);
  assert.ok(Math.abs(track.length - metres) < 15, `${id} is ${Math.round(track.length)} m`);
  const tops = [];
  for (let s = 0; s < track.length; s++) {
    const [a, b, c] = [s - 1, s, s + 1].map((at) => (track.frame(at).bank * 180) / Math.PI);
    if (b > 5.5 && b > a + 1e-9 && b >= c - 1e-9) tops.push(Math.round(b));
    for (const off of [-12, -8, 0, 6, 8]) {
      const [p, q, r] = [s - 1, s, s + 1].map((at) => track.height(track.frame(at), off));
      assert.ok(Math.abs(p - 2 * q + r) < 0.012, `a step in ${id} at ${s} m, ${off} m across`);
    }
  }
  assert.deepEqual(tops, turns, `${id}: the banking of its turns`);
  const line = racingLine(track, { cls: 'stock' }), low = Math.min(...line.speed), time = flyingLap(track, 'stock');
  assert.ok(low > slowest[0] && low < slowest[1], `${id}: a stock car slows to ${low.toFixed(0)} m/s`);
  assert.ok(time > lap[0] && time < lap[1], `${id}: a stock car laps in ${time} s`);
  // a full race of stock cars: everyone home, and nobody gets away for good
  const player = createCar(track, 0, 0, 'stock');
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const race = createRace(track, line, { player, best: null, random, pacing: calibrate(track, line), laps: id === 'oval2' ? 10 : 3, cars: 20, grid: 20, skill: 'pro' });
  let spins = 0;
  for (let t = 0; t < 400 && race.entries.some((e) => e.finished === null && !e.you); t += DT) {
    const spun = race.entries.filter((e) => e.car.spin > 0).length;
    stepCar(player, race.auto(race.you, DT, t), track, DT);
    race.step(DT, t);
    spins += Math.max(0, race.entries.filter((e) => e.car.spin > 0).length - spun);
  }
  const home = race.entries.filter((e) => !e.you).map((e) => e.finished);
  assert.ok(home.every((t) => t !== null), `${id}: a rival never finished`);
  assert.ok(spins <= 12, `${id}: ${spins} spins in a short race`);
  console.log(id, { metres: Math.round(track.length), stockLap: time, slowest: +low.toFixed(1), spins });
}

// What the camera sits on never steps, anywhere across the road or round the lap.
for (const off of [-12, -8.5, -6, 0, 6, 9]) {
  for (let at = 0; at < oval.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => oval.height(oval.frame(v), off));
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the oval at ${at} m, ${off} m across`);
  }
}

/* ---- Auckland ---- */

const auckland = makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/auckland.json', import.meta.url))));
closes(auckland);
assert.ok(Math.abs(auckland.length - 6008) < 150, `Auckland is ${Math.round(auckland.length)} m`);
const lap = run(auckland, 330);
console.log('auckland', summary(lap, auckland), { corners: auckland.corners.length, kerbs: auckland.kerbs.length });
assert.ok(lap.laps.length >= 1, 'no lap of Auckland in 330 s');
assert.ok(lap.laps.every((l) => l > 90 && l < 200), 'Auckland lap time is off');
assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
barriersHold(auckland, 131);

// A run-off lets a late braker run wide, past where the barrier would be, then stops them.
const escape = auckland.runoffs[0];
assert.ok(escape && auckland.run(escape.from, escape.side) > 15, 'no run-off');
assert.equal(auckland.run(escape.from - 100, escape.side), 0, 'the run-off should end');
const late = createCar(auckland, escape.from);
let out = 0;
late.vx = Math.sin(late.psi) * 45;
late.vz = Math.cos(late.psi) * 45;
for (let i = 0; i < 600; i++) {
  stepCar(late, { throttle: 0, brake: 0, steer: 0 }, auckland, DT);
  out = Math.max(out, late.off * escape.side - auckland.frame(late.s).w);
}
assert.ok(out > 4, `straight on should use the run-off: ${out.toFixed(1)} m past the edge`);
assert.ok(out < escape.extra, `and stay inside it: ${out.toFixed(1)} m`);

// The road is smooth: what the camera sits on must not jitter (heights were once rounded to 10 cm).
let bumpiest = 0;
for (let at = 0; at < auckland.length; at += 1) {
  const [a, b, c] = [at - 1, at, at + 1].map((v) => auckland.frame(v).y);
  bumpiest = Math.max(bumpiest, Math.abs(a - 2 * b + c));
}
assert.ok(bumpiest < 0.012, `a ${(bumpiest * 100).toFixed(1)} cm step in the road`);

// The flyover climbs and stands clear of the ground.
const deck = auckland.decks[0];
assert.ok(deck && auckland.frame(deck.to).y - auckland.frame(deck.from).y > 4, 'the flyover should climb');

// Kerbs lift the wheels that are on them, and only those.
const k = auckland.kerbs[0];
const s = k.from + (k.to - k.from) / 2;
const half = auckland.frame(s).w - auckland.margin;
assert.ok(auckland.kerbHeight(s, k.side * (half + 0.3)) > KERB.height / 2, 'no kerb where there should be one');
assert.equal(auckland.kerbHeight(s, k.side * (half - 2)), 0, 'the road is not a kerb');
const rider = createCar(auckland, s, k.side * (half - 0.4));
let lifted = 0;
for (let i = 0; i < 120; i++) {
  stepCar(rider, { throttle: 0.3, brake: 0, steer: 0 }, auckland, DT);
  lifted = Math.max(lifted, Math.abs(rider.ride.roll));
}
assert.ok(lifted > 0.005, `two wheels on a kerb should lean the car: ${lifted}`);

/* ---- Rouen ---- */

const rouenMap = JSON.parse(readFileSync(new URL('./public/data/rouen.json', import.meta.url)));
const rouen = makeStreetTrack(rouenMap);
closes(rouen);
assert.ok(Math.abs(rouen.length - 4315) < 150, `Rouen is ${Math.round(rouen.length)} m`);
const tour = run(rouen, 260);
console.log('rouen', summary(tour, rouen), { corners: rouen.corners.length, kerbs: rouen.kerbs.length });
assert.ok(tour.laps.length >= 1, 'no lap of Rouen in 260 s');
assert.ok(tour.laps.every((l) => l > 60 && l < 170), 'Rouen lap time is off');
assert.ok(tour.hits < 40, `a careful driver should mostly miss the walls: ${tour.hits} hit steps`);
assert.ok(tour.heave < 0.2, `the body bounced ${tour.heave} m`);
barriersHold(rouen, 113);
let rough = 0;
for (let at = 0; at < rouen.length; at += 1) {
  const [a, b, c] = [at - 1, at, at + 1].map((v) => rouen.frame(v).y);
  rough = Math.max(rough, Math.abs(a - 2 * b + c));
}
assert.ok(rough < 0.012, `a ${(rough * 100).toFixed(1)} cm step in the road`);

// The tunnel runs well under the street; the two bridges stand well clear of the Seine.
const { x0, z0, step: cell, cols, rows, y, holes } = rouenMap.ground;
const street = ({ x, z }) => y[Math.round((z - z0) / cell) * cols + Math.round((x - x0) / cell)] / 10;
const [tunnel] = rouen.tunnels;
assert.ok(tunnel && tunnel.to - tunnel.from > 350, 'no tunnel');
assert.ok(rouen.inTunnel(tunnel.from + 5) && !rouen.inTunnel(tunnel.from - 5) && !rouen.inTunnel(tunnel.to + 5));
for (let at = tunnel.from + 8; at < tunnel.to - 8; at += 10) {
  const p = rouen.point(at);
  assert.ok(street(p) - p.y > 4, `the roof of the tunnel is in the open at ${at.toFixed(0)} m: ${(street(p) - p.y).toFixed(1)} m down`);
}
assert.ok(holes.length > 50 && holes.every((h) => h >= 0 && h < (cols - 1) * (rows - 1)), 'no way down into the tunnel');
assert.equal(rouen.decks.length, 2, 'two bridges');
for (const span of rouen.decks) {
  const middle = rouen.point((span.from + span.to) / 2);
  let water = 0;
  for (let at = span.from; at < span.to; at += 10) if (street(rouen.point(at)) < rouenMap.water) water += 10;
  assert.ok(middle.y - rouenMap.water > 8 && water > 80, `a bridge ${middle.y.toFixed(1)} m up with ${water} m of river under it`);
}
const rouenLine = racingLine(rouen);
for (let i = 0; i < rouenLine.n; i++) {
  assert.ok(Math.abs(rouenLine.off[i]) <= rouen.frame(rouenLine.s[i]).w - rouen.margin, `the line leaves the road at ${rouenLine.s[i].toFixed(0)} m`);
}

/* ---- from a stop ---- */

// Brake reverses, throttle drives off, a parked car stays put, even on a hill.
let steepest = 0, hill = 0;
for (let at = 0; at < auckland.length; at += 10) {
  if (auckland.frame(at).grade > steepest) [steepest, hill] = [auckland.frame(at).grade, at];
}
for (const [track, at] of [[oval, 100], [auckland, hill]]) {
  const car = createCar(track, at);
  for (let i = 0; i < 120; i++) stepCar(car, { throttle: 0, brake: 0, steer: 0 }, track, DT);
  assert.ok(Math.hypot(car.vx, car.vz) < 0.05, 'a parked car should not creep');
  for (let i = 0; i < 240; i++) stepCar(car, { throttle: 0, brake: 1, steer: 0 }, track, DT);
  assert.ok(car.s < at - 1, 'brake at a standstill should reverse');
  placeCar(car, track, at);
  for (let i = 0; i < 264; i++) stepCar(car, { throttle: 1, brake: 0, steer: 0 }, track, DT);
  console.log(`0 to speed after 2.2 s${track === oval ? '' : ` up ${(steepest * 100).toFixed(0)}%`}:`, Math.round(Math.hypot(car.vx, car.vz) * 3.6), 'km/h');
}

// Put down just past the line, the clock waits for the line instead of counting from long ago.
const tardy = createLapTimer(oval.length, 200);
assert.equal(tardy.update(200.001, 5, DT), null);
assert.equal(tardy.start, null, `a lap started away from the line: ${tardy.start}`);

/* ---- the racing line ---- */

const ideal = racingLine(auckland);
assert.ok(ideal.points.length >= 8, `only ${ideal.points.length} braking points`);
for (let i = 0; i < ideal.n; i++) {
  const f = auckland.frame(ideal.s[i]);
  assert.ok(Math.abs(ideal.off[i]) <= f.w - auckland.margin, `the line leaves the road at ${ideal.s[i].toFixed(0)} m`);
  assert.ok(ideal.speed[i] > 5 && ideal.speed[i] <= 84, `an odd speed: ${ideal.speed[i]}`);
}
assert.equal(racingLine(oval).points.length, 0, 'the banked oval is flat out');

// The same driver as the rivals in a race, at the pace of a tidy player.
const follow = (car, track) => pilot(car, track, ideal, { pace: 0.98 });
const quick = run(auckland, 260, follow);
console.log('auckland on the line', { laps: quick.laps.map((l) => +l.toFixed(2)), hits: quick.hits });
assert.ok(quick.laps.length >= 1 && quick.laps[0] < lap.laps[0] - 10, 'the line should be much quicker than the middle of the road');
assert.ok(quick.hits < 10, `following the line should keep off the walls: ${quick.hits} hit steps`);

/* ---- the ghost ---- */

const recorder = createRecorder();
const driver = createCar(oval, oval.length - 14);
const clockwork = createLapTimer(oval.length, driver.s);
const seen = [];
let recorded = null;
for (let t = 0; !recorded && t < 60; t += DT) {
  stepCar(driver, autopilot(driver, oval), oval, DT);
  const done = clockwork.update(driver.s, t, DT);
  if (done) recorded = recorder.finish(done, t - clockwork.start, driver.x, driver.z, driver.psi);
  else if (clockwork.start !== null) {
    recorder.step(t - clockwork.start, driver.x, driver.z, driver.psi);
    seen.push([t - clockwork.start, driver.x, driver.z]);
  }
}
assert.ok(recorded && Math.abs(recorded.samples.length - recorded.time * 20) < 4, 'twenty samples a second');
const replay = unpackLap(packLap(recorded));
for (const [t, x, z] of seen) {
  const pose = poseAt(replay, t);
  assert.ok(pose && Math.hypot(pose.x - x, pose.z - z) < 0.2, `the ghost is off its own lap at ${t.toFixed(2)}s`);
}
assert.equal(poseAt(replay, -0.1), null);
assert.equal(poseAt(replay, replay.time + 0.1), null, 'the ghost stops at the line');
assert.equal(unpackLap('nonsense'), null);
assert.equal(unpackLap(null), null);

/* ---- telemetry ---- */

// A recorded lap, stored as text and driven again from its keys, is the same lap.
const saved = new Map();
const log = createTelemetry((name, lapData) => saved.set(name, JSON.stringify(lapData)), 'test');
const logged = createCar(auckland, auckland.length - 14);
const official = createLapTimer(auckland.length, logged.s);
const trail = [];
let step = 0, resets = 0;
for (let t = 0; !saved.get('test-001')?.includes('"done":true') && t < 300; t += DT) {
  const keys = autopilot(logged, auckland);
  keys.steer = Math.round(keys.steer); // the keys are on or off
  if (log.active && ++step === 3000) {
    log.note('reset', logged);
    placeCar(logged, auckland, logged.s, 0);
    resets++;
  }
  stepCar(logged, keys, auckland, DT);
  const done = official.update(logged.s, t, DT);
  if (log.active) trail.push([logged.x, logged.z]);
  log.step(logged, keys);
  if (done) log.end(done);
  if (!log.active && official.start !== null && !done) log.begin(logged, { track: 'auckland' });
}
const stored = JSON.parse(saved.get('test-001'));
assert.ok(stored.done && stored.time > 90 && resets === 1, `a whole lap with a reset: ${stored.time}`);
assert.ok(saved.get('test-001').length < 200_000, `a lap is ${saved.get('test-001').length} bytes, the store takes 256 KB`);
let drift = 0;
driveAgain(stored, auckland, (car, at) => { drift = Math.max(drift, Math.hypot(car.x - trail[at - 1][0], car.z - trail[at - 1][1])); });
assert.equal(drift, 0, `the replay strays ${drift} m`);
console.log('telemetry', { lapBytes: saved.get('test-001').length, keyChanges: stored.keys.length / 4, hits: stored.events.filter((e) => e === 'hit').length });

// A lap in a race says so, and notes the contact with other cars once, not at every step of it.
{
  const kept = new Map(), lapsOf = createTelemetry((name, lapData) => kept.set(name, lapData), 'race');
  const car = createCar(oval, 0), keys = { throttle: 1, brake: 0, steer: 0 };
  lapsOf.begin(car, { mode: 'race' });
  for (let i = 1; i <= 600; i++) {
    stepCar(car, keys, oval, DT);
    lapsOf.step(car, keys, i === 100 || i === 110 || i === 400 ? 5 : 0);
  }
  lapsOf.stop();
  const { mode, events } = kept.get('race-001');
  assert.equal(mode, 'race');
  assert.equal(events.filter((e) => e === 'bump').length, 2);
}

/* ---- Rouen, the second lap ---- */

{
  const map = JSON.parse(readFileSync(new URL('./public/data/rouen2.json', import.meta.url)));
  const track = makeStreetTrack(map);
  closes(track);
  assert.ok(Math.abs(track.length - 4452) < 150, `Rouen 2 is ${Math.round(track.length)} m`);
  const lap = run(track, 260);
  console.log('rouen2', summary(lap, track), { corners: track.corners.length, kerbs: track.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Rouen 2 in 260 s');
  assert.ok(lap.laps.every((l) => l > 60 && l < 170), 'Rouen 2 lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(track, 113);
  for (let at = 0; at < track.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => track.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    // no sudden pinch: the half width never loses more than 1.1 m in 40 m
    assert.ok(track.frame(at).w - track.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
  }
  // the two bridges stand well clear of the Seine
  const { x0, z0, step, cols, y } = map.ground;
  const below = ({ x, z }) => y[Math.round((z - z0) / step) * cols + Math.round((x - x0) / step)] / 10;
  assert.equal(track.decks.length, 2, 'two bridges');
  for (const span of track.decks) {
    const middle = track.point((span.from + span.to) / 2);
    let water = 0;
    for (let at = span.from; at < span.to; at += 10) if (below(track.point(at)) < map.water) water += 10;
    assert.ok(middle.y - map.water > 8 && water > 80, `a bridge ${middle.y.toFixed(1)} m up with ${water} m of river under it`);
  }
  const line = racingLine(track);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= track.frame(line.s[i]).w - track.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- the Domain ---- */

const domain = makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/domain.json', import.meta.url))));
closes(domain);
assert.ok(Math.abs(domain.length - 6090) < 150, `the Domain lap is ${Math.round(domain.length)} m`);
const parkLap = run(domain, 330);
console.log('domain', summary(parkLap, domain), { corners: domain.corners.length, kerbs: domain.kerbs.length });
assert.ok(parkLap.laps.length >= 1, 'no lap of the Domain in 330 s');
assert.ok(parkLap.laps.every((l) => l > 90 && l < 200), 'the Domain lap time is off');
assert.ok(parkLap.hits < 40, `a careful driver should mostly miss the walls: ${parkLap.hits} hit steps`);
assert.ok(parkLap.heave < 0.2, `the body bounced ${parkLap.heave} m`);
barriersHold(domain, 131);
// Real hills, none of them a ramp or a bump.
for (let at = 0; at < domain.length; at += 1) {
  const [a, b, c] = [at - 1, at, at + 1].map((v) => domain.frame(v).y);
  assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
  assert.ok(Math.abs(domain.frame(at).grade) < 0.11, `too steep at ${at} m`);
}
assert.ok(domain.decks.length === 1 && domain.decks[0].to - domain.decks[0].from > 200, 'Grafton Bridge should be a long deck');
// The road never pinches: a step in width at a corner's exit is where people hit the wall.
for (let at = 0; at < domain.length; at += 4) {
  const lost = domain.frame(at).w - domain.frame(at + 40).w;
  assert.ok(Math.abs(lost) < 1.1, `the road narrows ${lost.toFixed(1)} m in 40 m at ${at} m`);
}
const inside = racingLine(domain);
for (let i = 0; i < inside.n; i++) {
  const f = domain.frame(inside.s[i]);
  assert.ok(Math.abs(inside.off[i]) <= f.w - domain.margin, `the line leaves the road at ${inside.s[i].toFixed(0)} m`);
}
// Where the lap felt tight: the climb through the park is wide, with open hairpins, and Anzac
// Avenue keeps its full width past the bend that runs a car wide.
const from = (name) => domain.places.find((p) => p.name === name).s;
for (let at = from('Lower Domain Drive') + 100; at < from('Museum Circuit') - 100; at += 1) {
  const f = domain.frame(at);
  assert.ok(f.w > 10.4 && Math.abs(f.kappa) < 1 / 18, `the climb squeezes at ${at} m`);
}
for (let at = from('Anzac Avenue'); at < from('Anzac Avenue') + 550; at += 1) {
  assert.ok(domain.frame(at).w > 9.4, `Anzac Avenue narrows at ${at} m`);
}

/* ---- Paris ---- */

const parisMap = JSON.parse(readFileSync(new URL('./public/data/paris.json', import.meta.url)));
const paris = makeStreetTrack(parisMap);
{
  closes(paris);
  assert.ok(Math.abs(paris.length - 7205) < 150, `Paris is ${Math.round(paris.length)} m`);
  const lap = run(paris, 380);
  console.log('paris', summary(lap, paris), { corners: paris.corners.length, kerbs: paris.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Paris in 380 s');
  assert.ok(lap.laps.every((l) => l > 100 && l < 240), 'Paris lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(paris, 131);
  for (let at = 0; at < paris.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => paris.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(paris.frame(at).grade) < 0.09, `too steep at ${at} m`);
    assert.ok(paris.frame(at).w - paris.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
  }
  // the two bridges are over the Seine, and only one of them has anything standing in it
  const { x0, z0, step, cols, y } = parisMap.ground;
  const below = ({ x, z }) => y[Math.round((z - z0) / step) * cols + Math.round((x - x0) / step)] / 10;
  assert.equal(paris.decks.length, 2, 'two bridges');
  for (const span of paris.decks) {
    const middle = paris.point((span.from + span.to) / 2);
    let water = 0;
    for (let at = span.from; at < span.to; at += 10) if (below(paris.point(at)) < parisMap.water) water += 10;
    assert.ok(middle.y - parisMap.water > 4 && water > 80, `a bridge ${middle.y.toFixed(1)} m up with ${water} m of river under it`);
  }
  assert.equal(parisMap.landmarks.filter((l) => l.noPiers).length, 1, 'the Pont Alexandre III is one arch');
  const line = racingLine(paris);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= paris.frame(line.s[i]).w - paris.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- San Francisco: the Golden Gate both ways, the headlands and the Presidio ---- */

const sanfranciscoMap = JSON.parse(readFileSync(new URL('./public/data/sanfrancisco.json', import.meta.url)));
const sanfrancisco = makeStreetTrack(sanfranciscoMap);
{
  closes(sanfrancisco);
  assert.ok(sanfrancisco.length > 8000 && sanfrancisco.length < 12000, `San Francisco is ${Math.round(sanfrancisco.length)} m`);
  const lap = run(sanfrancisco, 600);
  console.log('sanfrancisco', summary(lap, sanfrancisco), { corners: sanfrancisco.corners.length, kerbs: sanfrancisco.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of San Francisco in 600 s');
  assert.ok(lap.laps.every((l) => l > 90 && l < 260), 'San Francisco lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(sanfrancisco, 131);
  assert.ok(sanfranciscoMap.credit.includes('OpenStreetMap') && sanfranciscoMap.credit.includes('3DEP'), 'the map and elevation credits are missing');
  for (const name of ['Golden Gate Bridge', 'Vista Point', 'Presidio']) assert.ok(sanfrancisco.places.some((p) => p.name === name), `no ${name} on the lap`);
  // over the bridge once each way, high above the water
  const over = [...Array(Math.floor(sanfrancisco.length / 2)).keys()].map((i) => sanfrancisco.frame(2 * i))
    .filter((f) => Math.hypot(f.x + 2, f.z - 7) < 60 && f.y > 60);
  assert.ok(over.some((f) => Math.cos(f.psi) < -0.9) && over.some((f) => Math.cos(f.psi) > 0.9), 'the Golden Gate is not crossed both ways');
  assert.equal(sanfrancisco.decks.length, 2, 'a deck each way over the water');
  for (let at = 0; at < sanfrancisco.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => sanfrancisco.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.016, `a step in the road at ${at} m`);
    assert.ok(Math.abs(sanfrancisco.frame(at).grade) < 0.12, `too steep at ${at} m`);
    assert.ok(sanfrancisco.frame(at).w - sanfrancisco.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(sanfrancisco.frame(at).w >= 5.9, `narrow at ${at} m`);
  }
  const line = racingLine(sanfrancisco);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= sanfrancisco.frame(line.s[i]).w - sanfrancisco.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- Lisbon ---- */

{
  const map = JSON.parse(readFileSync(new URL('./public/data/lisbon.json', import.meta.url)));
  const track = makeStreetTrack(map);
  closes(track);
  assert.ok(Math.abs(track.length - 8194) < 150, `Lisbon is ${Math.round(track.length)} m`);
  const lap = run(track, 420);
  console.log('lisbon', summary(lap, track), { corners: track.corners.length, kerbs: track.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Lisbon in 420 s');
  assert.ok(lap.laps.every((l) => l > 110 && l < 270), 'Lisbon lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(track, 131);
  for (let at = 0; at < track.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => track.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(track.frame(at).grade) < 0.1, `too steep at ${at} m`);
    assert.ok(track.frame(at).w - track.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(track.frame(at).y > map.water + map.quay, `the road is in the river at ${at} m`);
  }
  const line = racingLine(track);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= track.frame(line.s[i]).w - track.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- Tokyo ---- */

const tokyoMap = JSON.parse(readFileSync(new URL('./public/data/tokyo.json', import.meta.url)));
const tokyo = makeStreetTrack(tokyoMap);
{
  closes(tokyo);
  assert.ok(Math.abs(tokyo.length - 4915) < 150, `Tokyo is ${Math.round(tokyo.length)} m`);
  const lap = run(tokyo, 380);
  console.log('tokyo', summary(lap, tokyo), { corners: tokyo.corners.length, kerbs: tokyo.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Tokyo in 380 s');
  assert.ok(lap.laps.every((l) => l > 100 && l < 240), 'Tokyo lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(tokyo, 131);
  for (let at = 0; at < tokyo.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => tokyo.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(tokyo.frame(at).grade) < 0.09, `too steep at ${at} m`);
    assert.ok(tokyo.frame(at).w - tokyo.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
  }
  const line = racingLine(tokyo);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= tokyo.frame(line.s[i]).w - tokyo.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- Wellington ---- */

const wellingtonMap = JSON.parse(readFileSync(new URL('./public/data/wellington.json', import.meta.url)));
const wellington = makeStreetTrack(wellingtonMap);
{
  closes(wellington);
  assert.ok(Math.abs(wellington.length - 7586) < 150, `Wellington is ${Math.round(wellington.length)} m`);
  const lap = run(wellington, 600);
  console.log('wellington', summary(lap, wellington), { corners: wellington.corners.length, kerbs: wellington.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Wellington in 600 s');
  assert.ok(lap.laps.every((l) => l > 160 && l < 340), 'Wellington lap time is off');
  assert.ok(lap.hits < 60, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(wellington, 131);
  for (let at = 0; at < wellington.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => wellington.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(wellington.frame(at).grade) < 0.22, `too steep at ${at} m`);
    assert.ok(wellington.frame(at).w - wellington.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(wellington.frame(at).y > wellingtonMap.water + 1, `the road is in the harbour at ${at} m`);
  }
  assert.ok(wellingtonMap.credit.includes('OpenStreetMap') && wellingtonMap.credit.includes('LINZ'), 'the map and elevation credits are missing');
  for (const name of ['Oriental Parade', 'Majoribanks Street', 'Palliser Road', 'Alexandra Road', 'Carlton Gore Road']) {
    assert.ok(wellington.places.some((p) => p.name === name), `no ${name} on the lap`);
  }
  const line = racingLine(wellington);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= wellington.frame(line.s[i]).w - wellington.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- London ---- */

const londonMap = JSON.parse(readFileSync(new URL('./public/data/london.json', import.meta.url)));
const london = makeStreetTrack(londonMap);
{
  closes(london);
  assert.ok(Math.abs(london.length - 3482) < 150, `London is ${Math.round(london.length)} m`);
  const lap = run(london, 380);
  console.log('london', summary(lap, london), { corners: london.corners.length, kerbs: london.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of London in 380 s');
  assert.ok(lap.laps.every((l) => l > 90 && l < 190), 'London lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(london, 131);
  for (let at = 0; at < london.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => london.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(london.frame(at).grade) < 0.09, `too steep at ${at} m`);
    assert.ok(london.frame(at).w - london.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(london.frame(at).y > (londonMap.water ?? 0) + 3, `the road is in the Thames at ${at} m`);
  }
  assert.ok(londonMap.credit.includes('OpenStreetMap'), 'the map credit is missing');
  for (const name of ['Pudding Lane', 'Lombard Street', 'King William Street', 'Fenchurch Street', 'Mansell Street']) {
    assert.ok(london.places.some((p) => p.name === name), `no ${name} on the lap`);
  }
  const line = racingLine(london);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= london.frame(line.s[i]).w - london.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- Nice (queue box 5a): the street lap on real roads, from OpenStreetMap ---- */

const niceMap = JSON.parse(readFileSync(new URL('./public/data/nice.json', import.meta.url)));
const nice = makeStreetTrack(niceMap);
{
  assert.equal(niceMap.id, 'nice');
  assert.match(niceMap.credit, /© OpenStreetMap contributors/, 'the map credit is kept');
  closes(nice);
  assert.ok(Math.abs(nice.length - 5270) < 250, `Nice is ${Math.round(nice.length)} m, about 5 km`);
  const lap = run(nice, 420);
  console.log('nice', summary(lap, nice), { corners: nice.corners.length, kerbs: nice.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Nice in 420 s');
  assert.ok(lap.laps.every((l) => l > 100 && l < 260), 'Nice lap time is off');
  assert.ok(lap.hits < 60, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(nice, 131);
  for (let at = 0; at < nice.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => nice.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(nice.frame(at).grade) < 0.09, `too steep at ${at} m`);
    assert.ok(nice.frame(at).w - nice.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(nice.frame(at).y > (niceMap.water ?? 0) + 1, `the road is in the sea at ${at} m`);
  }
  for (const name of ['Promenade des Anglais', 'Quai des États-Unis', 'Quai Rauba Capèu', 'Quai Lunel', 'Quai de la Douane', 'Boulevard Jean Jaurès', 'Avenue de Verdun']) {
    assert.ok(nice.places.some((p) => p.name === name), `no ${name} on the lap`);
  }
  const line = racingLine(nice);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= nice.frame(line.s[i]).w - nice.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
  clearOfBuildings('nice', niceMap); // no building inside the barriers: you would drive through it
  // the look (queue box 5b): the sea, the beach, the palms, the port's boats, the dome and the hill
  const kinds = new Set(niceMap.landmarks.map((l) => l.kind));
  for (const kind of ['negresco', 'chateau', 'palmrow', 'boats', 'pebbles']) assert.ok(kinds.has(kind), `no ${kind} in the data`);
  assert.ok(niceMap.landmarks.find((l) => l.kind === 'palmrow').list.length > 50, 'the Promenade wants its palms');
  assert.ok(niceMap.landmarks.find((l) => l.kind === 'boats').list.length >= 5, 'the port wants its boats');
  assert.ok(niceMap.river.length >= 1 && niceMap.hills.cols > 10, 'the sea and the far hills are there');
}

/* ---- New York ---- */

const newyorkMap = JSON.parse(readFileSync(new URL('./public/data/newyork.json', import.meta.url)));
const newyork = makeStreetTrack(newyorkMap);
{
  closes(newyork);
  assert.ok(Math.abs(newyork.length - 5006) < 100, `New York is ${Math.round(newyork.length)} m`);
  const lap = run(newyork, 380);
  console.log('newyork', summary(lap, newyork), { corners: newyork.corners.length, kerbs: newyork.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of New York in 380 s');
  assert.ok(lap.laps.every((l) => l > 80 && l < 180), 'New York lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(newyork, 131);
  for (let at = 0; at < newyork.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => newyork.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(newyork.frame(at).grade) < 0.09, `too steep at ${at} m`);
    assert.ok(newyork.frame(at).w - newyork.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(newyork.frame(at).y > (newyorkMap.water ?? 0) + 3, `the road is in the river at ${at} m`);
  }
  assert.ok(newyorkMap.credit.includes('OpenStreetMap'), 'the map credit is missing');
  for (const name of ['Avenue at Port Imperial', 'Pershing Road', 'Boulevard East', 'Anthony Defino Way', 'Port Imperial Boulevard']) {
    assert.ok(newyork.places.some((p) => p.name === name), `no ${name} on the lap`);
  }
  const heights = newyorkMap.track.points.map((p) => p[1]);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 40, 'the lap does not climb the cliff');
  assert.equal(newyorkMap.bridges.length, 1, 'expected the one deck, over the light rail');
  const sights = new Map(newyorkMap.landmarks.map((l) => [l.kind, l]));
  assert.ok(sights.get('lightrail')?.lines.length > 1, 'no light rail under the deck');
  assert.ok(sights.get('manhattan')?.list.length > 1000, 'no Manhattan across the river');
  const line = racingLine(newyork);
  for (const cls of ['formula', 'gt', 'kart']) { // the last corner is 230 m before the line: no flying start in it
    const car = createCar(newyork, 0, 0, cls);
    flyingStart(car, newyork, racingLine(newyork, { cls }));
    for (const on of [0, 20]) assert.ok(Math.abs(newyork.frame(car.s + on).kappa) < 0.005, `the ${cls} starts its lap in a corner`);
  }
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= newyork.frame(line.s[i]).w - newyork.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
  clearOfBuildings('newyork', newyorkMap);
}

/* ---- Rio de Janeiro ---- */

const rioMap = JSON.parse(readFileSync(new URL('./public/data/rio.json', import.meta.url)));
const rio = makeStreetTrack(rioMap);
{
  closes(rio);
  assert.ok(Math.abs(rio.length - 4040) < 150, `Rio is ${Math.round(rio.length)} m`);
  const lap = run(rio, 380);
  console.log('rio', summary(lap, rio), { corners: rio.corners.length, kerbs: rio.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of Rio in 380 s');
  assert.ok(lap.laps.every((l) => l > 90 && l < 200), 'Rio lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(rio, 131);
  for (let at = 0; at < rio.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => rio.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(rio.frame(at).grade) < 0.13, `too steep at ${at} m`);
    assert.ok(rio.frame(at).w - rio.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(rio.frame(at).y > rioMap.water + 1, `the road is in the sea at ${at} m`);
  }
  assert.ok(rioMap.credit.includes('OpenStreetMap'), 'the map credit is missing');
  for (const name of ['Rua Dona Mariana', 'Praia de Botafogo', 'Rua Paulino Fernandes', 'Rua Dezenove de Fevereiro', 'Rua General Polidoro', 'Rua Pinheiro Guimarães']) {
    assert.ok(rio.places.some((p) => p.name === name), `no ${name} on the lap`);
  }
  // the Santa Teresa lap uses no tunnels
  assert.equal(rio.tunnels.length, 0, 'the new lap goes through no tunnel');
  // the beach landmark is there, with its palms
  const beach = rioMap.landmarks.find((l) => l.kind === 'beach');
  assert.ok(beach && beach.ring.length > 100 && beach.pave.length > 100 && beach.at.length > 100, 'no beach along Copacabana');
  const line = racingLine(rio);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= rio.frame(line.s[i]).w - rio.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- Eifel (the Nürburgring Nordschleife) ---- */

const eifelMap = JSON.parse(readFileSync(new URL('./public/data/eifel.json', import.meta.url)));
const eifel = makeStreetTrack(eifelMap);
{
  closes(eifel);
  assert.ok(Math.abs(eifel.length - 20761) < 300, `Eifel is ${Math.round(eifel.length)} m`);
  const lap = run(eifel, 1200);
  console.log('eifel', summary(lap, eifel), { corners: eifel.corners.length, kerbs: eifel.kerbs.length });
  assert.ok(lap.laps.length >= 1, 'no lap of the Eifel in 1200 s');
  assert.ok(lap.laps.every((l) => l > 350 && l < 900), 'Eifel lap time is off');
  assert.ok(lap.hits < 40, `a careful driver should mostly miss the walls: ${lap.hits} hit steps`);
  assert.ok(lap.heave < 0.2, `the body bounced ${lap.heave} m`);
  barriersHold(eifel, 262);
  for (let at = 0; at < eifel.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => eifel.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(eifel.frame(at).grade) < 0.22, `too steep at ${at} m`);
    assert.ok(eifel.frame(at).w - eifel.frame(at + 40).w < 1.1, `the road pinches at ${at} m`);
    assert.ok(eifel.frame(at).y > eifelMap.water + 1, `the road is under water at ${at} m`);
  }
  assert.ok(eifelMap.credit.includes('OpenStreetMap'), 'the map credit is missing');
  for (const name of ['Start/Finish', 'Hatzenbach', 'Schwedenkreuz', 'Fuchsröhre', 'Kesselchen', 'Karussell', 'Hohe Acht', 'Brünnchen', 'Pflanzgarten', 'Galgenkopf', 'Döttinger Höhe']) {
    assert.ok(eifel.places.some((p) => p.name === name), `no ${name} on the lap`);
  }
  // the Karussell is banked, from the terrain's cross-slope there
  let bowl = 0;
  for (let s = 14100; s < 14400; s += 1) bowl = Math.max(bowl, Math.abs(eifel.frame(s).bank));
  assert.ok(bowl > 0.09, `the Karussell is not banked: ${bowl.toFixed(3)} rad`);
  // a forest circuit: low barriers with grass run-off before them, trees all round, graffiti on a few straights
  assert.ok(eifelMap.lowBarriers === true, 'the low barriers are not asked for');
  // (queue round 3, job 9: the barrier now stands back on a grass run-off, was `margin < 3`)
  assert.ok(eifel.margin >= 5 && eifel.verge === 'grass', 'no grass run-off before the barrier');
  assert.ok(eifelMap.trees.length > 3000, `only ${eifelMap.trees.length} trees in the forest`);
  const tags = eifelMap.landmarks.filter((l) => l.kind === 'graffiti');
  assert.ok(tags.length >= 5 && tags.every((t) => t.road.length > 100), 'no graffiti on the tarmac');
  const line = racingLine(eifel);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= eifel.frame(line.s[i]).w - eifel.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }
}

/* ---- DORD Ring ---- */

const ringMap = JSON.parse(readFileSync(new URL('./public/data/ring.json', import.meta.url)));
const dordRing = makeStreetTrack(ringMap);
{
  assert.deepEqual(ringMap, JSON.parse(JSON.stringify(ring())), 'ring.json is out of date: run node drive/tools/build-ring.mjs');
  closes(dordRing);
  assert.ok(Math.abs(dordRing.length - 4643) < 120, `DORD Ring is ${Math.round(dordRing.length)} m`);
  barriersHold(dordRing, 97);
  for (let at = 0; at < dordRing.length; at += 1) {
    const [a, b, c] = [at - 1, at, at + 1].map((v) => dordRing.frame(v).y);
    assert.ok(Math.abs(a - 2 * b + c) < 0.012, `a step in the road at ${at} m`);
    assert.ok(Math.abs(dordRing.frame(at).grade) < 0.09, `too steep at ${at} m`);
  }
  const line = racingLine(dordRing);
  for (let i = 0; i < line.n; i++) {
    assert.ok(Math.abs(line.off[i]) <= dordRing.frame(line.s[i]).w - dordRing.margin, `the line leaves the road at ${line.s[i].toFixed(0)} m`);
  }

  // the road goes over itself, well clear, on a bridge; nowhere else does it run into itself
  const [over, under] = [ringMap.crossing.over, ringMap.crossing.under].map((i) => {
    const [x, , z] = ringMap.track.points[i];
    return dordRing.locate(x, z, Math.round((i * 2) / dordRing.ds));
  });
  const height = (at) => dordRing.height(at.frame, 0);
  assert.ok(Math.hypot(over.frame.x - under.frame.x, over.frame.z - under.frame.z) < 3, 'the crossing');
  assert.ok(height(over) - height(under) > 7.5, `only ${(height(over) - height(under)).toFixed(1)} m between the two`);
  assert.ok(dordRing.onDeck(over.s) && !dordRing.onDeck(under.s), 'the upper road is the bridge');
  const room = (s) => dordRing.frame(s).w + Math.max(dordRing.run(s, 1), dordRing.run(s, -1));
  for (let a = 0; a < dordRing.length; a += 8) {
    const p = dordRing.point(a);
    for (let b = a + 160; b < dordRing.length && b < a + dordRing.length - 160; b += 8) {
      const q = dordRing.point(b);
      if (Math.hypot(p.x - over.frame.x, p.z - over.frame.z) < 60 && Math.hypot(q.x - over.frame.x, q.z - over.frame.z) < 60) continue;
      assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > room(a) + room(b) - 4, `the road at ${a} m runs into the road at ${b} m`);
    }
  }

  // every car gets round without a wall, and hardly a wheel on the grass
  for (const cls of Object.keys(CARS)) {
    const car = createCar(dordRing, dordRing.length - 14, 0, cls), ideal = racingLine(dordRing, { cls });
    const timer = createLapTimer(dordRing.length, car.s);
    let lap = null, hits = 0, soft = 0;
    for (let t = 0; t < 400 && !lap; t += DT) {
      stepCar(car, pilot(car, dordRing, ideal), dordRing, DT);
      if (car.hit > 0) hits++;
      if (dordRing.surface(car.s, car.off) !== 'road') soft++;
      lap = timer.update(car.s, t, DT);
    }
    assert.ok(lap, `no lap of DORD Ring in the ${cls} car`);
    assert.equal(hits, 0, `${cls}: into a wall`);
    assert.ok(soft * DT < 0.5, `${cls}: ${(soft * DT).toFixed(1)} s off the road`);
  }

  // grass slows you, and gravel more
  const trap = dordRing.runoffs.find((r) => r.kind === 'gravel'), inTrap = (trap.from + trap.to) / 2;
  const half = (s) => dordRing.frame(s).w - dordRing.margin;
  const places = { road: [100, 0], grass: [100, half(100) + 3], gravel: [inTrap, trap.side * (half(inTrap) + 6)] };
  const lost = {};
  for (const [name, [s, off]] of Object.entries(places)) {
    assert.equal(dordRing.surface(s, off), name);
    const car = createCar(dordRing, s, off);
    [car.vx, car.vz] = [Math.sin(car.psi) * 40, Math.cos(car.psi) * 40];
    for (let i = 0; i < 60; i++) stepCar(car, { throttle: 0, brake: 0, steer: 0 }, dordRing, DT);
    lost[name] = 40 - Math.hypot(car.vx, car.vz);
  }
  assert.ok(lost.grass > lost.road + 0.5 && lost.gravel > lost.grass + 1, `lost ${JSON.stringify(lost)} m/s in half a second`);

  // a car on the bridge and one under it are not touching
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const race = createRace(dordRing, line, { player: createCar(dordRing, 0), best: null, random, pacing: calibrate(dordRing, line) });
  const [high, low] = race.entries.filter((e) => !e.you);
  placeCar(high.car, dordRing, over.s);
  placeCar(low.car, dordRing, under.s);
  const spots = [high, low].map((e) => [e.car.x, e.car.z]);
  race.step(DT, 100);
  [high, low].forEach((e, i) => assert.ok(Math.hypot(e.car.x - spots[i][0], e.car.z - spots[i][1]) < 0.3, 'pushed by a car on another level'));
}

/* ---- pit stops: the lanes are parked (queue boxes 2a and 2b) ---- */

// Pit lanes are cancelled for now (the work is parked on the pit-lanes-parked branch), so every
// track uses the old side-of-the-road stop: no track has a `pitlane`, and `track.pitlane` is null.
for (const id of onMenu()) {
  if (!TRACKS[id].data) { assert.ok(!buildTrack(id).pitlane, `${id} has a pit lane`); continue; }
  const data = JSON.parse(readFileSync(new URL(`./public/data/${id}.json`, import.meta.url)));
  assert.ok(!data.pitlane, `${id} still has a pitlane in its data`);
  assert.ok(!makeStreetTrack(data).pitlane, `${id} has a pit lane`);
}
console.log('pit stops', { everyTrack: 'the old side-of-the-road stop, no lanes (parked)' });

/* ---- rivals with personalities (queue box 3) ---- */

// The eight named rivals each have a character — clean or dirty, calm or hot-headed — with one line
// about them for the grid; the extras stay plain. Their pace (`lap`) is not touched.
{
  const named = RIVALS.slice(0, 8);
  for (const r of named) {
    assert.ok(r.style && typeof r.style.clean === 'boolean' && typeof r.style.hot === 'boolean' && r.style.line.length > 20, `${r.name} has no character and line`);
  }
  assert.ok(RIVALS.slice(8).every((r) => !r.style), 'an extra got a character');
  assert.equal(new Set(named.map((r) => `${r.style.clean}:${r.style.hot}`)).size, 4, 'not all four characters are used');
  assert.deepEqual(Object.fromEntries(named.map((r) => [r.name, r.lap])),
    { FAB: 0.993, OPU: 0.997, SON: 1.001, HAI: 1.005, AST: 1.009, SOL: 1.013, TER: 1.017, LUN: 1.021 }, 'a rival\'s lap changed');
  // dirty ones dive later, hot-headed ones attack more often, a grudge fights harder — none of it the pace
  const dirty = named.find((r) => !r.style.clean), clean = named.find((r) => r.style.clean && !r.style.hot);
  assert.ok(diveOf(dirty) > diveOf(clean), 'a dirty rival does not dive later');
  assert.ok(gustoOf(named.find((r) => r.style.hot)) > gustoOf(clean), 'a hot-headed rival does not attack more');
  assert.ok(gustoOf(clean, { [clean.name]: 2 }) > gustoOf(clean), 'a grudge does not fight harder');
  assert.equal(tagOf(clean), 'clean · calm', 'the tag is wrong');
  assert.match(tagOf(clean, { [clean.name]: 3 }), /grudge/, 'a grudge is not shown on the grid');
  assert.equal(tagOf(RIVALS[8]), '', 'an extra has a tag on the grid');
  assert.equal(styleOf(RIVALS[8]), null, 'an extra has a style');

  // contact between you and a rival is remembered through the race's grudges; a clean race fades them
  const line = racingLine(oval, { cls: 'gt' });
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grudges = { HAI: 1 };
  const player = createCar(oval, 0, 0, 'gt');
  const race = createRace(oval, line, { player, best: null, random, pacing: calibrate(oval, line), laps: 3, cars: 9, grid: 'quali', skill: 'pro', grudges });
  const hai = race.entries.find((e) => e.name === 'HAI');
  placeCar(player, oval, 400, 0);
  placeCar(hai.car, oval, 400, 0.9); // alongside you, overlapping the bump circles
  const [, rz] = rightOf(oval.frame(400).psi), [rx] = rightOf(oval.frame(400).psi);
  hai.car.vx = -rx * 12; hai.car.vz = -rz * 12; // closing hard into your side
  race.step(DT, 20);
  assert.ok((grudges.HAI ?? 0) >= 3, `a hard clash did not grow the grudge: ${JSON.stringify(grudges)}`);
  race.settle();
  assert.ok((grudges.HAI ?? 0) >= 3, 'a grudge faded in the race it came from');
  for (let i = 0; i < 3; i++) createRace(oval, line, { player: createCar(oval, 0, 0, 'gt'), random, pacing: calibrate(oval, line), laps: 3, cars: 9, grid: 'quali', skill: 'pro', grudges }).settle();
  assert.ok(!grudges.HAI, `a grudge did not fade away over clean races: ${JSON.stringify(grudges)}`);
  console.log('rivals', { tag: tagOf(hai, { HAI: 3 }), grudgeAfterClash: 3, fadedAfterCleanRaces: !grudges.HAI });
}

/* ---- review must-fix 1: qualifying leads to the race ---- */
// main.js needs a page, so these check its wiring as written
{
  const mainJs = readFileSync(new URL('./public/js/main.js', import.meta.url), 'utf8');
  assert.match(mainJs, /function dismissQuali\(\) \{[^}]*\n  quali = null;/, 'the timesheet leaves qualifying on, so the race never starts');
  assert.match(mainJs, /if \(quali\) return quali\.sheet \? undefined : qualiDrive\(dt\);/, 'the car drives on under the timesheet and re-grids the field');
}

/* ---- review must-fix 2: the career's Race button gets enabled ---- */
{
  const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
  const main = readFileSync(new URL('./public/js/main.js', import.meta.url), 'utf8');
  const waiting = [...html.matchAll(/<button[^>]*id="([\w-]+)"[^>]*data-go[^>]*\sdisabled>/g)].map((m) => m[1]);
  assert.ok(waiting.includes('career-go'), 'the check no longer finds the career button');
  for (const id of waiting) {
    assert.match(main, new RegExp(`\\$\\('${id}'\\)\\.disabled = (\\$\\('[\\w-]+'\\)\\.disabled = )*false`), `${id} starts disabled and nothing enables it`);
  }
}

/* ---- review must-fix 3: a result is scored once ---- */
{
  const career = createCareer(), race = {};
  const order = [{ name: 'YOU', time: 1 }, { name: 'FAB', time: 2 }];
  const first = scoreOnce(career, race, order);
  assert.equal(scoreOnce(career, race, order), first, 'the second look at a result gives another answer');
  assert.equal(career.results[0].length, 1, 'the result screen scored the round again');
  const line = racingLine(oval, { cls: 'gt' });
  const grudges = { HAI: 3 };
  const run1 = createRace(oval, line, { player: createCar(oval, 0, 0, 'gt'), pacing: calibrate(oval, line), grudges });
  run1.settle(); run1.settle(); run1.settle();
  assert.equal(grudges.HAI, 2, 'a grudge fades once a race, not once a second on the result screen');
}

/* ---- review must-fix 4: a rival makes its planned stop once ---- */
{
  const line = racingLine(oval, { cls: 'gt' });
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const player = createCar(oval, 0, 0, 'gt');
  const race = createRace(oval, line, { player, best: null, random, pacing: calibrate(oval, line), laps: 12, cars: 9, grid: 'quali', stops: true });
  const stops = new Map(), was = new Map();
  for (let time = 0; time < 1500 && race.entries.some((e) => e.finished === null); time += DT) {
    stepCar(player, race.auto(race.you, DT, time), oval, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      if (e.pitting && !was.get(e)) stops.set(e, (stops.get(e) ?? 0) + 1);
      was.set(e, Boolean(e.pitting));
    }
  }
  const counts = race.entries.filter((e) => e !== race.you).map((e) => stops.get(e) ?? 0);
  assert.ok(counts.every((n) => n === 1), `rivals should stop once each in 12 laps: ${counts}`);
}

/* ---- for now: no tyre wear or stops, and some cars parked ---- */
{
  assert.deepEqual(carMenu().map((cls) => CARS[cls].name), ['Formula Sr', 'Formula Jr', 'Prototype', 'GT', 'Stock', 'Kart']);
  const line = racingLine(oval, { cls: 'gt' }), pacing = calibrate(oval, line);
  for (const length of [{ laps: 20 }, { minutes: 60 }]) {
    const race = createRace(oval, line, { player: createCar(oval, 0, 0, 'gt'), pacing, ...length });
    assert.ok(!race.pits && race.entries.every((e) => !e.car.wearOn && e.stopLap === null), 'a long race still wears its tyres or stops');
    race.box(race.you);
    assert.equal(race.you.box, false, 'you can still ask for a stop');
  }
}

/* ---- every track's landmarks draw by their own names ---- */

// city.js spreads them all into one table, so two with the same name leave one track black
{
  const names = readFileSync(new URL('./public/js/city.js', import.meta.url), 'utf8').match(/const drawn = \{([^}]*)\}/)[1].match(/\w+_LANDMARKS/g);
  const seen = new Map();
  for (const table of names) {
    const file = table.replace('_LANDMARKS', '').toLowerCase();
    const src = readFileSync(new URL(`./public/js/${file}.js`, import.meta.url), 'utf8');
    const body = src.match(new RegExp(`export const ${table} = \\{([^\\n]*)\\};|export const ${table} = \\{\\n([\\s\\S]*?)\\n\\};`));
    const keys = (body[1] !== undefined ? body[1].split(',') : body[2].split('\n').filter((l) => /^  (async )?\w+\s*[(:,]/.test(l)))
      .map((k) => k.trim().replace(/^async /, '').match(/^\w+/)?.[0]).filter(Boolean);
    assert.ok(keys.length, `${table}: no names found`);
    for (const key of keys) {
      assert.ok(!seen.has(key), `${table} and ${seen.get(key)} both draw '${key}'`);
      seen.set(key, table);
    }
  }
}

/* ---- time trial: a flying start (queue box T) ---- */

// The car starts a few seconds back already at the speed the line carries over the line, so the
// first timed lap is a real one: driven by the pilot, the first lap is within a few tenths of the
// second on the oval, Paris and the kart track.
for (const [name, track] of [['oval', oval], ['paris', paris], ['sotteville', makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/sotteville.json', import.meta.url))))]]) {
  const line = racingLine(track, { cls: 'gt' });
  const car = createCar(track, 0, 0, 'gt');
  flyingStart(car, track, line);
  assert.ok(Math.hypot(car.vx, car.vz) > 10, `the car is not already rolling on ${name}`);
  const timer = createLapTimer(track.length, car.s);
  const laps = [];
  for (let t = 0; t < 600 && laps.length < 2; t += DT) {
    stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
    const lap = timer.update(car.s, t, DT);
    if (lap) laps.push(lap);
  }
  assert.equal(laps.length, 2, `only ${laps.length} laps were timed on ${name}`);
  assert.ok(Math.abs(laps[0] - laps[1]) < 0.5, `on ${name} the first lap ${laps[0].toFixed(2)} s is not within a few tenths of the second ${laps[1].toFixed(2)} s`);
  console.log('flying start', name, { first: +laps[0].toFixed(2), second: +laps[1].toFixed(2), atLine: +Math.hypot(car.vx, car.vz).toFixed(1) });
}

/* ---- the racing line is drawn (queue box R) ---- */

// The line's colours are repainted into the line mesh's colour attribute every frame. three's
// Float32BufferAttribute copies the array it is given (r188 does), so the painter must write into
// the attribute's own array — otherwise the line is built once with alpha 0 and never shows.
// Needs three (the game loads it from a CDN, so it is not a Node dependency): skipped where absent.
{
  let worldMod = null;
  try {
    await import('three');
    worldMod = await import('./public/js/world.js');
  } catch { /* three not installed here */ }
  if (worldMod) {
    // the little the DOM asks of world.js while it builds: canvases with a 2d context
    const ctx = () => new Proxy({}, {
      get(t, p) {
        if (p === 'createImageData' || p === 'getImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (typeof p === 'string') return t[p] ?? (() => {});
        return undefined;
      },
      set(t, p, v) { t[p] = v; return true; },
    });
    const canvas = () => { const c = { width: 0, height: 0, style: {} }; c.getContext = () => (c._c ??= ctx()); return c; };
    const was = { document: globalThis.document, window: globalThis.window, Path2D: globalThis.Path2D };
    globalThis.document = { createElement: (t) => (t === 'canvas' ? canvas() : { style: {}, setAttribute() {}, getContext: () => ctx() }), createElementNS: () => ({ style: {}, setAttribute() {} }), documentElement: { dataset: {}, style: {} }, querySelector: () => ({ content: '', dataset: {} }), querySelectorAll: () => [], addEventListener() {}, body: { classList: { toggle() {}, add() {}, remove() {} }, appendChild() {} } };
    globalThis.window = globalThis;
    globalThis.Path2D = class { addPath() {} };
    try {
      const THREE = await import('three');
      const scene = new THREE.Scene();
      const world = worldMod.buildWorld(scene, oval, { anisotropy: 1, data: null, cls: 'gt' });
      world.setLine('full');
      const car = createCar(oval, oval.length - 14, 0, 'gt');
      for (let i = 0; i < 240; i++) stepCar(car, { throttle: 1, brake: 0, steer: 0.02 }, oval, DT);
      world.paintLine(car);
      let verts = 0, maxAlpha = 0;
      scene.traverse((o) => {
        const c = o.geometry?.getAttribute?.('color');
        if (c && c.itemSize === 4 && o.material?.vertexColors && o.material?.transparent) {
          for (let i = 3; i < c.array.length; i += 4) { maxAlpha = Math.max(maxAlpha, c.array[i]); verts++; }
        }
      });
      assert.ok(verts > 0, 'no racing-line mesh was built');
      assert.ok(maxAlpha > 0.5, `the racing line is not painted: max alpha ${maxAlpha}`);
      console.log('racing line', { verts, maxAlpha: +maxAlpha.toFixed(2) });
    } finally {
      globalThis.document = was.document; globalThis.window = was.window; globalThis.Path2D = was.Path2D;
    }
  } else {
    console.log('racing line test skipped: three is not installed (the game loads it from a CDN)');
  }
}

/* ---- kart tracks look like kart tracks (queue box K1) ---- */

// A kart track (data.kart, set by trace() for drawn kart tracks and by build-sotteville.mjs) gets
// tyre walls with the sponsors on them and no catch fence; every other track keeps its fence and
// looks as before. Needs three (the game loads it from a CDN): skipped where it is not installed.
{
  let worldMod = null;
  try {
    await import('three');
    worldMod = await import('./public/js/world.js');
  } catch { /* three not installed here */ }
  if (worldMod) {
    const ctx = () => new Proxy({}, {
      get(t, p) {
        if (p === 'createImageData' || p === 'getImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (typeof p === 'string') return t[p] ?? (() => {});
        return undefined;
      },
      set(t, p, v) { t[p] = v; return true; },
    });
    const canvas = () => { const c = { width: 0, height: 0, style: {} }; c.getContext = () => (c._c ??= ctx()); return c; };
    const was = { document: globalThis.document, window: globalThis.window, Path2D: globalThis.Path2D };
    globalThis.document = { createElement: (t) => (t === 'canvas' ? canvas() : { style: {}, setAttribute() {}, getContext: () => ctx() }), createElementNS: () => ({ style: {}, setAttribute() {} }), documentElement: { dataset: {}, style: {} }, querySelector: () => ({ content: '', dataset: {} }), querySelectorAll: () => [], addEventListener() {}, body: { classList: { toggle() {}, add() {}, remove() {} }, appendChild() {} } };
    globalThis.window = globalThis;
    globalThis.Path2D = class { addPath() {} };
    try {
      const THREE = await import('three');
      const wallNames = (id) => {
        const data = JSON.parse(readFileSync(new URL(`./public/data/${id}.json`, import.meta.url)));
        const scene = new THREE.Scene();
        const world = worldMod.buildWorld(scene, makeStreetTrack(data), { anisotropy: 1, data, cls: 'rental' });
        world.setPalette(PALETTES[Object.keys(PALETTES)[0]]);
        const names = new Set();
        scene.traverse((o) => { if (o.isMesh && o.material?.name) names.add(o.material.name); });
        return names;
      };
      const kart = wallNames('sotteville');
      assert.ok(kart.has('tyreWall'), 'a kart track has no tyre walls');
      assert.ok(!kart.has('fence'), 'a kart track still has a catch fence');
      for (const { id } of KARTS) {
        const walls = wallNames(id);
        assert.ok(walls.has('tyreWall') && !walls.has('fence'), `${id} does not look like a kart track`);
      }
      for (const id of ['london', 'ring']) {
        const other = wallNames(id);
        assert.ok(other.has('fence'), `${id} lost its catch fence`);
        assert.ok(!other.has('tyreWall'), `${id} grew tyre walls`);
      }
      console.log('kart walls', { kart: KARTS.map((k) => k.id), sotteville: [...kart].filter((n) => ['tyreWall', 'fence'].includes(n)), london: 'fence kept, no tyres' });
    } finally {
      globalThis.document = was.document; globalThis.window = was.window; globalThis.Path2D = was.Path2D;
    }
  } else {
    console.log('kart walls test skipped: three is not installed (the game loads it from a CDN)');
  }
}

/* ---- nothing beside the road folds over itself in a tight bend ---- */

{
  const spiky = [[0, 0], [300, -20], [600, 0], [350, 60], [620, 300], [320, 130], [300, 420], [240, 130], [-60, 300], [200, 60]];
  const drawn = (options) => makeStreetTrack(trace(spiky, { fine: true, scenery: false, ...options }).data);
  const tracks = Object.entries(TRACKS).map(([id, { data }]) => [id, buildTrack(id, data && JSON.parse(readFileSync(new URL(`./public/${data}`, import.meta.url))))]);
  tracks.push(['spiky', drawn()], ['spiky city', drawn({ city: true })]);
  const folded = {};
  for (const [id, track] of tracks) {
    const edges = edgesOf(track);
    for (const side of [-1, 1]) {
      // the white line, the kerb, and the barrier from front to back
      const lines = [-track.margin, 1.15 - track.margin].map((by) => (s) => side * (track.frame(s).w + by));
      lines.push(...[-0.35, 0, 0.45].map((by) => (s) => side * (track.frame(s).w + track.run(s, side) + by)));
      for (const off of lines) {
        const raw = (s) => { const p = track.point(s, off(s)); return [p.x, p.y, p.z]; };
        const backwards = (at) => {
          let metres = 0;
          for (let s = 1, a = at(0); s < track.length; s++) {
            const b = at(s), psi = track.frame(s - 0.5).psi;
            if ((b[0] - a[0]) * Math.sin(psi) + (b[2] - a[2]) * Math.cos(psi) < -0.15) metres++; // less is the map's own jitter
            a = b;
          }
          return metres;
        };
        folded[id] = (folded[id] ?? 0) + backwards(raw);
        const left = backwards((s) => edges.at(s, off));
        assert.equal(left, 0, `${id}: ${left} m beside the road still runs backwards`);
      }
      // things spaced along the barrier really are that far apart, but for the corner they turn
      const metres = edges.ruler(lines[3]), places = edges.spaced(metres, 0, track.length, 4);
      places.forEach((s, i) => { if (i) assert.ok(Math.abs(metres(s) - metres(places[i - 1]) - 4) < 0.01, `${id}: uneven spacing at ${s}`); });
    }
  }
  for (const id of ['spiky', 'tokyo', 'orlando']) assert.ok(folded[id] > 0, `${id} no longer tests anything here`);
  console.log('folds taken out', Object.fromEntries(Object.entries(folded).filter(([, m]) => m)));
}

/* ---- sectors and the gap to the ghost ---- */

{
  // a lap of the oval, recorded
  const recorder = createRecorder();
  const car = createCar(oval, oval.length - 14);
  const timer = createLapTimer(oval.length, car.s);
  const clock = createSplitClock(oval.length);
  const parts = [];
  let done = null;
  for (let t = 0; !done && t < 120; t += DT) {
    stepCar(car, flatOut(car, oval), oval, DT);
    const lap = timer.update(car.s, t, DT);
    if (lap) {
      done = recorder.finish(lap, t - timer.start, car.x, car.z, car.psi);
      parts.push(...clock.finish(lap));
    } else if (timer.start !== null) {
      recorder.step(t - timer.start, car.x, car.z, car.psi);
      parts.push(...clock.step(clamp(timer.progress - (timer.line - oval.length), 0, oval.length), t - timer.start));
    }
  }
  assert.equal(parts.length, SPLITS, `${parts.length} parts timed`);
  assert.deepEqual(parts.map(([i]) => i), [...Array(SPLITS).keys()]);
  const total = parts.reduce((sum, [, seconds]) => sum + seconds, 0);
  assert.ok(Math.abs(total - done.time) < 1e-6, `the parts add up to ${total}, the lap took ${done.time}`);
  // the recorded lap, asked when it was anywhere, says what the clock saw
  const profile = profileOf(done, oval);
  const again = partsOf(profile, oval.length);
  parts.forEach(([i, seconds]) => assert.ok(Math.abs(again[i] - seconds) < 0.05, `part ${i}: ${again[i]} against ${seconds}`));
  assert.equal(timeAt(profile, 0), 0);
  assert.equal(timeAt(profile, oval.length), done.time);
  for (let d = 10; d < oval.length; d += 10) assert.ok(timeAt(profile, d) > timeAt(profile, d - 10), `time goes backwards at ${d} m`);
  assert.ok(Math.abs(sectorOf(again, 0) + sectorOf(again, 1) + sectorOf(again, 2) - done.time) < 1e-6);
  assert.equal(sectorOf([1, 2, 3], 0), null);
}
assert.equal(colourOf(10, null, null), 'done');
assert.equal(colourOf(9.9, 10, 10.2), 'purple');
assert.equal(colourOf(10.1, 10, 10.2), 'green');
assert.equal(colourOf(10.3, 10, 10.2), 'yellow');

/* ---- racing ---- */

// A whole race with your car driven by the rivals' rules: everyone finishes, close together,
// and nobody has to be put back on the road.
function raceOn(track, best, laps = LAPS) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = racingLine(track);
  const pacing = calibrate(track, line);
  assert.ok(pacing.b > 0 && Number.isFinite(pacing.a), 'the pace could not be worked out');
  const player = createCar(track, 0);
  const race = createRace(track, line, { player, best, random, pacing, laps });
  const cap = Math.max(900, 2.2 * laps * lineTime(track, line)); // a long track gets a longer race
  // The scripted player contests the same reference lap as the field, not a fixed slower pace.
  const reference = best ?? lineTime(track, line);
  race.you.pace = clamp(pacing.b / Math.max(1, reference - pacing.a), 0.6, 1.04);
  player.boost = BOOST.pro; // and drives the same car the rivals do: a fair match, not a slower one
  assert.equal(race.entries.length, 9);
  assert.equal(race.entries.map((e) => e.slot).join(), '1,2,3,4,5,6,7,8,9');
  assert.deepEqual(race.entries.filter((e) => !e.you).map((e) => e.name).sort(), ['AST', 'FAB', 'HAI', 'LUN', 'OPU', 'SOL', 'SON', 'TER']);
  if (best === null) assert.equal(race.you.slot, 9, 'with no lap of your own you start at the back');
  let time = 0, hits = 0, spins = 0;
  const lastHit = {}, spinning = new Set();
  while (time < cap && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      assert.ok([e.car.x, e.car.z, e.car.vx, e.car.vz].every(Number.isFinite), `bad number in the race at ${time.toFixed(1)} s`);
      if (e.car.hit > 2) {
        if (!(time - lastHit[e.name] < 0.5)) hits++;
        lastHit[e.name] = time;
      }
      if (e.car.spin > 0 && !spinning.has(e)) spins++;
      if (e.car.spin > 0) spinning.add(e);
      else spinning.delete(e);
    }
    time += DT;
  }
  assert.ok(race.entries.every((e) => e.finished !== null), 'someone never finished');
  assert.ok(race.entries.every((e) => e.timer.laps === laps || e.finished !== null));
  const order = race.standings();
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i].finished >= order[i - 1].finished, 'the order is not the order they finished in');
    assert.ok(race.gap(order[0], order[i]) >= 0);
  }
  for (const e of race.entries) {
    assert.equal(e.splits.count, 3 * laps, `${e.name} timed ${e.splits.count} sectors`);
    const sum = e.splits.last.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - e.timer.last) < 1e-6, `${e.name}: sectors make ${sum}, the lap was ${e.timer.last}`);
  }
  const spread = order.at(-1).finished - order[0].finished;
  console.log('race', { line: +lineTime(track, line).toFixed(1), order: order.map((e) => e.name).join(' '), wallHits: hits, spins, spread: +spread.toFixed(1) });
  // a rival on a bad day drops back a little more, and a wet lap is longer: 26 to 30 s over six wet races at Tokyo
  assert.ok(spread < (track.wet ? 33 : 30), `the field is ${spread.toFixed(1)} s apart at the flag`);
  // rivals that run wide lift (race.js): without that these were three to ten times higher
  assert.ok(hits < 20, `${hits} times into the walls`);
  assert.ok(spins < 6, `${spins} spins`);
}

// A full-throttle player from the back must earn the lead, not inherit it from a slow first field.
// Five starts, as one can go wrong by itself: about 1 in 30 has a rival lean on it on the first banking.
function quickOvalStart() {
  const line = racingLine(oval), pacing = calibrate(oval, line), starts = [];
  for (const first of [7, 8, 9, 10, 11]) {
    let seed = first;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const player = createCar(oval, 0);
    const race = createRace(oval, line, { player, best: null, random, pacing });
    assert.equal(race.you.slot, 9, 'the quick driver starts at the back');
    let time = 0, place = race.you.slot;
    while (time < 40 && race.you.timer.progress < oval.length / 4) {
      stepCar(player, flatOut(player, oval), oval, DT);
      race.you.timer.update(player.s, time, DT);
      race.step(DT, time);
      time += DT;
      place = race.standings().findIndex((e) => e.you) + 1;
    }
    assert.ok(race.you.timer.progress >= oval.length / 4, 'the quick driver reached a quarter lap');
    assert.ok(place >= 3, `a quarter lap from P9 should not already be the front row: P${place}`);
    starts.push({ quarterPlace: place, seconds: +time.toFixed(1), kmh: Math.round(Math.hypot(player.vx, player.vz) * 3.6) });
  }
  const quick = starts.filter((s) => s.kmh > 250).length;
  assert.ok(quick >= 4, `the quick driver is really quick in ${quick} starts of 5: ${starts.map((s) => s.kmh).join(', ')} km/h`);
  console.log('oval start', starts);
}

// The rivals attack from behind: start on pole, a shade slower than they are, never move for
// anyone, and they come alongside and get by, without knocking you off each time they try.
function attacked(track) {
  const line = racingLine(track), pacing = calibrate(track, line);
  const pace = clamp(pacing.b / Math.max(1, lineTime(track, line) * 1.025 - pacing.a), 0.6, 1.04);
  let passed = 0, alongside = 0, knocks = 0;
  for (const first of [7, 23]) {
    let seed = first;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const player = createCar(track, 0);
    const race = createRace(track, line, { player, best: null, random, pacing, grid: 1 });
    const you = race.you, gaps = new Map(), level = new Set();
    let time = 0, touched = -9;
    while (time < 600 && you.finished === null) {
      let limit = Infinity; // it does not run into the back of anyone, as you would not
      for (const e of race.entries) {
        const d = e.timer.progress - you.timer.progress;
        if (!e.you && d > 0 && d < 12 && Math.abs(e.car.off - player.off) < 2.2) limit = Math.min(limit, Math.hypot(e.car.vx, e.car.vz) + d * 0.5);
      }
      stepCar(player, pilot(player, track, line, { pace, limit }), track, DT);
      you.timer.update(player.s, time, DT);
      if (race.step(DT, time) > 1.5) {
        if (time - touched > 1.5) knocks++;
        touched = time;
      }
      for (const e of race.entries) {
        if (e.you || time < 8) continue;
        const d = e.timer.progress - you.timer.progress;
        if (Math.abs(d) < 5 && Math.abs(e.car.off - player.off) > 1.5 && !level.has(e)) {
          level.add(e);
          alongside++;
        }
        if (Math.abs(d) > 9) level.delete(e);
        if (d > 3 && gaps.get(e) === -1) passed++;
        if (Math.abs(d) > 3) gaps.set(e, Math.sign(d));
      }
      time += DT;
    }
  }
  console.log('attacked', { passed, alongside, knocks });
  assert.ok(passed >= 6 && alongside >= 8, `only ${passed} passes and ${alongside} alongside in two races`);
  assert.ok(knocks < 30, `${knocks} knocks`);
}

// Stop dead, off to one side of the road, and the whole field still finds its way round: nobody
// sits nose to tail behind you for good.
function parked(track) {
  const line = racingLine(track), pacing = calibrate(track, line);
  let seed = 91;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const player = createCar(track, 0);
  const race = createRace(track, line, { player, best: null, random, pacing, grid: 1 });
  // quick enough that a rival on a good day is not past already, before you stop
  for (let time = 0; time < 20; time += DT) {
    stepCar(player, pilot(player, track, line, { pace: 0.95 }), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
  }
  placeCar(player, track, player.s, -0.7 * (track.frame(player.s).w - 1.2));
  const past = (e) => ((e.car.s - player.s + 1.5 * track.length) % track.length) - track.length / 2;
  const waiting = new Set(race.entries.filter((e) => !e.you && past(e) < 0));
  assert.equal(waiting.size, 8);
  let time = 20;
  for (; time < 60 && waiting.size; time += DT) {
    player.vx = player.vz = 0;
    race.step(DT, time);
    for (const e of waiting) if (past(e) > 15) waiting.delete(e);
  }
  console.log('parked', { stuck: waiting.size, seconds: +(time - 20).toFixed(1) });
  assert.equal(waiting.size, 0, `${waiting.size} cars never got round a parked one`);
}

quickOvalStart();
parked(makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/lisbon.json', import.meta.url)))));
attacked(makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/lisbon.json', import.meta.url)))));
raceOn(domain, null);
raceOn(makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/rouen2.json', import.meta.url)))), null);
raceOn(oval, 48.5);
raceOn(paris, null);
raceOn(sanfrancisco, null);
raceOn(makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/lisbon.json', import.meta.url)))), null);
raceOn(tokyo, null);
raceOn(dordRing, null);
raceOn(wellington, null);
raceOn(london, null);
raceOn(nice, null);
// queue box 5a: rivals in a formula car and in a truck finish Nice too
for (const cls of ['formula', 'truck']) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = racingLine(nice, { cls }), pacing = calibrate(nice, line);
  const player = createCar(nice, 0, 0, cls);
  const race = createRace(nice, line, { player, best: null, random, pacing });
  let time = 0;
  while (time < 900 && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), nice, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    time += DT;
  }
  assert.ok(race.entries.every((e) => e.finished !== null), `someone never finished a ${cls} race at Nice`);
  console.log('nice rivals', cls, 'all', race.entries.length, 'finished in', Math.round(time), 's');
}
raceOn(newyork, null);
raceOn(rio, null);
raceOn(eifel, null, 1); // one lap of the Nordschleife: three would not fit in the race's time
// A grid of forty: everyone has a name of their own, gets round, and nobody is put back on the road.
function fullGrid(track) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = racingLine(track), player = createCar(track, 0);
  const race = createRace(track, line, { player, best: null, random, pacing: calibrate(track, line), cars: 40, laps: 1 });
  assert.equal(race.entries.length, 40);
  assert.equal(new Set(race.entries.map((e) => e.name)).size, 40, 'two cars share a name');
  race.you.pace = 0.95;
  const was = new Map();
  let time = 0, back = 0;
  while (time < 300 && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), track, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    for (const e of race.entries) {
      const at = was.get(e);
      if (at && Math.hypot(e.car.x - at[0], e.car.z - at[1]) > 3) back++; // further than a step goes
      was.set(e, [e.car.x, e.car.z]);
    }
    time += DT;
  }
  assert.ok(race.entries.every((e) => e.finished !== null), 'someone in a full grid never finished');
  assert.equal(back, 0, 'a car of a full grid was put back on the road');
  const order = race.standings();
  console.log('full grid', { spread: +(order.at(-1).finished - order[0].finished).toFixed(1), seconds: Math.round(time) });
}
fullGrid(oval);
fullGrid(domain);
fullGrid(newyork);

// qualifying (queue box 4): a quick lap puts you on pole and a slow one last, at 9 and 40 cars
{
  for (const cars of [9, 40]) {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const line = racingLine(oval), pacing = calibrate(oval, line);
    const race = createRace(oval, line, { player: createCar(oval, 0), best: null, random, pacing, cars, grid: 'quali', laps: 1 });
    const ref = lineTime(oval, line);
    assert.equal(race.entries.length, cars);
    race.grid(qualifyingTimes(race.entries, ref * 0.92, random)); // a quick lap: Pro rivals lap about 3% under you
    assert.equal(race.entries.find((e) => e.you).slot, 1, `a quick lap is pole at ${cars} cars`);
    assert.equal(new Set(race.entries.map((e) => e.slot)).size, cars, 'the slots are all different');
    assert.ok(race.entries.every((e) => Math.abs(e.car.s - (oval.length - 10 - (e.slot - 1) * 7 - ((e.slot - 1) % 2) * 2)) < 2), 'everyone stands on its slot');
    race.grid(qualifyingTimes(race.entries, ref * 1.2, random)); // a slow lap
    assert.equal(race.entries.find((e) => e.you).slot, cars, `a slow lap starts last at ${cars} cars`);
    race.grid(qualifyingTimes(race.entries, null, random)); // skipped from the pause menu
    assert.equal(race.entries.find((e) => e.you).slot, cars, 'skipping starts you last');
    // the race runs from the grid it was given
    race.you.pace = 0.95;
    let time = 0;
    while (time < 300 && race.entries.some((e) => e.finished === null)) {
      stepCar(race.you.car, race.auto(race.you, DT, time), oval, DT);
      race.you.timer.update(race.you.car.s, time, DT);
      race.step(DT, time);
      time += DT;
    }
    assert.ok(race.entries.every((e) => e.finished !== null), 'the race runs from the qualifying grid');
  }
}

// two on one keyboard: the second takes a rival's place beside you, neither is steered by the race,
// and the rivals' rubber band follows whichever of you is ahead
{
  const line = racingLine(oval), pacing = calibrate(oval, line), player = createCar(oval, 0);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const race = createRace(oval, line, { player, best: 48.5, random, pacing, two: true });
  assert.equal(race.entries.length, 9);
  const mate = race.entries.find((e) => e.human);
  assert.ok(mate && mate.name === 'P2' && race.you.name === 'P1' && !mate.you);
  assert.equal(mate.slot, race.you.slot + 1, 'you start side by side');
  assert.equal(mate.car.air, 1, 'their car is as quick as yours');
  let time = 0;
  while (time < 30) {
    const before = [mate.car.x, mate.car.z];
    race.step(DT, time);
    if (time > 1 && time < 1.01) assert.deepEqual([mate.car.x, mate.car.z], before, 'nobody drives a player who is not driving');
    if (time > 5) {
      stepCar(mate.car, race.auto(mate, DT, time), oval, DT);
      stepCar(player, race.auto(race.you, DT, time), oval, DT);
    }
    race.you.timer.update(player.s, time, DT);
    time += DT;
  }
  assert.ok(mate.timer.progress > 500, 'their laps are timed');
}

// the same field gets round in the rain
tokyo.wet = true;
raceOn(tokyo, null);
tokyo.wet = false;

/* ---- the other cars ---- */

{
  const flying = (track, cls) => {
    const line = racingLine(track, { cls }), car = createCar(track, track.length - 14, 0, cls), timer = createLapTimer(track.length, car.s);
    let laps = 0, hits = 0, spins = 0, top = 0, hit = false, spun = false;
    // 900 s, not 600: two laps of Auckland take the rental kart (70 km/h) longer than that
    for (let t = 0; t < 900; t += DT) {
      stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
      top = Math.max(top, Math.hypot(car.vx, car.vz));
      if (car.hit > 1 && !hit) hits++;
      if (car.spin > 0 && !spun) spins++;
      [hit, spun] = [car.hit > 1, car.spin > 0];
      const lap = timer.update(car.s, t, DT);
      if (lap && ++laps === 2) return { lap: +lap.toFixed(1), hits, spins, kmh: Math.round(top * 3.6), line };
    }
    throw new Error(`${cls} could not get round`);
  };
  for (const track of [domain, oval]) {
    const out = Object.fromEntries(Object.keys(CARS).map((cls) => [cls, flying(track, cls)]));
    for (const [cls, r] of Object.entries(out)) {
      assert.ok(r.hits <= 3 && r.spins === 0, `${cls} keeps out of the walls: ${r.hits} hits, ${r.spins} spins`);
      assert.ok(Math.abs(r.kmh / 3.6 - CARS[cls].top) < 4, `${cls} reaches about its top speed: ${r.kmh} km/h`);
    }
    assert.ok(out.gt.lap > out.formula.lap * 1.05 && out.stock.lap > out.formula.lap * 0.99, 'the closed cars are not quicker than the formula');
    console.log('cars', Object.fromEntries(Object.entries(out).map(([cls, r]) => [cls, r.lap])));
  }
  // a race is run in your own car, and its laps replay
  const line = racingLine(oval, { cls: 'stock' }), player = createCar(oval, 0, 0, 'stock');
  const race = createRace(oval, line, { player, best: null, random: () => 0.5, pacing: calibrate(oval, line) });
  assert.ok(race.entries.every((e) => e.car.cls === 'stock'), 'the rivals drive what you drive');
  const laps = new Map(), recorder = createTelemetry((name, lap) => laps.set(name, JSON.stringify(lap)), 'gt');
  const gt = createCar(domain, domain.length - 14, 0, 'gt'), gtLine = racingLine(domain, { cls: 'gt' }), path = [];
  recorder.begin(gt, { track: 'auckland' });
  for (let i = 0; i < 120 * 30; i++) {
    const keys = pilot(gt, domain, gtLine);
    stepCar(gt, keys, domain, DT);
    recorder.step(gt, keys);
    path.push([gt.x, gt.z]);
  }
  recorder.stop();
  const again = JSON.parse(laps.get('gt-001'));
  let drift = 0;
  driveAgain(again, domain, (car, at) => { drift = Math.max(drift, Math.hypot(car.x - path[at - 1][0], car.z - path[at - 1][1])); });
  assert.equal(drift, 0, `a GT lap replays ${drift} m astray`);
  assert.equal(again.hand, undefined, 'a lap with no handbrake is kept as before');
}

// the handbrake: a car that has one swings round a hairpin and drives on, others take no notice,
// and a lap with it in replays
{
  const flat = makeOval();
  Object.assign(flat, { lock: 1, run: () => 500, bankAt: () => 0 });
  const turn = (cls, handbrake) => {
    const car = createCar(flat, 100, 0, cls);
    [car.vx, car.vz] = [Math.sin(car.psi) * 16, Math.cos(car.psi) * 16];
    const from = car.psi;
    let slip = 0;
    for (let i = 0; i < 120 * 2.5; i++) {
      stepCar(car, { steer: i < 130 ? 1 : 0, throttle: i < 80 ? 0 : 1, brake: 0, handbrake: handbrake && i < 80 ? 1 : 0 }, flat, DT);
      slip = Math.max(slip, car.slide / Math.max(1, Math.hypot(car.vx, car.vz)));
    }
    return { round: (wrapAngle(car.psi - from) * 180) / Math.PI, slip, spun: car.spin > 0, speed: Math.hypot(car.vx, car.vz) };
  };
  const plain = turn('rally', false), pulled = turn('rally', true);
  assert.ok(pulled.round > plain.round + 20 && pulled.slip > 0.4, `the handbrake swings it round: ${pulled.round.toFixed(0)}° against ${plain.round.toFixed(0)}°`);
  assert.ok(!pulled.spun && pulled.speed > 15, 'and it drives out of it');
  assert.deepEqual(turn('gt', true), turn('gt', false), 'a car without one takes no notice');

  const laps = new Map(), recorder = createTelemetry((name, lap) => laps.set(name, JSON.stringify(lap)), 'rally');
  const rally = createCar(domain, domain.length - 14, 0, 'rally'), line = racingLine(domain, { cls: 'rally' }), path = [];
  recorder.begin(rally, { track: 'auckland' });
  for (let i = 0; i < 120 * 30; i++) {
    const keys = { ...pilot(rally, domain, line), handbrake: i % 900 > 840 ? 1 : 0 };
    stepCar(rally, keys, domain, DT);
    recorder.step(rally, keys);
    path.push([rally.x, rally.z]);
  }
  recorder.stop();
  let drift = 0;
  driveAgain(JSON.parse(laps.get('rally-001')), domain, (car, at) => { drift = Math.max(drift, Math.hypot(car.x - path[at - 1][0], car.z - path[at - 1][1])); });
  assert.equal(drift, 0, `a lap with the handbrake replays ${drift} m astray`);
}

// the drift car: full lock with the handbrake holds a big slide and drives out of it, without
// spinning; a car with no knack for it does not slide at all
{
  const flat = makeOval();
  Object.assign(flat, { lock: 1, run: () => 500, bankAt: () => 0 });
  const slide = (cls, hand) => {
    const car = createCar(flat, 100, 0, cls);
    [car.vx, car.vz] = [Math.sin(car.psi) * 30, Math.cos(car.psi) * 30];
    let angle = 0, spun = false;
    for (let i = 0; i < 120 * 2.5; i++) {
      stepCar(car, { steer: 1, throttle: i < 80 ? 1 : 0, brake: 0, handbrake: hand && i < 80 ? 1 : 0 }, flat, DT);
      angle = Math.max(angle, Math.atan2(car.slide, Math.max(1, Math.hypot(car.vx, car.vz))));
      if (car.spin > 0) spun = true;
    }
    return { angle: (angle * 180) / Math.PI, spun, speed: Math.hypot(car.vx, car.vz) };
  };
  const held = slide('drift', true), plain = slide('formula', true);
  assert.ok(held.angle > 15 && !held.spun && held.speed > 15, `the drift car holds ${held.angle.toFixed(1)}° of slide, spun ${held.spun}, still doing ${held.speed.toFixed(0)} m/s`);
  assert.ok(plain.angle < 6, `the formula car does not slide: ${plain.angle.toFixed(1)}°`);
}

// the thirties car: skinny tyres and drum brakes — it turns wider and needs far more road to stop
{
  const flat = makeOval();
  Object.assign(flat, { lock: 1, run: () => 500, bankAt: () => 0 });
  const stop = (cls) => {
    const car = createCar(flat, 100, 0, cls);
    [car.vx, car.vz] = [Math.sin(car.psi) * 50, Math.cos(car.psi) * 50];
    const from = car.s;
    let steps = 0;
    while (Math.hypot(car.vx, car.vz) > 20 && steps < 120 * 30) { stepCar(car, { throttle: 0, brake: 1, steer: 0 }, flat, DT); steps++; }
    return car.s - from;
  };
  const wide = (cls) => {
    const car = createCar(flat, 100, 0, cls);
    [car.vx, car.vz] = [Math.sin(car.psi) * 25, Math.cos(car.psi) * 25];
    let yaw = 0;
    for (let i = 0; i < 120 * 2; i++) { stepCar(car, { steer: 1, throttle: 0, brake: 0 }, flat, DT); yaw += car.yawRate * DT; }
    return (Math.hypot(car.vx, car.vz) * 2) / Math.abs(yaw);
  };
  const drums = stop('prewar'), modern = stop('formula');
  assert.ok(drums > modern * 1.8, `drum brakes: ${drums.toFixed(0)} m from 50 to 20 m/s against the formula's ${modern.toFixed(0)} m`);
  const skinny = wide('prewar'), slick = wide('formula');
  assert.ok(skinny > slick * 1.15, `skinny tyres turn wider: ${skinny.toFixed(1)} m against the formula's ${slick.toFixed(1)} m`);
}

// the buggy barely minds grass and gravel: in a trap it loses much less speed than a circuit car
{
  const trap = dordRing.runoffs.find((r) => r.kind === 'gravel'), inTrap = (trap.from + trap.to) / 2;
  const half = (s) => dordRing.frame(s).w - dordRing.margin;
  const lost = (cls) => {
    const car = createCar(dordRing, inTrap, trap.side * (half(inTrap) + 6), cls);
    [car.vx, car.vz] = [Math.sin(car.psi) * 40, Math.cos(car.psi) * 40];
    for (let i = 0; i < 60; i++) stepCar(car, { throttle: 0, brake: 0, steer: 0 }, dordRing, DT);
    assert.equal(dordRing.surface(car.s, car.off), 'gravel', `${cls} is not on the gravel`);
    return 40 - Math.hypot(car.vx, car.vz);
  };
  const buggy = lost('buggy'), circuit = lost('formula');
  assert.ok(buggy < circuit * 0.65, `the buggy loses ${buggy.toFixed(1)} m/s on gravel in half a second against the formula's ${circuit.toFixed(1)}`);
}

// the junior formula car: it turns tighter than the GT (quicker through the bends), but is slower
// than the formula car down the straight and round a lap
{
  const flat = makeOval();
  Object.assign(flat, { lock: 1, run: () => 500, bankAt: () => 0 });
  const corner = (cls) => {
    const car = createCar(flat, 100, 0, cls);
    [car.vx, car.vz] = [Math.sin(car.psi) * 30, Math.cos(car.psi) * 30];
    for (let i = 0; i < 60; i++) stepCar(car, { steer: 1, throttle: 0, brake: 0 }, flat, DT);
    return Math.hypot(car.vx, car.vz) / Math.abs(car.yawRate);
  };
  const junior = corner('junior'), gt = corner('gt'), formula = corner('formula');
  assert.ok(junior < gt * 0.97, `the junior turns tighter than the GT: ${junior.toFixed(1)} m against ${gt.toFixed(1)} m`);
  assert.ok(junior > formula, `but not tighter than the formula: ${junior.toFixed(1)} m against ${formula.toFixed(1)} m`);
  assert.ok(CARS.junior.top < CARS.formula.top, `slower down the straight: ${Math.round(CARS.junior.top * 3.6)} against ${Math.round(CARS.formula.top * 3.6)} km/h`);
  const lap = (cls) => {
    const line = racingLine(domain, { cls }), car = createCar(domain, domain.length - 14, 0, cls), timer = createLapTimer(domain.length, car.s);
    for (let t = 0; t < 400; t += DT) {
      stepCar(car, pilot(car, domain, line, { pace: 1 }), domain, DT);
      const done = timer.update(car.s, t, DT);
      if (done) return done;
    }
    throw new Error(`${cls} did not lap the domain`);
  };
  const jLap = lap('junior'), fLap = lap('formula');
  assert.ok(jLap > fLap * 1.05, `slower round a lap too: ${jLap.toFixed(1)} s against the formula's ${fLap.toFixed(1)} s`);
}

/* ---- the cars' voices ---- */

// every car's engine loop builds in code, is normalised, and fires at its own rate; the rev
// limiter only cuts at the top of the revs, and two-strokes fire twice as often
{
  for (const [cls, car] of Object.entries(CARS)) {
    const e = car.engine;
    const loop = engineLoop(48000, e);
    assert.ok(loop.length > 1000 && loop.every(Number.isFinite), `${cls}: the engine loop builds`);
    assert.ok(Math.abs(Math.max(...loop.map((v) => Math.abs(v))) - 0.9) < 0.01, `${cls}: the loop is normalised, never clipping`);
    assert.equal(revs(1, 0, e), e.idle, `${cls}: idles at its idle`);
    assert.equal(revs(9, 1, e), e.max, `${cls}: reaches its max`);
    assert.equal(limiter(e, e.max * 0.9, 0.03), 1, `${cls}: no limiter below the top`);
    assert.notEqual(limiter(e, e.max, 0.03), 1, `${cls}: the limiter cuts at the top`);
    const four = engineLoop(48000, { ...e, twoStroke: false }).pulses;
    const two = engineLoop(48000, { ...e, twoStroke: true }).pulses;
    assert.equal(two, four * 2, `${cls}: a two-stroke fires every revolution (${two} pulses against ${four})`);
  }
  assert.equal(firingRate({ cylinders: 2, twoStroke: true }, 6000), 200, 'a two-stroke fires every revolution');
  assert.equal(firingRate({ cylinders: 6 }, 6000), 300, 'a four-stroke fires every other revolution');
  assert.ok(Object.values(CARS).some((c) => c.engine.bright), 'the screamers have their sheen');
  assert.ok(Object.values(CARS).some((c) => c.engine.metal), 'the old engines have their clatter');
}



/* ---- rain ---- */

// In the rain the car stops later, corners slower, and a lap driven in it replays in it.
{
  const stopping = (wet) => {
    domain.wet = wet;
    const car = createCar(domain, 0);
    car.vx = Math.sin(car.psi) * 60;
    car.vz = Math.cos(car.psi) * 60;
    const from = car.s;
    while (Math.hypot(car.vx, car.vz) > 20) stepCar(car, { throttle: 0, brake: 1, steer: 0 }, domain, DT);
    domain.wet = false;
    return car.s - from;
  };
  const dry = stopping(false), soaked = stopping(true);
  assert.ok(soaked > dry * 1.12, `braking from 216 to 72 km/h takes ${soaked.toFixed(0)} m wet against ${dry.toFixed(0)} m dry`);
  const wetLine = (() => { domain.wet = true; const made = racingLine(domain); domain.wet = false; return made; })();
  const dryLine = racingLine(domain);
  assert.ok(wetLine.wet && !dryLine.wet && wetLine.speed.every((v, i) => v <= dryLine.speed[i] + 1e-9), 'the line to drive is slower everywhere in the rain');

  const laps = new Map(), recorder = createTelemetry((name, lap) => laps.set(name, JSON.stringify(lap)), 'wet');
  domain.wet = true;
  const car = createCar(domain, domain.length - 14), path = [];
  recorder.begin(car, { track: 'domain', wet: true });
  for (let i = 0; i < 120 * 30; i++) {
    const keys = pilot(car, domain, wetLine);
    stepCar(car, keys, domain, DT);
    recorder.step(car, keys);
    path.push([car.x, car.z]);
  }
  recorder.stop();
  domain.wet = false;
  let drift = 0;
  driveAgain(JSON.parse(laps.get('wet-001')), domain, (car, at) => { drift = Math.max(drift, Math.hypot(car.x - path[at - 1][0], car.z - path[at - 1][1])); });
  assert.equal(drift, 0, `a wet lap replays ${drift} m astray`);
  assert.equal(domain.wet, false, 'and leaves the track as dry as it was');
}

/* ---- medals and the season ---- */

{
  const pars = JSON.parse(readFileSync(new URL('./public/data/medals.json', import.meta.url)));
  assert.deepEqual(pars, medals(), 'medals.json is out of date: run node drive/tools/medals.mjs');
  const [gold, silver, bronze] = targets(100).map((t) => t.time);
  assert.ok(gold < silver && silver < bronze, 'gold is the quickest');
  assert.equal(medalFor(gold, 100), 'gold');
  assert.equal(medalFor(silver - 0.05, 100), 'silver');
  assert.equal(medalFor(bronze + 0.05, 100), null);
  assert.equal(nextTarget(null, 100).name, 'bronze', 'bronze first');
  assert.equal(nextTarget(silver, 100).name, 'gold');
  assert.equal(nextTarget(gold, 100), null, 'nothing after gold');

  // the medal ghost: the pilot's lap worked out a few steps at a time (as the game does), then
  // driven in the time of a medal
  const track = makeOval(), job = createPaceLap(track, 'formula');
  let lap = null, turns = 0;
  while (!lap) [lap, turns] = [job.run(1500), turns + 1];
  assert.ok(turns > 5, 'the lap is driven in pieces');
  assert.equal(Math.round(lap.time * 100) / 100, flyingLap(track, 'formula'), 'and is the lap the medals are measured against');
  const slow = stretched(lap, lap.time * 1.1);
  assert.ok(Math.abs(slow.time - lap.time * 1.1) < 1e-9 && slow.samples.length === lap.samples.length);
  const half = poseAt(lap, lap.time / 2), later = poseAt(slow, slow.time / 2);
  assert.ok(Math.hypot(half.x - later.x, half.z - later.z) < 0.01, 'half way round at half time, however long it takes');
  assert.ok(Math.abs(timeAt(profileOf(slow, track), track.length / 2) / timeAt(profileOf(lap, track), track.length / 2) - 1.1) < 0.001, 'the gap is read off the stretched lap');
  for (const [id, { wet, ...dry }] of Object.entries(pars)) {
    for (const [cls, time] of Object.entries(dry)) {
      // never quicker in the rain, and on the streets clearly slower: the oval's banking hides it for some
      // cars, the kart is flat out for much of a long lap, the truck spends much of it on its governor,
      // and the rental kart is held to 70 km/h, where the rain has little to take from it
      assert.ok(wet[cls] > time * (!TRACKS[id].data || cls === 'rental' ? 0.99 : cls === 'kart' || cls === 'truck' ? 1.02 : 1.05) && wet[cls] < time * 1.25, `${id}, ${cls}: ${wet[cls]} s wet against ${time} s dry`);
    }
  }
  // the junior formula car is slower than the formula car on every track on the menu, dry and wet
  for (const [id, per] of Object.entries(pars)) {
    assert.ok(per.junior > per.formula && per.wet.junior > per.wet.formula, `${id}: junior ${per.junior}/${per.wet.junior} s against the formula's ${per.formula}/${per.wet.formula} s`);
  }

  const season = createSeason({ tracks: ['domain', 'oval'], car: 'gt', skill: 'pro', laps: 3 });
  assert.equal(nextTrack(season), 'domain');
  season.results[0] = ['FAB', 'YOU', 'OPU'];
  season.results[1] = ['YOU', 'FAB', 'OPU'];
  assert.equal(nextTrack(season), null, 'two rounds, both run');
  const table = standings(season);
  assert.deepEqual(table.map((e) => [e.name, e.points]), [['FAB', 17], ['YOU', 17], ['OPU', 10]], 'level on points and places: by name');
  season.results[1] = ['YOU', 'OPU', 'FAB'];
  assert.equal(standings(season)[0].name, 'YOU');
  const where = { tracks: ['domain', 'oval'], cars: Object.keys(CARS), skills: ['pro'], fields: FIELDS };
  assert.deepEqual(restore(JSON.stringify(season), where), season, 'a season is kept as it was');
  assert.equal(restore(JSON.stringify({ ...season, tracks: ['gone'] }), where), null, 'a track has gone');
  const { wet, ...before } = season; // a season started before there was weather
  assert.ok(restore(JSON.stringify(before), where) && !wet, 'an old season is dry');
  assert.equal(createSeason({ ...season, wet: true }).wet, true);
  assert.equal(restore('', where), null);
  // a track parked since: its round still to run goes, one already run keeps its points
  const old = createSeason({ tracks: ['domain', 'sanfrancisco', 'oval'], car: 'gt', skill: 'pro', laps: 1 }), parked = ['sanfrancisco'];
  assert.ok(!onMenu().includes('sanfrancisco') && !raceMenu().includes('sanfrancisco'), 'San Francisco is parked');
  old.results = [['YOU', 'FAB']];
  assert.deepEqual(restore(JSON.stringify(old), { ...where, parked }).tracks, ['domain', 'oval']);
  old.results.push(['FAB', 'YOU']);
  assert.deepEqual(restore(JSON.stringify(old), { ...where, parked }), old);
  assert.equal(restore(JSON.stringify({ ...old, tracks: ['sanfrancisco'], results: [] }), { ...where, parked }), null, 'nothing left to race');
  // a season against a big field: every car counted, one from before there was a choice kept, and
  // a size that is not on offer is not taken back
  const big = createSeason({ tracks: ['domain', 'oval'], car: 'gt', skill: 'pro', laps: 1, field: 40 });
  big.results[0] = ['YOU', ...RIVALS.map((r) => r.name)];
  assert.equal(standings(big).length, 40);
  assert.equal(standings(big)[0].name, 'YOU');
  assert.equal(standings(big).filter((e) => e.points > 0).length, 15, 'fifteen of forty score');
  // the points fit the grid: every size on offer has its own, tenth of twenty gets one, and a
  // bigger grid never pays fewer places or less for the win
  assert.deepEqual(Object.keys(POINTS).map(Number), FIELDS);
  assert.deepEqual([pointsFor(20).length, pointsFor(20)[9]], [10, 1]);
  FIELDS.forEach((cars, k) => {
    const points = pointsFor(cars), less = k ? pointsFor(FIELDS[k - 1]) : [];
    assert.ok(points.every((p, i) => i === 0 || p < points[i - 1]) && points.at(-1) === 1, `${cars} cars: each place is worth less, the last one a point`);
    assert.ok(points[0] <= 25 && points[0] >= (less[0] ?? 0) && points.length > less.length, `${cars} cars against a smaller grid`);
  });
  assert.ok(restore(JSON.stringify(big), where));
  assert.equal(restore(JSON.stringify({ ...big, field: 37 }), where), null);
  const { field, ...nine } = season;
  assert.ok(field === 9 && restore(JSON.stringify(nine), where), 'a season of nine from before');
}

// the career: stages on season.js's points, kept between visits, unlocked by a top three
{
  const ctx = { tracks: onMenu(), cars: Object.keys(CARS), skills: Object.keys(SKILLS), fields: FIELDS };
  assert.equal(STAGES.length, 4);
  assert.deepEqual(STAGES.map((s) => s.name), ['Rookie karts', 'Karts', 'GT', 'Formula Sr']);
  assert.ok(STAGES.every((s) => carMenu().includes(s.car)), 'a career stage needs a parked car');
  const cities = onMenu().filter((id) => id !== 'ring' && TRACKS[id].data && !TRACKS[id].kart);
  for (const stage of STAGES) {
    assert.ok(ctx.cars.includes(stage.car) && ctx.skills.includes(stage.skill) && ctx.fields.includes(stage.field), stage.name);
    for (const round of stage.rounds) assert.ok(ctx.tracks.includes(round.track) && round.laps >= 1, `${stage.name}: ${JSON.stringify(round)}`);
  }
  for (let i = 1; i < STAGES.length; i++) {
    assert.ok(SKILLS[STAGES[i].skill] <= SKILLS[STAGES[i - 1].skill] && STAGES[i].field >= STAGES[i - 1].field, `stage ${i + 1} is not harder`);
    assert.ok(SKILLS[STAGES[i].skill] < SKILLS[STAGES[i - 1].skill] || STAGES[i].field > STAGES[i - 1].field, `stage ${i + 1} is no harder at all`);
  }
  assert.ok(STAGES[0].rounds.length >= 3 && STAGES[0].rounds.every((r) => TRACKS[r.track].kart && r.laps <= 5), 'stage 1: a few short races on kart tracks');
  assert.equal(STAGES[0].rounds.filter((r) => r.wet).length, 1, 'and one of them wet');
  assert.ok(STAGES[1].rounds.every((r) => r.laps >= 10 && TRACKS[r.track].kart), 'stage 2: 10 laps or more on kart tracks');
  const kartRounds = [...STAGES[0].rounds, ...STAGES[1].rounds];
  assert.ok(new Set(kartRounds.map((r) => r.track)).size === kartRounds.length, 'every round of both kart stages is a different kart track');
  assert.ok(kartRounds.every((r) => !raceMenu().includes(r.track)), 'no car track in the kart stages');
  assert.deepEqual(STAGES[2].rounds.map((r) => r.track), ['oval', 'ring', 'london'], 'stage 3: the oval, DORD Ring and London');
  assert.deepEqual(STAGES[3].rounds.map((r) => r.track), cities, 'stage 4: the city tracks');
  assert.equal(STAGES[0].car, 'kart');
  assert.equal(STAGES[3].rounds.find((r) => r.track === 'eifel').laps, 1, 'a career round at Eifel is one lap');
  assert.equal(lapsAt('eifel', 10), 1, 'a season round at Eifel is one lap');
  assert.equal(lapsAt('london', 10), 10);
  assert.equal(TOP, 3);

  // a fresh career is kept as it is, and one that does not make sense is refused
  const fresh = createCareer();
  assert.deepEqual(restoreCareer(JSON.stringify(fresh), ctx), fresh);
  assert.equal(restoreCareer('', ctx), null);
  assert.equal(restoreCareer('not json', ctx), null);
  assert.equal(restoreCareer(JSON.stringify({ ...fresh, v: 0 }), ctx), null);
  assert.equal(restoreCareer(JSON.stringify({ ...fresh, at: 9 }), ctx), null);
  assert.equal(restoreCareer(JSON.stringify({ ...fresh, results: fresh.results.map((r, i) => (i === 0 ? [['YOU'], ['YOU'], ['YOU'], ['YOU']] : r)) }), ctx), null, 'a round too many');
  assert.equal(restoreCareer(JSON.stringify({ ...fresh, results: fresh.results.map((r, i) => (i === 1 ? [['YOU']] : r)) }), ctx), null, 'a stage not yet open has results');
  assert.equal(restoreCareer(JSON.stringify(fresh), { ...ctx, tracks: ctx.tracks.filter((t) => t !== 'sotteville') }), null, 'a stage track has gone');

  // one from when San Francisco was the last stage's fifth round: only that result goes
  const was = (n) => restoreCareer(JSON.stringify({ v: 1, at: 3, pace: 0, results: [[], [], [], Array.from({ length: n }, (_, i) => [`R${i + 1}`])] }), ctx);
  assert.equal(careerNext(was(4)).track, 'tokyo', 'San Francisco was next: Tokyo is now');
  assert.deepEqual(was(6).results[3].flat(), ['R1', 'R2', 'R3', 'R4', 'R6']);
  assert.equal(careerNext(was(6)).track, 'wellington');
  assert.equal(careerNext(was(12)), null, 'a finished career stays finished');
  assert.deepEqual(restoreCareer(JSON.stringify(was(6)), ctx), was(6), 'and it happens once');

  // the rounds come in order, the rules follow the stage, and a top three opens the next stage
  const career = createCareer();
  assert.equal(careerNext(career).track, 'sotteville');
  assert.deepEqual(careerRules(career, 'qualifying'), { laps: 3, skill: 'rookie', cars: 9, grid: 'qualifying' }, 'qualifying works as in a season');
  assert.deepEqual(careerRules(career, 'quali'), { laps: 3, skill: 'rookie', cars: 9, grid: 'quali' });
  const order = (youAt) => ['FAB', 'OPU', 'SON', 'HAI', 'AST', 'SOL', 'TER', 'LUN'].toSpliced(youAt, 0, 'YOU'); // nine names, YOU at P(youAt+1)
  assert.equal(scoreRound(career, order(1)).what, 'round');
  assert.equal(careerNext(career).wet, true, 'the second round is the wet one');
  assert.equal(scoreRound(career, order(1)).what, 'round');
  const r = scoreRound(career, order(1)); // P2 again closes stage 1
  assert.equal(r.what, 'unlocked');
  assert.equal(career.at, 1);
  assert.equal(r.place, 2);
  assert.equal(r.table.find((e) => e.name === 'YOU').points, 3 * POINTS[9][1], 'the stage is scored on season.js’s points');
  assert.equal(careerPlace(career), 0, 'the new stage has nothing run yet');
  // a miss starts the same stage over
  assert.equal(scoreRound(career, order(8)).what, 'round');
  const missed = scoreRound(career, order(8)); // P9 twice: stage 2 missed
  assert.equal(missed.what, 'again');
  assert.equal(missed.place, 9);
  assert.equal(career.at, 1, 'no stage opened');
  assert.deepEqual(career.results[1], [], 'the missed stage starts over');
  // winning every round of the rest wins the career
  let last;
  for (let s = 1; s < STAGES.length; s++) for (let round = 0; round < STAGES[s].rounds.length; round++) last = scoreRound(career, order(0));
  assert.equal(last.what, 'won');
  assert.equal(career.at, STAGES.length - 1);
  assert.equal(careerNext(career), null, 'nothing left to race');
  assert.ok(restoreCareer(JSON.stringify(career), ctx), 'a finished career is still a career');

  // a career race runs: stage 1, round 1 — three laps of the kart track in a kart
  const rules = careerRules(createCareer(), 'quali');
  const kart = makeStreetTrack(JSON.parse(readFileSync(new URL('./public/data/sotteville.json', import.meta.url))));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = racingLine(kart, { cls: 'kart' }), player = createCar(kart, 0, 0, 'kart');
  const race = createRace(kart, line, { player, best: null, random, pacing: calibrate(kart, line), ...rules });
  race.you.pace = 0.95;
  let time = 0;
  while (time < 900 && race.entries.some((e) => e.finished === null)) {
    stepCar(player, race.auto(race.you, DT, time), kart, DT);
    race.you.timer.update(player.s, time, DT);
    race.step(DT, time);
    time += DT;
  }
  assert.ok(race.entries.every((e) => e.finished !== null), 'a career race does not finish: 3 laps of the kart track in a kart');
  console.log('career race', { laps: rules.laps, cars: rules.cars, track: 'sotteville', seconds: +time.toFixed(1) });

  // and the menu has it
  assert.equal(MODES.career, 'Career');
  assert.equal(flowOf('career').join(' '), 'career', 'a career goes straight to its table');
  assert.equal(screenBefore('career', 'career'), 'home');
}

// Rewind: the car and the lap clock go back exactly as they were, driven the same way again they end
// up in the very same place, and the tape is cut to match.
{
  const car = createCar(oval, oval.length - 14), timer = createLapTimer(oval.length, car.s);
  const rewinder = createRewind(), tape = createTape(oval.length);
  assert.equal(rewinder.back(DT, car, timer, 0), null, 'nothing to go back to before you have driven');
  let clock = 0;
  const step = (keys) => {
    stepCar(car, keys, oval, DT);
    clock += DT;
    tape.step(clock, [car], [keys]);
    timer.update(car.s, clock, DT);
    rewinder.record(DT, car, timer, timer.start === null ? null : clock - timer.start);
  };
  const state = () => [car.x, car.z, car.psi, car.vx, car.vz, car.s, car.i, ...car.ride.wheels, car.ride.heave];
  const keys = [], went = [];
  for (let i = 0; i < 3000; i++) {
    keys.push(autopilot(car, oval));
    step(keys[i]);
    went.push({ state: state(), lap: timer.start === null ? null : clock - timer.start });
  }
  const end = state(), taped = tape.to - tape.from, ride = car.ride, wheels = () => car.ride;
  let back = 0; // held for two seconds: four seconds of driving
  for (let i = 0; i < 240; i++) {
    const taken = rewinder.back(DT, car, timer, (clock += DT));
    back += taken;
    tape.cut(taken);
  }
  assert.ok(Math.abs(back - 4) < 1e-6 && Math.abs(taped - (tape.to - tape.from) - 4) < 0.1, `${back.toFixed(2)} s back, ${(taped - (tape.to - tape.from)).toFixed(2)} s off the tape`);
  const at = went.findIndex((w) => w.state.every((v, k) => v === state()[k]));
  assert.ok(at >= 2515 && at <= 2521, `the car is as it was four seconds ago (step ${at})`);
  assert.ok(Math.abs(clock - timer.start - went[at].lap) < 1e-9, 'and so is the time of the lap');
  assert.ok(wheels() === ride, 'the same springs, which others hold on to');
  for (let i = at + 1; i < keys.length; i++) step(keys[i]);
  assert.deepEqual(state(), end, 'driven the same way again, it ends up in the same place');
  assert.ok(Math.abs(tape.to - tape.from - taped) < 0.1, `the tape runs on with no gap: ${(tape.to - tape.from).toFixed(2)} s, ${taped.toFixed(2)} before`);
  // all the way back: twenty seconds are kept, and there it waits
  back = 0;
  for (let i = 0; i < 3000; i++) back += rewinder.back(DT, car, timer, (clock += DT));
  assert.ok(back > REWIND.keep - 0.1 && back <= REWIND.keep + 0.01, `${back.toFixed(2)} s is as far back as it goes`);
  assert.equal(rewinder.back(DT, car, timer, clock), 0);
  // back over the line: the lap that had begun has not
  rewinder.clear();
  placeCar(car, oval, oval.length - 14);
  const fresh = createLapTimer(oval.length, car.s);
  for (let i = 0; i < 360; i++) {
    stepCar(car, autopilot(car, oval), oval, DT);
    fresh.update(car.s, (clock += DT), DT);
    rewinder.record(DT, car, fresh, fresh.start === null ? null : clock - fresh.start);
  }
  assert.ok(fresh.start !== null, 'over the line after three seconds');
  for (let i = 0; i < 600; i++) rewinder.back(DT, car, fresh, (clock += DT));
  assert.ok(fresh.start === null && fresh.laps === 0, 'and back before it, with no lap running');
}

// The replay: what was taped comes back, and between them the cameras show all of every lap.
{
  const tape = createTape(oval.length);
  const car = createCar(oval, oval.length - 14), seen = [];
  let t = 0;
  for (let step = 0; t < 110; step++, t += DT) {
    const keys = autopilot(car, oval);
    stepCar(car, keys, oval, DT);
    tape.step(t, [car], [keys]);
    if (step % 601 === 300) seen.push({ t, x: car.x, z: car.z, psi: car.psi, kmh: Math.hypot(car.vx, car.vz) * 3.6 });
  }
  const back = createCar(oval, 0), pedals = {};
  for (const was of seen) {
    const lap = tape.put(was.t, 0, back, pedals);
    assert.ok(Math.hypot(back.x - was.x, back.z - was.z) < 0.6, `the tape is ${Math.hypot(back.x - was.x, back.z - was.z).toFixed(1)} m out at ${was.t.toFixed(1)} s`);
    assert.ok(Math.abs(wrapAngle(back.psi - was.psi)) < 0.02 && pedals.throttle >= 0 && lap >= 0);
  }
  assert.equal(tape.marks.length, 3, `across the line at the start and after each of two laps: ${tape.marks}`);
  assert.ok(tape.marks[1] - tape.marks[0] > 45 && tape.marks[1] - tape.marks[0] < 55, 'the marks are a lap apart');
  assert.ok(tape.to - tape.from > 109.9 && tape.to - tape.from <= 110);
  // parked for a quarter of an hour: only the last ten minutes are held, and the old marks go
  for (; t < 110 + KEEP + 200; t += EVERY) tape.step(t, [car], [{}]);
  assert.ok(tape.to - tape.from <= KEEP + 21 && tape.to - tape.from >= KEEP - 1, `${tape.to - tape.from} s held`);
  assert.equal(tape.marks.length, 0);
  tape.clear();
  assert.equal(tape.to - tape.from, 0);

  for (const key of onMenu()) {
    const map = TRACKS[key].data && JSON.parse(readFileSync(new URL(`./public/${TRACKS[key].data}`, import.meta.url)));
    const track = buildTrack(key, map);
    const trees = solids(map);
    const spots = cameraSpots(track, { trees });
    assert.equal(spots[0].from, 0);
    assert.ok(Math.abs(spots.at(-1).to - track.length) < 1e-6, `${key}: the last camera stops short of the line`);
    spots.forEach((spot, i) => {
      assert.ok(i === 0 || spot.from === spots[i - 1].to, `${key}: a gap between cameras at ${spot.from}`);
      assert.equal(spotAt(spots, (spot.from + spot.to) / 2), i);
      const at = track.locate(spot.x, spot.z, track.indexAt(spot.s));
      assert.ok(Math.abs(at.off) <= at.frame.w + track.run(at.s, Math.sign(at.off)), `${key}: a camera behind the barrier at ${Math.round(spot.s)}`);
      const tree = trees.find(([x, y, z, h, r]) => Math.hypot(x - spot.x, z - spot.z) < r && spot.y > y + h - 2 * r && spot.y < y + h);
      assert.ok(!tree, `${key}: a camera up a tree at ${Math.round(spot.s)}`);
    });
    assert.ok(spots.filter((s) => s.blind).length <= 3, `${key}: too many places no camera can see`);
  }
  assert.ok(zoomFor(200, 1.6) < zoomFor(40, 1.6), 'the lens closes in on a car far off');
}

// A photo holds a moment of the replay: paused, stepped a little either way, and the car is put
// back as it was on leaving.
{
  const part = () => ({ textContent: '', value: '', hidden: false, style: {} });
  const names = ['lap', 'chip', 'name', 'place', 'speed', 'seek', 'play', 'rate', 'camera', 'follow'];
  const replayer = createReplayer({ elements: Object.fromEntries(names.map((name) => [name, part()])), format: String });
  replayer.load(oval);
  const car = createCar(oval, oval.length - 14);
  for (let step = 0, t = 0; step < 600; step++, t += DT) {
    const keys = autopilot(car, oval);
    stepCar(car, keys, oval, DT);
    replayer.record(t, [car], [keys]);
  }
  const driven = [car.x, car.z];
  replayer.start([car], { names: ['YOU'], colours: ['blue'], still: true });
  const held = replayer.step(0.1, 1.6);
  assert.ok(!held.playing && !held.jumped && held.ran === 0, 'a still holds the last moment, and leaves the smoke');
  const end = [car.x, car.z];
  replayer.nudge(-0.5);
  const back = replayer.step(0.1, 1.6);
  assert.ok(back.ran === 0 && back.shot.cut, 'and the camera goes straight to where it now is');
  assert.ok(Math.hypot(car.x - end[0], car.z - end[1]) > 5, 'a step back moves the car back');
  replayer.nudge(0.2);
  assert.ok(Math.abs(replayer.step(0.1, 1.6).ran - 0.2) < 1e-6, 'a step forward runs the smoke on by as much');
  replayer.stop();
  assert.deepEqual([car.x, car.z], driven);
}

// No building stands inside the barriers, run-offs and all: you would drive through it.
function clearOfBuildings(key, data) {
  const track = makeStreetTrack(data), cells = new Map(), SIZE = 40;
  for (let s = 0; s < track.length; s += 4) {
    const p = track.point(s), cell = `${Math.floor(p.x / SIZE)},${Math.floor(p.z / SIZE)}`;
    cells.set(cell, [...(cells.get(cell) ?? []), s]);
  }
  const nearest = (x, z) => { // the track sample close by, if there is one
    let best = null, away = SIZE;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const s of cells.get(`${Math.floor(x / SIZE) + i},${Math.floor(z / SIZE) + j}`) ?? []) {
        const p = track.point(s), d = Math.hypot(p.x - x, p.z - z);
        if (d < away) [best, away] = [s, d];
      }
    }
    return best;
  };
  for (const [base, height, ring] of data.buildings ?? []) {
    for (let k = 0; k < ring.length; k += 2) {
      const ax = ring[k], az = ring[k + 1], bx = ring[(k + 2) % ring.length], bz = ring[(k + 3) % ring.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let n = 0; n < steps; n++) {
        const x = ax + ((bx - ax) * n) / steps, z = az + ((bz - az) * n) / steps, s = nearest(x, z);
        if (s === null) continue;
        const at = track.locate(x, z, track.indexAt(s)), road = track.height(at.frame, 0);
        if (base >= road + 4 || base + height <= road + 0.5 || track.inTunnel(at.s)) continue; // over or under
        const room = at.frame.w + track.run(at.s, Math.sign(at.off));
        assert.ok(Math.abs(at.off) > room - 0.3, `${key}: a building inside the barriers at ${Math.round(at.s)} m, ${(room - Math.abs(at.off)).toFixed(1)} m in`);
      }
    }
  }
}
for (const key of onMenu()) {
  if (TRACKS[key].data) clearOfBuildings(key, JSON.parse(readFileSync(new URL(`./public/${TRACKS[key].data}`, import.meta.url))));
}

// every track on the menu has a shape for its card, and it is the track's as it is now
const shapes = JSON.parse(readFileSync(new URL('./public/data/outlines.json', import.meta.url)));
assert.deepEqual(shapes, outlines(), 'outlines.json is out of date: run node drive/tools/outlines.mjs');
// the ovals lie on their side, the lap setting off to the right along the bottom
for (const id of ['oval', 'oval2', 'oval3']) {
  const track = buildTrack(id), { width, height, start, fit } = outlineOf(track);
  const on = track.frame(40), [x, y] = fit(on.x, on.z);
  assert.ok(width > height * 1.5 && start[1] > height * 0.8 && x > start[0] && Math.abs(y - start[1]) < 2, `${id} does not lie on its side`);
}

// Every landmark a track asks for has a drawing, and only one: city.js merges each place's own by
// name, so a second `stand` would take over the first and leave its tracks unable to load.
{
  const source = (file) => readFileSync(new URL(`./public/js/${file}.js`, import.meta.url), 'utf8');
  const drawings = new Map([['parts', 'city'], ['crossover', 'world']]); // 3D parts, and no bridge piers
  for (const [, name, file] of source('city').matchAll(/import \{[^}]*?\b(\w+_LANDMARKS)\b[^}]*\} from '\.\/(\w+)\.js'/g)) {
    const [, list] = source(file).match(new RegExp(`export const ${name} = \\{([^}]*)\\}`));
    for (const entry of list.split(',')) {
      const kind = entry.split(':')[0].trim();
      if (!kind) continue;
      assert.ok(!drawings.has(kind), `two drawings are called ${kind}: ${drawings.get(kind)}.js and ${file}.js`);
      drawings.set(kind, file);
    }
  }
  for (const key of onMenu()) {
    const { data } = TRACKS[key];
    if (!data) continue;
    for (const { kind } of JSON.parse(readFileSync(new URL(`./public/${data}`, import.meta.url))).landmarks ?? []) {
      assert.ok(drawings.has(kind), `${key}: nothing draws a ${kind}`);
    }
  }
}

// Walls that lie on one another and face the same way are pulled apart; party walls are left alone
{
  const block = [0, 20, [0, 0, 10, 0, 10, 10, 0, 10]]; // [base, height, outline]
  const tower = [0, 40, [0, 0, 6, 0, 6, 6, 0, 6]]; // two of its sides run along the block's
  const next = [0, 20, [10, 0, 20, 0, 20, 10, 10, 10]]; // shares a party wall, facing it
  const above = [20, 10, [0, 0, 10, 0, 10, 10, 0, 10]]; // a storey on top of the block, not in front of it
  assert.deepEqual(proudWalls([block, tower, next]), [0, PROUD, 0]);
  assert.deepEqual(proudWalls([block, above]), [0, 0]);
  for (const key of onMenu()) {
    const { data } = TRACKS[key];
    if (!data) continue;
    const walls = proudWalls(JSON.parse(readFileSync(new URL(`./public/${data}`, import.meta.url))).buildings ?? []);
    assert.ok(walls.every((by) => by <= PROUD * 4), `${key}: a wall stands ${Math.max(...walls)} m proud`);
  }
}

// your own paint: only what is fit to paint with is kept, and it lays over the theme's
{
  assert.deepEqual(readPaint(null), {});
  assert.deepEqual(readPaint('not json'), {});
  assert.deepEqual(cleanPaint({ body: 'red', accent: '#FF7A1A', team: 'nobody', number: '123' }), { accent: '#ff7a1a' });
  assert.deepEqual(cleanPaint({ number: '07', team: 'vantage' }), { team: 'vantage', number: '7' });
  const palette = { car: { body: '#ffffff', accent: '#1556f2', hub: '#5b83ff', helmet: '#5b83ff' } };
  assert.deepEqual(painted(palette, {}), palette);
  assert.deepEqual(painted(palette, { accent: '#ff7a1a' }).car, { body: '#ffffff', accent: '#ff7a1a', hub: '#ff7a1a', helmet: '#ff7a1a' });
  PRESETS.forEach(([name, preset], i) => {
    assert.deepEqual(cleanPaint(preset), preset, `${name} is not fit to paint with`);
    assert.equal(presetOf({ ...preset, number: '12' }), i, `${name} is not told apart`);
  });
  assert.equal(presetOf({ body: '#123456' }), -1);
  const sponsors = readFileSync(new URL('./public/js/sponsors.js', import.meta.url), 'utf8');
  for (const team of Object.keys(TEAMS)) assert.match(sponsors, new RegExp(`\\n  ${team}: \\{`), `${team} is no sponsor`);
}

// drift points: a long slide counts, a swap of sides counts for more, a wobble does not count, and
// a wall, a spin or the grass takes the lot
{
  const car = { psi: 0, vx: 0, vz: 20, spin: 0, hit: 0 };
  const run = (drift, seconds, across, rough = false) => {
    let ended = null;
    for (let i = 0; i < seconds * 120; i++) {
      car.vx = across;
      ended = drift.step(car, rough, DT) ?? ended;
    }
    return ended;
  };
  const drift = createDrift();
  assert.equal(run(drift, 3, 2), null, 'six degrees is no drift');
  assert.equal(drift.chain, null);
  run(drift, 1, 8);
  const one = drift.chain;
  assert.ok(one.points > 200 && one.times === 1 && one.sliding, `a second sideways: ${JSON.stringify(one)}`);
  run(drift, 0.5, 0);
  run(drift, 1, -8);
  assert.equal(drift.chain.times, 2, 'the other way counts for more');
  assert.ok(drift.chain.points > 2.5 * one.points);
  const banked = run(drift, DRIFT.grace + 0.1, 0);
  assert.ok(banked.kept && Math.abs(banked.points - 3 * one.points) < 3, `driving straight banks it: ${JSON.stringify(banked)}`);
  assert.equal(drift.chain, null);
  run(drift, 1, 8);
  car.hit = 6;
  assert.equal(drift.step(car, false, DT).kept, false, 'a wall takes it');
  car.hit = 0;
  run(drift, 1, 8);
  assert.equal(run(drift, 0.1, 8, true).kept, false, 'the grass takes it');
  assert.equal(run(drift, 1, 8, true), null, 'and nothing is scored out there');
  run(drift, 1, 8);
  car.spin = 1;
  assert.equal(drift.step(car, false, DT).kept, false, 'a spin takes it');
  car.spin = 0;
  run(drift, 0.05, 8);
  assert.equal(run(drift, 2, 0), null, 'a wobble is not worth a word');
}

// the golden hour warms the day's colours and lights a sun, and leaves your paint and DORD's boards
{
  const day = PALETTES.light, dusk = golden(day);
  assert.deepEqual(dusk.car, day.car);
  assert.deepEqual(dusk.boardA, day.boardA);
  assert.ok(dusk.sun && dusk.asphalt !== day.asphalt && dusk.paints.length === day.paints.length);
  const colours = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(colours) : []);
  for (const colour of colours(dusk)) assert.match(colour, /^#[0-9a-f]{6}$/i, colour);
  // night dims the dark theme's world, lights the lamps and leaves what you steer by
  const dark = PALETTES.dark, late = moonlit(dark);
  assert.deepEqual([late.car, late.line, late.kerbA, late.yellow], [dark.car, dark.line, dark.kerbA, dark.yellow]);
  assert.ok(late.lamps === 1 && late.night === 1 && late.asphalt !== dark.asphalt && late.paints.length === dark.paints.length);
  for (const colour of colours(late)) assert.match(colour, /^#[0-9a-f]{6}$/i, colour);
}

// a track you draw yourself (draw.js)
{
  const corners = (list) => list.flatMap(([x, z], i) => { // the line as a hand would make it, a point every 20 m
    const [nx, nz] = list[(i + 1) % list.length], count = Math.ceil(Math.hypot(nx - x, nz - z) / 20);
    return Array.from({ length: count }, (_, k) => [x + ((nx - x) * k) / count, z + ((nz - z) * k) / count]);
  });
  const around = (count, at) => Array.from({ length: count }, (_, i) => at((i / count) * 2 * Math.PI));
  const square = corners([[-400, -250], [400, -250], [400, 250], [-400, 250]]);
  const eight = around(300, (t) => [550 * Math.sin(t), 300 * Math.sin(2 * t)]);
  const hairpins = corners([[-500, 0], [300, 0], [340, 40], [300, 80], [-200, 90], [-240, 130], [-200, 170], [400, 180], [450, 250], [-500, 300]]);

  assert.match(trace(around(100, (t) => [80 * Math.cos(t), 60 * Math.sin(t)])).error, /Too short/);
  assert.match(trace(corners([[-500, 0], [500, 0], [500, 300], [200, -200], [-200, 300], [-500, -200]])).error, /once/);
  assert.match(trace(around(400, (t) => [8000 * Math.cos(t), 5000 * Math.sin(t)])).error, /Too long\. 40 km/);
  assert.ok(trace(corners([[-500, 0], [500, 0], [500, 12], [-500, 12]])).error, 'a loop with no room in it is refused');

  for (const [name, raw, options] of [['square', square, { city: true }], ['eight', eight, { hills: true }], ['hairpins', hairpins, {}], ['hairpins in town', hairpins, { city: true, hills: true }]]) {
    const { data, length, bridge, error } = trace(raw, options);
    assert.equal(error, undefined, name);
    assert.equal(JSON.stringify(trace(raw, options).data), JSON.stringify(data), `${name}: the same line, the same track`);
    const track = makeStreetTrack(data);
    assert.ok(Math.abs(track.length - length) < 3, `${name}: ${track.length} is not ${length}`);
    closes(track);
    barriersHold(track, 131);
    clearOfBuildings(name, data);
    for (let at = 0; at < track.length; at += 2) {
      assert.ok(Math.abs(track.frame(at).grade) < 0.1, `${name}: too steep at ${at} m`);
      assert.ok(Math.abs(track.frame(at).kappa) < 1 / 9, `${name}: too tight at ${at} m`);
    }
    for (let back = 4; back < 70; back += 4) assert.ok(Math.abs(track.frame(-back).kappa) < 1 / 150, `${name}: the grid stands on a bend`);
    assert.equal(bridge, name === 'eight');
    if (bridge) {
      const [over, under] = [data.crossing.over, data.crossing.under].map((i) => data.track.points[i]);
      assert.ok(over[1] - under[1] > 6, `${name}: ${(over[1] - under[1]).toFixed(1)} m is no headroom`);
      assert.ok(track.onDeck(data.crossing.over * track.ds), 'the upper road is a bridge');
    }
    assert.ok(createPaceLap(track, 'formula').run().time > 20, `${name}: the pilot gets round`);
  }

  // the biggest the board takes: the ground is then too many numbers to spread into a call
  const big = around(600, (t) => [1420 * Math.cos(t), 1420 * Math.sin(t)]);
  for (const city of [false, true]) assert.equal(trace(big, { city, hills: true }).error, undefined, `a big loop${city ? ' in town' : ''}`);
  // run on past where you started, a little to one side, and there is no kink where the ends meet
  const overshot = Array.from({ length: 259 }, (_, i) => {
    const t = (i / 240) * 2 * Math.PI, r = 1 + ((i / 259 - 0.5) * 8) / 600;
    return [700 * r * Math.cos(t), 420 * r * Math.sin(t)];
  });
  const closed = makeStreetTrack(trace(overshot).data);
  for (let at = 0; at < closed.length; at += 2) assert.ok(Math.abs(closed.frame(at).kappa) < 1 / 40, `a kink at ${at} m of a loop that ran on`);
  // on a circuit with grass, a rival standing beside its line still moves off
  const ground = makeStreetTrack(trace(square).data), way = racingLine(ground), stood = createCar(ground, 0, 4);
  assert.equal(pilot(stood, ground, way, { pace: 1 }).throttle, 1, 'stuck on the grid');

  // well past what the board once took: the ground far off is worked out more roughly, the road is not
  const long = trace(around(900, (t) => [2900 * Math.cos(t), 1700 * Math.sin(t)]), { hills: true });
  assert.equal(long.error, undefined);
  assert.ok(long.length > 14000);
  const far = makeStreetTrack(long.data);
  closes(far);
  barriersHold(far, 700);
  clearOfBuildings('long', long.data);
  assert.ok(createPaceLap(far, 'formula').run().time > 150, 'the pilot gets round a long one');
  // without the scenery: the same road, which is what the board shows while you shape it
  const bare = trace(square, { city: true, scenery: false });
  assert.deepEqual(bare.data.track, trace(square, { city: true }).data.track);
  assert.equal(bare.data.ground, null);
  assert.equal(bare.data.buildings.length + bare.data.trees.length, 0);

  // a kart track: the road is 8 m wide, the hairpins are kept, forty karts race it without piling
  // up, and the rental kart runs at about 70 km/h and about 1:08 round a 1.3 km one
  {
    const kart = trace(hairpins, { kart: true });
    assert.equal(kart.error, undefined, kart.error);
    const track = makeStreetTrack(kart.data);
    const road = (track.frame(0).w - track.margin) * 2;
    assert.ok(Math.abs(road - 8) < 0.01, `a kart track's road is 8 m wide, not ${road.toFixed(1)}`);
    let tightest = Infinity;
    for (let at = 0; at < track.length; at += 2) if (track.frame(at).kappa) tightest = Math.min(tightest, 1 / Math.abs(track.frame(at).kappa));
    assert.ok(tightest < 10, `the hairpins are kept: the tightest bend is ${tightest.toFixed(1)} m, opened up`);
    assert.ok(tightest > 4.5, `but still drivable: ${tightest.toFixed(1)} m`);
    const country = makeStreetTrack(trace(hairpins).data); // the same line as countryside opens out
    let opened = 0;
    for (let at = 0; at < country.length; at += 2) if (country.frame(at).kappa) opened = Math.max(opened, 1 / Math.abs(country.frame(at).kappa));
    assert.ok(opened > 15, `countryside opens the same bends to ${opened.toFixed(1)} m`);

    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const line = racingLine(track, { cls: 'kart' }), player = createCar(track, 0, 0, 'kart');
    const race = createRace(track, line, { player, best: null, random, pacing: calibrate(track, line), cars: 40, laps: 1 });
    race.you.pace = 0.95;
    const was = new Map(), lastHit = {};
    let time = 0, back = 0, hits = 0;
    while (time < 900 && race.entries.some((e) => e.finished === null)) {
      stepCar(player, race.auto(race.you, DT, time), track, DT);
      race.you.timer.update(player.s, time, DT);
      race.step(DT, time);
      for (const e of race.entries) {
        const at = was.get(e);
        if (at && Math.hypot(e.car.x - at[0], e.car.z - at[1]) > 3) back++;
        was.set(e, [e.car.x, e.car.z]);
        if (e.car.hit > 2 && !(time - (lastHit[e.name] ?? -9) < 0.5)) { hits++; lastHit[e.name] = time; }
      }
      time += DT;
    }
    assert.ok(race.entries.every((e) => e.finished !== null), 'someone in forty karts never finished');
    assert.equal(back, 0, 'a kart was put back on the road');
    assert.ok(hits < 20, `${hits} wall hits: the karts pile up`);

    const rental = racingLine(oval, { cls: 'rental' }), car = createCar(oval, oval.length - 14, 0, 'rental');
    let top = 0;
    for (let t = 0; t < 90; t += DT) {
      stepCar(car, pilot(car, oval, rental, { pace: 1 }), oval, DT);
      top = Math.max(top, Math.hypot(car.vx, car.vz));
    }
    const kmh = top * 3.6;
    assert.ok(kmh > 62 && kmh < 80, `the rental kart tops out at ${kmh.toFixed(0)} km/h, not about 70`);
    const rect = corners([[-250, -150], [250, -150], [250, 150], [-250, 150]]);
    const around1 = rect.reduce((sum, q, i) => { const p = rect[(i + 1) % rect.length]; return sum + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0);
    const small = trace(rect.map(([x, z]) => [x * (1290 / around1), z * (1290 / around1)]), { kart: true });
    assert.equal(small.error, undefined, small.error);
    const kartTrack = makeStreetTrack(small.data);
    assert.ok(Math.abs(kartTrack.length - 1290) < 40, `the kart track is ${Math.round(kartTrack.length)} m`);
    const rline = racingLine(kartTrack, { cls: 'rental' }), rcar = createCar(kartTrack, kartTrack.length - 14, 0, 'rental');
    const timer = createLapTimer(kartTrack.length, rcar.s);
    let t = 0, done = null, laps = 0;
    while (t < 300 && done === null) {
      stepCar(rcar, pilot(rcar, kartTrack, rline, { pace: 1 }), kartTrack, DT);
      const l = timer.update(rcar.s, t, DT);
      if (l) { laps++; if (laps >= 2) done = l; }
      t += DT;
    }
    console.log('kart track', { kmh: +kmh.toFixed(1), length: Math.round(kartTrack.length), lap: +done?.toFixed(1) });
    assert.ok(done > 60 && done < 78, `a ${Math.round(kartTrack.length)} m kart track laps in ${done?.toFixed(1)} s, not about 1:08`);
  }

  // the kart track on the menu: Circuit de l'Europe, Sotteville-sous-le-Val, from OpenStreetMap
  // (tools/build-sotteville.mjs reads tracks/sotteville.geojson and builds it like a drawn kart track)
  {
    const { data, length } = sotteville();
    const kept = JSON.parse(readFileSync(new URL('./public/data/sotteville.json', import.meta.url)));
    assert.equal(JSON.stringify(kept), JSON.stringify(data), 'sotteville.json is out of date: run node drive/tools/build-sotteville.mjs');
    assert.ok(onMenu().includes('sotteville'), 'the kart track is on the menu');
    assert.equal(kept.id, 'sotteville');
    assert.match(kept.credit, /© OpenStreetMap contributors/, 'the map credit is kept');
    const track = makeStreetTrack(kept);
    closes(track);
    barriersHold(track, 37);
    clearOfBuildings('sotteville', kept);
    // the OSM way is 1144 m round, clockwise as drawn (north up); easing takes a little off
    assert.ok(Math.abs(track.length - 1144) < 60, `the lap is ${Math.round(track.length)} m, the map's 1144 m`);
    const road = (track.frame(0).w - track.margin) * 2;
    assert.ok(Math.abs(road - 8) < 0.01, `a kart track's road is 8 m wide, not ${road.toFixed(1)}`);
    // a rental kart laps it in about 1:08
    const line = racingLine(track, { cls: 'rental' }), car = createCar(track, track.length - 14, 0, 'rental');
    const timer = createLapTimer(track.length, car.s);
    let t = 0, done = null, laps = 0, hits = 0, wasHit = false;
    while (t < 300 && done === null) {
      stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
      if (car.hit > 1 && !wasHit) hits++;
      wasHit = car.hit > 1;
      const l = timer.update(car.s, t, DT);
      if (l) { laps++; if (laps >= 2) done = l; }
      t += DT;
    }
    console.log('sotteville', { length: Math.round(track.length), corners: track.corners.length, lap: +done?.toFixed(2), hits });
    assert.ok(done > 60 && done < 76, `a rental kart laps Circuit de l'Europe in ${done?.toFixed(1)} s, not about 1:08`);
    assert.equal(hits, 0, 'the line keeps the rental kart off the barriers');
    assert.ok(createPaceLap(track, 'formula').run().time > 20, 'the pilot gets round in a formula car too');
    assert.ok(length > 1000 && length < 1200, `the line is ${Math.round(length)} m`);
  }

  // the real kart tracks on the menu (queue box K2): tools/build-kart.mjs builds each one from an
  // OpenStreetMap outline in drive/tracks/ exactly like a drawn kart track. Every file current, on the
  // menu in one kart group at the end, flagged kart, credited, loadable, 8 m wide, and a kart laps it.
  {
    assert.deepEqual(onMenu().filter((id) => TRACKS[id].kart), KARTS.map((k) => k.id), 'the kart tracks sit together at the end of the menu');
    assert.ok(raceMenu().length === onMenu().length - KARTS.length && raceMenu().every((id) => !TRACKS[id].kart), 'seasons and the day\'s challenge draw on the other tracks');
    assert.ok(!challengeFor(dayOf(new Date()), raceMenu(), Object.keys(CARS)).track || !TRACKS[challengeFor(dayOf(new Date()), raceMenu(), Object.keys(CARS)).track].kart, 'the day\'s challenge is never on a kart track');
    for (const entry of KARTS) {
      const { data, length } = kartTrack(entry);
      const kept = JSON.parse(readFileSync(new URL(`./public/data/${entry.id}.json`, import.meta.url)));
      assert.equal(JSON.stringify(kept), JSON.stringify(data), `${entry.id}.json is out of date: run node drive/tools/build-kart.mjs`);
      assert.ok(onMenu().includes(entry.id), `${entry.id} is on the menu`);
      assert.equal(TRACKS[entry.id].kart, true, `${entry.id} is flagged a kart track`);
      assert.equal(kept.id, entry.id);
      assert.match(kept.credit, /© OpenStreetMap contributors/, 'the map credit is kept');
      assert.ok(kept.kart, 'the track data says kart, so the walls are tyres');
      const track = makeStreetTrack(kept);
      closes(track);
      barriersHold(track, 37);
      clearOfBuildings(entry.id, kept);
      const road = (track.frame(0).w - track.margin) * 2;
      assert.ok(Math.abs(road - 8) < 0.01, `${entry.id}: a kart track's road is 8 m wide, not ${road.toFixed(1)}`);
      assert.ok(length > 600 && length < 1700, `${entry.id}: the line is ${Math.round(length)} m`);
      console.log('kart track', entry.id, { length: Math.round(track.length), corners: track.corners.length });
    }
    // a rental kart laps Lonato and a kart laps the Trackhouse without touching the barriers
    for (const [entry, cls] of [[KARTS.find((k) => k.id === 'lonato'), 'rental'], [KARTS.find((k) => k.id === 'trackhouse'), 'kart']]) {
      const kept = JSON.parse(readFileSync(new URL(`./public/data/${entry.id}.json`, import.meta.url)));
      const track = makeStreetTrack(kept);
      const line = racingLine(track, { cls }), car = createCar(track, track.length - 14, 0, cls);
      const timer = createLapTimer(track.length, car.s);
      let t = 0, done = null, laps = 0, hits = 0, wasHit = false;
      while (t < 300 && done === null) {
        stepCar(car, pilot(car, track, line, { pace: 1 }), track, DT);
        if (car.hit > 1 && !wasHit) hits++;
        wasHit = car.hit > 1;
        const l = timer.update(car.s, t, DT);
        if (l) { laps++; if (laps >= 2) done = l; }
        t += DT;
      }
      console.log('kart race', entry.id, cls, { lap: +done?.toFixed(2), hits });
      assert.ok(done > 35 && done < 110, `a ${cls} laps ${entry.id} in ${done?.toFixed(1)} s`);
      assert.equal(hits, 0, `the line keeps the ${cls} off the barriers on ${entry.id}`);
    }
  }

  // the line drawn, as points and handles (curve.js): the same circuit, and edits that do what they say
  const streets = corners([[-900, -500], [-300, -520], [-280, -200], [200, -210], [220, -560], [900, -480], [850, 420], [350, 440], [330, 120], [-500, 130], [-520, 480], [-880, 460]]);
  const points = fit(streets, 8), laid = lay(points);
  assert.ok(points.length > 6 && points.length < 40, `${points.length} points for twelve corners`);
  const off = (line, [x, z]) => Math.min(...line.map(([a, b]) => Math.hypot(a - x, b - z)));
  assert.ok(Math.max(...streets.map((p) => off(laid, p))) < 10, 'the curve keeps to the drawing');
  const [shaped, freehand] = [trace(laid), trace(streets)];
  assert.equal(shaped.corners, freehand.corners);
  assert.ok(Math.abs(shaped.length - freehand.length) < 40);
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > 15, 'two points so close that dragging one folds the road');
  });
  const furthest = (a, b) => Math.max(...lay(a, 2).map((p) => off(lay(b, 2), p)));
  const added = split(points, 3, 0.4);
  assert.equal(added.length, points.length + 1);
  assert.ok(furthest(added, points) < 1.5, 'a new point leaves the shape as it was');
  assert.ok(furthest(remove(added, 4), points) < 8, 'and taking it out again, about as it was');
  assert.equal(remove(points, 0).length, points.length - 1);
  assert.ok(nearest(points, ...laid[50]).d < 0.5);
  const kept = JSON.stringify(points), p = points[2];
  assert.deepEqual([move(points, 2, p.x + 50, p.z)[2].x, move(points, 2, p.x + 50, p.z)[2].ax], [p.x + 50, p.ax], 'its handles go with it');
  const bent = pull(points, 2, 'b', p.x + 30, p.z + 40)[2], long2 = Math.hypot(p.ax, p.az);
  assert.ok(Math.abs(bent.ax * bent.bz - bent.az * bent.bx) < 1e-6 && bent.ax * bent.bx + bent.az * bent.bz < 0, 'the other handle swings to stay in line');
  assert.ok(Math.abs(Math.hypot(bent.ax, bent.az) - long2) < 1e-6, 'and keeps its length');
  const corner = pull(points, 2, 'b', p.x + 30, p.z + 40, true)[2];
  assert.ok(corner.corner && corner.ax === p.ax && corner.az === p.az, 'pulled alone, it is a corner');
  assert.equal(JSON.stringify(points), kept, 'no edit changes what it was given: that is what undo keeps');
}

// the co-driver: every corner worth calling, once a lap, and not again for a car thrown back
{
  const corner = { way: 1, grade: 3, shape: null, long: false, tightens: false, opens: false, crest: false, tunnel: false, bridge: false };
  assert.equal(callOf(corner), 'Left 3');
  assert.equal(callOf({ ...corner, way: -1, grade: 4, long: true, crest: true }), 'Right 4 long over crest');
  assert.equal(callOf({ ...corner, shape: 'hairpin', tightens: true }), 'Hairpin left tightens');
  for (const [id, spec] of Object.entries(TRACKS)) {
    const track = spec.data && id !== 'yours' ? makeStreetTrack(JSON.parse(readFileSync(new URL(`./public/${spec.data}`, import.meta.url)))) : id === 'oval' ? makeOval() : null;
    if (!track) continue;
    const notes = paceNotes(track);
    if (id === 'oval') continue; // flat out all round: nothing to call
    // a twisty street lap has many calls, but never many more than it has corners
    assert.ok(notes.length >= 8 && notes.length <= Math.max(45, 1.2 * track.corners.length), `${id}: ${notes.length} notes`);
    for (const [i, note] of notes.entries()) {
      assert.ok(note.grade >= 1 && note.grade <= 6 && Math.abs(note.way) === 1, `${id}: note ${i}`);
      assert.ok(note.from >= 0 && note.from < track.length && note.to > note.from && note.gap >= 0, `${id}: note ${i} is where on the road?`);
      assert.ok(i === 0 || note.from > notes[i - 1].from, `${id}: notes in road order`);
      assert.ok(!arrowOf(note).includes('NaN'), `${id}: note ${i} has a picture`);
    }
    // two laps at 40 m/s: each corner named once a lap (give or take a run of them at each end)
    const driver = createCoDriver(notes, track.length);
    let named = 0;
    for (let s = 0; s < 2 * track.length; s += 2) {
      const now = driver.step(((s % track.length) + track.length) % track.length, 40);
      assert.ok(now.away >= 0 && now.away < track.length, `${id}: ${now.away} m away`);
      named += now.call ? now.call.match(/Left|Right|Hairpin|Square/g).length : 0;
    }
    assert.ok(Math.abs(named - 2 * notes.length) <= 3, `${id}: ${named} calls for ${notes.length} corners in two laps`);
    // back and forth in front of a corner: said once
    driver.reset();
    const at = notes[1].from - 30;
    assert.ok(driver.step(at, 20).call, `${id}: called coming up`);
    // by the corner itself, not by any call that starts the same: on a small track two corners can
    // share a prefix ("Hairpin right" and "Hairpin right tightens"), and a different corner being
    // called is not this one said again
    for (const s of [at - 80, at, at - 200, at]) {
      const said = driver.step((s + track.length) % track.length, 20);
      assert.equal(said.call !== null && said.note === notes[1], false, `${id}: said again at ${s}`);
    }
  }
}

/* ---- fewer pixels on a slow machine ---- */
{
  // `seconds` of frames on a machine where a frame takes what `cost(scale)` says
  const run = (governor, seconds, cost) => {
    let changes = 0;
    for (let t = 0; t < seconds; t += cost(governor.scale)) changes += governor.frame(cost(governor.scale));
    return changes;
  };
  const quick = createGovernor();
  assert.equal(run(quick, 60, () => 1 / 60), 0, 'on time at 60 Hz: left alone');
  assert.equal(run(quick, 30, () => 1 / 120), 0, 'and at 120 Hz');
  assert.equal(quick.scale, 1);
  // pixels cost it: 8 ms of its own and 20 ms for a full screen of them
  const gpu = (scale) => Math.max(1 / 60, 0.008 + 0.02 * scale * scale);
  const slow = createGovernor();
  run(slow, 30, gpu);
  assert.ok(gpu(slow.scale) <= 1 / 48 && slow.scale >= 0.55, `settled at ${slow.scale}, ${(1000 * gpu(slow.scale)).toFixed(1)} ms a frame`);
  assert.ok(run(slow, 200, gpu) <= 6, 'and stays about there, trying more less and less often');
  run(slow, 200, () => 1 / 60);
  assert.equal(slow.scale, 1, 'it all comes back once frames are on time');
  // held to 30 frames a second whatever is drawn (a laptop saving power): not worth the blur
  const capped = createGovernor();
  run(capped, 20, () => 1 / 30);
  assert.equal(capped.scale, 1, 'no gain from fewer pixels, so none are given up');
  assert.ok(run(capped, 600, () => 1 / 30) <= 8, 'and it asks again ever more rarely');
  assert.equal(capped.scale, 1);
  // a hitch of loading, or the tab left for a while, is not slowness
  const away = createGovernor();
  for (let i = 0; i < 100; i++) away.frame(3);
  assert.equal(away.scale, 1);
  // however slow, never below the floor
  const poor = createGovernor();
  run(poor, 100, (scale) => 0.1 * scale * scale);
  assert.ok(poor.scale >= 0.55 - 1e-9 && poor.scale < 0.6, `${poor.scale}`);
}

/* ---- what the menu offers together ---- */
{
  for (const cls of carMenu()) {
    const tracks = tracksFor(cls);
    assert.ok(tracks.length > 1 && tracks.every((id) => Boolean(TRACKS[id].kart) === (cls === 'kart')), `${cls}: karts on the kart tracks, the others off them`);
  }
  for (const stage of STAGES) for (const { track } of stage.rounds) assert.ok(fits(track, stage.car), `career: ${stage.car} at ${track}`);
  // a season from before the rule: the kart round still to run goes, one already run keeps its points
  const rules = { tracks: onMenu(), cars: Object.keys(CARS), skills: ['pro'], fields: FIELDS };
  const mixed = createSeason({ tracks: ['lonato', 'domain', 'lemans', 'oval'], car: 'gt', skill: 'pro', laps: 1 });
  mixed.results = [['YOU', 'FAB']];
  assert.deepEqual(restore(JSON.stringify(mixed), rules).tracks, ['lonato', 'domain', 'oval']);
}

/* ---- the day's challenge ---- */
{
  assert.equal(dayOf(new Date(2027, 0, 5, 23, 59)), '2027-01-05', 'the day where you are');
  const tracks = onMenu(), cars = Object.keys(CARS), seen = new Set();
  const days = Array.from({ length: 365 }, (_, i) => dayOf(new Date(2027, 0, 1 + i)));
  for (const day of days) {
    const c = challengeFor(day, tracks, cars);
    assert.deepEqual(challengeFor(day, tracks, cars), c, 'the same all day');
    assert.ok(tracks.includes(c.track) && cars.includes(c.cls) && ['dry', 'sunset', 'night', 'wet'].includes(c.weather));
    for (const x of [c.track, c.cls, c.weather]) seen.add(x);
  }
  assert.equal(seen.size, tracks.length + cars.length + 4, 'every track, car and sky comes round in a year');
  const same = days.slice(1).filter((day, i) => challengeFor(day, tracks, cars).track === challengeFor(days[i], tracks, cars).track).length;
  assert.ok(same < 70, `the same track two days running ${same} times in a year`);
}

/* ---- the race tower and the dash ---- */
{
  // the running order of a big field, in the room there is: the front, then the cars round you
  assert.deepEqual(rowsShown(9, 8, 12), [0, 1, 2, 3, 4, 5, 6, 7, 8], 'all of them when they fit');
  assert.deepEqual(rowsShown(40, 20, 9), [0, 1, 2, 17, 18, 19, 20, 21, 22]);
  assert.deepEqual(rowsShown(40, 39, 9), [0, 1, 2, 34, 35, 36, 37, 38, 39]);
  assert.deepEqual(rowsShown(40, 1, 9), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  // purple: the best anyone has done; green: your own best; yellow: neither
  const car = (last, best) => ({ splits: { last, best } });
  const a = car([10, 20, 30], [10, 19.5, 30]), b = car([11, 19.5, null], [9.5, 19.5, null]);
  assert.deepEqual(sectorColours(a, [a, b]).map((c) => c?.colour ?? null), ['green', 'yellow', 'purple']);
  assert.deepEqual(sectorColours(b, [a, b]).map((c) => c?.colour ?? null), ['yellow', 'purple', null]);

  // the cars either side of you, and whether it is going your way
  const you = { name: 'YOU' }, front = { name: 'FAB' }, back = { name: 'LUN' };
  let gaps = { 'FAB YOU': 2, 'YOU LUN': 1 };
  const race = { you, standings: () => [front, you, back], gap: (x, y) => gaps[`${x.name} ${y.name}`] };
  const first = neighbours(race);
  assert.deepEqual(first, { ahead: { name: 'FAB', seconds: 2, trend: 0 }, behind: { name: 'LUN', seconds: 1, trend: 0 } });
  gaps = { 'FAB YOU': 1.5, 'YOU LUN': 0.8 };
  const next = neighbours(race, first);
  assert.deepEqual([next.ahead.trend, next.behind.trend], [1, -1], 'catching the one ahead, caught by the one behind');
  race.standings = () => [you, back];
  assert.equal(neighbours(race, next).ahead, null, 'no one ahead of the leader');
}

/* ---- a phone tipped like a wheel ---- */
{
  // in landscape, either way up: level is straight ahead, and the side that goes down is the way you go
  assert.equal(tiltSteer(0, -50, 90), 0);
  assert.equal(tiltSteer(2, -50, 90), 0, 'a little is nothing');
  assert.ok(tiltSteer(15, -50, 90) < -0.3 && tiltSteer(-15, -50, 90) > 0.3, 'turned one way');
  assert.ok(tiltSteer(15, 50, 270) > 0.3 && tiltSteer(-15, 50, 270) < -0.3, 'and the other');
  assert.equal(tiltSteer(-45, -50, 90), 1, 'full lock, and no more');
  assert.equal(tiltSteer(45, -50, 90), -1);
  // upright, the right edge down steers right
  assert.ok(tiltSteer(40, 15, 0) < -0.2);

  // nothing is listened to until it is asked for; a browser that only says "prompt" is listened to
  const fake = (answer, viewer) => {
    const heard = [], asked = [];
    return {
      heard, asked,
      addEventListener: (type, fn) => { if (type === 'deviceorientation') heard.push(fn); },
      screen: { orientation: { angle: 90 } },
      DeviceOrientationEvent: { requestPermission: async () => { asked.push('phone'); return answer; } },
      claude: viewer && { use: async () => ({ state: async () => 'prompt', request: async () => { asked.push('viewer'); return { motion: viewer }; } }) },
    };
  };
  const phone = fake('prompt'), tilt = createTilt(phone);
  assert.equal(phone.heard.length, 0);
  assert.equal(await tilt.enable(), true);
  assert.equal(phone.heard.length, 1);
  phone.heard[0]({ beta: null, gamma: null });
  assert.ok(!tilt.seen, 'a browser with no sensor says nothing');
  phone.heard[0]({ beta: -20, gamma: -40 });
  assert.ok(tilt.seen && tilt.state.steer > 0.3);
  // refused by Claude's viewer: not listened to (that would ask again), and asked again next tap
  const held = fake('granted', 'denied'), no = createTilt(held);
  await new Promise(setImmediate); // (the viewer's answer about where things stand)
  assert.equal(await no.enable(), false);
  assert.equal(await no.enable(), false);
  assert.deepEqual([held.heard.length, held.asked.join()], [0, 'viewer,viewer']);
}

/* ---- over a reload ---- */
{
  const now = 1e12, kept = { v: RESUME, at: now - 3000, mode: 'race' };
  assert.ok(resumable(kept, now) && resumable({ ...kept, mode: 'drive' }, now));
  for (const stale of [undefined, {}, { ...kept, v: 0 }, { ...kept, mode: 'menu' }, { ...kept, at: now - 3600e3 }]) assert.ok(!resumable(stale, now));

  // half a race, over JSON, into a race set up afresh: every car is back where it was
  const line = racingLine(oval), pacing = calibrate(oval, line);
  const set = (seed) => {
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const player = createCar(oval, 0);
    return { player, race: createRace(oval, line, { player, best: 48.5, random, pacing }) };
  };
  const step = ({ player, race }, from, seconds) => {
    race.you.pace ??= 0.95;
    for (let t = from; t < from + seconds; t += DT) {
      stepCar(player, race.auto(race.you, DT, t), oval, DT);
      race.you.timer.update(player.s, t, DT);
      race.step(DT, t);
    }
  };
  const before = set(3);
  step(before, 0, 60);
  const field = JSON.parse(JSON.stringify(keepField(before.race)));
  const after = set(11);
  restoreField(after.race, field);
  after.race.you.pace = before.race.you.pace;
  const places = (race) => race.standings().map((e) => `${e.name} ${e.car.x.toFixed(2)} ${e.car.z.toFixed(2)} ${e.timer.laps} ${e.best?.toFixed(3)}`);
  assert.deepEqual(places(after.race), places(before.race));
  const splits = (race) => Object.fromEntries(race.entries.map((e) => [e.name, e.splits]));
  assert.deepEqual(splits(after.race), JSON.parse(JSON.stringify(splits(before.race))), 'sector times are kept');
  assert.equal(after.player, after.race.you.car, 'your car is still your car');
  assert.equal(typeof after.race.you.timer.update, 'function');
  assert.equal(after.race.gap(after.race.standings()[0], after.race.standings()[8]), before.race.gap(before.race.standings()[0], before.race.standings()[8]));
  step(after, 60, 120);
  assert.ok(after.race.entries.every((e) => e.finished !== null && Number.isFinite(e.car.x)), 'and the race runs to the flag');
}

// The start menu asks only what the thing you picked needs, and Back retraces it.
{
  const way = (mode, underway) => {
    const seen = [flowOf(mode, underway)[0]];
    while (screenAfter(seen.at(-1), mode, underway)) seen.push(screenAfter(seen.at(-1), mode, underway));
    return seen.join(' ');
  };
  for (const mode of ['drive', 'race', 'duel']) assert.equal(way(mode), 'car track setup', 'the car first: it decides the tracks');
  assert.equal(way('season'), 'car setup', 'a season has its own tracks');
  assert.equal(way('season', true), 'season', 'and under way it has its car too');
  for (const mode of Object.keys(MODES)) {
    for (const underway of [false, true]) {
      const flow = flowOf(mode, underway);
      assert.equal(screenBefore(flow[0], mode, underway), 'home');
      flow.slice(1).forEach((screen, i) => assert.equal(screenBefore(screen, mode, underway), flow[i]));
    }
  }
}

console.log('ok');
