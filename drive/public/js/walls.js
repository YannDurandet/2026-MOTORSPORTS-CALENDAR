// Where two of the map's outlines run along the same wall and face the same way (a tower and the
// block it stands in, say), the graphics card cannot tell which is in front and the wall flickers.
// This says how far to bring each building proud of the ones before it. Free of three.js, for
// drive/test.mjs.

export const PROUD = 0.04; // metres between one wall and the next in front of it
const CELL = 20; // metres
const NEAR = 0.12; // walls closer than this lie on top of one another

/** For buildings as the track data holds them, [base, height, [x, z, x, z, ...]], a number each. */
export function proudWalls(buildings) {
  const levels = new Uint8Array(buildings.length);
  const cells = new Map(); // cell -> walls of the buildings already placed
  buildings.forEach(([base, height, ring], i) => {
    let area = 0;
    for (let k = 0; k < ring.length; k += 2) area += ring[k] * ring[(k + 3) % ring.length] - ring[(k + 2) % ring.length] * ring[k + 1];
    const way = area > 0 ? 1 : -1; // which side of a wall is outside depends on how the outline runs
    const walls = [], taken = new Set();
    for (let k = 0; k < ring.length; k += 2) {
      const x = ring[k], z = ring[k + 1], dx = ring[(k + 2) % ring.length] - x, dz = ring[(k + 3) % ring.length] - z;
      const long = Math.hypot(dx, dz);
      if (long < 0.5) continue;
      const ux = dx / long, uz = dz / long;
      const wall = { i, x, z, dx, dz, long, ux, uz, nx: way * uz, nz: -way * ux, y0: base, y1: base + height };
      const keys = [];
      for (let gx = Math.floor(Math.min(x, x + dx) / CELL); gx <= Math.floor(Math.max(x, x + dx) / CELL); gx++) {
        for (let gz = Math.floor(Math.min(z, z + dz) / CELL); gz <= Math.floor(Math.max(z, z + dz) / CELL); gz++) keys.push(`${gx},${gz}`);
      }
      for (const key of keys) {
        for (const other of cells.get(key) ?? []) if (covers(wall, other)) taken.add(levels[other.i]);
      }
      walls.push([wall, keys]);
    }
    let level = 0;
    while (taken.has(level)) level++;
    levels[i] = level;
    for (const [wall, keys] of walls) {
      for (const key of keys) {
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(wall);
      }
    }
  });
  return Array.from(levels, (level) => level * PROUD);
}

// Whether two walls face the same way, in the same place, over more than a corner of each other.
function covers(a, b) {
  if (a.nx * b.nx + a.nz * b.nz < 0.999) return false;
  if (Math.abs((b.x - a.x) * a.nx + (b.z - a.z) * a.nz) > NEAR) return false;
  const from = (b.x - a.x) * a.ux + (b.z - a.z) * a.uz, to = from + b.dx * a.ux + b.dz * a.uz;
  const along = Math.min(a.long, Math.max(from, to)) - Math.max(0, Math.min(from, to));
  return along > 0.5 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5;
}
