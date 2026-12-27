// A season: a race on every track of the menu, one after the other, for points. It is plain data,
// so it can be kept between visits and tested (drive/test.mjs).

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2];

/** A season about to start over `tracks`, in one car, against one level of rivals, dry or wet. */
export const createSeason = ({ tracks, car, skill, laps, wet }) => ({ tracks, car, skill, laps, wet: Boolean(wet), results: [] });

/** The track of the next round to run, or null once it is all over. */
export const nextTrack = (season) => season.tracks[season.results.length] ?? null;

/**
 * The championship, leader first: `[{ name, points, places }]`, where `places` counts the firsts,
 * seconds and so on, which settle a tie on points.
 */
export function standings(season) {
  const table = new Map();
  for (const order of season.results) {
    order.forEach((name, i) => {
      if (!table.has(name)) table.set(name, { name, points: 0, places: Array(POINTS.length).fill(0) });
      const entry = table.get(name);
      entry.points += POINTS[i] ?? 0;
      entry.places[i]++;
    });
  }
  const better = (a, b) => b.points - a.points
    || a.places.reduce((found, n, i) => found || b.places[i] - n, 0)
    || a.name.localeCompare(b.name);
  return [...table.values()].sort(better);
}

/** A stored season, if it still makes sense here, or null. */
export function restore(text, { tracks, cars, skills }) {
  let season;
  try { season = JSON.parse(text); } catch { return null; }
  const ok = season && Array.isArray(season.tracks) && season.tracks.length > 0 && season.tracks.every((id) => tracks.includes(id))
    && cars.includes(season.car) && skills.includes(season.skill) && season.laps >= 1
    && [undefined, false, true].includes(season.wet)
    && Array.isArray(season.results) && season.results.length <= season.tracks.length && season.results.every(Array.isArray);
  return ok ? season : null;
}
