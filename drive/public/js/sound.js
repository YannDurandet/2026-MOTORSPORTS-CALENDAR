// Sound, all of it made here with the Web Audio API: the engine (a loop of firing pulses built at
// start-up and played faster or slower with the revs), tyres, kerbs, walls, wind, tunnels, the
// cars round you, the start lights and the flag. Nothing is downloaded.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const BASE = 6000; // rpm the engine loops are built at
export const ENGINE = { cylinders: 6, idle: 4200, max: 12200, tone: 1, whistle: 1 };

/**
 * An engine as a short loop: one pulse each time a cylinder fires, each cylinder a little
 * different, rung through the resonances of an exhaust. It joins up end to end.
 * `twoStroke` fires every revolution (a kart's buzz), `metal` rings inharmonic partials
 * (an old engine's clatter), `bright` adds a high sheen (a modern screamer).
 */
export function engineLoop(rate, { cylinders = 6, tone = 1, rough = 0.35, lope = 0, seed = 1, twoStroke = false, metal = 0, bright = 0 } = {}) {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cycle = (twoStroke ? 60 : 120) / BASE; // s to fire every cylinder once
  const cycles = Math.round(0.8 / cycle);
  const length = Math.round(cycles * cycle * rate);
  const dry = new Float32Array(length), out = new Float32Array(length);
  const weights = Array.from({ length: cylinders }, () => 0.7 + random() * 0.6);
  // a V8 with a cross-plane crank fires unevenly, which is its burble
  const offsets = lope ? Array.from({ length: cylinders }, () => (random() - 0.5) * 2 * lope) : null;
  const pulse = Math.round(rate * 0.006);
  for (let k = 0; k < cycles * cylinders; k++) {
    const at = Math.round(((k + (offsets?.[k % cylinders] ?? 0) + (random() - 0.5) * 0.03) / (cycles * cylinders)) * length);
    const weight = weights[k % cylinders] * (0.9 + random() * 0.2);
    for (let i = 0; i < pulse; i++) {
      const t = i / rate;
      dry[(at + i + length) % length] += weight * Math.exp(-t / 0.0012)
        * (Math.sin(2 * Math.PI * 210 * tone * t) + rough * (random() * 2 - 1) + metal * 0.9 * (random() * 2 - 1) * Math.exp(-t / 0.003));
    }
  }
  const partials = [[170, 2.5, 0.9], [600 * tone, 3, 1], [1500 * tone, 4, 0.6], [3200 * tone, 5, 0.3]];
  if (bright) partials.push([5200 * tone, 6, 0.22 * bright], [7600 * tone, 7, 0.1 * bright]);
  if (metal) for (const [f, q] of [[613, 9], [1237, 10], [2417, 12], [4111, 13]]) partials.push([f * tone, q, 0.07 * metal]);
  for (const [f, q, gain] of partials) ring(dry, out, rate, f, q, gain);
  let peak = 0;
  for (let i = 0; i < length; i++) {
    out[i] += dry[i] * 0.25;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < length; i++) out[i] *= 0.9 / peak;
  out.pulses = cycles * cylinders; // how many firing pulses the loop holds (the test reads this)
  return out;
}

/** How often the cylinders fire, per second, at `rpm`: a two-stroke fires every revolution. */
export const firingRate = (engine, rpm) => (rpm / 60) * engine.cylinders / (engine.twoStroke ? 1 : 2);
/** The rev limiter: at the top of the revs the ignition cuts in and out, about 26 times a second. */
export const limiter = (engine, rpm, t) => (rpm >= engine.max * 0.995 ? (Math.sin(t * 2 * Math.PI * 26) > 0 ? 1 : 0.12) : 1);

// a band-pass run round the loop twice, so that its end flows into its start
function ring(input, output, rate, f, q, gain) {
  const w = (2 * Math.PI * f) / rate, alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha, a1 = -2 * Math.cos(w), a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < input.length; i++) {
      const x = input[i], y = (alpha * (x - x2) - a1 * y1 - a2 * y2) / a0;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      if (pass) output[i] += y * gain;
    }
  }
}

/** Revs (rpm) for a gear and how far through it (0 to 1) the speed is. */
export function revs(gear, through, engine = ENGINE) {
  const low = gear <= 1 ? engine.idle : engine.max * 0.66;
  return low + (engine.max - low) * clamp(through, 0, 1);
}

/**
 * `gearAt(kmh)` gives [gear, how far through it]. Sound starts on the first key or tap, as
 * browsers insist.
 */
export function createSound({ on = true, gearAt }) {
  let ctx = null, nodes = null, enabled = on, engine = ENGINE, built = null;
  let gear = 1, cut = 0, popIn = 0, scraping = 0, quiet = true, heard = 1, pushed = 0;

  const noiseBuffer = () => {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  };
  const node = (kind, settings = {}) => {
    const n = ctx[`create${kind}`]();
    for (const [key, value] of Object.entries(settings)) {
      if (n[key] instanceof AudioParam) n[key].value = value;
      else n[key] = value;
    }
    return n;
  };
  const chain = (...list) => {
    for (let i = 0; i + 1 < list.length; i++) list[i].connect(list[i + 1]);
    return list[0];
  };
  const loop = (buffer, offset = 0) => {
    const source = node('BufferSource', { buffer, loop: true });
    source.start(0, offset);
    return source;
  };
  const toward = (param, value, time = 0.04) => param.setTargetAtTime(value, ctx.currentTime, time);

  function loops() {
    const voice = { twoStroke: engine.twoStroke, metal: engine.metal ?? 0, bright: engine.bright ?? 0 };
    const make = (options) => {
      const data = engineLoop(ctx.sampleRate, { cylinders: engine.cylinders, tone: engine.tone, lope: engine.lope ?? 0, ...voice, ...options });
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data, 0);
      return buffer;
    };
    const rough = engine.rough ?? 0.35;
    return { drive: make({ rough }), coast: make({ rough: Math.min(0.95, rough + 0.55), seed: 7 }) };
  }

  // the loops that play the engine, yours and the rivals': made again when the car changes
  function voices() {
    for (const source of [nodes.driving, nodes.coasting, ...nodes.others.map((v) => v.source)]) {
      source?.stop();
      source?.disconnect();
    }
    nodes.driving = loop(built.drive);
    nodes.coasting = loop(built.coast, 0.3);
    nodes.driving.connect(nodes.drive);
    nodes.coasting.connect(nodes.coast);
    nodes.others.forEach((voice, i) => {
      voice.source = loop(built.drive, 0.15 * (i + 1));
      voice.source.connect(voice.band);
    });
  }

  function build() {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context({ latencyHint: 'interactive' });
    const master = node('Gain', { gain: 0 });
    const limit = node('DynamicsCompressor', { threshold: -14, knee: 18, ratio: 6, attack: 0.004, release: 0.2 });
    chain(master, limit, ctx.destination);

    // the echo of a tunnel: noise dying away
    const impulse = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    const echo = node('Convolver', { buffer: impulse }), wet = node('Gain', { gain: 0 });
    chain(echo, wet, master);
    const outside = node('Gain');
    outside.connect(master);
    outside.connect(echo);

    built = loops();
    const noise = noiseBuffer();

    // your engine: on the throttle and off it, muffled by one filter
    const filter = node('BiquadFilter', { type: 'lowpass', frequency: 2000, Q: 0.7 });
    const shift = node('Gain');
    chain(filter, shift, outside);
    const drive = node('Gain', { gain: 0 }), coast = node('Gain', { gain: 0.25 });
    drive.connect(filter);
    coast.connect(filter);
    const sub = node('Oscillator', { type: 'triangle', frequency: 100 }), subGain = node('Gain', { gain: 0 });
    chain(sub, subGain, filter);
    sub.start();
    const whistle = node('Oscillator', { type: 'sine', frequency: 3000 }), whistleGain = node('Gain', { gain: 0 });
    chain(whistle, whistleGain, shift);
    whistle.start();

    // tyres: two narrow bands of noise that waver, and climb a little as the slide grows
    const squeal = node('Gain', { gain: 0 });
    const bands = [930, 1420].map((f) => {
      const band = node('BiquadFilter', { type: 'bandpass', frequency: f, Q: 11 });
      band.base = f;
      chain(loop(noise, f / 1000), band, squeal);
      return band;
    });
    const waver = node('Oscillator', { frequency: 11 }), depth = node('Gain', { gain: 35 });
    waver.connect(depth);
    for (const band of bands) depth.connect(band.frequency);
    waver.start();
    squeal.connect(outside);

    // kerbs: a low buzz that beats as the stripes go by
    const rumble = node('Gain', { gain: 0 }), beat = node('Gain', { gain: 0.5 });
    const stripes = node('Oscillator', { type: 'square', frequency: 20 }), half = node('Gain', { gain: 0.5 });
    chain(loop(noise, 0.9), node('BiquadFilter', { type: 'lowpass', frequency: 260 }), beat, rumble, master);
    chain(stripes, half, beat.gain);
    stripes.start();

    // rain: a hiss all round, louder for what the tyres throw up
    const rain = node('Gain', { gain: 0 });
    chain(loop(noise, 0.7), node('BiquadFilter', { type: 'highpass', frequency: 1800 }), rain, master);

    // wind, and the scrape of a wall
    const wind = node('Gain', { gain: 0 }), windBand = node('BiquadFilter', { type: 'lowpass', frequency: 500 });
    chain(loop(noise, 1.3), windBand, wind, master);
    const scrape = node('Gain', { gain: 0 });
    chain(loop(noise, 0.4), node('BiquadFilter', { type: 'bandpass', frequency: 2600, Q: 0.9 }), scrape, outside);

    // the three nearest cars
    const others = [0, 1, 2].map(() => {
      const band = node('BiquadFilter', { type: 'lowpass', frequency: 2600 });
      const gain = node('Gain', { gain: 0 }), pan = ctx.createStereoPanner ? node('StereoPanner') : null;
      chain(band, gain, ...(pan ? [pan] : []), outside);
      return { source: null, gain, pan, band, who: null };
    });

    // an air horn, for the car that has one (`horn`, two notes)
    const horn = node('Gain', { gain: 0 }), pipes = [0, 1].map(() => node('Oscillator', { type: 'sawtooth', frequency: 220 }));
    chain(horn, node('BiquadFilter', { type: 'lowpass', frequency: 1800 }), outside);
    for (const pipe of pipes) {
      pipe.connect(horn);
      pipe.start();
    }

    nodes = { master, wet, outside, filter, shift, drive, coast, driving: null, coasting: null, sub, subGain, whistle, whistleGain, squeal, bands, rumble, stripes, rain, wind, windBand, scrape, others, noise, horn, pipes };
    voices();
  }

  // a burst of noise or a tone that dies away, on top of everything
  function burst({ noise = false, type = 'sine', from, to = from, level, time, filter }) {
    // muted, the clock is stopped: anything started now would all play at once later
    if (!nodes || !enabled) return;
    const source = noise ? node('BufferSource', { buffer: nodes.noise }) : node('Oscillator', { type, frequency: from });
    if (!noise) source.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + time);
    const gain = node('Gain', { gain: 0 });
    gain.gain.setValueAtTime(level, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + time);
    chain(source, ...(filter ? [node('BiquadFilter', filter)] : []), gain, nodes.outside);
    source.start(0, noise ? Math.random() : 0);
    source.stop(ctx.currentTime + time + 0.05);
  }

  function unlock() {
    if (!enabled) return;
    if (!ctx) build();
    if (ctx?.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
  }
  if (typeof addEventListener === 'function') {
    for (const type of ['keydown', 'pointerdown', 'touchend']) addEventListener(type, unlock, { capture: true });
    addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend().catch(() => {});
      else if (enabled) ctx.resume().catch(() => {});
    });
  }

  const rpmAt = (speed) => {
    const [g, through] = gearAt(speed * 3.6);
    return [g, revs(g, through, engine)];
  };

  return {
    get on() { return enabled; },
    get context() { return ctx; },
    get master() { return nodes?.master ?? null; },
    set(value) {
      enabled = value;
      if (value) unlock();
      else ctx?.suspend().catch(() => {});
    },
    /** Another car's engine (cars.js). */
    setEngine(next) {
      if (next === engine) return;
      engine = next;
      if (!nodes) return;
      built = loops();
      voices();
    },

    /** Nothing but quiet: the menu and the circuit from the air. */
    hush() {
      if (!nodes || quiet) return;
      quiet = true;
      toward(nodes.master.gain, 0, 0.06);
    },

    /**
     * Once a frame while driving. `car` is yours, `controls` the keys, `tunnel` whether you are in
     * one, `rivals` the other cars and `wet` whether it is raining.
     */
    // `level`, `pitch` and `outside` are for a replay: heard from beside the road, the car is
    // fainter, its note bends as it goes past and there is no wind.
    update(dt, { car, controls, tunnel = false, rivals = [], level = 1, pitch = 1, outside = false, wet = false, rough = false }) {
      if (!enabled || !nodes || ctx.state !== 'running') return;
      if (quiet || level !== heard) {
        quiet = false;
        heard = level;
        toward(nodes.master.gain, 0.8 * level, 0.08);
      }
      const speed = Math.hypot(car.vx, car.vz);
      let [now, rpm] = rpmAt(speed);
      const throttle = controls.throttle > 0 ? 1 : 0;
      if (car.spin > 0) rpm = engine.idle + (engine.max - engine.idle) * (throttle ? 0.9 : 0.35); // wheels free
      if (speed < 2 && throttle) rpm = engine.idle * 1.5;
      if (now !== gear && car.spin <= 0) {
        if (now > gear) { // up: a clipped note and a crack from the back
          cut = 0.06;
          burst({ noise: true, level: 0.22 * throttle + 0.04, time: 0.07, filter: { type: 'bandpass', frequency: 900, Q: 0.8 } });
        } else cut = -0.09; // down: a blip
        gear = now;
      }
      cut = cut > 0 ? Math.max(0, cut - dt) : Math.min(0, cut + dt);
      // the limiter: at the top of the revs the ignition cuts in and out, and the note sags a touch
      const limited = throttle && rpm >= engine.max * 0.995;
      const chop = limiter(engine, rpm, ctx.currentTime);
      const rate = (rpm / BASE) * pitch * (limited ? 0.985 : 1), high = clamp((rpm - engine.idle) / (engine.max - engine.idle), 0, 1);
      const push = throttle || cut < 0 ? 1 : 0;
      for (const source of [nodes.driving, nodes.coasting]) toward(source.playbackRate, rate, 0.025);
      toward(nodes.drive.gain, push ? 0.5 * (limited ? chop : 1) : 0.04, limited ? 0.006 : 0.03);
      toward(nodes.coast.gain, push ? 0.08 : 0.28, 0.05);
      toward(nodes.filter.frequency, 700 + 4200 * push + 3200 * high, 0.05);
      toward(nodes.shift.gain, cut > 0 ? 0.2 : 1, 0.01);
      const firing = firingRate(engine, rpm);
      const honk = engine.horn && controls.horn;
      if (honk) nodes.pipes.forEach((pipe, i) => toward(pipe.frequency, engine.horn[i] * pitch, 0.005));
      toward(nodes.horn.gain, honk ? 0.3 : 0, honk ? 0.012 : 0.06);
      toward(nodes.sub.frequency, (firing / 2) * pitch, 0.025);
      toward(nodes.subGain.gain, (0.1 + 0.06 * push) * (engine.sub ?? 1), 0.05);
      toward(nodes.whistle.frequency, 2200 + 3800 * high, 0.15);
      toward(nodes.whistleGain.gain, engine.whistle * push * high * 0.012, 0.2);
      // pops on the overrun; a turbo also sighs as you lift, and bangs as it waits for you
      if (engine.turbo && pushed && !push && high > 0.35) burst({ noise: true, level: 0.16, time: 0.3, filter: { type: 'highpass', frequency: 3200 } });
      pushed = push;
      popIn -= dt;
      if (!push && high > (engine.turbo ? 0.25 : 0.45) && speed > (engine.turbo ? 8 : 20) && popIn <= 0) {
        popIn = 0.05 + Math.random() * 0.22;
        const loud = engine.turbo ? 2.4 : 1;
        if (Math.random() < 0.7) burst({ noise: true, level: loud * (0.05 + Math.random() * 0.1), time: 0.04, filter: { type: 'bandpass', frequency: 500 + Math.random() * 900, Q: 1.2 } });
      }

      const slide = Math.max(car.slide, car.spin > 0 ? 9 : 0);
      // the squeal grows with the slip and with speed, and its note climbs as the slide does
      const squealAmt = speed > 6 ? clamp((slide - 2.2) / 7, 0, 1) : 0;
      toward(nodes.squeal.gain, squealAmt * (0.3 + 0.35 * clamp(speed / 80, 0, 1)), 0.04);
      for (const band of nodes.bands) toward(band.frequency, band.base + slide * 26, 0.06);
      toward(nodes.rumble.gain, !outside && (car.kerb || rough) && speed > 5 ? 0.9 : 0, 0.015);
      toward(nodes.stripes.frequency, clamp(speed / 1.6, 4, 60), 0.02);
      toward(nodes.wind.gain, outside ? 0 : (speed / 84) ** 2 * 0.26, 0.1);
      toward(nodes.windBand.frequency, 300 + speed * 7, 0.1);
      scraping = Math.max(0, scraping - dt);
      toward(nodes.scrape.gain, scraping > 0 && speed > 3 ? Math.min(0.35, speed / 120) : 0, 0.02);
      toward(nodes.wet.gain, tunnel ? 0.7 : 0, 0.12);
      toward(nodes.rain.gain, !wet ? 0 : (tunnel ? 0.008 : 0.03) + (outside ? 0 : (speed / 84) * 0.07), 0.2);

      // the cars nearest you, a voice each, kept on the same car while it stays near
      const near = rivals
        .map((other) => ({ other, d: Math.hypot(other.x - car.x, other.z - car.z) }))
        .filter((r) => r.d < 70)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3);
      for (const voice of nodes.others) if (!near.some((r) => r.other === voice.who)) voice.who = null;
      for (const { other } of near) {
        if (nodes.others.some((v) => v.who === other)) continue;
        const free = nodes.others.find((v) => !v.who);
        if (free) free.who = other;
      }
      for (const voice of nodes.others) {
        const found = near.find((r) => r.other === voice.who);
        if (!found) {
          toward(voice.gain.gain, 0, 0.1);
          continue;
        }
        const { other, d } = found;
        const dx = (car.x - other.x) / (d || 1), dz = (car.z - other.z) / (d || 1);
        // closing on you raises the note, going away lowers it — the pass-by bend
        const closing = (other.vx - car.vx) * dx + (other.vz - car.vz) * dz;
        const [, theirs] = rpmAt(Math.hypot(other.vx, other.vz));
        toward(voice.source.playbackRate, (theirs / BASE) * clamp(1 + closing / 343, 0.8, 1.22), 0.05);
        toward(voice.gain.gain, 0.5 / (1 + d / 7) ** 1.35, 0.08);
        toward(voice.band.frequency, 3800 - 40 * d, 0.1);
        if (voice.pan) {
          // how far to your right it is: right of the way you point is (-cos, sin)
          const right = (other.x - car.x) * -Math.cos(car.psi) + (other.z - car.z) * Math.sin(car.psi);
          toward(voice.pan.pan, clamp(right / Math.max(4, d), -1, 1) * 0.8, 0.08);
        }
      }
    },

    /** A wall, met at `speed` m/s (once a physics step, while it is touched). */
    hit(speed) {
      if (!nodes || speed <= 0) return;
      scraping = 0.08;
      if (speed > 3 && !(this.thud > ctx.currentTime)) {
        this.thud = ctx.currentTime + 0.18;
        const level = clamp(speed / 22, 0.15, 0.9);
        burst({ noise: true, level, time: 0.28, filter: { type: 'lowpass', frequency: 700 } });
        burst({ from: 110, to: 45, level: level * 0.8, time: 0.22 });
      }
    },
    /** A start light coming on, or all of them going out. */
    lamp(out) {
      burst({ type: 'square', from: out ? 988 : 494, level: out ? 0.16 : 0.11, time: out ? 0.45 : 0.14, filter: { type: 'lowpass', frequency: 2400 } });
    },
    /** The winners on their steps. */
    fanfare() {
      if (!nodes) return;
      [[392, 0, 0.16], [392, 150, 0.16], [392, 300, 0.16], [523, 480, 0.5], [659, 900, 0.22], [784, 1120, 0.22], [1047, 1340, 0.9]]
        .forEach(([f, at, time]) => setTimeout(() => burst({ type: 'square', from: f, level: 0.09, time, filter: { type: 'lowpass', frequency: 2600 } }), 400 + at));
    },
    /** The chequered flag. */
    flag() {
      if (!nodes) return;
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => burst({ type: 'triangle', from: f, level: 0.22, time: 0.35 }), i * 110));
    },
  };
}
