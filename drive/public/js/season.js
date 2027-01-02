import { fits } from './tracks.js';

// A season: a race on each track of its list, one after the other, for points — the tracks ticked
// on the setup screen (by default all the menu has for the car). It is plain data,
// so it can be kept between visits and tested (drive/test.mjs).

// Points by grid size: about half the grid scores up to twenty cars, which have Formula 1's own
// points, and a bigger grid pays a few places more but never more for the win.
export const POINTS = {
  9: [10, 7, 5, 3, 1],
  12: [15, 11, 8, 5, 3, 1],
  16: [20, 15, 12, 9, 6, 4, 2, 1],
  20: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
  30: [25, 20, 17, 14, 12, 10, 8, 6, 5, 4, 3, 2, 1],
  40: [25, 21, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1],
};
/** What each place is worth in a race of `cars`, the winner first. */
export const pointsFor = (cars) => POINTS[Object.keys(POINTS).find((size) => cars <= size) ?? 40];

/** A season about to start over `tracks`, in one car, against `field` cars of one level, dry or wet. */
/** A lap of Eifel is over eight minutes, so a career or season round there is one lap. */
export const lapsAt = (track, laps) => (track === 'eifel' ? 1 : laps);

export const createSeason = ({ tracks, car, skill, laps, minutes = 0, wet, field = 9, pace = 0 }) => ({ tracks, car, skill, laps, minutes, field, wet: Boolean(wet), pace, results: [] });

/** The track of the next round to run, or null once it is all over. */
export const nextTrack = (season) => season.tracks[season.results.length] ?? null;

/**
 * The championship, leader first: `[{ name, points, places }]`, where `places` counts the firsts,
 * seconds and so on, which settle a tie on points.
 */
export function standings(season) {
  const table = new Map();
  for (const order of season.results) {
    const points = pointsFor(order.length);
    order.forEach((name, i) => {
      if (!table.has(name)) table.set(name, { name, points: 0, places: [] });
      const entry = table.get(name);
      entry.points += points[i] ?? 0;
      entry.places[i] = (entry.places[i] ?? 0) + 1;
    });
  }
  const countback = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (b[i] ?? 0) - (a[i] ?? 0);
    return 0;
  };
  const better = (a, b) => b.points - a.points || countback(a.places, b.places) || a.name.localeCompare(b.name);
  return [...table.values()].sort(better);
}

/** A stored season, if it still makes sense here, or null. Rounds still to run on a track since
 * `parked`, or that the car no longer races on, are dropped; ones already run there keep their points. */
export function restore(text, { tracks, cars, skills, fields, parked = [] }) {
  let season;
  try { season = JSON.parse(text); } catch { return null; }
  const ok = season && Array.isArray(season.tracks) && season.tracks.length > 0 && season.tracks.every((id) => tracks.includes(id) || parked.includes(id))
    && cars.includes(season.car) && skills.includes(season.skill) && season.laps >= 1 && (season.minutes === undefined || Number.isFinite(season.minutes)) // timed races came later
    && [undefined, false, true].includes(season.wet)
    && (season.field === undefined || fields.includes(season.field)) // one from before there was a choice has nine
    && (season.pace === undefined || (typeof season.pace === 'number' && Number.isFinite(season.pace))) // the field's adapted pace, from round 3 job 2
    && Array.isArray(season.results) && season.results.length <= season.tracks.length && season.results.every(Array.isArray);
  if (ok && season.pace === undefined) season.pace = 0;
  if (ok) season.tracks = season.tracks.filter((id, i) => i < season.results.length || (!parked.includes(id) && fits(id, season.car)));
  return ok && season.tracks.length ? season : null;
}
