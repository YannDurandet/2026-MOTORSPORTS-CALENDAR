// A race: a grid behind the line, rivals driven by js/pilot.js, each at their own steady pace,
// who slipstream, attack from behind, defend and now and then get it wrong, cars that bump and can
// be spun round, and the running order with its gaps. No three.js (drive/test.mjs).
import { clamp, wrapAngle, forwardOf } from './track.js';
import { createCar, placeCar, stepCar, loseIt, createLapTimer, INERTIA, SPIN } from './physics.js';
import { specOf } from './cars.js';
import { racingLine } from './line.js';
import { pilot } from './pilot.js';

export const LAPS = 3; // unless you choose otherwise
// The rivals. `lap` is what each aims for against your best lap (or the line's time without one),
// `edge` how readily they fight for a place (0 to 1) and `slips` how often they get something wrong.
// how quick they are: a share of the lap each aims for
export const SKILLS = { rookie: 1.03, pro: 1, legend: 0.985 };
// Past `pace` the autopilot that drives the rivals hits walls, so the harder two get a quicker
// car instead: that much more grip, power and brakes than yours (physics.js `car.boost`). A lap
// comes down by about boost^LAP_GAIN: 4% on Pro, 6.5% on Legend.
export const BOOST = { rookie: 1, pro: 1.09, legend: 1.15 };
const LAP_GAIN = 0.45;
export const FIELDS = [9, 12, 16, 20, 30, 40]; // the grids you can ask for, you included
export const FIELD = FIELDS[0]; // and the one you get unless you do
// The multi-class races you can ask for: [the quicker class, the slower one]. Each rival drives
// its own class's car, on its own line, at its own pace; the quicker class grids ahead.
export const MIXES = {
  'prototype+gt': ['prototype', 'gt'],
  'kart+rental': ['kart', 'rental'],
  'formula+junior': ['formula', 'junior'],
};
// The first eight make up the field of nine; a bigger one fills from further down, each slower
// than the one before, so the field spreads from quick front-runners to slow backmarkers.
const EXTRAS = 'KEA TUI MOA WEK RUA ARD BEL CAS DUM ELL FON GIR HOL IVA JAR KOV LIM MOR NAV OKA PAT QUI ROY SIL TAM UBE VAL YOS ZED BRU DAS'.split(' ');
export const RIVALS = [
  // the eight named rivals each have a character, shown as one line on the grid before a race:
  // clean or dirty (dirty ones dive later and leave you just a car's width) and calm or
  // hot-headed (hot-headed ones go for moves more often). Their `lap` is the same every race, give or take FORM.
  { name: 'FAB', lap: 0.993, edge: 0.7, slips: 0.3, style: { clean: true, hot: false, line: 'Cool and tidy — never puts a wheel wrong, and never needs to.' } },
  { name: 'OPU', lap: 0.997, edge: 0.6, slips: 0.3, style: { clean: true, hot: true, line: 'Quick and clean, but races like the lead is already his.' } },
  { name: 'SON', lap: 1.001, edge: 0.7, slips: 0.5, style: { clean: false, hot: false, line: 'Gives nothing away — dives in late and leaves no room at all.' } },
  { name: 'HAI', lap: 1.005, edge: 1.0, slips: 1.0, style: { clean: false, hot: true, line: 'All elbows: dives late, leans on you, and shouts about it after.' } },
  { name: 'AST', lap: 1.009, edge: 0.8, slips: 0.6, style: { clean: true, hot: false, line: 'Textbook quali pace; the race is where he has to think.' } },
  { name: 'SOL', lap: 1.013, edge: 0.5, slips: 0.4, style: { clean: true, hot: true, line: 'Fast on his day, fiery when someone holds him up.' } },
  { name: 'TER', lap: 1.017, edge: 0.4, slips: 0.5, style: { clean: false, hot: false, line: 'Steady and ruthless — the dive is always coming, just later.' } },
  { name: 'LUN', lap: 1.021, edge: 0.6, slips: 1.2, style: { clean: false, hot: true, line: 'Never backs out of a lunge, and occasionally takes the corner with you.' } },
  ...EXTRAS.map((name, i) => ({ name, lap: 1.025 + i * 0.002, edge: 0.4 + ((i * 7) % 6) / 10, slips: 0.3 + ((i * 5) % 8) / 10 })), // extras stay plain
];

/** A rival's character, or null for the plain extras and for you. */
export const styleOf = (entry) => entry.style ?? null;
/** How readily `entry` goes for a move: hot-headed more, and a grudge fights harder. It shortens the wait between tries;
 *  pace is never touched. */
export const gustoOf = (entry, grudges = {}) => 1 + (entry.style?.hot ? 0.3 : 0) + 0.4 * (grudges[entry.name] ?? 0);
/** How much later than usual a dirty rival brakes into a dive. */
export const diveOf = (entry) => DIVE * (entry.style && !entry.style.clean ? 2.5 : 1);
/** The one line about `entry` on the grid: their character, and a grudge if they hold one against you. */
export function tagOf(entry, grudges = {}) {
  const s = styleOf(entry);
  if (!s) return '';
  const grudge = (grudges[entry.name] ?? 0) > 0 ? ' · holds a grudge' : '';
  return `${s.clean ? 'clean' : 'dirty'} · ${s.hot ? 'hot-headed' : 'calm'}${grudge}`;
}
const MARK = 100; // m between timing points, for the gaps
const CATCH = 0.6; // of the slide that would spin it, where a rival lifts
const CATCH_UNDER = 35; // m/s, the slow corners
const UNWIND = 0.65; // of the lock a rival takes off as the back steps out
export const COOL = 50; // m/s, as fast as a car goes once it has taken the flag
const OFF_THE_LINE = 4; // s after the lights that everyone holds their side of the grid
const SIDEWAYS = 2.6; // m/s across the road: any quicker and they miss their corner
const APART = 2.3; // m between the middles of two cars side by side (a wider one says its own, `apart`)
const BOUNCE = 0.2;
const STEP = 1 / 120;
// An attack: a car close behind on a straight moves a width over and goes for it, with a push like
// a tow and later brakes. If it is not alongside by the turn it tucks back in.
const REACH = 8; // m of gap, and 0.3 s of road on top, within which one is on
const ALONG = 7; // m behind: any further at the braking point and it is given up
const PASSING = 4; // m/s across the road while going for it: SIDEWAYS is too slow to get by
const WIDEST = 4.5; // m it will leave the racing line by
const PUSH = 0.6; // of a full tow
const DIVE = 0.05; // later on the brakes, as a share of the speed it would brake to
const TRY = 5; // s it keeps at one
const REST = 1.5; // s between tries, twice that after one that did not come off
// Traffic: on a straight, a rival held up by what is ahead picks the clearest way through from
// far enough back not to lift, as a person would.
const LOOK = 3; // s: a car `gap` metres on lets this one do its speed plus gap / LOOK
const HELD = 3; // m/s short of the road's own speed before it looks for another way
const LANES = 9; // places across the road it weighs up
// Defending: the front few cover the inside once when your car is close behind and closing, then
// hold that line. One move per approach (no weaving), the road alongside is left to you (no
// swerving into you), and the pace is never touched (no braking to block).
const DEFENDERS = 3; // places at the front whose rivals defend
const COVER_OVER = 2; // m off the line toward the inside
const COVER_DROP = 25; // m behind: they have dropped back, the move is over
const COVER_BY = 2; // m ahead: they are by, the move is over
const COVER_REST = 3; // s before another move
// A rival's pace is steady all race, with a small lap-to-lap variation either way.
const RIVAL_HARD = 25; // m/s closing, for one rival to spin another
const RIVAL_RUB = 0.2; // the share of a knock between rivals that turns them
const VARY = 0.004; // of its pace
const FORM = 0.01; // a rival's good or bad day: how much quicker or slower it is for a whole race, at most
const VARY_AIR = 0.015; // and of its car's air
// How much quicker than the pilot's own lap a rival may be asked to be (paceFor's cap). Measured:
// past about 1.04 the pilot's driven laps get slower and wall hits climb (wellington's walled
// hairpin), so the cap stays here — the headroom comes from aiming at the pilot's lap, not the
// line's time (base below).
export const PACE_MAX = 1.04;
// Tyre wear and pit stops are off for now, for everyone: make this true to bring both back.
export const STOPS = false;
// Pit stops, in races of ten laps or more, where tyres wear (physics.js TYRES). There is no pit
// lane: a car that boxes pulls to the side of the start straight, stops a few seconds and leaves
// on fresh tyres. A car in the pits cannot be hit, and the others drive round it.
const PIT_LAPS = 10; // laps: races this long or longer have stops
const PIT_TIME = 6.5; // s from the line to leaving the pits
const PIT_SPEED = 26; // m/s pulling in to the slot
const PIT_OUT = 50; // m/s back up to, on the pit side, before a car leaving can be hit again
const PIT_EXIT = 20; // s at the most, after which it is back in the race wherever it is
const PIT_PACE = 0.12; // how much worn tyres take off a rival's pace, at full wear
const PIT_WORN = 0.55; // in a timed race, which can run far past one stint, a rival boxes again at this wear

/** One qualifying lap's timesheet, fastest first: you with `yourLap` (null if you skipped — you
 * start last), each rival with one time from the pace it aims for, and a little luck. */
export function qualifyingTimes(entries, yourLap, random = Math.random) {
  return entries
    .map((entry) => ({ entry, time: entry.you || entry.human ? yourLap : entry.aim * (1 + (random() - 0.5) * 0.03) }))
    .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
}

/** Seconds the racing line takes. */
export function lineTime(track, line) {
  let t = 0;
  for (let s = 0; s < track.length; s += 2) t += 2 / line.near(s).speed;
  return t;
}

/**
 * After a career or season race: move the field's pace (`holder.pace`, seconds a lap taken off
 * every rival's aim — `off` in createRace) toward your gap to the fastest rival, per lap.
 * A win by a lot makes the next race clearly harder; over rounds the field settles to within a
 * few tenths a lap of you. Kept on the career or season object, so it is saved with it.
 */
export function adaptPace(holder, gapPerLap) {
  const step = clamp(gapPerLap, -3, 3); // one race cannot swing the whole field
  holder.pace = clamp((holder.pace ?? 0) + step, -3, 6);
  return holder.pace;
}

/**
 * A driver's last three sectors as the timing screens colour them: purple the quickest anyone has
 * been there this race, green their own quickest, yellow neither. Null for one not driven yet.
 */
export function sectorColours(entry, entries) {
  return entry.splits.last.map((seconds, k) => {
    if (seconds === null) return null;
    const fastest = Math.min(...entries.map((e) => e.splits.best[k] ?? Infinity));
    return { seconds, colour: seconds <= fastest ? 'purple' : seconds <= entry.splits.best[k] ? 'green' : 'yellow' };
  });
}

/**
 * The cars either side of you on the road of the race: their names and the seconds between, with
 * `trend` 1 while it goes your way (catching the one ahead, leaving the one behind) and -1 while it
 * does not. `was` is what this said last time.
 */
export function neighbours(race, was = {}) {
  const running = race.standings(), at = running.indexOf(race.you);
  const side = (other, seconds, last, better) => {
    if (!other) return null;
    const same = last?.name === other.name && last.seconds != null && seconds != null;
    const trend = !same ? 0 : seconds === last.seconds ? last.trend : Math.sign((seconds - last.seconds) * better);
    return { name: other.name, seconds, trend };
  };
  const ahead = running[at - 1], behind = running[at + 1];
  return {
    ahead: side(ahead, ahead && race.gap(ahead, race.you), was.ahead, -1),
    behind: side(behind, behind && race.gap(race.you, behind), was.behind, 1),
  };
}

/**
 * Which of `count` rows of the running order to show when only `room` fit: all of them, or the
 * first three and as many as fit round row `at`, yours. With very little room, fewer still: your
 * row above all, then the front, then the rows either side of you. Indexes, in order.
 */
export function rowsShown(count, at, room) {
  if (count <= room) return Array.from({ length: count }, (_, i) => i);
  if (room >= 6) {
    const block = room - 3, from = Math.min(count - block, Math.max(3, at - Math.floor(block / 2)));
    return [0, 1, 2, ...Array.from({ length: block }, (_, i) => from + i)];
  }
  const picked = new Set();
  if (at >= 0 && at < count) picked.add(at); // your row, always
  for (let i = 0; i < Math.min(3, count) && picked.size < room; i++) picked.add(i); // then the front
  for (let d = 1; picked.size < room && d <= count; d++) { // then the rows either side of yours
    for (const i of [at - d, at + d]) if (i >= 0 && i < count && picked.size < room) picked.add(i);
  }
  return [...picked].sort((a, b) => a - b);
}

/**
 * How the pilot's pace turns into lap time on this track, found by driving it: close enough to
 * `seconds = a + b / pace`. The rivals' pace is worked back from the laps they aim for.
 */
export function calibrate(track, line) {
  const lap = (pace) => {
    // (starting on the line: a bike, with nothing pressing it down, has no grip to spare to get there)
    const car = createCar(track, track.length - 14, line.near(track.length - 14).off, line.cls);
    const [fx, fz] = forwardOf(car.psi), speed = line.near(car.s).speed * pace;
    [car.vx, car.vz] = [fx * speed, fz * speed];
    const timer = createLapTimer(track.length, car.s);
    for (let t = 0; t < Math.max(600, track.length / 12); t += STEP) { // a long lap takes its time
      stepCar(car, pilot(car, track, line, { pace }), track, STEP);
      const time = timer.update(car.s, t, STEP);
      if (time) return time;
    }
    return (1.1 * lineTime(track, line)) / pace; // the pilot could not get round
  };
  const quick = lap(1), slow = lap(0.9);
  const b = (slow - quick) / (1 / 0.9 - 1);
  return { a: quick - b, b };
}

/**
 * `player` is your car, which is put on the grid with the others, and `best` your best lap, or
 * null: it sets how quick the rivals are. `grid` is where you start: 'quali' (where your best
 * lap puts you, last without one), 'random' or a place from 1. With `two`, a second driver on
 * the same keyboard starts beside you and takes a rival's place; the caller steps their car too.
 * `off` is the field's adapted pace in seconds a lap (career and season races): that much comes off
 * every rival's aim, so a win by a lot makes the next race harder. `stops`: a long race wears its
 * tyres and stops for new ones.
 */
export function createRace(track, line, {
  player, best = null, laps = LAPS, minutes = 0, grid = 'quali', cars = FIELD, rivals = RIVALS, random = Math.random, pacing = calibrate(track, line), skill = 'pro', two = false, grudges = {}, off = 0,
  mix = null, lines = null, pacings = null, stops = STOPS,
}) {
  // a timed race (`minutes`): the last lap is not known at the start. Once the time is up, the
  // leader's next time over the line begins it (time and a lap)
  const timed = minutes > 0;
  if (timed) laps = Infinity;
  let leadLaps = null;
  // grudges against you, kept through a season or a career (the caller's object, changed in place):
  // contact with a rival adds to theirs, a clean race lets it fade — see settle() below
  const touched = new Set();
  let settled = false;
  // a multi-class race (`mix`: [the quicker class, the slower one]): every class has its own
  // line and its own calibrated pace; without one everyone drives your car, on your line, as before
  const classes = mix ? [...new Set([player.cls, ...mix])] : null;
  const linesOf = {}, pacOf = {};
  if (classes) for (const cls of classes) {
    linesOf[cls] = lines?.[cls] ?? (cls === line.cls ? line : racingLine(track, { cls }));
    pacOf[cls] = pacings?.[cls] ?? calibrate(track, linesOf[cls]);
  }
  const pacOfCls = (cls) => (classes ? pacOf[cls] : pacing);
  const lineOf = (entry) => entry.line ?? line;
  // where pace can barely show (a lap that is flat out but for a bend or two), the share shows in
  // the car's air instead: a slower driver's car has that much more drag, and its top speed falls
  const flatOf = (cls) => pacOfCls(cls).b < 4;
  const paceFor = (cls, seconds) => (flatOf(cls) ? 1 : clamp(pacOfCls(cls).b / Math.max(1, seconds - pacOfCls(cls).a), 0.6, PACE_MAX));
  // where pace does bite, the air stays a touch, as before
  const AIR = 1.5;
  const airOf = (cls) => (flatOf(cls) ? 4 : AIR);
  // the aim is the pilot's own lap in the car it drives, or yours if you have a quicker one — not
  // the line's time, which the pilot beats by a few per cent
  const baseOf = (cls) => Math.min(cls === player.cls ? best ?? Infinity : Infinity, pacOfCls(cls).a + pacOfCls(cls).b);
  // half the grid each, you (and a second player) counted in your own class; the quicker rivals
  // take the quicker class
  const people = two ? 2 : 1;
  const quicker = mix ? Math.ceil(cars / 2) - (player.cls === mix[0] ? people : 0) : 0;
  const field = rivals.slice(0, cars - people).map((r, i) => {
    const cls = mix ? (i < quicker ? mix[0] : mix[1]) : player.cls;
    const share = r.lap * (SKILLS[skill] ?? 1) * (1 + (random() - 0.5) * 2 * FORM);
    const aim = Math.max(1, share * baseOf(cls) - off); // `off`: the field's adapted pace, s a lap
    const pace = paceFor(cls, aim);
    // what the timesheet and the grid order show is the lap that car really does
    const boost = BOOST[skill] ?? 1;
    return { ...r, you: false, cls, line: classes ? linesOf[cls] : undefined, aim: aim / boost ** LAP_GAIN, boost, share, pace, basePace: pace, react: 0.14 + random() * 0.26 - 0.08 * r.edge };
  });
  // races of ten laps or more stop for tyres; where on the start straight, the widest straightest
  // bit a little way past the line, and how far over to stand
  const distance = timed ? Math.round((minutes * 60) / (pacing.a + pacing.b)) + 1 : laps; // laps, as near as can be told
  const pits = stops && distance >= PIT_LAPS;
  let pitS = 150, pitOff = 4;
  if (pits) {
    let bestScore = -Infinity;
    for (let s = 90; s <= 420; s += 15) {
      const f = track.frame(s);
      const score = f.w - Math.abs(f.kappa) * 600;
      if (score > bestScore) [bestScore, pitS] = [score, s];
    }
    pitOff = clamp(track.frame(pitS).w - track.margin - 2.2, 2, 9);
  }
  const me = { name: two ? 'P1' : 'YOU', you: true, cls: player.cls, line, aim: best ?? Infinity, pace: null, basePace: null, baseAir: 1 };
  const mate = two ? { name: 'P2', you: false, human: true, cls: player.cls, line, aim: me.aim, pace: null, basePace: null, baseAir: 1 } : null;
  const humans = mate ? [me, mate] : [me];
  const order = [...field].sort((a, b) => a.aim - b.aim);
  if (grid === 'random') {
    order.push(...humans);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  } else {
    order.splice(grid === 'quali' ? order.filter((r) => r.aim <= me.aim).length : clamp(grid - 1, 0, order.length), 0, ...humans);
  }
  // puts `entry` on grid slot `i`: its car on the place, its timer fresh, its state reset — the
  // same for the grid a race is given and for the one qualifying gives it
  function gridSlot(entry, i) {
    const s = track.length - 10 - i * 7 - (i % 2) * 2;
    const room = track.frame(s).w - track.margin - 1.2;
    const ln = lineOf(entry);
    entry.slot = i + 1;
    entry.side = i % 2 ? 1 : -1;
    const off = clamp(entry.side * 3, -room, room);
    placeCar(entry.car, track, s, off);
    // fresh tyres at the start of a race that stops for them; no wear at all in a shorter one
    entry.car.wear = 0;
    entry.car.wearOn = pits;
    const timer = createLapTimer(track.length, entry.car.s);
    Object.assign(entry, {
      timer, finished: null, best: null, marks: [],
      shift: entry.car.off - ln.near(entry.car.s).off, aimOff: entry.car.off, pass: null, attack: null, lane: null, rest: 0, cover: null, covered: 0, late: null, braking: 0, slipped: -Infinity,
      turning: false, stuck: 0, steady: 0, place: i + 1, pressure: 0,
      // the pits: `box` asks to stop at the next line, `pitting` is the stop itself, and a rival
      // stops of its own accord on its `stopLap`
      box: false, pitting: null, stopLap: pits && !entry.you && !entry.human ? 4 + Math.floor(random() * Math.max(1, distance - 5)) : null,
      // its sectors: how many are done, when the one being driven began, and the times
      splits: { count: 0, from: null, was: timer.progress, last: [null, null, null], best: [null, null, null] },
    });
  }
  order.forEach((entry, i) => {
    if (entry.you) entry.car = player;
    else {
      entry.car = createCar(track, 0, 0, entry.cls ?? player.cls); // its own class's car in a multi-class race; gridSlot puts it on its place
      // where it is flat out there is no pace to speak of: a slower driver's car has more drag
      entry.baseAir = entry.human ? 1 : 1 + (entry.share - 1) * airOf(entry.cls ?? player.cls);
      entry.car.air = entry.baseAir;
      if (!entry.human) entry.car.boost = entry.boost;
    }
    gridSlot(entry, i);
  });
  const you = order.find((e) => e.you);
  const apartOf = (entry) => specOf(entry.car).apart ?? APART; // cars of different widths keep their own distance
  // the first braking zone of the lap — the grid stands just before the line, so it is the first
  // corner: while the field is in it on the first lap, it holds two columns and brakes earlier the
  // further back in the queue (below, in mind)
  const spacing = track.length / line.n;
  const zone = line.points[0] ?? null;
  const zoneFrom = zone ? zone.i * spacing : 0;
  const zoneEnd = zone ? zoneFrom + zone.metres + 90 : 0; // a little past the corner, so they rejoin on the exit straight
  const zoneBrake = zone ? Math.max(0, zoneFrom - (1.2 * (zone.from * zone.from - zone.to * zone.to)) / 28 - 30) : 0;
  const speedOf = (entry) => Math.hypot(entry.car.vx, entry.car.vz);
  // metres from a to b along the lap, the short way round (positive: b is ahead)
  const gapAlong = (a, b) => {
    let d = b.car.s - a.car.s;
    if (d > track.length / 2) d -= track.length;
    if (d < -track.length / 2) d += track.length;
    return d;
  };
  // the inside of the bend coming up: -1 the left of the road, 1 the right, 0 if it runs straight
  function insideOf(s) {
    let turn = 0;
    for (let d = 0; d <= 120; d += 10) turn += track.frame(s + d).kappa * 10;
    return Math.abs(turn) < 0.35 ? 0 : -Math.sign(turn);
  }

  // somewhere to go for it: the racing line stays put for the next 80 m, with no braking yet
  const steady = new Map();
  // on a lap that is flat out all the way round (the oval) there is a way by anywhere, bankings too
  const flat = !line.speed.some((v) => v < line.top - 1);
  function calm(s) {
    if (flat) return true;
    const i = Math.floor((((s % track.length) + track.length) % track.length) / 6);
    if (!steady.has(i)) {
      const at = line.near(i * 6).off;
      let ok = true;
      for (let d = 0; ok && d <= 80; d += 8) ok = Math.abs(line.near(i * 6 + d).off - at) <= 3 && !(d < 30 && line.near(i * 6 + d).brake);
      steady.set(i, ok);
    }
    return steady.get(i);
  }

  // which side to go by `other`: the one with more room, better still the inside of the next bend
  // and the side already on. 0 if neither has `need` metres
  function sideFor(entry, other, need = apartOf(entry) - 0.3) {
    const half = track.frame(other.car.s).w - track.margin - 0.9;
    const inside = insideOf(entry.car.s + 30);
    let chosen = 0, most = -Infinity;
    for (const side of [-1, 1]) {
      const room = half - side * other.car.off; // between them and that edge of the road
      if (room < need) continue;
      let worth = Math.min(room, 5) + (side === inside ? 1.5 : 0) + (side * (entry.car.off - other.car.off) > 1 ? 2 : 0);
      for (const third of order) {
        if (third !== entry && third !== other && Math.abs(gapAlong(entry, third)) < 14 && side * (third.car.off - other.car.off) > 1) worth -= 3;
      }
      if (worth > most) [chosen, most] = [side, worth];
    }
    return chosen;
  }

  // where across the road (metres right of the middle) to go to get through what is ahead, or
  // null to stay with the line. Only within the road left to it, `lo` to `hi`.
  function wayThrough(entry, lo, hi) {
    const car = entry.car, speed = speedOf(entry), apart = apartOf(entry);
    const here = lineOf(entry).near(car.s), free = Math.min(here.speed, specOf(car).top);
    const seen = [];
    for (const other of order) {
      if (other === entry || other.pitting) continue;
      const ahead = gapAlong(entry, other);
      if (ahead > 0 && ahead < 30 + 2 * speed) seen.push({ off: other.car.off, may: (other.car.spin > 0 ? 0 : speedOf(other)) + Math.max(0, ahead - 11) / LOOK });
    }
    const may = (off) => seen.reduce((v, o) => (Math.abs(o.off - off) < apart + 0.2 ? Math.min(v, o.may) : v), free);
    if (may(entry.lane ?? here.off) > free - HELD && may(here.off) > free - HELD) return null;
    const worth = (off) => may(off) - 0.5 * Math.abs(off - car.off) - 0.1 * Math.abs(off - here.off);
    let chosen = null, most = -Infinity;
    for (let i = 0; i < LANES; i++) {
      const off = lo + ((hi - lo) * i) / (LANES - 1), value = worth(off);
      if (value > most) [chosen, most] = [off, value];
    }
    // stick with the way already picked unless another is clearly better
    const kept = entry.lane === null ? null : clamp(entry.lane, lo, hi);
    return kept !== null && worth(kept) > most - HELD ? kept : chosen;
  }

  // What a driver does about the cars around it: where it heads if not down the racing line (`to`,
  // metres right of the middle), the strip of road it must keep to (`lo` to `hi`) and how fast it
  // may go.
  function mind(entry, time) {
    const car = entry.car, speed = speedOf(entry);
    const ln = lineOf(entry), apart = apartOf(entry);
    const half = track.frame(car.s).w - track.margin - 0.9;
    // the first braking zone of the first lap (the first corner): two columns around the line
    // until it is passed, braking earlier the further back in the queue, rejoining the line only
    // when there is room ahead — and every car ahead is followed while the columns hold
    entry.holdColumn = Boolean(zone && order.length >= 16 && entry.finished === null && entry.timer.progress < zoneEnd); // large grids only: a small field starts as it always did
    // not behind a car that has lost it in there, or the whole field queues up behind it: drive round
    if (entry.holdColumn && time > OFF_THE_LINE && order.some((o) => o !== entry && (o.car.spin > 0 || speedOf(o) < 8) && gapAlong(entry, o) > 0 && gapAlong(entry, o) < 30 + speed)) entry.holdColumn = false;
    // a car on a governor (the truck) has nothing to attack with: it goes round the slower one
    const governed = specOf(car).limit !== undefined;
    let limit = Infinity, lo = -half, hi = half, blocker = null, prey = null, chaser = null, beside = Infinity;
    for (const other of order) {
      if (other === entry) continue;
      const ahead = gapAlong(entry, other), across = other.car.off - car.off;
      // a slow or spun car has to be seen from far enough back to stop for it
      if (ahead < -20 || ahead > 20 + (speed * speed) / 30) continue;
      if (other.pitting) { // it cannot be hit, so nobody brakes for it: they only leave it its side
        if (ahead > -6 && ahead < 30 + speed) hi = Math.min(hi, pitOff - apart);
        continue;
      }
      const v = other.car.spin > 0 ? 0 : speedOf(other);
      // never into the back of anyone, stopped or not: neither where they are nor where this car
      // is going, and a car that is slow or sideways takes up far more road
      const askew = other.car.spin > 0 || v < 8 || Math.abs(wrapAngle(other.car.psi - track.frame(other.car.s).psi)) > 0.6;
      const wide = askew ? 2 : 0;
      // (side by side it is their road that is left to them, below, not their speed that is taken)
      const inLine = Math.abs(across) < apart - 0.1 + wide || Math.abs(other.car.off - entry.aimOff) < 1.8 + wide || entry.holdColumn; // in the first braking zone's columns, every car ahead is followed
      if (ahead > 0 && inLine && (governed || askew || ahead > 4 || Math.abs(across) < 1.9)) {
        // The speed to close on it at. Behind a person, who may do anything, or a car that has
        // lost it: no faster than can be shed in the gap. Behind a rival, or going for a pass,
        // count on it still moving, less so while it brakes.
        const gap = Math.max(0, ahead - 6.5 - 0.05 * speed - (driven(other) && !governed ? 1 : 0));
        const careful = askew || governed || (driven(other) && entry.attack?.who !== other);
        let cap = careful ? Math.sqrt(v * v + 26 * gap) : v + Math.sqrt((other.slowing ? 8 : 20) * gap);
        // a car at a standstill is driven round at a crawl: stopped on its tail, nobody could turn out
        if (askew && v < 3 && (ahead > 8 || Math.abs(across) > 2.1)) cap = Math.max(cap, 6);
        limit = Math.min(limit, cap);
      }
      // a car that has lost it, or all but stopped, is driven round; any other is attacked
      if ((askew || (governed && v < speed + 2)) && ahead > 4 && ahead < 14 + speed * 0.6 && Math.abs(across) < 3.2 + (apart - APART) && (!blocker || ahead < blocker.ahead)) blocker = { other, ahead };
      if (!governed && !askew && ahead > 2 && ahead < REACH + speed * 0.3 && v < speed + 4 && (!prey || ahead < prey.ahead)) prey = { other, ahead };
      if (Math.abs(ahead) <= 6.5) { // alongside: leave them their road, and a person a bit more
        const room = apart + (driven(other) && !governed && !(entry.style && !entry.style.clean) ? 0.4 : 0); // a dirty one leans to just a car's width
        if (across > 0) hi = Math.min(hi, other.car.off - room);
        else lo = Math.max(lo, other.car.off + room);
        if (ahead > 0 || governed) beside = Math.min(beside, v); // whoever has their nose ahead has the road
      }
      // your car close behind and closing: the one a defender would cover against
      if (ahead < -6 && v > speed + 1.5 && driven(other) && (!chaser || ahead > chaser.ahead)) chaser = { other, ahead };
    }

    // a pass, once begun, is seen through on the same side
    let pass = entry.pass;
    if (pass) {
      const ahead = gapAlong(entry, pass.who);
      if (pass.who.pitting || ahead < -7 || ahead > 45 || time > pass.until) {
        pass = null;
        entry.rest = time + REST; // a breather before it goes for anyone
      }
    }
    if (!pass && blocker && time > OFF_THE_LINE && entry.finished === null) {
      const side = sideFor(entry, blocker.other);
      if (side) pass = { who: blocker.other, side, until: time + 7 };
    }
    // Going for it: close behind on a straight, with road to one side. Over once it is by, or has
    // had its go, or is not alongside when the braking starts.
    let attack = entry.attack;
    if (attack) {
      const ahead = gapAlong(entry, attack.who);
      const shut = ahead > -2 && attack.side * attack.who.car.off + apart - 0.2 > track.frame(car.s).w - track.margin - 0.9;
      const braking = ln.near(car.s).brake;
      const late = braking && (ahead > ALONG || (ahead > 4 && Math.abs(attack.who.car.off - car.off) < apart - 0.3));
      const lost = shut || late || (entry.wide && ahead > 0) || (ahead > ALONG && !braking && !calm(car.s));
      if (pass || lost || attack.who.pitting || ahead < -6 || ahead > attack.from + 9 || time > attack.until) {
        attack = null;
        entry.rest = time + REST * 2;
      }
    } else if (!pass && prey && time > OFF_THE_LINE && time > entry.rest && entry.finished === null && calm(car.s)) {
      entry.rest = time + REST * (0.5 + random()) / gustoOf(entry, grudges);
      if (random() < 0.4 + 0.6 * entry.edge) {
        // a dirty rival diving at a person leaves just a car's width, not the usual extra room
        const need = apart + (entry.style && !entry.style.clean && driven(prey.other) ? -0.5 : 0.1);
        const side = sideFor(entry, prey.other, need);
        if (side) attack = { who: prey.other, side, until: time + TRY, from: prey.ahead };
      }
    }
    entry.attack = attack;
    if (pass) {
      const ahead = gapAlong(entry, pass.who), them = pass.who.car;
      const over = pass.side * (car.off - them.off); // how far over to that side already
      // crossing behind them needs room to do it in
      const room = ahead > 7 + 0.9 * Math.max(0, speed - speedOf(pass.who));
      if (ahead < 10 + speed * 0.4 && (over > apart * 0.6 || room)) {
        const edge = them.off + pass.side * apart;
        // no way through, past whoever else is there: think again
        if (pass.side > 0 ? edge > hi : edge < lo) pass = null;
        else if (pass.side > 0) lo = Math.max(lo, edge);
        else hi = Math.min(hi, edge);
      }
    }
    entry.pass = pass;

    // Defending: one of the front few, with your car close behind and closing, makes one move to
    // cover the inside and then holds that line while you are there. One move per approach, so no
    // weaving; alongside, lo/hi above leave you your road, so no swerving into you; and the pace
    // is never touched, so no braking to block. Everyone else races as they do now.
    if (entry.cover && (driven(entry) || entry.place > DEFENDERS || entry.finished !== null || pass || attack)) entry.cover = null;
    if (entry.cover) {
      const d = gapAlong(entry, entry.cover.who);
      if (d < -COVER_DROP || d > COVER_BY) { entry.cover = null; entry.covered = time + COVER_REST; }
    } else if (chaser && !driven(entry) && entry.place <= DEFENDERS && !pass && !attack && entry.finished === null && time > OFF_THE_LINE && time > entry.covered) {
      const inside = insideOf(car.s + 20);
      if (inside) entry.cover = { who: chaser.other, side: inside };
      entry.covered = time + COVER_REST;
    }

    const open = time > OFF_THE_LINE && entry.finished === null && !entry.holdColumn && !governed && !attack && !entry.cover && calm(car.s);
    entry.lane = open && lo <= hi ? wayThrough(entry, lo, hi) : null;
    let to = entry.lane;
    if (entry.cover) to = ln.near(car.s + 20).off + entry.cover.side * COVER_OVER;
    if (time < OFF_THE_LINE) to = entry.side * 3; // hold your side off the line
    if (entry.finished !== null) to = half * 0.7; // out of the way once home
    // the first braking zone of the first lap (the first corner): hold two columns until it is
    // passed, brake earlier the further back in the queue, and rejoin the line only when there is
    // room ahead on it
    if (entry.holdColumn) {
      if (entry.timer.progress >= zoneBrake) {
        // brake earlier the further back in the queue: the leader keeps the full approach speed,
        // the last is held to a little over the corner's
        const queue = Math.max(1, order.length - 1);
        const stagger = zone.from - (zone.from - zone.to) * ((entry.slot - 1) / queue);
        limit = Math.min(limit, Math.max(zone.to + 3, stagger));
      }
      // rejoin the line only when there is room: no car within 40 m ahead
      let room = true;
      for (const other of order) {
        if (other === entry) continue;
        const d = gapAlong(entry, other);
        if (d > -3 && d < 40) { room = false; break; }
      }
      const col = half > 4.5 ? 1.5 : 0; // two columns where the road is wide enough, one where it is not
      const at = clamp(ln.near(car.s + 20).off, -half + col + 1.2, half - col - 1.2); // keep both columns inside the road
      if (!room) to = at + entry.side * col; // two columns around the line
    }
    if (lo > hi) { // squeezed from both sides: hold the middle of the gap and drop out of it
      lo = hi = (lo + hi) / 2;
      limit = Math.min(limit, Math.max(10, beside - 1.5));
    }
    return { to, lo: clamp(lo, -half, half), hi: clamp(hi, -half, half), limit };
  }

  // now and then somebody brakes too late, and once in a long while throws it away — more so under
  // pressure (slip below): the front few crack less than the backmarkers
  function slip(entry, time) {
    const ln = lineOf(entry);
    const braking = ln.near(entry.car.s).brake;
    const since = entry.timer.progress - entry.slipped; // m, so that one bend is one chance
    // a mistake while going for a pass would change the attacking, so the pressure only bites
    // elsewhere; spins stay at their base rate, rare
    const crack = entry.attack ? 1 : 1 + Math.min(entry.pressure, 8) * (entry.place <= DEFENDERS ? 0.08 : 0.25);
    if (braking !== entry.braking && since > 60 && time > 14 && entry.finished === null) {
      entry.slipped = entry.timer.progress;
      if (braking) {
        if (random() < entry.slips * 0.03 * crack) entry.late = { until: time + 1.6 };
      } else if (entry.car.spin <= 0 && speedOf(entry) > 18 && random() < entry.slips * 0.001) {
        loseIt(entry.car, random() < 0.5 ? -3.2 : 3.2);
      }
    }
    entry.braking = braking;
  }

  // spun and facing the wrong way: a quick pirouette to point it down the road again
  function turnRound(entry, dt) {
    const car = entry.car;
    if (car.spin > 0) return false;
    if (entry.pitting) return false; // the crew points it at the slot, not the road
    const error = wrapAngle(track.frame(car.s).psi - car.psi);
    entry.turning = entry.turning ? Math.abs(error) > 0.25 : Math.abs(error) > 1.6 && speedOf(entry) < 14;
    if (!entry.turning) return false;
    const [fx, fz] = forwardOf(car.psi), ahead = car.vx * fx + car.vz * fz;
    entry.keys = { throttle: ahead < -0.5 ? 1 : 0, brake: ahead > 3 ? 1 : 0, steer: 0 };
    stepCar(car, entry.keys, track, dt);
    car.psi = wrapAngle(car.psi + clamp(error, -2.6 * dt, 2.6 * dt));
    return true;
  }

  // lost for good: back onto the line, rolling, or beside a car that is standing there
  function rescue(entry, dt, time) {
    const ln = lineOf(entry), apart = apartOf(entry);
    if (entry.pitting) { entry.stuck = 0; return; } // standing in the pits is not being stuck
    const wrong = Math.abs(wrapAngle(entry.car.psi - track.frame(entry.car.s).psi)) > 1.9;
    entry.stuck = time > 5 && entry.car.spin <= 0 && (speedOf(entry) < 3 || wrong) ? entry.stuck + dt : 0;
    if (entry.stuck < 4) return;
    let off = ln.near(entry.car.s).off;
    for (const other of order) {
      if (other === entry || speedOf(other) > 3 || Math.abs(gapAlong(entry, other)) > 12 || Math.abs(other.car.off - off) > apart + 0.3) continue;
      const side = sideFor(entry, other, apart);
      const half = track.frame(entry.car.s).w - track.margin - 0.9;
      if (side) off = clamp(other.car.off + side * (apart + 0.6), -half, half);
    }
    placeCar(entry.car, track, entry.car.s, off);
    const [fx, fz] = forwardOf(entry.car.psi);
    [entry.car.vx, entry.car.vz] = [fx * 15, fz * 15];
    Object.assign(entry, { shift: 0, pass: null, attack: null, lane: null, stuck: 0 });
  }

  // A car in the pits: swing to the slot by the start straight, stand on the brakes until its
  // time is up, then leave on fresh tyres. Driven like any other lap, just slower and further over.
  // It cannot be hit until it is up to speed again and there is room round it: a car that became
  // solid again at a standstill on the straight was run into by the whole pack.
  function pitKeys(entry, time) {
    const ln = lineOf(entry);
    const car = entry.car, speed = speedOf(entry);
    if (entry.pitting.out === undefined && time >= entry.pitting.until && speed < 1) {
      entry.pitting.out = time;
      car.wear = 0; // fresh tyres
    }
    const look = car.s + 3 + 0.3 * speed;
    const aside = pitOff - ln.near(look).off;
    const out = entry.pitting.out;
    if (out !== undefined) {
      const quick = speed > Math.min(PIT_OUT, 0.7 * Math.min(ln.near(car.s).speed, specOf(car).top));
      // nobody alongside, nor coming up behind faster than they could stop for it
      const clear = () => order.every((other) => {
        if (other === entry || other.pitting || Math.abs(other.car.off - car.off) > apartOf(entry) + 1) return true;
        const ahead = gapAlong(entry, other);
        return ahead > 25 || ahead < -12 - 2 * Math.max(0, speedOf(other) - speed);
      });
      if (time > out + PIT_EXIT || (quick && clear())) {
        entry.pitting = null;
        Object.assign(entry, { shift: car.off - ln.near(car.s).off, pass: null, attack: null, lane: null, stuck: 0 });
      }
      return pilot(car, track, ln, { pace: 0.95, shift: aside });
    }
    const toSlot = Math.max(0, pitS - car.s);
    const home = car.s >= pitS || time >= entry.pitting.until; // at the slot, or time's up: stop
    // slow for the slot from whatever speed it crossed the line at, and get over, out of the way
    const limit = home ? 0 : Math.min(PIT_SPEED, Math.sqrt(2 * 14 * toSlot) + 4);
    const blend = home ? 1 : clamp(time - (entry.pitting.until - PIT_TIME), 0, 1);
    return pilot(car, track, ln, { pace: 0.5, limit, shift: blend * aside });
  }

  // at the line: a car that asked to box pulls in, and a rival whose stop lap it is does the same
  function crossed(entry, time) {
    if (!pits || entry.pitting || entry.finished !== null) return;
    const due = (entry.stopLap !== null && entry.timer.laps >= entry.stopLap) || (timed && entry.car.wear > PIT_WORN);
    if (entry.box || (!driven(entry) && due)) {
      entry.box = false;
      entry.stopLap = null; // a rival's one planned stop is made
      entry.pitting = { until: time + PIT_TIME };
    }
  }

  // How much of the lock to keep while the back is stepping out of the bend. Full lock asks for a
  // little more than the tyres hold, so a car kept on it by the ones around it slides further and
  // further until it goes round, usually at the exit, and the field stops behind it.
  function unwind(car, speed, steer) {
    const [fx, fz] = forwardOf(car.psi), side = car.vz * fx - car.vx * fz;
    if (side * steer <= 0) return 1;
    return 1 - UNWIND * clamp((Math.abs(side) / (specOf(car).spinSide + 0.05 * speed) - 0.15) / 0.3, 0, 1);
  }

  // the keys a driver holds this step, given where everyone is
  function think(entry, dt, time) {
    const ln = lineOf(entry), apart = apartOf(entry);
    const car = entry.car, speed = speedOf(entry), done = entry.finished !== null;
    if (entry.pitting) return pitKeys(entry, time); // in the pits: the crew has the wheel
    const { to, lo, hi, limit } = mind(entry, time);
    // It drives the racing line, moved across as far as it needs to be, at a couple of metres a
    // second: quicker and it would miss its corner.
    const there = ln.near(car.s + 3 + 0.3 * speed).off; // the line, as far ahead as the driver looks
    let wanted = clamp(clamp(to ?? there, lo, hi) - there, -6, 6);
    const { attack } = entry;
    if (attack) { // a car's width off the one in front, without straying far from the line
      const over = attack.side * Math.max(attack.side * there + apart + 0.3, attack.side * attack.who.car.off + apart + 0.1);
      wanted = clamp(clamp(over - there, -WIDEST, WIDEST), lo - there, hi - there);
    }
    const across = attack || entry.lane !== null || (entry.pass && specOf(car).limit === undefined) ? PASSING : SIDEWAYS;
    entry.shift += clamp(wanted - entry.shift, -across * dt, across * dt);
    entry.aimOff = there + entry.shift;
    if (time < entry.react) return { throttle: 0, brake: 0, steer: 0 };
    const late = entry.late && time < entry.late.until ? 1.045 : 1;
    // worn tyres make a rival brake a touch earlier (only a race with stops wears them down)
    const pace = done ? 0.7 : (entry.pace ?? 0.9) * late * (1 - PIT_PACE * (car.wear ?? 0));
    // home, it tours back: no faster than that
    const keys = pilot(car, track, ln, { pace, shift: entry.shift, limit: done ? Math.min(limit, COOL) : limit, tow: done ? 0 : car.draft, dive: attack ? diveOf(entry) : 0 });
    // out of lock and still running wide of where it meant to be: off the power until it is back
    entry.wide = speed > 15 && Math.abs(keys.steer) > 0.9 && (car.off - ln.near(car.s).off - entry.shift) * Math.sign(keys.steer) > 1.2;
    // and with the back stepping out of a slow corner it lifts, before it goes all the way round
    // (in the dry: in the rain the cars slide all the time, and lifting for it only lost them laps)
    if (entry.wide || !track.wet && speed < CATCH_UNDER && (car.slide ?? 0) > CATCH * (specOf(car).spinSide + 0.05 * speed)) keys.throttle = 0;
    if (!track.wet && !specOf(car).rotate) keys.steer *= unwind(car, speed, keys.steer);
    return keys;
  }

  function steer(entry, dt, time) {
    if (turnRound(entry, dt)) return;
    entry.keys = think(entry, dt, time);
    stepCar(entry.car, entry.keys, track, dt);
    slip(entry, time);
    rescue(entry, dt, time);
  }

  // behind another car there is less air to push against
  function slipstream() {
    for (const entry of order) {
      let draft = 0;
      if (speedOf(entry) > 30) {
        for (const other of order) {
          const ahead = gapAlong(entry, other);
          if (ahead > 4 && ahead < 35 && Math.abs(other.car.off - entry.car.off) < 2) draft = Math.max(draft, Math.min(1, (35 - ahead) / 25));
        }
      }
      entry.car.draft = entry.attack && entry.finished === null ? Math.max(draft, PUSH) : draft; // going for it
    }
  }

  // a blow off centre turns a car, and a hard one spins it: a tap behind far more than one ahead,
  // where the front tyres can hold it
  function twist(entry, x, z, jx, jz, closing, time, hard) {
    const car = entry.car, [fx, fz] = forwardOf(car.psi);
    let turn = ((z - car.z) * jx - (x - car.x) * jz) / (specOf(car).inertia ?? INERTIA);
    if ((x - car.x) * fx + (z - car.z) * fz > 0.5) turn *= 0.4;
    // not in the squeeze of the first bend, nor again straight after a spin
    if (Math.abs(turn) > SPIN.contact && closing > hard && time > 14 && time > entry.steady) loseIt(car, turn);
    else {
      // a twitch, and less of one the faster it goes, or the tyres could not hold it
      const most = Math.min(0.8, 10 / Math.max(speedOf(entry), 1));
      car.yawRate += clamp(turn * 0.5, -most, most);
    }
  }

  // Two cars that overlap are pushed apart and trade the speed they were closing with.
  const driven = (entry) => entry.you || entry.human; // by a person
  function bump(a, b, time) {
    const p = a.car, q = b.car;
    if (a.pitting || b.pitting) return 0; // a car in the pits, stopped or pulling out, cannot be hit
    if (Math.abs(p.x - q.x) > 7 || Math.abs(p.z - q.z) > 7 || Math.abs(p.y - q.y) > 3) return 0; // over and under
    // three circles along each car, as long and wide as it is
    const P = specOf(p), Q = specOf(q);
    let deepest = 0, nx = 0, nz = 0, x = 0, z = 0;
    for (const i of [-P.probe, 0, P.probe]) {
      for (const j of [-Q.probe, 0, Q.probe]) {
        const px = p.x + a.sin * i, pz = p.z + a.cos * i; // sin/cos worked out once a step, in step()
        const qx = q.x + b.sin * j, qz = q.z + b.cos * j;
        const d = Math.hypot(qx - px, qz - pz), over = P.radius + Q.radius - d;
        if (over > deepest && d > 0.01) [deepest, nx, nz, x, z] = [over, (qx - px) / d, (qz - pz) / d, (px + qx) / 2, (pz + qz) / 2];
      }
    }
    if (!deepest) return 0;
    p.x -= (nx * deepest) / 2;
    p.z -= (nz * deepest) / 2;
    q.x += (nx * deepest) / 2;
    q.z += (nz * deepest) / 2;
    const closing = (p.vx - q.vx) * nx + (p.vz - q.vz) * nz;
    if (closing <= 0) return 0;
    const push = ((1 + BOUNCE) * closing) / 2;
    p.vx -= nx * push;
    p.vz -= nz * push;
    q.vx += nx * push;
    q.vz += nz * push;
    // Your mistake spins at less than a rival's: one running into the back of you has to hit hard.
    const rammed = (driven(a) && gapAlong(a, b) < -2) || (driven(b) && gapAlong(b, a) < -2);
    const dived = (a.attack && driven(b)) || (b.attack && driven(a)); // theirs to answer for
    // and the rivals are used to each other: between themselves it takes a real crash to turn one
    // round, and a rub hardly moves the nose (a pack that spun itself lost seconds a lap to you)
    const rivals = !driven(a) && !driven(b);
    const hard = rammed || dived ? 13 : rivals ? RIVAL_HARD : 7;
    const give = rivals ? RIVAL_RUB : 1;
    twist(a, x, z, -nx * push * give, -nz * push * give, closing, time, hard);
    twist(b, x, z, nx * push * give, nz * push * give, closing, time, hard);
    // contact with you is remembered: the rival's grudge grows (a hard hit more than a tap)
    const rival = driven(a) ? b : driven(b) ? a : null; // the rival in a clash with a person
    if (rival && !rival.you && !rival.human && closing > 3) {
      grudges[rival.name] = Math.min(3, (grudges[rival.name] ?? 0) + (closing > 8 ? 2 : 1));
      touched.add(rival.name);
    }
    return closing;
  }

  // the lap in thirds, from the line: timed as the lap itself is, to the moment each is crossed
  const third = track.length / 3;
  function clockSectors(entry, time, dt) {
    const { timer, splits } = entry, moved = timer.progress - splits.was;
    splits.was = timer.progress;
    if (timer.start === null) return; // not over the line yet
    splits.from ??= timer.start;
    while (timer.progress >= (splits.count + 1) * third) {
      const past = timer.progress - (splits.count + 1) * third;
      const at = time - (moved > 0 ? Math.min(1, past / moved) : 0) * dt;
      const k = splits.count % 3, seconds = at - splits.from;
      splits.last[k] = seconds;
      splits.best[k] = Math.min(seconds, splits.best[k] ?? Infinity);
      splits.from = at;
      splits.count++;
    }
  }

  const doneOf = (entry) => entry.done ?? laps; // the laps a car had done when it took the flag

  /** The running order, leader first. */
  function runningOrder() {
    return [...order].sort((a, b) => {
      if (a.finished !== null && b.finished !== null) return doneOf(b) - doneOf(a) || a.finished - b.finished;
      // one is home: the other, still out, can at best add the lap it is on, and takes the flag later
      if (a.finished !== null) return doneOf(a) > b.timer.laps ? -1 : 1;
      if (b.finished !== null) return doneOf(b) > a.timer.laps ? 1 : -1;
      return b.timer.progress - a.timer.progress;
    });
  }

  return {
    entries: order,
    you,
    get laps() { return laps; }, // Infinity in a timed race until the last lap is called
    minutes, // the length of a timed race, else 0
    /** The last lap of a timed race, as it was called before a reload. */
    finalLap(n) { laps = n; },
    mix, // the [quicker, slower] classes of a multi-class race, or null
    pits, // whether this race stops for tyres
    /** The grudges, as they stand after this race's contact. */
    grudges,
    /** Called when the result is in: whoever you touched keeps their grudge, the rest fade by one. */
    settle() {
      if (settled) return grudges;
      settled = true;
      for (const name of Object.keys(grudges)) {
        if (!touched.has(name)) grudges[name] -= 1;
        if (grudges[name] <= 0) delete grudges[name];
      }
      return grudges;
    },
    /** Keys that drive `entry` by the rivals' rules: your own car once it has taken the flag. */
    auto: (entry, dt, time) => think(entry, dt, time),
    /** "Box this lap": `entry` pulls in at the next line. */
    box(entry) {
      if (pits && entry && entry.finished === null && !entry.pitting) entry.box = true;
    },
    /** At the line: start a stop for anyone who asked for one (your own car is crossed by the caller). */
    crossed,
    /** One physics step, `time` seconds after the lights. Your own car is stepped by the caller. */
    step(dt, time) {
      // where everyone is running, for the front few's defending — overall and within their class
      const perClass = {};
      runningOrder().forEach((entry, i) => {
        entry.place = i + 1;
        const c = entry.cls ?? player.cls;
        entry.classPlace = (perClass[c] = (perClass[c] ?? 0) + 1);
      });
      for (const entry of order) {
        if (entry.car.spin > 0) entry.steady = time + 2;
        const v = speedOf(entry);
        entry.slowing = (entry.was ?? v) - v > 8 * dt; // on the brakes
        entry.was = v;
      }
      // pressure: a car about a second behind (ahead in [-(v+8), -6] m), for a few corners,
      // gets on a driver's nerves — whoever is chasing, you or another rival
      for (const entry of order) {
        if (driven(entry)) continue;
        const v = speedOf(entry);
        let chased = false;
        for (const other of order) {
          if (other === entry) continue;
          const ahead = gapAlong(entry, other);
          if (ahead < -6 && ahead > -(v + 8) && speedOf(other) > v - 2) { chased = true; break; }
        }
        entry.pressure = chased ? Math.min(entry.pressure + dt, 8) : Math.max(0, entry.pressure - 2 * dt);
      }
      slipstream();
      for (const entry of order) if (!driven(entry)) steer(entry, dt, time);
      for (const entry of order) { // the bump circles use these: once a step, not once a pair
        const c = entry.car;
        entry.sin = Math.sin(c.psi);
        entry.cos = Math.cos(c.psi);
      }
      let hit = 0;
      if (mate) mate.bumped = 0; // how hard the second player was hit, for their sound and rumble
      for (let i = 0; i < order.length; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const closing = bump(order[i], order[j], time);
          if (order[i].you || order[j].you) hit = Math.max(hit, closing);
          if (order[i].human || order[j].human) mate.bumped = Math.max(mate.bumped, closing);
        }
      }
      let flag = Infinity; // when the winner took it: from then on, a car is home at its next line crossing
      for (const entry of order) if (entry.finished !== null && entry.finished < flag) flag = entry.finished;
      for (const entry of order) {
        if (!entry.you) {
          const lap = entry.timer.update(entry.car.s, time, dt);
          if (lap) {
            if (entry.best === null || lap < entry.best) entry.best = lap;
            // a steady pace with a small lap-to-lap variation, re-rolled as each lap begins
            if (!driven(entry)) {
              entry.pace = entry.basePace * (1 + (random() - 0.5) * 2 * VARY);
              entry.car.air = entry.baseAir * (1 + (random() - 0.5) * 2 * VARY_AIR);
            }
            crossed(entry, time);
          }
        }
        if (entry.finished === null) clockSectors(entry, time, dt);
        const mark = Math.floor(entry.timer.progress / MARK);
        if (mark >= 0 && entry.marks[mark] === undefined) entry.marks[mark] = time;
        if (entry.finished === null && (entry.timer.laps >= laps || entry.timer.start > flag)) { entry.finished = entry.timer.start; entry.done = entry.timer.laps; entry.pitting = null; entry.box = false; } // home, even if mid-stop
      }
      if (timed && laps === Infinity) {
        const lead = Math.max(...order.map((entry) => entry.timer.laps));
        if (leadLaps !== null && lead > leadLaps && time >= minutes * 60) laps = lead + 1;
        leadLaps = lead;
      }
      return hit;
    },
    /** The running order, leader first. */
    standings() {
      return runningOrder();
    },
    /** Puts the field on the grid in the order `times` gives (from qualifyingTimes), fastest first. */
    grid(times) {
      times.forEach(({ entry }, i) => gridSlot(entry, i));
    },
    /** Seconds `behind` is behind `ahead`, at the last timing point it passed (null if too early). */
    gap(ahead, behind) {
      if (ahead.finished !== null && behind.finished !== null) {
        const down = doneOf(ahead) - doneOf(behind); // lapped: a hair over that many of the other's laps
        return down > 0 ? (down + 0.001) * (ahead.best ?? ahead.finished / laps) : behind.finished - ahead.finished;
      }
      const mark = behind.marks.length - 1;
      return mark >= 0 && ahead.marks[mark] !== undefined ? Math.max(0, behind.marks[mark] - ahead.marks[mark]) : null;
    },
    /** A finishing time for a car still out, if it carries on at the pace it has had. */
    expected(entry, time) {
      if (entry.finished !== null) return (entry.finished * laps) / doneOf(entry); // over the full distance, so lapped cars sort behind
      const distance = laps * track.length;
      const done = Math.max(1, entry.timer.progress);
      return time + ((distance - entry.timer.progress) * time) / done;
    },
  };
}
