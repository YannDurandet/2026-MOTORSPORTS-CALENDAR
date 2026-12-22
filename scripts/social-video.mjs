/**
 * social-video.mjs: films a reel, 1080 × 1920, with everything moving to the
 * voice. Used by social.mjs, which hands it the words, the rows and the drawing
 * tools.
 *
 *   hook   the question, each word lighting up as it is said, over a spinning clock or a racing flag
 *   story  one line about the race, a few big words at a time, a new camera angle for each
 *   list   the start times (or the winners), each row lighting up when the voice reaches it
 *   end    other cities fly past, then D-O-R-D lands letter by letter
 *
 * Every word and row is drawn once, then moved, scaled and faded into place
 * frame by frame and handed to ffmpeg. There is a voice and never any music.
 */
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import satori from 'satori';
import sharp from 'sharp';

const FPS = 30, W = 1080, H = 1920, SIDE = 60;
const ACCENT = '#ffb454';
const clamp = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => 1 - (1 - clamp(t)) ** 3;
/** Runs a little past the target and settles: for things that land. */
const land = (t) => { const u = clamp(t) - 1; return 1 + 2.4 * u ** 3 + 1.4 * u ** 2; };

/** The backdrop, larger than the screen so the camera has room to move. */
export const PICTURE = { width: 2400, height: 2112 };

/** Lays a layer over the frame: moved, scaled around its middle, faded, or cut to a window. */
function stamp(frame, { x, y, w, h, px }, { alpha = 1, dx = 0, dy = 0, scale = 1, top = 0, bottom = H, seen } = {}) {
  if (alpha <= 0 || scale <= 0) return;
  const left = x + dx + (w * (1 - scale)) / 2, up = y + dy + (h * (1 - scale)) / 2;
  const x0 = Math.max(0, Math.ceil(left)), x1 = Math.min(W, Math.floor(left + w * scale));
  const y0 = Math.max(top, Math.ceil(up)), y1 = Math.min(bottom, Math.floor(up + h * scale));
  for (let Y = y0; Y < y1; Y++) {
    const row = Math.min(h - 1, Math.floor((Y - up) / scale)) * w;
    let to = (Y * W + x0) * 3;
    for (let X = x0; X < x1; X++, to += 3) {
      const i = row + Math.min(w - 1, Math.floor((X - left) / scale)), from = i * 4;
      if (!px[from + 3] || (seen && !seen(i))) continue;
      const a = (px[from + 3] / 255) * alpha;
      for (let c = 0; c < 3; c++) frame[to + c] += (px[from + c] - frame[to + c]) * a;
    }
  }
}

/** The camera: a window on the picture around (cx, cy), darkened by `light` (one value per line of the screen). */
function shootPicture(frame, px, { cx, cy, zoom }, light) {
  const { width: iw, height: ih } = PICTURE, size = Math.max(W / iw, H / ih) * zoom;
  const vw = W / size, vh = H / size;
  const left = clamp((cx * iw - vw / 2) / (iw - vw)) * (iw - vw), up = clamp((cy * ih - vh / 2) / (ih - vh)) * (ih - vh);
  const xs = new Int32Array(W), fx = new Float32Array(W);
  for (let X = 0; X < W; X++) { const s = Math.min(iw - 2, left + X / size); xs[X] = Math.floor(s) * 3; fx[X] = s - Math.floor(s); }
  for (let Y = 0, to = 0; Y < H; Y++) {
    const s = Math.min(ih - 2, up + Y / size), line = Math.floor(s) * iw * 3, fy = s - Math.floor(s), k = light[Y], under = iw * 3;
    for (let X = 0; X < W; X++) {
      const i = line + xs[X], f = fx[X];
      for (let c = 0; c < 3; c++, to++) {
        const a = px[i + c] + (px[i + c + 3] - px[i + c]) * f, b = px[i + c + under] + (px[i + c + under + 3] - px[i + c + under]) * f;
        frame[to] = (a + (b - a) * fy) * k;
      }
    }
  }
}

/** A black and white flag waving across the lower half. */
function flagWave(frame, t, alpha) {
  const y0 = 1120, y1 = 1580, size = 92;
  for (let Y = y0; Y < y1; Y++) for (let X = 0; X < W; X++) {
    const wave = Math.sin(X / 170 + t * 5), v = Y + wave * 26;
    const edge = clamp(Math.min(v - y0 - 26, y1 - 26 - v) / 40) * alpha;
    if (!edge) continue;
    const white = (Math.floor((X + t * 260) / size) + Math.floor(v / size)) % 2, shade = 0.78 + 0.22 * Math.cos(X / 170 + t * 5);
    const to = (Y * W + X) * 3, value = white ? 240 * shade : 14;
    for (let c = 0; c < 3; c++) frame[to + c] += (value - frame[to + c]) * edge * (white ? 0.95 : 0.8);
  }
}

/** Splits a line into the few words shown at once: at every pause, and never more than four. */
function phrases(words) {
  const list = [[]];
  for (const word of words) {
    if (list.at(-1).length === 4) list.push([]);
    list.at(-1).push(word);
    if (/[,.:;!?]$/.test(word.text)) list.push([]);
  }
  return list.filter((p) => p.length);
}

const bare = (text) => text.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '');
/** When the voice says `name`: the start of its first and of its last word. */
function saidAt(words, name) {
  const want = bare(name).split(' '), texts = words.map((w) => bare(w.text));
  const i = texts.findIndex((_, n) => want.every((w, k) => texts[n + k] === w));
  return i < 0 ? null : { at: words[i].at, end: words[i + want.length - 1].at };
}

/**
 * Films the reel and saves it as `path`.
 *   kit      satori helpers and settings from social.mjs: { box, col, mono, fonts, COLOR, logo }
 *   picture  raw RGB pixels, PICTURE in size · bright: how much of its light to keep, 0–1
 *   lines    { hook, story?, list, end } · voice: the same lines from speak(), or null for a silent reel
 *   clock    the hour and minute the hook's clock stops at, or null for the flag
 *   drawing  the track map as an image box, drawn in over the story, or null
 *   rows     [{ plain, lit, roll?, name, hide? }]: the row, the row lit up, the texts that roll into its right-hand
 *            side, the word that lights it, and whether to keep it hidden until then
 *   flyby    lines that fly past before the address
 */
export async function film(path, { kit, picture, bright, lines, voice, clock, drawing, head, rows, rowHeight, zoom = 1, flyby = [] }) {
  const { box, col, mono, fonts, COLOR, logo } = kit;

  /** Draws boxes, then trims them to what is visible. */
  async function layer(top, height, tree, scale = 1) {
    const size = { width: Math.round(W / scale), height: Math.round(height / scale) };
    const svg = await satori(col({ ...size, fontFamily: 'Inter' }, tree), { ...size, fonts });
    const px = await sharp(Buffer.from(svg), { density: 72 * scale }).resize(W, height, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
    let x0 = W, x1 = 0, y0 = height, y1 = 0;
    for (let i = 3, n = 0; i < px.length; i += 4, n++) if (px[i]) {
      const x = n % W, y = (n - x) / W;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < x0) return { x: 0, y: top, w: 0, h: 0, px: Buffer.alloc(0) };
    const w = x1 - x0 + 1, h = y1 - y0 + 1, cut = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) px.copy(cut, y * w * 4, ((y + y0) * W + x0) * 4, ((y + y0) * W + x0 + w) * 4);
    return { x: x0, y: top + y0, w, h, px: cut };
  }

  /** Big words, one layer each, in white and in the accent colour, already in their places. */
  const bigWords = (top, height, texts, most) => {
    let size = Math.min(most, Math.floor((W - 2 * SIDE) / (0.87 * Math.max(...texts.map((t) => t.length)))));
    // Shrink until the lines fit the height they have.
    const lineCount = () => texts.reduce(([n, used], t) => { const w = (t.length * 0.87 + 0.34) * size; return used + w > W - 2 * SIDE ? [n + 1, w] : [n, used + w]; }, [1, 0])[0];
    while (lineCount() * 1.16 * size > height) size -= 2;
    const draw = (n, color) => layer(top, height, box({ boxSizing: 'border-box', width: W, height, padding: `0 ${SIDE}px`, flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center', fontFamily: 'Title', fontWeight: 900, fontSize: size, lineHeight: 1.16, textTransform: 'uppercase' },
      texts.map((t, i) => box({ margin: `0 ${size * 0.17}px`, color: i === n ? color : 'transparent' }, t))));
    return Promise.all(texts.map(async (_, n) => ({ white: await draw(n, COLOR.white), lit: await draw(n, ACCENT) })));
  };
  /** A word pops in when it is said, stays lit while it is the latest one, then turns white. */
  const showWord = (frame, word, t, at, until, alpha = 1) => {
    const k = clamp((t - at) / 0.13);
    if (k) stamp(frame, t < until ? word.lit : word.white, { alpha: k * alpha, scale: 1 + 0.45 * (1 - ease(k)) });
  };

  // ── Timing. Without a voice, words come at reading speed. ──
  const keys = ['hook', 'story', 'list', 'end'].filter((k) => lines[k]);
  const clips = voice?.clips ?? keys.map((k) => { const w = lines[k].split(/\s+/); return { length: w.length * 0.34, words: w.map((text, i) => ({ text, at: i * 0.34, parts: [0, 1, 2, 3].map((n) => (i + n / 2) * 0.34) })) }; });
  const part = {};
  let now = 0.15;
  keys.forEach((k, i) => {
    const words = clips[i].words.map((w) => ({ ...w, at: now + w.at, parts: w.parts.map((p) => now + p) }));
    part[k] = { from: i ? now - 0.12 : 0, voiceAt: now, end: now + clips[i].length, words };
    now += clips[i].length + (k === 'list' ? 0.75 : 0.32);
  });
  const total = part.end.end + 1.3;

  // ── Everything on screen, drawn once. ──
  const hookTop = 330, hookWords = await bigWords(hookTop, 740, lines.hook.split(/\s+/), 122);
  const story = part.story ? await Promise.all(phrases(part.story.words).map(async (words) => ({ words, art: await bigWords(drawing ? 420 : 560, 700, words.map((w) => w.text.replace(/[,.:;]$/, '')), 168) }))) : [];
  const logoLayer = await layer(190, 64, box({ width: W, justifyContent: 'center' }, logo));
  const headLayer = await layer(290, 260, head);
  const gap = 14, listTop = Math.max(590, Math.round(1080 - (rows.length * (rowHeight + gap)) / 2));
  const drawRow = (tree, i) => layer(listTop + i * (rowHeight + gap), rowHeight, col({ padding: `0 ${SIDE / zoom}px`, height: rowHeight / zoom }, tree), zoom);
  const strips = await Promise.all(rows.map(async (r, i) => ({
    ...r, plain: await drawRow(r.plain, i), lit: await drawRow(r.lit, i),
    empty: r.roll && await drawRow(r.empty, i),
    reel: r.roll && await layer(listTop + i * (rowHeight + gap), rowHeight * r.roll.length, col({ boxSizing: 'border-box', width: W, padding: `0 ${SIDE + 26}px` }, r.roll.map((t) => box({ height: rowHeight, alignItems: 'center', justifyContent: 'flex-end' }, mono(38, COLOR.white, t))))),
    said: saidAt(part.list.words, r.name),
  })));
  // A row lights up from the end of the one before it until its own name has been said.
  const firstTime = part.list.words.find((w) => /^(\d|noon|midnight)/.test(w.text))?.at ?? part.list.voiceAt;
  strips.filter((s) => s.said).sort((a, b) => a.said.at - b.said.at).forEach((s, i, all) => {
    s.on = i ? all[i - 1].off : s.hide ? part.list.voiceAt : firstTime;
    s.off = s.said.end + 0.55;
  });
  const drawn = drawing && await layer(1130, 520, box({ width: W, justifyContent: 'center' }, drawing));
  const angle = drawn && Float32Array.from({ length: drawn.w * drawn.h }, (_, i) => (Math.atan2(Math.floor(i / drawn.w) - drawn.h / 2, (i % drawn.w) - drawn.w / 2) + Math.PI) / (2 * Math.PI));
  const flying = flyby.length && await layer(0, flyby.length * 150, col({ width: W }, flyby.map((t) => box({ height: 150, alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 62, color: COLOR.white }, t))));

  const address = part.end.words.find((w) => /^dord/i.test(w.text)), landAt = address?.at ?? part.end.end - 0.8;
  const letterAt = [0, 1, 2, 3].map((n) => address?.parts[n] ?? landAt + n * 0.15);
  const dotAt = part.end.words[part.end.words.indexOf(address) + 1]?.at ?? landAt + 0.8;
  const lead = part.end.words.filter((w) => w.at < landAt);
  const leadArt = lead.length ? await bigWords(330, 300, lead.map((w) => w.text), 66) : [];
  const title = (size, color, texts, n) => box({ width: W, justifyContent: 'center', fontFamily: 'Title', fontWeight: 900, fontSize: size, lineHeight: 1.1 }, texts.map((t, i) => box({ color: i === n ? color : 'transparent' }, t)));
  const letters = await Promise.all([0, 1, 2, 3].map((n) => layer(740, 330, title(272, COLOR.white, ['D', 'O', 'R', 'D'], n))));
  const dotRacing = await layer(1050, 170, title(126, ACCENT, ['.RACING'], 0));
  const promise = await layer(1270, 60, box({ width: W, justifyContent: 'center' }, mono(34, COLOR.soft, 'FREE, NO SIGN-UP', { letterSpacing: 3 })));

  const face = clock && Array.from({ length: 12 }, (_, i) => `<line x1="230" y1="30" x2="230" y2="${i % 3 ? 48 : 64}" stroke="#fff" stroke-width="${i % 3 ? 5 : 10}" stroke-linecap="round" transform="rotate(${i * 30} 230 230)"/>`).join('');
  async function clockAt(minutes) {
    const hand = (turn, to, width, color) => `<line x1="230" y1="230" x2="230" y2="${to}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" transform="rotate(${turn} 230 230)"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="460"><circle cx="230" cy="230" r="218" fill="${COLOR.bg}" fill-opacity=".72" stroke="#fff" stroke-width="10"/>${face}${hand((minutes / 720) * 360, 118, 16, '#fff')}${hand(((minutes % 60) / 60) * 360, 66, 10, ACCENT)}<circle cx="230" cy="230" r="15" fill="${ACCENT}"/></svg>`;
    return { x: 310, y: 1120, w: 460, h: 460, px: await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer() };
  }

  // ── The camera: one angle per phrase, always pushing in, with a jolt on every cut. ──
  const ANGLES = [[0.5, 0.5, 1.02], [0.3, 0.55, 1.3], [0.7, 0.45, 1.36], [0.45, 0.62, 1.55], [0.62, 0.35, 1.25], [0.36, 0.42, 1.45]];
  const cuts = [0, ...story.map((p, i) => (i ? p.words[0].at - 0.05 : part.story.from)), part.list.from, part.end.from];
  const LIGHT = { hook: [0.62, 0.42], story: [0.75, 0.5], list: [0.4, 0.14], end: [0.42, 0.2] };
  const light = Object.fromEntries(Object.entries(LIGHT).map(([k, [high, low]]) => [k, Float32Array.from({ length: H }, (_, y) => (high + (low - high) * clamp(y / (H * 0.7))) * bright)]));

  // ── Sound. -16 LUFS is the usual loudness for speech online, and leaves room for a song under it. ──
  const raw = resolve(tmpdir(), `dord-voice-${process.pid}.f32`), sound = [];
  if (voice) {
    const samples = new Float32Array(Math.ceil(total * voice.rate));
    keys.forEach((k, i) => samples.set(clips[i].samples, Math.round(part[k].voiceAt * voice.rate)));
    writeFileSync(raw, samples);
    sound.push('-f', 'f32le', '-ar', String(voice.rate), '-ac', '1', '-i', raw, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '160k', '-t', String(total));
  }
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', ...sound,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise((ok, no) => ffmpeg.on('close', (code) => (code ? no(new Error(`ffmpeg stopped (${code}) on ${path}`)) : ok())));

  for (let f = 0; f < total * FPS; f++) {
    const t = f / FPS, frame = Buffer.alloc(W * H * 3);
    const scene = keys.findLast((k) => t >= part[k].from), cut = cuts.findLastIndex((c) => t >= c), since = t - cuts[cut];
    const [cx, cy, near] = ANGLES[cut % ANGLES.length];
    shootPicture(frame, picture, { cx: cx + since * 0.012 * (cut % 2 ? 1 : -1), cy, zoom: near + since * 0.035 + (cut ? 0.16 * (1 - ease(since / 0.35)) : 0) }, light[scene]);

    if (scene === 'hook') {
      // Every word is there from the first frame, which is also the cover; the one being said jumps.
      const { words } = part.hook, latest = words.findLastIndex((w) => t >= w.at);
      hookWords.forEach((word, i) => {
        const k = i === latest ? clamp(1 - (t - words[i].at) / 0.22) : 0;
        stamp(frame, i === latest ? word.lit : word.white, { scale: 1 + 0.12 * k });
      });
      if (clock) stamp(frame, await clockAt(clock[0] * 60 + clock[1] - 1500 * (1 - ease(t / (part.hook.end - 0.1)))));
      else flagWave(frame, t, 1);
    } else if (scene === 'story') {
      const p = story[story.findLastIndex((s, i) => !i || t >= s.words[0].at - 0.05)];
      p.words.forEach((w, i) => showWord(frame, p.art[i], t, w.at, p.words[i + 1]?.at ?? Infinity));
      if (drawn) { const done = clamp((t - part.story.from) / (part.story.end - part.story.from - 0.4)); stamp(frame, drawn, { seen: (i) => angle[i] <= done }); }
    } else if (scene === 'list') {
      const s0 = t - part.list.from;
      stamp(frame, headLayer, { alpha: clamp(s0 / 0.2), dy: -50 * (1 - ease(s0 / 0.35)) });
      strips.forEach((s, i) => {
        const start = s.hide && s.said ? s.on - part.list.from : 0.12 + i * 0.09, k = s0 - start;
        if (k < 0) return;
        const dx = (i % 2 ? 1 : -1) * W * (1 - land(k / 0.42)), rolling = s.roll && k < 1.15;
        const on = s.said && t >= s.on && t < s.off, grow = on ? 0.045 * Math.min(ease((t - s.on) / 0.18), ease((s.off - t) / 0.18)) : 0;
        if (rolling) {
          stamp(frame, s.empty, { dx });
          const y = listTop + i * (rowHeight + gap);
          stamp(frame, s.reel, { dx, dy: -rowHeight * (s.roll.length - 1) * ease(k / 1.1), top: y + 4, bottom: y + rowHeight - 4 });
        } else stamp(frame, on ? s.lit : s.plain, { dx, scale: 1 + grow });
      });
    } else {
      leadArt.forEach((word, i) => showWord(frame, word, t, lead[i].at, lead[i + 1]?.at ?? landAt));
      if (flying) {
        const k = clamp((t - part.end.from) / (landAt - part.end.from));
        stamp(frame, flying, { dy: 1500 - (flying.h + 700) * k, alpha: 0.75 * clamp((landAt + 0.1 - t) / 0.2), top: 700, bottom: 1500 });
      }
      letters.forEach((l, n) => { const k = clamp((t - letterAt[n]) / 0.2); stamp(frame, l, { alpha: clamp(k * 3), scale: 1 + 0.9 * (1 - land(k)) }); });
      const k = clamp((t - dotAt) / 0.3);
      stamp(frame, dotRacing, { alpha: clamp(k * 2), dx: 420 * (1 - land(k)) });
      stamp(frame, promise, { alpha: clamp((t - part.end.end) / 0.3) });
    }
    stamp(frame, logoLayer, { alpha: scene === 'end' ? clamp((landAt - t) / 0.2) : 1 });
    if (!ffmpeg.stdin.write(frame)) await new Promise((ok) => ffmpeg.stdin.once('drain', ok));
  }
  ffmpeg.stdin.end();
  await closed;
  if (voice) rmSync(raw);
}
