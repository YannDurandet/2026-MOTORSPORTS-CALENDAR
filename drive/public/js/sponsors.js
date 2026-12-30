// The names on the barriers and the cars, each in its own colours.
import { LOGO_BOX, LOGO_PATH } from './logo.js';
import { DRNDT_BOX, DRNDT_PATHS } from './drndt.js';
import { VANTAGE_BOX, VANTAGE_PATH } from './vantage.js';

export const SPONSORS = {
  dord: { box: LOGO_BOX, paths: [[LOGO_PATH, 'evenodd']], bg: '#1556f2', ink: '#ffffff', tall: 0.66 },
  drndt: { box: DRNDT_BOX, paths: DRNDT_PATHS, bg: '#f5f5f5', ink: '#0b0d14', tall: 0.66 },
  vantage: { box: VANTAGE_BOX, paths: [[VANTAGE_PATH, 'evenodd']], bg: '#031d2f', ink: '#ece7d4', tall: 0.82 },
};

/** Draws a sponsor's name in `ink`, as large as it goes in the box given and in its middle. */
export function stamp(ctx, { box: [bx, by, bw, bh], paths }, ink, x, y, w, h) {
  const k = Math.min(w / bw, h / bh);
  ctx.save();
  ctx.translate(x + (w - bw * k) / 2 - bx * k, y + (h - bh * k) / 2 - by * k);
  ctx.scale(k, k);
  ctx.fillStyle = ink;
  for (const [path, rule] of paths) ctx.fill(new Path2D(path), rule);
  ctx.restore();
}
