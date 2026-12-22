/**
 * social-voice.mjs: reads the lines of a video out loud. Used by social.mjs;
 * how-to in docs/social-posts.md.
 *
 * The voice is Kokoro (Apache-2.0, free for business use). It runs on this
 * computer: the first video downloads it into social/.voice (about 700 MB, not
 * in git and not in package.json), after that it works offline.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';

/** Words the voice gets wrong, spelled the way they sound. Add your own. */
const SAY = {
  GP: 'Grand Prix', IMSA: 'Imsuh', MOTOGP: 'MotoGP', WSBK: 'World Superbike', INDYCAR: 'IndyCar', SUPERCARS: 'Supercars',
  IGTC: 'Intercontinental GT', 'S. FORMULA': 'Super Formula', 'EURO RX': 'Euro Rallycross', 'PORSCHE SC': 'Porsche Supercup', 'ASIAN LMS': 'Asian Le Mans',
  Bagnaia: 'Ban-yah-yah', Bezzecchi: 'Bet-zekky', Bottas: 'Bott-us', Bulega: 'Boo-layga', Coulthard: 'Cool-tard',
  Hocevar: 'Hoe-sevar', Leclerc: 'Le Clair', Neuville: 'Noo-veel', Ogier: 'Ozhiay', Palou: 'Pa-low',
  Piastri: 'Pee-astree', Wehrlein: 'Vairline',
  Buriram: 'Booriram', Interlagos: 'Interlahgoss', Mugello: 'Moojello', Sachsenring: 'Zaksenring',
};
const ANY = new RegExp(`(?<![\\p{L}\\p{N}])(${Object.keys(SAY).map((w) => w.replace(/\./g, '\\.')).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
const spoken = (text) => text.replace(ANY, (word) => SAY[word]);

const HOME = resolve(ROOT, 'social/.voice');
const MODULE = resolve(HOME, 'node_modules/kokoro-js/dist/kokoro.js');
let loading;
async function load() {
  if (!existsSync(MODULE)) {
    console.log('  … downloading the voice (first time only, a few minutes)');
    mkdirSync(HOME, { recursive: true });
    // One plain command string, because npm is a .cmd file on Windows.
    const { status } = spawnSync('npm install --prefix . --no-audit --no-fund kokoro-js@1.2.1', { cwd: HOME, shell: true, stdio: ['ignore', 'ignore', 'inherit'] });
    if (status) throw new Error('The voice could not be downloaded. Try again, or add --no-voice for a silent video.');
  }
  const { KokoroTTS } = await import(pathToFileURL(MODULE).href);
  return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
}

/** The lines as sound: { rate, clips: [samples] }, with the silence around each one cut off. */
export async function speak(lines, voice) {
  const tts = await (loading ??= load());
  if (!tts.voices[voice]) throw new Error(`No voice "${voice}". There are: ${Object.keys(tts.voices).join(', ')}`);
  const clips = [];
  let rate;
  for (const line of lines) {
    const { audio, sampling_rate } = await tts.generate(spoken(line), { voice });
    rate = sampling_rate;
    const loud = (v) => Math.abs(v) > 0.01, pad = Math.round(rate * 0.04);
    clips.push(audio.slice(Math.max(0, audio.findIndex(loud) - pad), audio.findLastIndex(loud) + pad * 2));
  }
  return { rate, clips };
}
