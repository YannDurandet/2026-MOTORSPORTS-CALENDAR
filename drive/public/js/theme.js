// DORD's white and blue for the 3D world. The HUD's colours are in style.css.
export const PALETTES = {
  dark: {
    sky: '#4f83e0', fog: '#a9c4f0', hemiSky: '#c6d3ff', hemiGround: '#38478f',
    ground: '#0a1b5c', grid: '#1a3796', bank: '#10266f',
    asphalt: '#182a66', apron: '#111f52', line: '#e8eeff', yellow: '#ffd23f', flat: '#33488f',
    kerbA: '#f5f5f5', kerbB: '#1556f2',
    wallA: '#cdd8f8', wallB: '#aebdec', stripe: '#1556f2', fence: '#8ba8ff', post: '#9bb2f0',
    boardA: { bg: '#1556f2', ink: '#f5f5f5' }, panel: '#c9d1ea',
    check: ['#f5f5f5', '#0a1030'], gantry: '#dfe7ff',
    sea: '#06144a', island: '#0a2474',
    wall: '#2551d6', glass: '#0b1f6b', lit: '#a9c0ff', roof: '#1b3ca8',
    plaster: '#6f8ee8', timber: '#0b1a55', slate: '#10247a', stone: '#6c88e8', hill: '#0a2268',
    tunnel: '#16296b', ceiling: '#0a1442', lamp: '#d6e4ff', retaining: '#8ea0d8',
    car: { body: '#f5f5f5', accent: '#1556f2', dark: '#0b1230', tyre: '#070c22', hub: '#5b83ff', helmet: '#5b83ff', ghost: '#a9c4ff' },
    line: { go: '#35c8ff', stop: '#ff3b4a' },
    runoff: { a: '#1a44b8', b: '#b9c9f5' },
    tyres: { wall: '#080d22', capA: '#1556f2', capB: '#e8eeff' },
    portland: '#c3cff5', portlandShade: '#7f92cc', dome: '#2f6bf0', tree: '#186a78', trunk: '#27304d', lawn: '#0c3f60', gravel: '#484c66',
    trim: '#cfd8f4', paints: ['#4a67bd', '#6d5aa6', '#3f7f9c', '#8a5f86', '#8290cc', '#3b5c92'],
    bridge: '#d0603f', silver: '#aebbe4', concrete: '#6f7fb4', headland: '#14306e', rock: '#3a4676', cream: '#d9def2', clockface: '#f5f5f5', hands: '#0b1230',
    brick: '#8c3f52', mortar: '#3c2a52', hedge: '#1d6a6e', bloom: '#d78ae0', rail: '#0a1030', cablecar: '#9c3346', lantern: '#e0434f', gold: '#ffd23f',
    ochre: '#a8977a', rose: '#a57c9c', pale: '#4f78e0', azul: '#1b46c0', tile: '#7b4663', rust: '#d0485e', sandstone: '#8d93b4', wave: '#2a3f8f',
  },
  light: {
    sky: '#9dbbff', fog: '#edf2fc', hemiSky: '#ffffff', hemiGround: '#aab8da',
    ground: '#e4eaf6', grid: '#c6d4ee', bank: '#d3ddef',
    asphalt: '#2e3a5c', apron: '#47547d', line: '#ffffff', yellow: '#ffd23f', flat: '#8491b8',
    kerbA: '#ffffff', kerbB: '#1556f2',
    wallA: '#ffffff', wallB: '#dfe6f6', stripe: '#1556f2', fence: '#5b6b94', post: '#7d8db5',
    boardA: { bg: '#1556f2', ink: '#ffffff' }, panel: '#ffffff',
    check: ['#ffffff', '#1b2433'], gantry: '#1556f2',
    sea: '#86a6ee', island: '#a9bdec',
    wall: '#ffffff', glass: '#94b0f4', lit: '#1556f2', roof: '#dde5f6',
    plaster: '#ffffff', timber: '#2b4585', slate: '#54669a', stone: '#f1f3fa', hill: '#8fa6dc',
    tunnel: '#7383b0', ceiling: '#46537a', lamp: '#f4f8ff', retaining: '#c3cde8',
    car: { body: '#ffffff', accent: '#1556f2', dark: '#1b2433', tyre: '#141b2d', hub: '#1556f2', helmet: '#1556f2', ghost: '#2a6bff' },
    line: { go: '#3fc4ff', stop: '#ff2a3a' },
    runoff: { a: '#1556f2', b: '#f0f4ff' },
    tyres: { wall: '#1b2433', capA: '#1556f2', capB: '#ffffff' },
    portland: '#eef1f9', portlandShade: '#bac5e0', dome: '#4a7ae8', tree: '#6ea394', trunk: '#66708c', lawn: '#cfe7dd', gravel: '#d8ceb6',
    trim: '#ffffff', paints: ['#fbfaf6', '#bcd2fb', '#f3cdb8', '#c5e3d2', '#f4e6ad', '#d9ccef'],
    bridge: '#d9552f', silver: '#c2cbdd', concrete: '#bcc3d4', headland: '#8aa79c', rock: '#a9a596', cream: '#f4efe0', clockface: '#ffffff', hands: '#1b2433',
    brick: '#b4594c', mortar: '#e0cfc6', hedge: '#5c9a72', bloom: '#e06aa8', rail: '#5d6680', cablecar: '#9c2f35', lantern: '#d8343c', gold: '#f0b429',
    ochre: '#f4d58c', rose: '#efbcb0', pale: '#bcd2f8', azul: '#2f66e0', tile: '#c96f52', rust: '#cf4434', sandstone: '#d9cdb4', wave: '#5a6896',
  },
};

// Rain over any of them, DORD's or a track's own: the sky and the mist turn grey, the light drops
// and everything underfoot goes darker. The road's mirror takes `sheen`, the drops `rain`.
const OVERCAST = { dark: { grey: '#27304f', road: 0.7, ground: 0.8, rain: '#b4c2ea' }, light: { grey: '#8e9ab8', road: 0.68, ground: 0.86, rain: '#68769e' } };
const channels = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const mix = (from, to, t) => {
  const end = channels(to);
  return `#${channels(from).map((v, i) => Math.round(v + (end[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
export function rainy(p, theme) {
  const { grey, road, ground, rain } = OVERCAST[theme];
  const wet = { ...p, sky: mix(p.sky, grey, 0.65), fog: mix(p.fog, grey, 0.55), hemiSky: mix(p.hemiSky, grey, 0.25), rain };
  wet.sheen = mix(wet.fog, '#ffffff', theme === 'dark' ? 0.2 : 0.12);
  for (const key of ['asphalt', 'apron', 'flat']) wet[key] = mix(p[key], '#000000', 1 - road);
  for (const key of ['ground', 'grid', 'bank', 'lawn', 'gravel', 'sea', 'island']) wet[key] = mix(p[key], '#000000', 1 - ground);
  return wet;
}

// The golden hour: the light theme's day under a low sun (world.js draws it). Everything is warmed
// and shaded a little violet, the sky runs from dusk blue to an orange horizon and windows light up.
const GOLDEN = {
  sky: '#41509f', fog: '#f5ab7c', hemiSky: '#ffd6ae', hemiGround: '#77537c', lamp: '#ffd58c', lit: '#ffbf66',
  sea: '#7a5d9e', hill: '#7b5a86', headland: '#6d5a72', sun: '#ffb765', night: 0.65,
};
const AS_THEY_ARE = ['car', 'line', 'boardA']; // your paint, the racing line and DORD's boards
const WARMTH = [1, 0.87, 0.8]; // how much of red, green and blue the low sun leaves
const warm = (colour) => `#${channels(mix(colour, '#7a4a7c', 0.07)).map((v, i) => Math.round(v * WARMTH[i]).toString(16).padStart(2, '0')).join('')}`;
const graded = (value) => (typeof value === 'string' && value.startsWith('#') ? warm(value)
  : Array.isArray(value) ? value.map(graded)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, AS_THEY_ARE.includes(key) ? v : graded(v)]))
      : value);
/** `p` is the light theme's palette, or a track's laid over it. */
export const golden = (p) => ({ ...graded(p), ...GOLDEN });

// Night: the dark theme's world under a black sky, its street lamps lit (js/night.js), windows on
// and headlights. Everything is dimmed except what gives light and what you steer by.
const MOONLIT = {
  sky: '#01030d', fog: '#081146', hemiSky: '#7f8fd8', hemiGround: '#1a2458', lamp: '#fff0d0', lit: '#ffd58a',
  night: 1, lamps: 1,
};
const STILL_BRIGHT = [...AS_THEY_ARE, 'yellow', 'kerbA', 'kerbB'];
const dim = (value) => (typeof value === 'string' && value.startsWith('#') ? mix(value, '#01020a', 0.45)
  : Array.isArray(value) ? value.map(dim)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, STILL_BRIGHT.includes(key) ? v : dim(v)]))
      : value);
/** `p` is the dark theme's palette, or a track's laid over it. */
export const moonlit = (p) => ({ ...dim(p), ...MOONLIT });

const KEY = 'dord-drive.theme';
const system = () => (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

/** The stored choice if there is one, else the computer's setting. */
export function preferredTheme() {
  let stored = null;
  try { stored = localStorage.getItem(KEY); } catch { /* storage off */ }
  return stored === 'light' || stored === 'dark' ? stored : system();
}

export function saveTheme(theme) {
  try {
    if (theme === system()) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch { /* storage off */ }
}
