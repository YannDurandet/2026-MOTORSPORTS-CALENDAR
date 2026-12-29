// Queue round 3, job 12 — new laps. `node drive/checks/job12.mjs london sanfrancisco tokyo rio`
// Each rebuilt city lap must have at least 14 real corners (turn angle >= 0.5 rad) and no
// straight over 900 m between corners. Writes a top-down PNG per city into drive/checks/.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { makeStreetTrack } from '../public/js/track.js';
import { TRACKS } from '../public/js/tracks.js';

const cities = process.argv.slice(2);
assert.ok(cities.length >= 1, 'give the cities to check');

for (const id of cities) {
  const t = makeStreetTrack(JSON.parse(readFileSync(new URL(`../public/${TRACKS[id].data}`, import.meta.url))));
  const real = t.corners.filter((c) => c.angle >= 0.5);
  // gap along the lap from the end of one corner to the start of the next
  const gaps = [];
  for (let i = 0; i < t.corners.length; i++) {
    const a = t.corners[i], b = t.corners[(i + 1) % t.corners.length];
    gaps.push((b.from - a.to + t.length) % t.length);
  }
  const maxGap = Math.max(...gaps);
  console.log(`  ${id}: ${Math.round(t.length)} m, ${t.corners.length} corners (${real.length} real), longest straight ${Math.round(maxGap)} m`);
  assert.ok(real.length >= 14, `${id}: only ${real.length} real corners`);
  assert.ok(maxGap <= 900, `${id}: straight of ${Math.round(maxGap)} m over 900 m`);

  // top-down PNG for Yann: the centre line, north up
  const pts = [];
  for (let s = 0; s < t.length; s += 2) pts.push(t.frame(s));
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const W = 900, H = Math.round((z1 - z0) / (x1 - x0) * W);
  const sc = W / (x1 - x0);
  const px = (p) => [Math.round((p.x - x0) * sc), Math.round((p.z - z0) * sc)];
  // minimal PNG writer (truecolour, no filter)
  const raw = Buffer.alloc((W * 3 + 1) * H);
  const bg = [24, 28, 34], fg = [235, 200, 60];
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const o = y * (W * 3 + 1) + 1 + x * 3;
      raw[o] = bg[0]; raw[o + 1] = bg[1]; raw[o + 2] = bg[2];
    }
  }
  const line = (a, b, c) => {
    const [x0a, y0a] = a, [x1a, y1a] = b;
    const n = Math.max(Math.abs(x1a - x0a), Math.abs(y1a - y0a), 1);
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0a + (x1a - x0a) * i / n), y = Math.round(y0a + (y1a - y0a) * i / n);
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const o = yy * (W * 3 + 1) + 1 + xx * 3;
        raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
      }
    }
  };
  for (let i = 0; i < pts.length; i++) line(px(pts[i]), px(pts[(i + 1) % pts.length]), fg);
  const start = px(pts[0]);
  line([start[0] - 6, start[1] - 6], [start[0] + 6, start[1] + 6], [80, 220, 120]);
  line([start[0] - 6, start[1] + 6], [start[0] + 6, start[1] - 6], [80, 220, 120]);
  // PNG encode
  const zlib = await import('node:zlib');
  const crcTable = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolour
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(`./${id}-lap.png`, import.meta.url), png);
  console.log(`  wrote drive/checks/${id}-lap.png`);
}
console.log('job 12 ok');
