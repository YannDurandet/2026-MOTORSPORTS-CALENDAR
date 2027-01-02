// A track's shape from above, north up (an oval lies on its side, its front stretch along the bottom): the picture on its menu card (tools/outlines.mjs) and
// the map in the corner while you drive (js/minimap.js). x is east and z south, so north comes
// out at the top. No three.js (drive/test.mjs).

/** Which way (x, z) lies on the drawing: as it is, or a quarter turn round for a `turned` track. */
export const laid = (track, x, z) => (track.turned ? [z, -x] : [x, z]);

/**
 * The lap drawn to fit a box `size` across, with `pad` round it: `d` is its SVG path, `start`
 * the point the path starts at and `fit(x, z)` where a place in the world falls on it. The box is
 * `size` both ways if `square`, or else as wide and as tall as the track needs.
 */
export function shape(track, { points = 160, size = 100, pad = 4, square = false } = {}) {
  const at = [];
  for (let i = 0; i < points; i++) {
    const f = track.frame((i / points) * track.length);
    at.push(laid(track, f.x, f.z));
  }
  const xs = at.map((p) => p[0]), zs = at.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const scale = (size - 2 * pad) / Math.max(x1 - x0, z1 - z0);
  const width = square ? size : (x1 - x0) * scale + 2 * pad, height = square ? size : (z1 - z0) * scale + 2 * pad;
  const left = (width - (x1 - x0) * scale) / 2, top = (height - (z1 - z0) * scale) / 2;
  const put = (x, z) => [left + (x - x0) * scale, top + (z - z0) * scale];
  const fit = (x, z) => put(...laid(track, x, z));
  const [first, ...rest] = at.map(([x, z]) => put(x, z).map((v) => Math.round(v * 10) / 10));
  return { width, height, fit, start: first, d: `M${first}${rest.map((p) => `L${p}`).join('')}Z` };
}
