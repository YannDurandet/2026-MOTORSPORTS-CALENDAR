// The karting career: stages you go up through, each one a championship of its own on
// season.js's points (standings() below is that one, not a second points system). A career is
// plain data, so it is kept between visits and tested (drive/test.mjs). No three.js.
import { standings } from './season.js';

import { lapsAt } from './season.js';

/** The stages, in the order they open. Each round is a track of the menu, how many laps, wet or
 * not; the stage's car, rivals' level and grid size go with all its rounds, and the rivals get
 * harder (quicker and more of them) from one stage to the next. */
export const STAGES = [
  {
    name: 'Rookie karts', car: 'kart', skill: 'rookie', field: 9,
    rounds: [
      { track: 'sotteville', laps: 3 },
      { track: 'lonato', laps: 3, wet: true },
      { track: 'lemans', laps: 4 },
    ],
  },
  {
    name: 'Karts', car: 'kart', skill: 'pro', field: 12,
    rounds: [
      { track: 'mariembourg', laps: 10 },
      { track: 'hamptondowns', laps: 10 },
    ],
  },
  {
    name: 'GT', car: 'gt', skill: 'legend', field: 16,
    rounds: [
      { track: 'oval', laps: 5 },
      { track: 'ring', laps: 5 },
      { track: 'london', laps: 5 },
    ],
  },
  {
    name: 'Formula Sr', car: 'formula', skill: 'legend', field: 20,
    rounds: ['domain', 'rouen2', 'paris', 'lisbon', 'tokyo', 'wellington', 'london', 'nice', 'newyork', 'rio', 'eifel'].map((track) => ({ track, laps: lapsAt(track, 3) })),
  },
];

export const TOP = 3; // finish a stage in the top three to open the next

/** A career not begun: stage one, no results anywhere, the field at its unadapted pace. */
export function createCareer() {
  return { v: 2, at: 0, results: STAGES.map(() => []), pace: 0 };
}

/** The stage being driven. */
export const stageOf = (career) => STAGES[career.at];

/** The round of the current stage that is next, or null once the stage is all run. */
export function nextRound(career) {
  return stageOf(career).rounds[career.results[career.at].length] ?? null;
}

/** The rules the next career race runs by, as a season round's would be (qualifying included).
 * The field's adapted pace (`career.pace`, seconds a lap) is added by the caller, as `off`. */
export function rulesOf(career, grid = 'quali') {
  const round = nextRound(career);
  if (!round) return null;
  const stage = stageOf(career);
  return { laps: round.laps, skill: stage.skill, cars: stage.field, grid: Number(grid) || grid };
}

/** The current stage's table, on season.js's points. */
export const tableOf = (career) => standings({ results: career.results[career.at] });

/** Where you stand in the current stage (0 while nothing is run). */
export function placeOf(career) {
  const table = tableOf(career);
  if (!table.length) return 0;
  return table.findIndex((e) => e.name === 'YOU') + 1;
}

/**
 * A round's order comes in. While the stage goes on this just adds it; when the last round is in,
 * a top-three finish opens the next stage ('unlocked', or 'won' after the last one) and a miss
 * starts the same stage over ('again'). Gives `{ what, table, place, stage }`, the table and
 * place of the stage as it stood when the round came in.
 */
export function scoreRound(career, order) {
  const at = career.at;
  career.results[at].push(order);
  if (nextRound(career)) return { what: 'round', table: tableOf(career), place: placeOf(career), stage: at };
  const table = tableOf(career), place = placeOf(career);
  if (place <= TOP && at < STAGES.length - 1) {
    career.at = at + 1;
    return { what: 'unlocked', table, place, stage: at };
  }
  if (place <= TOP) return { what: 'won', table, place, stage: at };
  // the stage is missed: it starts over, but its table stays on show (career.missed) until the
  // next race starts
  career.missed = { stage: at, results: career.results[at] };
  career.results[at] = [];
  return { what: 'again', table, place, stage: at };
}

const scored = new WeakMap(); // race → what scoring it gave
/** scoreRound, once per race: the result screen asks again every second and gets the same answer. */
export function scoreOnce(career, race, order) {
  if (!scored.has(race)) scored.set(race, scoreRound(career, order));
  return scored.get(race);
}

/** A stored career, if it still makes sense here, or null. */
export function restoreCareer(text, { tracks, cars, skills, fields }) {
  let career;
  try { career = JSON.parse(text); } catch { return null; }
  // version 1 had San Francisco (parked since) as the last stage's fifth round: its result goes, so
  // the ones after it stay with their own tracks
  if (career?.v === 1) {
    if (Array.isArray(career.results?.[3])) career.results[3].splice(4, 1);
    career.v = 2;
  }
  const ok = career && career.v === 2
    && Number.isInteger(career.at) && career.at >= 0 && career.at < STAGES.length
    && Array.isArray(career.results) && career.results.length === STAGES.length
    && career.results.every((list, i) => Array.isArray(list) && list.length <= STAGES[i].rounds.length && list.every(Array.isArray) && (i <= career.at || list.length === 0))
    && (career.pace === undefined || (typeof career.pace === 'number' && Number.isFinite(career.pace)))
    && (career.missed === undefined || (career.missed && Number.isInteger(career.missed.stage) && Array.isArray(career.missed.results) && career.missed.results.every(Array.isArray)))
    && STAGES.every((stage) => stage.rounds.every((round) => tracks.includes(round.track))
      && cars.includes(stage.car) && skills.includes(stage.skill) && fields.includes(stage.field));
  if (ok && career.pace === undefined) career.pace = 0; // from before the field's pace was kept
  return ok ? career : null;
}
