// The drawing board: draw a loop with the mouse or a finger, see the circuit it makes (draw.js)
// and drive it. Positions are in metres from the middle of the board, x east and z south.
import { trace } from './draw.js';

const WIDE = [2300, 1500], TALL = [1300, 2100]; // m, the least the board holds each way
const GRID = 200; // m a square
const HELP = 'Draw a loop with your mouse or finger. It closes by itself; cross it once for a bridge.';
const MAP_HELP = 'Set how far across the picture is, then draw over the streets you want.';
const ACROSS = 2000; // m, what a picture is taken to cover until you say

export function createEditor({ onDrive, onClose }) {
  const $ = (id) => document.getElementById(id);
  const root = $('editor'), canvas = $('sketch'), ctx = canvas.getContext('2d'), say = $('sketch-say'), go = $('sketch-drive');
  const options = { city: false, hills: false };
  let line = [], before = [], made = null, finger = null, scale = 1, midX = 0, midY = 0, building = 0;
  // a picture to trace over (a screenshot of a map): {bitmap, across} with `across` its width in
  // metres. It stays on this computer and is forgotten with the page.
  let map = null;

  const toScreen = (x, z) => [midX + x * scale, midY + z * scale];
  const toMetres = (e) => [Math.round(((e.offsetX - midX) / scale) * 10) / 10, Math.round(((e.offsetY - midY) / scale) * 10) / 10];
  const lengthOf = (list) => list.reduce((sum, [x, z], i) => (i ? sum + Math.hypot(x - list[i - 1][0], z - list[i - 1][1]) : 0), 0);
  const tell = (text, bad = false) => {
    say.textContent = text;
    say.classList.toggle('bad', bad);
  };

  /** Builds the circuit of the line as it stands, after a moment for the board to say so. */
  function update() {
    const turn = ++building;
    made = null;
    go.disabled = true;
    if (line.length < 3) {
      tell(map ? MAP_HELP : HELP);
      return render();
    }
    tell('Building…');
    render();
    setTimeout(() => {
      if (turn !== building) return;
      made = trace(line, options);
      const km = made.length && (made.length / 1000).toFixed(1);
      if (made.error) tell(made.error, true);
      else tell(`${km} km · ${made.corners ? `${made.corners} ${made.corners === 1 ? 'corner' : 'corners'}` : 'all sweepers'}${made.bridge ? ' · a bridge' : ''}. Draw again to change it.`);
      go.disabled = Boolean(made.error);
      render();
    }, 30);
  }

  function render() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    const css = getComputedStyle(document.documentElement), colour = (name) => css.getPropertyValue(`--${name}`).trim();
    ctx.fillStyle = colour('bg');
    ctx.fillRect(0, 0, width, height);
    ctx.lineJoin = ctx.lineCap = 'round';
    if (map) {
      const w = map.across * scale, h = (w * map.bitmap.height) / map.bitmap.width;
      ctx.globalAlpha = 0.6;
      ctx.drawImage(map.bitmap, midX - w / 2, midY - h / 2, w, h);
      ctx.globalAlpha = 1;
    }
    const path = (list, close) => {
      ctx.beginPath();
      list.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](...toScreen(x, z)));
      if (close) ctx.closePath();
    };
    const stroke = (list, style, wide, close = false) => {
      path(list, close);
      ctx.strokeStyle = style;
      ctx.lineWidth = wide;
      ctx.stroke();
    };

    ctx.strokeStyle = colour('line');
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (let x = midX % (GRID * scale); x < width; x += GRID * scale) ctx.rect(Math.round(x) + 0.5, -1, 0, height + 2);
    for (let y = midY % (GRID * scale); y < height; y += GRID * scale) ctx.rect(-1, Math.round(y) + 0.5, width + 2, 0);
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (!made || made.error) {
      if (line.length < 2) return;
      stroke(line, colour(made?.error ? 'brake' : 'accent-bright'), 3);
      ctx.setLineDash([5, 7]);
      stroke([line.at(-1), line[0]], colour('muted'), 2);
      ctx.setLineDash([]);
      ctx.font = `600 13px ${colour('font-mono') || 'monospace'}`;
      ctx.fillStyle = colour('text');
      const [x, y] = toScreen(...line.at(-1));
      ctx.fillText(`${(lengthOf(line) / 1000).toFixed(2)} km`, Math.min(width - 70, x + 14), Math.max(16, y - 12));
      return;
    }

    const { data, bridge } = made, points = data.track.points.map(([x, , z]) => [x, z]), n = points.length;
    const road = Math.max(5, (data.track.points[0][3] - data.margin) * 2 * scale);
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
      ctx.arc(...toScreen(x, z), Math.max(1, r * scale), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // a strip beside the road from point `a` to point `b`, on `side`, `out` m from its middle
    const beside = (a, b, side, out) => {
      const list = [];
      for (let i = a; ; i = (i + 1) % n) {
        const p = points[i], q = points[(i + 1) % n], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        list.push([p[0] - ((q[1] - p[1]) / d) * side * out, p[1] + ((q[0] - p[0]) / d) * side * out]);
        if (i === b) return list;
      }
    };
    const half = data.track.points[0][3] - data.margin;
    for (const [a, b, side] of data.runoffs) stroke(beside(a, b, side, half + 7), colour('yellow'), Math.max(2, 8 * scale));
    const indexOf = (s) => Math.round((s / made.length) * n) % n;
    for (const mark of data.landmarks) {
      if (mark.kind === 'grandstand' || mark.kind === 'pits') stroke(beside(indexOf(mark.from), indexOf(mark.to), mark.side, data.track.points[0][3] + 12), colour(mark.kind === 'pits' ? 'muted' : 'accent'), Math.max(3, 14 * scale));
    }
    // the road, and the part of it that goes over the other
    stroke(points, colour('text'), road, true);
    if (bridge) {
      const [a, b] = data.bridges[0], deck = [];
      for (let i = a; ; i = (i + 1) % n) {
        deck.push(points[i]);
        if (i === b) break;
      }
      ctx.lineCap = 'butt';
      stroke(deck, colour('bg'), road + 6);
      stroke(deck, colour('accent-bright'), road);
      ctx.lineCap = 'round';
    }
    // the start line, and which way round
    const [p, q] = [points[0], points[4]], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, f = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
    stroke([[p[0] - f[1] * half * 2.2, p[1] + f[0] * half * 2.2], [p[0] + f[1] * half * 2.2, p[1] - f[0] * half * 2.2]], colour('accent'), Math.max(4, 6 * scale));
    const nose = [p[0] + f[0] * 75, p[1] + f[1] * 75];
    stroke([[nose[0] - f[0] * 30 - f[1] * 22, nose[1] - f[1] * 30 + f[0] * 22], nose, [nose[0] - f[0] * 30 + f[1] * 22, nose[1] - f[1] * 30 - f[0] * 22]], colour('accent'), 3);
    // the corners' numbers, outside each
    ctx.font = `700 11px ${colour('font-mono') || 'monospace'}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour('muted');
    for (const [name, i] of data.places) {
      if (!name.startsWith('Turn ')) continue;
      const at = (i + 10) % n, a = points[(at + n - 8) % n], b = points[at], c = points[(at + 8) % n];
      const bend = [b[0] - (a[0] + c[0]) / 2, b[1] - (a[1] + c[1]) / 2], long = Math.hypot(...bend) || 1;
      const [x, y] = toScreen(b[0], b[1]);
      ctx.fillText(name.slice(5), x + (bend[0] / long) * (road / 2 + 11), y + (bend[1] / long) * (road / 2 + 11));
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // the part of the board between the two panels: [top, height]
  function free() {
    const head = root.querySelector('.sketch-head'), bar = root.querySelector('.sketch-bar');
    const top = head.offsetTop + head.offsetHeight, height = bar.offsetTop - top;
    return height > 120 ? [top, height] : [0, canvas.clientHeight];
  }
  // the picture's size on the screen: as big as there is room for
  function fitted() {
    const k = Math.min(canvas.clientWidth / map.bitmap.width, free()[1] / map.bitmap.height) * 0.96;
    return [map.bitmap.width * k, map.bitmap.height * k];
  }

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [across, down] = width >= height ? WIDE : TALL, [top, room] = free();
    scale = map ? fitted()[0] / map.across : Math.min(width / across, room / down);
    [midX, midY] = [width / 2, top + room / 2];
    render();
  }

  function showMap() {
    $('sketch-picture').textContent = map ? 'Remove map' : 'Trace a map';
    $('sketch-size').hidden = !map;
    if (map) $('sketch-across').textContent = `${(map.across / 1000).toFixed(1)} km across`;
    resize();
    update();
  }
  async function useMap(file) {
    if (!file?.type.startsWith('image/')) return;
    try {
      const bitmap = await createImageBitmap(file);
      map = { bitmap, across: ACROSS };
      line = [];
      showMap();
    } catch (error) {
      console.warn(error.message);
      tell('That picture would not open.', true);
    }
  }
  // the picture covers `k` times as much ground: the line on it grows with it
  function rescale(k) {
    const across = Math.min(12000, Math.max(400, map.across * k)), by = across / map.across;
    map.across = across;
    line = line.map(([x, z]) => [Math.round(x * by * 10) / 10, Math.round(z * by * 10) / 10]);
    showMap();
  }
  addEventListener('resize', resize);

  canvas.addEventListener('pointerdown', (e) => {
    if (finger !== null || e.button > 0) return;
    finger = e.pointerId;
    canvas.setPointerCapture(finger);
    building++; // whatever was being built is not wanted now
    made = null;
    before = line;
    line = [toMetres(e)];
    go.disabled = true;
    tell('Keep going, then let go to close the loop.');
    render();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const next = toMetres(e), last = line.at(-1);
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) * scale < 3) return;
    line.push(next);
    render();
  });
  for (const end of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(end, (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      if (lengthOf(line) < 150 && before.length > 2) line = before; // a tap, not a new line
      update();
    });
  }

  const choose = (city) => {
    options.city = city;
    $('sketch-country').setAttribute('aria-pressed', !city);
    $('sketch-city').setAttribute('aria-pressed', city);
  };
  const press = (name, act) => $(name).addEventListener('click', () => {
    $(name).blur();
    act();
  });
  press('sketch-country', () => { choose(false); update(); });
  press('sketch-city', () => { choose(true); update(); });
  press('sketch-hills', () => {
    options.hills = !options.hills;
    $('sketch-hills').setAttribute('aria-pressed', options.hills);
    update();
  });
  press('sketch-clear', () => { line = []; update(); });
  press('sketch-picture', () => {
    if (!map) return $('sketch-file').click();
    map.bitmap.close();
    map = null;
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
    if (made && !made.error && !go.disabled) onDrive({ line, ...options }, made);
  };
  press('sketch-drive', drive);

  return {
    drive,
    /** Shows the board, with `saved` ({line, city, hills}) on it if it has nothing yet. */
    open(saved) {
      root.hidden = false;
      if (!line.length && saved && !map) {
        line = saved.line;
        choose(saved.city);
        options.hills = saved.hills;
        $('sketch-hills').setAttribute('aria-pressed', saved.hills);
      }
      resize();
      update();
    },
    close() {
      root.hidden = true;
      finger = null;
      building++;
    },
    /** The colours changed. */
    render,
  };
}
