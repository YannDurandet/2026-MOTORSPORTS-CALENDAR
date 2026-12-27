// The Tokyo lap's colours, laid over theme.js's while it is on: night in dark mode, a violet dusk
// with the lamps already on in light mode. No three.js, so tracks.js can carry it into Node.
// `night` is how strongly the lamps, halos and reflections glow (js/tokyo.js).
export const TOKYO_PALETTE = {
  dark: {
    sky: '#02030f', fog: '#1d1650', hemiSky: '#b9c2ff', hemiGround: '#3b2a72',
    ground: '#090c26', grid: '#151d55', lawn: '#082428', asphalt: '#171c3a', apron: '#10142c',
    wallA: '#c2cbee', wallB: '#4a5488', stripe: '#1556f2', fence: '#7d94f0', post: '#8796cc', panel: '#c2c9e4',
    gantry: '#dfe7ff', sea: '#070a26', retaining: '#33385e', tree: '#10403a', trunk: '#1d2140', hill: '#0d1040',
    lamp: '#ffe2ad',
    night: 1,
    // buildings: walls, unlit glass, warm, cool and shop light
    tkWall: '#161b44', tkWallAlt: '#22204c', tkGlass: '#0b1036', tkWarm: '#ffd28a', tkCool: '#cfe6ff', tkShop: '#fff0d0',
    tkRoof: '#0b0d28', tkRed: '#d8432c', tkRedDeep: '#8c2a22', tkTile: '#1d3138', tkStone: '#8f8aa8', tkCream: '#6d6890',
    tkWood: '#3a1d20', tkSakura: '#d77fb4', tkTower: '#ff7a24', tkTowerAlt: '#ff9a3c', tkTowerBand: '#ffd9a0', tkConcrete: '#3b3f66',
    tkFuji: '#151040', tkSnow: '#5b5a94', tkSkytree: '#8fb4ff', tkWater: '#24367a',
  },
  light: {
    sky: '#6f7fd8', fog: '#f1cfd9', hemiSky: '#fff3ee', hemiGround: '#9e93c4',
    ground: '#d8d0e4', grid: '#bcb3d6', lawn: '#bcd6cc', asphalt: '#373a5e', apron: '#4d5076',
    wallA: '#fdf7ff', wallB: '#cfc6e2', stripe: '#1556f2', fence: '#5f5c92', post: '#7a76a8', panel: '#ffffff',
    gantry: '#1556f2', sea: '#7b7fc4', retaining: '#b7aecb', tree: '#4f8274', trunk: '#5c5578', hill: '#9d8fc0',
    lamp: '#fff0c8',
    night: 0.3,
    tkWall: '#cfc6e4', tkWallAlt: '#e9d9e4', tkGlass: '#5f66a8', tkWarm: '#ffdf9e', tkCool: '#f0f8ff', tkShop: '#ffe9bf',
    tkRoof: '#a79fc6', tkRed: '#d8442e', tkRedDeep: '#a8342a', tkTile: '#45606a', tkStone: '#b9b0c6', tkCream: '#efe4dc',
    tkWood: '#6d3b35', tkSakura: '#ffb3d2', tkTower: '#e8501f', tkTowerAlt: '#fff4ec', tkTowerBand: '#fff4ec', tkConcrete: '#bdb6d0',
    tkFuji: '#6d67ac', tkSnow: '#fbeaf0', tkSkytree: '#8d8fc8', tkWater: '#9a9ada',
  },
};
