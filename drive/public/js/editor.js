// The drawing board: draw a loop with the mouse or a finger, shape it by its points and their
// handles (curve.js), see the circuit it makes (draw.js) and drive it. Positions are in metres,
// x east and z south.
import { trace, cutTail } from './draw.js';
import { fit, lay, nearest, split, remove, move, pull } from './curve.js';

const WIDE = [2300, 1500], TALL = [1300, 2100]; // m, the least the board holds each way to begin with
const CLOSEST = 5, FURTHEST = 0.02; // px a metre: as far in and out as it zooms
const HELP = 'Draw a loop with your mouse or finger. It closes by itself. Scroll or pinch out for a long one.';
const MAP_HELP = 'Set how far across the picture is, then draw over the streets you want.';
const ACROSS = 2000; // m, what a picture is taken to cover until you say (down to 50: a kart track's photo)
const SCENERY = 9000; // m of lap: past this the board leaves out the woods and buildings, which are slow to make
const GRAB = { mouse: 10, pen: 14, touch: 22 }; // px: how near counts as on it
const STUB = 28; // px: the least a handle is drawn at, so a short one can be told from its point

export function createEditor({ onDrive, onClose }) {
  const $ = (id) => document.getElementById(id);
  const root = $('editor'), canvas = $('sketch'), ctx = canvas.getContext('2d'), say = $('sketch-say'), go = $('sketch-drive');
  const options = { city: false, hills: false, kart: false };
  let points = []; // the curve (curve.js): empty until something is drawn
  let line = []; // what the track is built from: the curve laid out, or a saved line not shaped yet
  let own = false; // whether `line` is the curve laid out
  let picked = null; // the point whose handles show
  let past = []; // what undo goes back to
  let made = null, building = 0, later = 0;
  // where the board is looking: px a metre, and the spot at its middle
  const view = { scale: 1, x: 0, z: 0 };
  let moved = false; // zoomed or slid by hand
  let gesture = null; // what the pointer is doing
  const pointers = new Map(); // every finger down: id -> [x, y] on the board
  // a picture to trace over (a screenshot of a map): {bitmap, across} with `across` its width in
  // metres. It stays on this computer and is forgotten with the page.
  let map = null;

  // the part of the board between the two panels: [top, height]
  function free() {
    const head = root.querySelector('.sketch-head'), bar = root.querySelector('.sketch-bar');
    const top = head.offsetTop + head.offsetHeight, height = bar.offsetTop - top;
    return height > 120 ? [top, height] : [0, canvas.clientHeight];
  }
  const middle = () => {
    const [top, room] = free();
    return [canvas.clientWidth / 2, top + room / 2];
  };
  const toScreen = (x, z, [cx, cy] = middle()) => [cx + (x - view.x) * view.scale, cy + (z - view.z) * view.scale];
  const toMetres = (sx, sy, [cx, cy] = middle()) => [Math.round((view.x + (sx - cx) / view.scale) * 10) / 10, Math.round((view.z + (sy - cy) / view.scale) * 10) / 10];
  const lengthOf = (list, closed = false) => list.reduce((sum, [x, z], i) => {
    const next = list[i + 1] ?? (closed ? list[0] : null);
    return next ? sum + Math.hypot(next[0] - x, next[1] - z) : sum;
  }, 0);
  const km = (metres) => `${(metres / 1000).toFixed(metres < 10000 ? 2 : 1)} km`;
  const tell = (text, bad = false) => {
    say.textContent = text;
    say.classList.toggle('bad', bad);
  };

  // the picture's size on the screen: as big as there is room for
  function fitted() {
    const k = Math.min(canvas.clientWidth / map.bitmap.width, free()[1] / map.bitmap.height) * 0.96;
    return [map.bitmap.width * k, map.bitmap.height * k];
  }

  /** Looks at all of what there is: the picture, the drawing, or an empty board. */
  function frame() {
    const width = canvas.clientWidth, [, room] = free(), height = canvas.clientHeight;
    if (!width) return;
    const [across, down] = width >= height ? WIDE : TALL, usual = Math.min(width / across, room / down);
    Object.assign(view, { scale: usual, x: 0, z: 0 });
    if (map) view.scale = fitted()[0] / map.across;
    else if (line.length > 2) {
      const xs = line.map((p) => p[0]), zs = line.map((p) => p[1]);
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      view.scale = Math.min((width * 0.86) / (right - left || 1), (room * 0.86) / (bottom - top || 1), usual * 2);
      [view.x, view.z] = [(left + right) / 2, (top + bottom) / 2];
    }
    moved = false;
  }

  // after a slide or a zoom: the drawing never leaves the screen altogether
  function hold() {
    if (map || !line.length) return;
    const wide = Math.max(1, canvas.clientWidth / 2 - 60) / view.scale, deep = Math.max(1, canvas.clientHeight / 2 - 120) / view.scale;
    const out = ([x, z]) => Math.max(Math.abs(x - view.x) / wide, Math.abs(z - view.z) / deep);
    const near = line.reduce((best, p) => (out(p) < out(best) ? p : best));
    if (out(near) <= 1) return;
    view.x = near[0] - Math.min(wide, Math.max(-wide, near[0] - view.x));
    view.z = near[1] - Math.min(deep, Math.max(-deep, near[1] - view.z));
  }

  // zooms by `k` about the spot (sx, sy) on the board
  function zoom(k, sx, sy) {
    const c = middle(), [x, z] = toMetres(sx, sy, c);
    view.scale = Math.min(CLOSEST, Math.max(FURTHEST, view.scale * k));
    view.x = x - (sx - c[0]) / view.scale;
    view.z = z - (sy - c[1]) / view.scale;
    moved = true;
    hold();
  }

  /* ---- what is drawn, and undo ---- */

  const state = () => ({ points, line, own, picked });
  function remember(was = state()) {
    past.push(was);
    if (past.length > 100) past.shift();
  }
  function undo() {
    const was = past.pop();
    if (!was) return;
    const rebuild = was.line !== line;
    ({ points, line, own, picked } = was);
    if (rebuild) update();
    else {
      buttons();
      render();
    }
  }
  // the curve has changed shape: the track is built from it anew
  function shaped() {
    line = lay(points);
    own = true;
    update();
  }
  function erase() {
    if (picked === null || points.length <= 3 || gesture) return;
    remember();
    points = remove(points, picked);
    picked = null;
    shaped();
  }

  function buttons() {
    $('sketch-undo').disabled = !past.length;
    $('sketch-erase').hidden = picked === null || points.length <= 3;
  }

  /** Builds the circuit of the line as it stands, after a moment for the board to say so. */
  function update() {
    const turn = ++building;
    clearTimeout(later);
    made = null;
    go.disabled = true;
    buttons();
    if (line.length < 3) {
      tell(map ? MAP_HELP : HELP);
      return render();
    }
    tell('Building…');
    render();
    setTimeout(() => {
      if (turn !== building) return;
      // the road first, which is quick, and the woods or the buildings once you leave it be
      made = trace(line, { ...options, scenery: false });
      if (made.error) tell(made.error, true);
      else tell(`${km(made.length)} · ${made.corners ? `${made.corners} ${made.corners === 1 ? 'corner' : 'corners'}` : 'all sweepers'}${made.bridge ? ' · a bridge' : ''}. Drag a point or its handles; click the line to add one.`);
      if (!made.error) $('sketch-km').value = (made.length / 1000).toFixed(2); // the lap, to set it
      go.disabled = Boolean(made.error);
      render();
      if (!made.error && made.length < SCENERY) {
        later = setTimeout(() => {
          if (turn !== building || gesture) return;
          made = trace(line, options);
          render();
        }, 600);
      }
    }, 30);
  }

  /* ---- the board ---- */

  function render() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    const css = getComputedStyle(document.documentElement), colour = (name) => css.getPropertyValue(`--${name}`).trim();
    const c = middle(), scale = view.scale, to = (x, z) => toScreen(x, z, c);
    ctx.fillStyle = colour('bg');
    ctx.fillRect(0, 0, width, height);
    ctx.lineJoin = ctx.lineCap = 'round';
    if (map) {
      const w = map.across * scale, h = (w * map.bitmap.height) / map.bitmap.width, [x, y] = to(0, 0);
      ctx.globalAlpha = 0.6;
      ctx.drawImage(map.bitmap, x - w / 2, y - h / 2, w, h);
      ctx.globalAlpha = 1;
    }
    const path = (list, close) => {
      ctx.beginPath();
      list.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](...to(x, z)));
      if (close) ctx.closePath();
    };
    const stroke = (list, style, wide, close = false) => {
      path(list, close);
      ctx.strokeStyle = style;
      ctx.lineWidth = wide;
      ctx.stroke();
    };

    // squares of 200 m, or of 1 or 5 km from further off
    const square = [200, 1000, 5000, 25000].find((m) => m * scale >= 40) ?? 25000, [ox, oy] = to(0, 0), across = square * scale;
    ctx.strokeStyle = colour('line');
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (let x = ((ox % across) + across) % across; x < width; x += across) ctx.rect(Math.round(x) + 0.5, -1, 0, height + 2);
    for (let y = ((oy % across) + across) % across; y < height; y += across) ctx.rect(-1, Math.round(y) + 0.5, width + 2, 0);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = `600 11px ${colour('font-mono') || 'monospace'}`;
    ctx.fillStyle = colour('muted');
    ctx.fillText(`□ ${square < 1000 ? `${square} m` : `${square / 1000} km`}`, 12, height / 2);

    if (gesture?.kind === 'sketch') {
      const { list } = gesture;
      if (list.length < 2) return;
      stroke(list, colour('accent-bright'), 3);
      ctx.setLineDash([5, 7]);
      stroke([list.at(-1), list[0]], colour('muted'), 2);
      ctx.setLineDash([]);
      ctx.font = `600 13px ${colour('font-mono') || 'monospace'}`;
      ctx.fillStyle = colour('text');
      const [x, y] = to(...list.at(-1));
      ctx.fillText(km(lengthOf(list)), Math.min(width - 70, x + 14), Math.max(16, y - 12));
      return;
    }
    if (!points.length) return;

    const shaping = gesture?.dragged && (gesture.kind === 'point' || gesture.kind === 'handle');
    const curve = lay(points, Math.max(3, 6 / scale));
    if (made && !made.error && !shaping) track(made, { colour, stroke, path, to });
    else stroke(curve, colour(made?.error ? 'brake' : 'muted'), Math.max(4, 13 * scale), true);

    // the curve, its points, and the picked one's handles
    stroke(curve, colour('accent-bright'), 1.5, true);
    const dot = (x, z, r, fill) => {
      ctx.beginPath();
      ctx.arc(...to(x, z), r, 0, 2 * Math.PI);
      ctx.fillStyle = colour(fill);
      ctx.fill();
      ctx.strokeStyle = colour('accent-bright');
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    const p = points[picked];
    if (p) {
      const a = handleAt(p, 'a'), b = handleAt(p, 'b');
      stroke([a, [p.x, p.z], b], colour('strong'), 1.5);
      dot(...a, 5, 'bg');
      dot(...b, 5, 'bg');
    }
    points.forEach((q, i) => dot(q.x, q.z, i === picked ? 6 : 4.5, i === picked ? 'accent-bright' : 'bg'));
  }

  // the circuit as it was built
  function track({ data, length, bridge }, { colour, stroke, path, to }) {
    const scale = view.scale, road = data.track.points, points2 = road.map(([x, , z]) => [x, z]), n = points2.length;
    const wide = Math.max(5, (road[0][3] - data.margin) * 2 * scale);
    // what stands round it (not over a map: it would hide the streets)
    ctx.fillStyle = colour('line');
    for (const [, , ring] of map ? [] : data.buildings) {
      path(Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i], ring[2 * i + 1]]), true);
      ctx.fill();
    }
    ctx.fillStyle = colour('green');
    ctx.globalAlpha = 0.35;
    for (const [x, , z, , r] of map ? [] : data.trees) {
      ctx.beginPath();
      ctx.arc(...to(x, z), Math.max(1, r * scale), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // a strip beside the road from point `a` to point `b`, on `side`, `out` m from its middle
    const beside = (a, b, side, out) => {
      const list = [];
      for (let i = a; ; i = (i + 1) % n) {
        const p = points2[i], q = points2[(i + 1) % n], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        list.push([p[0] - ((q[1] - p[1]) / d) * side * out, p[1] + ((q[0] - p[0]) / d) * side * out]);
        if (i === b) return list;
      }
    };
    const half = road[0][3] - data.margin;
    for (const [a, b, side] of data.runoffs) stroke(beside(a, b, side, half + 7), colour('yellow'), Math.max(2, 8 * scale));
    const indexOf = (s) => Math.round((s / length) * n) % n;
    for (const mark of data.landmarks) {
      if (mark.kind === 'grandstand' || mark.kind === 'pits') stroke(beside(indexOf(mark.from), indexOf(mark.to), mark.side, road[0][3] + 12), colour(mark.kind === 'pits' ? 'muted' : 'accent'), Math.max(3, 14 * scale));
    }
    // the road, and the part of it that goes over the other
    stroke(points2, colour('text'), wide, true);
    if (bridge) {
      const [a, b] = data.bridges[0], deck = [];
      for (let i = a; ; i = (i + 1) % n) {
        deck.push(points2[i]);
        if (i === b) break;
      }
      ctx.lineCap = 'butt';
      stroke(deck, colour('bg'), wide + 6);
      stroke(deck, colour('accent-bright'), wide);
      ctx.lineCap = 'round';
    }
    // the start line, and which way round
    const [p, q] = [points2[0], points2[4]], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, f = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
    stroke([[p[0] - f[1] * half * 2.2, p[1] + f[0] * half * 2.2], [p[0] + f[1] * half * 2.2, p[1] - f[0] * half * 2.2]], colour('accent'), Math.max(4, 6 * scale));
    const nose = [p[0] + f[0] * 75, p[1] + f[1] * 75];
    stroke([[nose[0] - f[0] * 30 - f[1] * 22, nose[1] - f[1] * 30 + f[0] * 22], nose, [nose[0] - f[0] * 30 + f[1] * 22, nose[1] - f[1] * 30 - f[0] * 22]], colour('accent'), 3);
    // the corners' numbers, outside each, unless it is seen from too far off to read them
    if (scale < 0.12) return;
    ctx.font = `700 11px ${colour('font-mono') || 'monospace'}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour('muted');
    for (const [name, i] of data.places) {
      if (!name.startsWith('Turn ')) continue;
      const at = (i + 10) % n, a = points2[(at + n - 8) % n], b = points2[at], c = points2[(at + 8) % n];
      const bend = [b[0] - (a[0] + c[0]) / 2, b[1] - (a[1] + c[1]) / 2], long = Math.hypot(...bend) || 1;
      const [x, y] = to(b[0], b[1]);
      ctx.fillText(name.slice(5), x + (bend[0] / long) * (wide / 2 + 11), y + (bend[1] / long) * (wide / 2 + 11));
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!moved) frame();
    render();
  }

  /* ---- a picture to trace ---- */

  function showMap() {
    $('sketch-picture').textContent = map ? 'Remove map' : 'Trace a map';
    $('sketch-size').hidden = !map;
    if (map) $('sketch-across').textContent = `${map.across < 1000 ? `${Math.round(map.across)} m` : `${(map.across / 1000).toFixed(1)} km`} across`;
    moved = false;
    resize();
    update();
  }
  async function useMap(file) {
    if (!file?.type.startsWith('image/')) return;
    try {
      const bitmap = await createImageBitmap(file);
      map = { bitmap, across: ACROSS };
      points = [];
      line = [];
      picked = null;
      past = [];
      showMap();
    } catch (error) {
      console.warn(error.message);
      tell('That picture would not open.', true);
    }
  }
  // the picture covers `k` times as much ground: the line on it grows with it
  function rescale(k) {
    const across = Math.min(40000, Math.max(50, map.across * k)), by = across / map.across;
    map.across = across;
    scaleBy(by);
    past = [];
    showMap();
  }
  // the drawing, handles included, `by` times as big
  function scaleBy(by) {
    const grown = (v) => Math.round(v * by * 10) / 10;
    points = points.map((p) => ({ ...p, x: grown(p.x), z: grown(p.z), ax: grown(p.ax), az: grown(p.az), bx: grown(p.bx), bz: grown(p.bz) }));
    line = line.map(([x, z]) => [grown(x), grown(z)]);
  }
  // the lap set to `km` kilometres: the whole drawing scales to it, the saved track included
  function setLap(km) {
    const now = lengthOf(line.length > 2 ? line : lay(points), true);
    if (!(now > 10) || !Number.isFinite(km)) return;
    const target = Math.min(40000, Math.max(options.kart ? 300 : 700, km * 1000));
    scaleBy(target / now);
    own = true;
    past = [];
    update();
  }
  addEventListener('resize', resize);

  /* ---- the pointer: draw, shape, slide and zoom ---- */

  // where a handle of `p` is drawn and caught
  function handleAt(p, side) {
    const x = p[`${side}x`], z = p[`${side}z`], long = Math.hypot(x, z), k = long ? Math.max(1, STUB / view.scale / long) : 0;
    return [p.x + x * k, p.z + z * k];
  }

  // what is at (x, z) metres, for a pointer of this kind: the nearest point or handle, else the line
  function under(x, z, kind) {
    const reach = (GRAB[kind] ?? GRAB.mouse) / view.scale, away = ([qx, qz]) => Math.hypot(qx - x, qz - z), p = points[picked];
    let hit = null, least = reach;
    const offer = (at, what) => {
      const d = away(at);
      if (d < least) [hit, least] = [what, d];
    };
    points.forEach((q, i) => offer([q.x, q.z], { kind: 'point', i }));
    if (p) for (const side of ['a', 'b']) offer(handleAt(p, side), { kind: 'handle', side });
    if (hit) return hit;
    const spot = nearest(points, x, z);
    return spot.d < reach ? { kind: 'add', ...spot } : { kind: 'pan' };
  }
  const spread = () => {
    const [[ax, ay], [bx, by]] = [...pointers.values()];
    return { far: Math.hypot(bx - ax, by - ay) || 1, x: (ax + bx) / 2, y: (ay + by) / 2 };
  };
  // a second finger: whatever the first was doing is taken back
  function cancel() {
    if (gesture?.was) ({ points, line, own, picked } = gesture.was);
    const kind = gesture?.kind;
    gesture = null;
    if (kind && kind !== 'pan' && kind !== 'pinch') update();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 2) return;
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      cancel();
      gesture = { kind: 'pinch', ...spread() };
      return;
    }
    if (pointers.size > 2 || gesture) return;
    const at = toMetres(e.offsetX, e.offsetY), from = { id: e.pointerId, sx: e.offsetX, sy: e.offsetY, last: [e.offsetX, e.offsetY] };
    if (e.button > 0) gesture = { kind: 'pan', ...from };
    else if (!points.length) {
      building++; // whatever was being built is not wanted now
      made = null;
      go.disabled = true;
      gesture = { kind: 'sketch', list: [at], ...from };
      tell('Keep going, then let go to close the loop.');
    } else {
      const hit = under(...at, e.pointerType), was = state();
      if (hit.kind === 'add') {
        points = split(points, hit.i, hit.t);
        picked = hit.i + 1;
        own = false; // the same shape, so the same track: until it is dragged
        const p = points[picked];
        gesture = { kind: 'point', i: picked, was, added: true, off: [p.x - at[0], p.z - at[1]], ...from };
      } else if (hit.kind === 'point') {
        picked = hit.i;
        const p = points[picked];
        gesture = { kind: 'point', i: picked, was, off: [p.x - at[0], p.z - at[1]], ...from };
      } else if (hit.kind === 'handle') {
        const p = points[picked];
        gesture = { kind: 'handle', side: hit.side, was, off: [p.x + p[`${hit.side}x`] - at[0], p.z + p[`${hit.side}z`] - at[1]], ...from };
      } else gesture = { kind: 'pan', ...from };
    }
    buttons();
    render();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      // what a click here would do
      if (e.pointerType === 'mouse' && !gesture) canvas.style.cursor = !points.length ? 'crosshair' : { handle: 'move', point: 'move', add: 'copy', pan: 'grab' }[under(...toMetres(e.offsetX, e.offsetY), 'mouse').kind];
      return;
    }
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      if (pointers.size < 2) return;
      const now = spread();
      zoom(now.far / gesture.far, gesture.x, gesture.y);
      view.x -= (now.x - gesture.x) / view.scale;
      view.z -= (now.y - gesture.y) / view.scale;
      hold();
      Object.assign(gesture, now);
      return render();
    }
    if (e.pointerId !== gesture.id) return;
    if (!gesture.dragged && gesture.kind !== 'sketch' && Math.hypot(e.offsetX - gesture.sx, e.offsetY - gesture.sy) < 4) return;
    gesture.dragged = true;
    const at = toMetres(e.offsetX, e.offsetY), { kind } = gesture;
    if (kind === 'sketch') {
      const last = gesture.list.at(-1);
      if (Math.hypot(at[0] - last[0], at[1] - last[1]) * view.scale >= 3) gesture.list.push(at);
    } else if (kind === 'pan') {
      view.x -= (e.offsetX - gesture.last[0]) / view.scale;
      view.z -= (e.offsetY - gesture.last[1]) / view.scale;
      moved = true;
      hold();
      canvas.style.cursor = 'grabbing';
    } else {
      points = kind === 'point' ? move(points, gesture.i, at[0] + gesture.off[0], at[1] + gesture.off[1])
        : pull(points, picked, gesture.side, at[0] + gesture.off[0], at[1] + gesture.off[1], e.altKey);
      building++;
      made = null;
      go.disabled = true;
      tell(km(lengthOf(lay(points, 20), true)));
    }
    gesture.last = [e.offsetX, e.offsetY];
    render();
  });

  for (const end of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(end, (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (gesture?.kind === 'pinch') {
        if (pointers.size < 2) gesture = null; // the finger left does nothing until it is lifted too
        return;
      }
      if (e.pointerId !== gesture?.id) return;
      const done = gesture;
      gesture = null;
      if (done.kind === 'sketch') {
        if (done.list.length < 3 || lengthOf(done.list) < 150) return update(); // a tap, not a drawing
        remember({ points: [], line: [], own: false, picked: null });
        const loop = cutTail(done.list.map(([x, z]) => ({ x, z }))).map(({ x, z }) => [x, z]);
        points = fit(loop, Math.min(20, Math.max(5, 4 / view.scale))); // closer the closer you drew
        picked = null;
        shaped();
      } else if (done.kind === 'pan') {
        if (!done.dragged) picked = null;
        buttons();
        render();
      } else if (done.dragged) {
        remember(done.was);
        shaped();
      } else {
        if (done.added) remember(done.was);
        buttons();
        render();
      }
    });
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0015)), e.offsetX, e.offsetY);
    render();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // the right button slides the board

  addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if ((e.code === 'Delete' || e.code === 'Backspace') && picked !== null) {
      e.preventDefault();
      erase();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !gesture) {
      e.preventDefault();
      undo();
    }
  });

  /* ---- the buttons ---- */

  const choose = (kind) => { // 'country', 'kart' or 'city'
    options.city = kind === 'city';
    options.kart = kind === 'kart';
    $('sketch-country').setAttribute('aria-pressed', String(kind === 'country'));
    $('sketch-kart').setAttribute('aria-pressed', String(kind === 'kart'));
    $('sketch-city').setAttribute('aria-pressed', String(kind === 'city'));
  };
  const press = (name, act) => $(name).addEventListener('click', () => {
    $(name).blur();
    act();
  });
  press('sketch-country', () => { choose('country'); update(); });
  press('sketch-kart', () => { choose('kart'); update(); });
  press('sketch-city', () => { choose('city'); update(); });
  press('sketch-lap-set', () => setLap(parseFloat($('sketch-km').value)));
  press('sketch-hills', () => {
    options.hills = !options.hills;
    $('sketch-hills').setAttribute('aria-pressed', options.hills);
    update();
  });
  press('sketch-undo', undo);
  press('sketch-erase', erase);
  press('sketch-clear', () => {
    if (!line.length) return;
    remember();
    points = [];
    line = [];
    picked = null;
    if (!map) moved = false;
    resize();
    update();
  });
  press('sketch-picture', () => {
    if (!map) return $('sketch-file').click();
    map.bitmap.close();
    map = null;
    past = [];
    showMap();
  });
  $('sketch-file').addEventListener('change', (e) => {
    useMap(e.target.files[0]);
    e.target.value = ''; // the same one can be picked again
  });
  press('sketch-smaller', () => rescale(1 / 1.15));
  press('sketch-bigger', () => rescale(1.15));
  // a screenshot pasted or dropped onto the board
  addEventListener('paste', (e) => {
    if (root.hidden) return;
    const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
    if (item) useMap(item.getAsFile());
  });
  root.addEventListener('dragover', (e) => e.preventDefault());
  root.addEventListener('drop', (e) => {
    e.preventDefault();
    useMap(e.dataTransfer?.files[0]);
  });
  press('sketch-back', () => onClose());
  const drive = () => {
    if (!made || made.error || go.disabled) return;
    const drawn = { line, city: options.city, hills: options.hills, kart: options.kart, ...(own && { curve: points }) };
    if (made.data.ground) return onDrive(drawn, made);
    // only the road so far: now all of it, which takes a moment on a long one
    clearTimeout(later);
    go.disabled = true;
    tell('Building…');
    const turn = ++building;
    setTimeout(() => {
      if (turn !== building) return;
      made = trace(line, options);
      go.disabled = false;
      onDrive(drawn, made);
    }, 30);
  };
  press('sketch-drive', drive);

  return {
    drive,
    /** Shows the board, with `saved` ({line, city, hills, curve}) on it if it has nothing yet. */
    open(saved) {
      root.hidden = false;
      if (!line.length && saved && !map) {
        line = saved.line;
        // one saved before there were curves keeps its own line, and so its records, until shaped
        own = Boolean(saved.curve);
        points = saved.curve ?? fit(saved.line, 8);
        choose(saved.kart ? 'kart' : saved.city ? 'city' : 'country');
        options.hills = saved.hills;
        $('sketch-hills').setAttribute('aria-pressed', saved.hills);
      }
      moved = false;
      resize();
      update();
    },
    close() {
      root.hidden = true;
      gesture = null;
      pointers.clear();
      clearTimeout(later);
      building++;
    },
    /** The colours changed. */
    render,
  };
}
