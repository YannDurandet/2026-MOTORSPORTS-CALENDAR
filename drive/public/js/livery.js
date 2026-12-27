// Your own paint, number and name on the car. Only what you have changed is kept: the rest is the
// theme's, so the standard car stays white in light mode and near white in dark. No three.js.

export const TEAMS = { dord: 'DORD', drndt: 'DRNDT Studio', vantage: 'Vantage' }; // names in sponsors.js

export const PRESETS = [
  ['DORD', {}],
  ['Night', { body: '#0b0d14', accent: '#f5f5f5' }],
  ['DRNDT', { body: '#f5f5f5', accent: '#0b0d14', team: 'drndt' }],
  ['Vantage', { body: '#031d2f', accent: '#ece7d4', team: 'vantage' }],
  ['Papaya', { body: '#ff7a1a', accent: '#12182b' }],
  ['Sunflower', { body: '#f4c20d', accent: '#12182b' }],
  ['Racing green', { body: '#0f5a43', accent: '#ece7d4' }],
  ['Rosso', { body: '#c4161c', accent: '#f5f5f5' }],
  ['Violet', { body: '#7b3ff2', accent: '#ffffff' }],
  ['Sky', { body: '#8fd3f4', accent: '#ff7a1a' }],
];

const COLOUR = /^#[0-9a-f]{6}$/i;

/** The parts of `from` that are fit to paint with: {body?, accent?, team?, number?}. */
export function cleanPaint(from) {
  const paint = {};
  if (COLOUR.test(from?.body)) paint.body = from.body.toLowerCase();
  if (COLOUR.test(from?.accent)) paint.accent = from.accent.toLowerCase();
  if (Object.hasOwn(TEAMS, from?.team ?? '')) paint.team = from.team;
  if (/^\d{1,2}$/.test(from?.number ?? '')) paint.number = String(Number(from.number));
  return paint;
}

export function readPaint(text) {
  try { return cleanPaint(JSON.parse(text)); } catch { return {}; }
}

/** A palette (theme.js) with your car's colours in place of the theme's. */
export function painted(palette, paint) {
  const car = { ...palette.car, ...paint };
  if (paint.accent) car.hub = car.helmet = paint.accent; // the wheel rims and your helmet follow
  return { ...palette, car };
}

/** The preset these colours are, whatever the number, or -1. */
export function presetOf(paint) {
  return PRESETS.findIndex(([, p]) => p.body === paint.body && p.accent === paint.accent && p.team === paint.team);
}
