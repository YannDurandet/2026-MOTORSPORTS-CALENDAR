/**
 * social-lap.mjs: the two track scenes of a long race's reel. Used by social.mjs
 * (`--race=rolex24`); the words and the classes are in data/raceReels.json.
 *
 *   traffic  cars of every class lapping the track, the faster ones passing,
 *            with one driver's car picked out
 *   night    the race clock runs through sunset, the dark and sunrise
 *
 * The lap is the site's own track drawing, turned `turn` degrees. Cars run
 * anticlockwise on screen. Speeds are for the eye, not to scale.
 */
import sharp from 'sharp';

const W = 1080, H = 1920, ACCENT = '#ffb454';
const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const minutes = (clock) => clock.split(':').reduce((a, b) => a * 60 + Number(b), 0);

/** The drawing's path as points. Reads the absolute commands the site's maps use: M, L, H, V, C, Z. */
function points(d) {
  const out = [];
  let x = 0, y = 0;
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (command === 'M' || command === 'L') for (let i = 0; i < n.length; i += 2) out.push([(x = n[i]), (y = n[i + 1])]);
    else if (command === 'H') for (const v of n) out.push([(x = v), y]);
    else if (command === 'V') for (const v of n) out.push([x, (y = v)]);
    else if (command === 'C') for (let i = 0; i < n.length; i += 6) {
      const [a, b, c, e, f, g] = n.slice(i, i + 6);
      for (let s = 1; s <= 24; s++) {
        const t = s / 24, u = 1 - t;
        out.push([u ** 3 * x + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * f, u ** 3 * y + 3 * u * u * t * b + 3 * u * t * t * e + t ** 3 * g]);
      }
      [x, y] = [f, g];
    } else if (command !== 'Z') throw new Error(`The track drawing uses "${command}", which social-lap.mjs can't read`);
  }
  return out;
}

/** A closed lap fitted into a box: `at(share)` gives the place and heading a share of the way round. */
export function lapOf(d, turn, { x, y, w, h }) {
  const a = (turn * Math.PI) / 180;
  let line = points(d).map(([px, py]) => [px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a)]);
  const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), wide = Math.max(...xs) - x0, high = Math.max(...ys) - y0, size = Math.min(w / wide, h / high);
  line = line.map(([px, py]) => [x + (w - wide * size) / 2 + (px - x0) * size, y + (h - high * size) / 2 + (py - y0) * size]);
  // With y pointing down, a positive area is clockwise on screen.
  if (line.reduce((sum, p, i) => { const q = line[(i + 1) % line.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) > 0) line.reverse();
  line.push(line[0]);
  const lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = lengths.at(-1);
  const place = (share) => {
    const want = (((share % 1) + 1) % 1) * total;
    let low = 0, up = lengths.length - 1;
    while (up - low > 1) { const mid = (low + up) >> 1; if (lengths[mid] <= want) low = mid; else up = mid; }
    const k = (want - lengths[low]) / (lengths[up] - lengths[low] || 1);
    return [line[low][0] + (line[up][0] - line[low][0]) * k, line[low][1] + (line[up][1] - line[low][1]) * k];
  };
  return { path: `M${line.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, total, at: (share) => ({ at: place(share), to: place(share + 8 / total) }) };
}

/**
 * The two scenes, for film()'s `extra`.
 *   lap     from data/raceReels.json · drawing: the text of the track's SVG
 *   start   the green flag as minutes after midnight at the circuit
 *   days    the two race days as shown under the clock, ['SAT 30 JAN', 'SUN 31 JAN']
 */
export function lapScenes({ lap, drawing, start, days }) {
  const { classes, star } = lap;
  const road = [...drawing.replace(/<defs>[\s\S]*?<\/defs>/g, '').matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]).join('');
  const track = lapOf(road, lap.turn, { x: 90, y: 530, w: 900, h: 760 });
  const after = (clock) => (minutes(clock) - start + 1440) % 1440;
  const sunset = after(lap.sunset), sunrise = after(lap.sunrise);

  /** The sky at so many minutes into the race: the colour at the top and at the bottom of the screen. */
  const SKY = [
    [0, [38, 104, 178], [10, 28, 52]],
    [sunset - 70, [60, 80, 160], [168, 84, 40]],
    [sunset, [52, 34, 100], [150, 52, 30]],
    [sunset + 80, [4, 7, 18], [10, 18, 44]],
    [sunrise - 70, [4, 7, 18], [10, 18, 44]],
    [sunrise, [30, 40, 92], [156, 70, 90]],
    [sunrise + 120, [38, 104, 178], [10, 28, 52]],
    [1440, [38, 104, 178], [10, 28, 52]],
  ];
  const sky = (frame, m) => {
    const i = Math.max(1, SKY.findIndex((s) => s[0] >= m)), [m0, top0, low0] = SKY[i - 1], [m1, top1, low1] = SKY[i], k = smooth((m - m0) / (m1 - m0));
    const line = Buffer.alloc(W * 3);
    for (let Y = 0; Y < H; Y++) {
      const down = Y / H, c = [0, 1, 2].map((n) => Math.round((top0[n] + (top1[n] - top0[n]) * k) * (1 - down) + (low0[n] + (low1[n] - low0[n]) * k) * down));
      for (let X = 0; X < W; X++) { line[X * 3] = c[0]; line[X * 3 + 1] = c[1]; line[X * 3 + 2] = c[2]; }
      line.copy(frame, Y * W * 3);
    }
  };
  const dark = (m) => smooth((m - sunset + 20) / 80) * (1 - smooth((m - sunrise + 60) / 70));
  const stars = Array.from({ length: 130 }, (_, i) => ({ x: (i * 397) % W, y: (i * i * 53 + i * 211) % 1100, r: i % 9 ? 1 : 2, p: i % 13 }));

  // Every car's share of the lap at the start of the scene. The star's car is the first of its class.
  const cars = classes.flatMap((c, n) => Array.from({ length: c.cars }, (_, i) => ({ ...c, from: (i / c.cars + n * 0.061 + (i * i % 3) * 0.035) % 1, star: c.name === star.class && i === 0 })));
  const mine = cars.find((c) => c.star);

  return {
    keys: ['traffic', 'night'],
    hold: { night: 1.4 },   // long enough to see the sun come up
    async prepare({ layer, stamp, part, box, col, mono, COLOR }) {
      const centred = (top, height, ...children) => layer(top, height, col({ width: W, height, alignItems: 'center', justifyContent: 'center', gap: 12 }, ...children));
      const title = (top, text, size, color = COLOR.white) => centred(top, size + 30, box({ fontFamily: 'Title', fontWeight: 900, fontSize: size, color }, text));
      const classesTitle = await title(310, `${classes.length} CLASSES, 1 TRACK`, 58);
      const chips = await Promise.all(classes.map((_, n) => layer(1560, 90, box({ width: W, height: 90, justifyContent: 'center', alignItems: 'center', gap: 16 },
        classes.map((c, i) => box({ alignItems: 'center', gap: 12, padding: '12px 20px', borderRadius: 14, backgroundColor: i === n ? 'rgba(7,10,16,.85)' : 'transparent', opacity: i === n ? 1 : 0 },
          box({ width: 26, height: 26, borderRadius: 13, backgroundColor: c.color }), mono(30, COLOR.white, c.name)))))));
      const card = await centred(1530, 170, box({ flexDirection: 'column', alignItems: 'center', gap: 10, padding: '20px 40px', borderRadius: 24, backgroundColor: 'rgba(7,10,16,.9)', border: `4px solid ${ACCENT}` },
        box({ fontFamily: 'Title', fontWeight: 900, fontSize: 48, color: ACCENT }, star.name.toUpperCase()), mono(30, COLOR.white, `${star.car} · ${star.class}`)));
      const name = await layer(0, 90, box({ width: W, height: 90, justifyContent: 'center', alignItems: 'center' }, mono(40, COLOR.bg, star.short, { padding: '4px 16px', borderRadius: 12, backgroundColor: ACCENT })));
      const nightTitle = [await title(262, `${Math.round((sunrise - sunset) / 60)} HOURS`, 128, ACCENT), await title(405, 'WITHOUT SUN', 62)];
      const sunTimes = await centred(1580, 80, mono(34, COLOR.white, `SUNSET ${lap.sunset}  ·  SUNRISE ${lap.sunrise}`));
      const label = await centred(1315, 50, mono(28, COLOR.soft, 'TIME AT DAYTONA', { letterSpacing: 4 }));
      const dates = await Promise.all(days.map((d) => centred(1490, 50, mono(32, COLOR.soft, d, { letterSpacing: 3 }))));
      // The clock is set digit by digit, each one drawn once.
      const STEP = 82, digits = {};
      for (const c of '0123456789:') digits[c] = await layer(1360, 140, box({ width: W, height: 140, justifyContent: 'center', alignItems: 'center' }, mono(132, COLOR.white, c)));
      const clock = (frame, m) => {
        const at = (start + Math.floor(m)) % 1440, text = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
        [...text].forEach((c, i) => stamp(frame, digits[c], { dx: (i - 2) * STEP }));
      };

      const { words } = part.traffic, said = (test, fallback) => words.find((w) => test.test(w.text))?.at ?? fallback;
      const maxAt = said(new RegExp(`^${star.short}\\b`, 'i'), part.traffic.from + 3), passAt = said(/^pass/i, maxAt + 2);
      const hoursAt = part.night.words.find((w) => /^\d/.test(w.text))?.at ?? part.night.from + 1;
      // The fastest car comes past the star's just as the voice says so.
      const fastest = cars[0];
      fastest.from = mine.from + (passAt - part.traffic.from) * (1 / mine.seconds - 1 / fastest.seconds) - 0.004;

      // Race minutes against the video's clock: slow while the traffic is shown, then round the night.
      const keys = [[part.traffic.from, 0], [part.night.from, 100], [hoursAt, sunset + 130], [part.night.end, sunrise + 40], [part.list.from, 1439.9]];
      const raceAt = (t) => {
        const i = Math.max(1, keys.findIndex((k) => k[0] >= t)), [t0, m0] = keys[i - 1], [t1, m1] = keys[i];
        return t >= keys.at(-1)[0] ? keys.at(-1)[1] : m0 + (m1 - m0) * clamp((t - t0) / (t1 - t0));
      };
      const base = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${track.path}" stroke="#05080d" stroke-width="52"/><path d="${track.path}" stroke="#3b4658" stroke-width="38"/><path d="${track.path}" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" stroke-dasharray="14 18"/></g></svg>`)).ensureAlpha().raw().toBuffer();
      const road = { x: 0, y: 0, w: W, h: H, px: base };

      return async (frame, t, scene) => {
        const m = raceAt(t), night = dark(m), since = t - part.traffic.from;
        sky(frame, m);
        if (night > 0) for (const s of stars) {
          const a = night * (0.45 + 0.35 * Math.sin(t * 2 + s.p));
          for (let Y = s.y; Y < s.y + s.r * 2; Y++) for (let X = s.x; X < Math.min(W, s.x + s.r * 2); X++) for (let c = 0, to = (Y * W + X) * 3; c < 3; c++) frame[to + c] += (255 - frame[to + c]) * a;
        }
        stamp(frame, road, { alpha: clamp((t - part.traffic.from) / 0.25) });

        const picked = scene === 'traffic' && t >= maxAt, shown = [];
        let drawn = '', star_;
        for (const car of cars) {
          const share = car.from + since / car.seconds, { at: [x, y], to: [tx, ty] } = track.at(share);
          const angle = (Math.atan2(ty - y, tx - x) * 180) / Math.PI, fade = picked && !car.star ? 0.55 : 1;
          const trail = Array.from({ length: 6 }, (_, i) => track.at(share - (i + 1) * 0.008).at);
          if (night > 0.05) drawn += `<path d="M0 0L150 -46L150 46Z" fill="url(#beam)" opacity="${night * fade}" transform="translate(${x} ${y}) rotate(${angle})"/>`;
          drawn += `<polyline points="${[[x, y], ...trail].map((p) => p.join(',')).join(' ')}" fill="none" stroke="${car.color}" stroke-width="10" stroke-opacity="${0.45 * fade}" stroke-linecap="round" stroke-linejoin="round"/>`;
          const dot = `<circle cx="${x}" cy="${y}" r="${car.star ? 23 : 15}" fill="${car.color}" fill-opacity="${fade}" stroke="${car.star ? ACCENT : '#05080d'}" stroke-width="${car.star ? 7 : 4}"/>`;
          if (car.star) { star_ = [x, y]; shown.push(dot); } else drawn += dot;
        }
        const ring = picked ? `<circle cx="${star_[0]}" cy="${star_[1]}" r="${44 + 8 * Math.sin(t * 9)}" fill="none" stroke="${ACCENT}" stroke-width="6"/>` : '';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="1360"><defs><linearGradient id="beam" gradientUnits="userSpaceOnUse" x1="0" x2="150"><stop stop-color="#fff3c4" stop-opacity=".75"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient></defs>${drawn}${ring}${shown.join('')}</svg>`;
        stamp(frame, { x: 0, y: 0, w: W, h: 1360, px: await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer() });
        if (scene === 'traffic') stamp(frame, name, { dx: star_[0] - W / 2, dy: star_[1] - 76 - (name.y + name.h / 2), alpha: clamp((t - maxAt) / 0.15) });

        const pop = (l, at, extra) => { const k = clamp((t - at) / 0.18); if (k) stamp(frame, l, { alpha: k, scale: 1 + 0.35 * (1 - smooth(k)), ...extra }); };
        stamp(frame, label);
        clock(frame, m);
        stamp(frame, dates[start + m >= 1440 ? 1 : 0]);
        if (scene === 'traffic') {
          pop(classesTitle, part.traffic.from);
          if (t < maxAt) chips.forEach((chip, n) => pop(chip, part.traffic.from + 0.25 + n * 0.3));
          else pop(card, maxAt);
        } else {
          nightTitle.forEach((l, i) => pop(l, hoursAt + i * 0.45));
          pop(sunTimes, hoursAt + 0.9);
        }
      };
    },
  };
}
