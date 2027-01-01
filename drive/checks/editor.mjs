// The drawing board's choices reach the road: it keeps to a shaped curve, the start line goes where
// it is put, the bridge swaps roads, and an old drawing is built as it was. node drive/checks/editor.mjs
import assert from 'node:assert/strict';
import { trace, stamp } from '../public/js/draw.js';
import { fit, lay } from '../public/js/curve.js';

const loop = (list) => list.flatMap(([x, z], i) => {
  const [nx, nz] = list[(i + 1) % list.length], count = Math.ceil(Math.hypot(nx - x, nz - z) / 20);
  return Array.from({ length: count }, (_, k) => [x + ((nx - x) * k) / count, z + ((nz - z) * k) / count]);
});
const streets = lay(fit(loop([[-900, -500], [-300, -520], [-280, -200], [200, -210], [220, -560], [900, -480], [850, 420], [350, 440], [330, 120], [-500, 130], [-520, 480], [-880, 460]]), 8));
const eight = Array.from({ length: 300 }, (_, i) => { const t = (i / 300) * 2 * Math.PI; return [550 * Math.sin(t), 300 * Math.sin(2 * t)]; });
const build = (line, options) => {
  const made = trace(line, { ...options, scenery: false });
  assert.equal(made.error, undefined);
  return made;
};
const miss = (line, made) => Math.max(...line.map(([x, z]) => Math.min(...made.data.track.points.map((p) => Math.hypot(p[0] - x, p[2] - z)))));

const [old, fine] = [miss(streets, build(streets)), miss(streets, build(streets, { fine: true }))];
assert.ok(fine < 2.5 && fine < old / 2, `a shaped curve: the road strays ${fine.toFixed(1)} m from it (${old.toFixed(1)} m before)`);

const spot = streets[Math.floor(streets.length / 3)];
const moved = build(streets, { startAt: spot }).data.track.points[0];
assert.ok(Math.hypot(moved[0] - spot[0], moved[2] - spot[1]) < 4, 'the start line is where it was put');

const [plain, swapped] = [build(eight, { fine: true }), build(eight, { fine: true, swap: true })];
const over = (made) => made.data.track.points[made.data.crossing.over];
const [a, b] = [over(plain), over(swapped)];
assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 12, 'both cross at the same spot');
assert.notEqual(plain.data.crossing.over, swapped.data.crossing.over, 'swapped, the other road goes over');
const heights = plain.data.track.points.map((p) => p[1]);
assert.ok(Math.min(...heights) < -1.5 && Math.max(...heights) < 5, 'the lower road dips and the upper climbs less');
assert.ok(a[1] - plain.data.track.points[plain.data.crossing.under][1] > 6, 'headroom under the bridge');

assert.equal(stamp(streets), stamp(streets, { fine: false, swap: false, startAt: undefined }), 'an old drawing keeps its records');
assert.equal(new Set([{}, { fine: true }, { swap: true }, { startAt: spot }].map((o) => stamp(streets, o))).size, 4, 'another road, other records');
console.log(`ok: the road strays ${fine.toFixed(1)} m from a shaped curve (${old.toFixed(1)} m before); start line, bridge swap and dip hold`);
