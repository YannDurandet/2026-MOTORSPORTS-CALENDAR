/**
 * social-gradients.mjs: backgrounds in the style of the Next Big Thing banners
 * (glowing colours, horizontal slices, woven grain), drawn by code for races
 * that have no artwork of their own. Used by social.mjs.
 *
 * To add a look, add a line to PALETTES: dark, main, accent, glow.
 * `npm run social -- --gradients` draws them all on one sheet.
 */

export const PALETTES = {
  dusk:    ['#1a1038', '#6b2a66', '#ff6a00', '#ffc21a'],
  lagoon:  ['#06283d', '#0f7fb5', '#22c1c3', '#ffd76a'],
  neon:    ['#12063a', '#5a10e0', '#ff2d95', '#22e0ff'],
  ember:   ['#250606', '#a3121f', '#ff4b1f', '#ffb000'],
  forest:  ['#04211a', '#0f6b4a', '#3fbf6b', '#f2d24a'],
  aurora:  ['#050d2b', '#0b5f7a', '#1fd6a0', '#8a5cff'],
  ice:     ['#07162e', '#1d4f91', '#6db8f2', '#d8efff'],
  desert:  ['#2b120b', '#a64b22', '#e8963a', '#ffe2a0'],
  sakura:  ['#15161f', '#7a2350', '#f05c9d', '#ffd0e4'],
  racing:  ['#02150f', '#0a4a35', '#138a5e', '#f4efe0'],
  royal:   ['#060a2c', '#1431a8', '#2f6bff', '#ff4d5e'],
  storm:   ['#0b0f16', '#2b3645', '#6d8096', '#ff7a1a'],
  orchid:  ['#1b0730', '#7120a8', '#d14be0', '#ffb36b'],
  papaya:  ['#101820', '#c04a00', '#ff8000', '#47c7fc'],
  reef:    ['#04262e', '#00857c', '#ff6f61', '#ffd5a8'],
  midnight:['#03050f', '#0c1f5c', '#1457ff', '#ff2fa8'],
};
const SHAPES = ['sweep', 'glow', 'split', 'beam', 'twin'];

const rgb = (hex) => hex.match(/\w\w/g).map((h) => (parseInt(h, 16) / 255) ** 2);   // squared: mixes without going muddy
const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const hash = (text) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };

const LATTICE = Float32Array.from({ length: 65536 }, (_, i) => hash(`n${i}`) / 4294967296);
const dot = (x, y) => LATTICE[((y & 255) << 8) | (x & 255)];
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const top = dot(xi, yi) + (dot(xi + 1, yi) - dot(xi, yi)) * u, low = dot(xi, yi + 1) + (dot(xi + 1, yi + 1) - dot(xi, yi + 1)) * u;
  return top + (low - top) * v;
}

/** The same race always gets the same background. */
export const gradientFor = (key) => Object.keys(PALETTES)[hash(key) % Object.keys(PALETTES).length];

/** Raw RGB pixels, ready for sharp(data, { raw: info }). */
export function gradient(width, height, name, key = name) {
  const [dark, main, accent, glow] = PALETTES[name].map(rgb);
  const seed = hash(`${key}/shape`), shape = SHAPES[seed % SHAPES.length], flip = (seed >>> 8) & 1, offset = ((seed >>> 9) % 100) / 100;
  const data = Buffer.alloc(width * height * 3), unit = 450 / height, c = [0, 0, 0];
  const mix = (to, k) => { for (let i = 0; i < 3; i++) c[i] += (to[i] - c[i]) * k; };
  const blob = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);

  for (let py = 0; py < height; py++) for (let px = 0, at = py * width * 3; px < width; px++, at += 3) {
    const gx = px * unit, gy = py * unit;                 // texture keeps its size whatever the format
    const fibre = noise(gx / 15 + noise(gx / 90, gy / 40) * 3, gy / 1.7 + Math.sin(gx / 60) * 2.2);
    const grain = dot(Math.floor(gx * 1.3) * 7 + py, Math.floor(gy * 1.3) * 13 + (px >> 8));
    // Four slices, each showing the picture again a little further along.
    const row = py / height, slice = Math.floor((row + 0.1) / 0.3), inside = (row + 0.1) / 0.3 - slice;
    const y = 0.12 + inside * 0.62 + slice * 0.07 + (grain - 0.5) * 0.05;
    let x = px / width + (grain - 0.5) * 0.05 + (fibre - 0.5) * 0.02;
    if (flip) x = 1 - x;

    c[0] = dark[0]; c[1] = dark[1]; c[2] = dark[2];
    if (shape === 'sweep') {
      const t = x + y * 0.25 - 0.1;
      mix(main, smooth(0, 0.5, t)); mix(accent, smooth(0.4, 0.85, t)); mix(glow, 0.9 * blob(x, y, 0.9, 0.2 + offset * 0.5, 0.2, 0.35));
    } else if (shape === 'glow') {
      mix(main, 0.75 * smooth(0, 0.7, x)); mix(accent, blob(x, y, 0.68, 0.45, 0.3, 0.45)); mix(glow, 0.95 * blob(x, y, 0.72, 0.45, 0.13, 0.22));
    } else if (shape === 'split') {
      const edge = x + (y - 0.4) * 0.45;
      mix(main, 0.35 + 0.65 * smooth(0, 0.5, edge)); mix(accent, smooth(0.52, 0.62, edge)); mix(glow, smooth(0.6, 1, edge) * (0.5 + 0.4 * offset)); mix(dark, 0.7 * blob(edge, 0, 0.5, 0, 0.09, 1));
    } else if (shape === 'beam') {
      const line = x + (y - 0.4) * 0.8 - 0.62 - offset * 0.1;
      mix(main, smooth(-0.1, 0.9, x)); mix(accent, 0.9 * Math.exp(-((line / 0.13) ** 2))); mix(glow, 0.95 * Math.exp(-((line / 0.035) ** 2)));
    } else {
      mix(main, 0.55 * blob(x, y, 0.5, 0.4, 0.6, 0.8)); mix(accent, blob(x, y, 0.12, 0.35 + offset * 0.2, 0.22, 0.4)); mix(glow, 0.9 * blob(x, y, 0.88, 0.5 - offset * 0.2, 0.17, 0.4));
    }
    const light = 0.82 + fibre * 0.26 + (grain - 0.5) * 0.2;
    for (let i = 0; i < 3; i++) data[at + i] = Math.min(255, Math.sqrt(c[i]) * light * 255);
  }
  return { data, info: { width, height, channels: 3 } };
}
