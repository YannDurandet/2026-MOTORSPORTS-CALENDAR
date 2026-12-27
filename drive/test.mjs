// Drives the tracks without a browser and checks the basics: `node drive/test.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeOval, makeStreetTrack, wrapAngle, clamp, KERB } from './public/js/track.js';
import { CAR, createCar, placeCar, stepCar, createLapTimer } from './public/js/physics.js';
import { racingLine } from './public/js/line.js';
import { createRecorder, poseAt, packLap, unpackLap } from './public/js/ghost.js';
import { createTelemetry, replay as driveAgain } from './public/js/telemetry.js';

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
        const room = track.frame(car.s).w + track.run(car.s, Math.sign(car.off)) - CAR.radius;
        assert.ok(Math.abs(car.off) <= room + 0.15, `through the barrier at s=${s}: off=${car.off}, room=${room}`);
      }
    }
  }
}

/* ---- the oval ---- */

const oval = makeOval();
closes(oval);
const banks = [0, oval.length / 4].map((s) => Math.round((oval.frame(s).bank * 180) / Math.PI));
assert.deepEqual(banks, [4, 24], `banking on the straight and in the turn: ${banks}`);

const banked = run(oval, 100, flatOut);
console.log('oval', summary(banked, oval));
assert.ok(banked.laps.length >= 3, 'laps were not counted');
assert.ok(banked.laps.every((l) => l > 15 && l < 32), 'lap times are off');
assert.ok(banked.top * 3.6 > 280, 'too slow on the straight');
assert.equal(banked.hits, 0, 'the middle of the road should not reach a barrier');

// Banking has to earn its keep: flat, the same corners can't be taken flat out.
const flat = run(makeOval({ turnBank: 0, straightBank: 0 }), 100, flatOut);
console.log('oval without banking', { laps: flat.laps.map((l) => +l.toFixed(2)), hits: flat.hits });
assert.ok(flat.hits > 0 || flat.laps[1] > banked.laps[1] + 2, 'banking makes no difference');
barriersHold(oval, 97);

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

// Steers for the bend of the line, brakes and drives to its speed.
function follow(car, track) {
  const speed = Math.hypot(car.vx, car.vz);
  const at = (s) => track.point(s, ideal.near(s).off);
  const [a, b, c] = [-3, 1, 5].map((d) => at(car.s + d + speed * 0.16));
  const bend = wrapAngle(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)) / 4;
  const aim = at(car.s + 5 + speed * 0.2);
  const off = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - car.psi);
  const yawMax = Math.max(0.05, Math.min(speed / CAR.minRadius, (CAR.mu * (9.81 + CAR.downforce * speed * speed)) / Math.max(speed, 1)));
  const target = ideal.near(car.s + speed * 0.1).speed;
  return { throttle: speed < target ? 1 : 0, brake: speed > target + 1 ? 1 : 0, steer: clamp((speed * bend + 2.2 * off) / yawMax, -1, 1) };
}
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

console.log('ok');
