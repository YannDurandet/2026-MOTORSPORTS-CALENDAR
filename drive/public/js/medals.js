// Lap medals: the times to chase on each track, in each car. They are shares of the pilot's best
// lap there, dry and wet (data/medals.json, written by tools/medals.mjs). No three.js (drive/test.mjs).

const SHARES = [['gold', 1.01], ['silver', 1.04], ['bronze', 1.1]];

/** `[{ name, time }]`, gold first, for a pilot's lap of `base` seconds. */
export const targets = (base) => SHARES.map(([name, share]) => ({ name, time: Math.round(base * share * 10) / 10 }));

/** The medal a lap of `time` is worth, or null. */
export const medalFor = (time, base) => (time && base ? targets(base).find((t) => time <= t.time)?.name ?? null : null);

/** The next one to go for with a best lap of `best` (or none yet): null once it is gold. */
export const nextTarget = (best, base) => targets(base).reverse().find((t) => !best || best > t.time) ?? null;

export const nameOf = (medal) => `${medal[0].toUpperCase()}${medal.slice(1)}`;
