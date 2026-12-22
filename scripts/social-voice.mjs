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
  dord: 'D O R D,', DORD: 'D O R D,',
  GP: 'Grand Prix', IMSA: 'Imsuh', MOTOGP: 'MotoGP', WSBK: 'World Superbike', INDYCAR: 'IndyCar', SUPERCARS: 'Supercars',
  IGTC: 'Intercontinental GT', GTWCE: 'GT World Challenge Europe', 'S. FORMULA': 'Super Formula', 'EURO RX': 'Euro Rallycross', 'PORSCHE SC': 'Porsche Supercup', 'ASIAN LMS': 'Asian Le Mans',
  Bagnaia: 'Ban-yah-yah', Bezzecchi: 'Bet-zekky', Bottas: 'Bott-us', Bulega: 'Boo-layga', Coulthard: 'Cool-tard',
  Hocevar: 'Hoe-sevar', Leclerc: 'Le Clair', Neuville: 'Noo-veel', Ogier: 'Ozhiay', Palou: 'Pa-low',
  Piastri: 'Pee-astree', Wehrlein: 'Vairline', Verstappen: 'Ver Stappen',
  Portimão: 'Portimowng', Bouarfa: 'Boo-arfa', Agadir: 'Aggadeer', Smara: 'Smahra', Marrakech: 'Marrakesh', 'Al-Attiyah': 'Al-Atteeya', Benavides: 'Benna-veedes',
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
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX-timestamped', { dtype: 'fp32', device: 'cpu' });
  // Between the words and the sound: note which letters went in and how long each one lasts.
  const model = tts.model;
  tts.model = async (input) => {
    tts.letters = input.input_ids.tolist()[0].map((id) => tts.tokenizer.decode([Number(id)]));
    if (tts.dry) return { waveform: { data: new Float32Array(0) } };
    const output = await model(input);
    tts.lengths = [...output.durations.data].map(Number);
    return output;
  };
  return tts;
}

/** Where each group of letters between two spaces starts, as positions in tts.letters. */
const groups = (letters) => letters.flatMap((l, i) => (i && /\S/.test(l) && l !== '$' && (i === 1 || !letters[i - 1].trim()) ? [i] : []));

/**
 * The lines as sound: { rate, clips: [{ samples, length, words }] }, with the
 * silence around each line cut off. `words` says when each word starts, in
 * seconds; a word said in several parts (D O R D) lists them all in `parts`.
 */
export async function speak(lines, voice) {
  const tts = await (loading ??= load());
  if (!tts.voices[voice]) throw new Error(`No voice "${voice}". There are: ${Object.keys(tts.voices).join(', ')}`);
  const clips = [];
  let rate;
  for (const line of lines) {
    const { audio, sampling_rate } = await tts.generate(spoken(line), { voice });
    rate = sampling_rate;
    const { letters, lengths } = tts, starts = groups(letters);
    const loud = (v) => Math.abs(v) > 0.01, pad = Math.round(rate * 0.04);
    const cut = Math.max(0, audio.findIndex(loud) - pad), samples = audio.slice(cut, audio.findLastIndex(loud) + pad * 2);
    const unit = audio.length / lengths.reduce((a, b) => a + b, 0) / rate;
    const at = starts.map((i) => Math.max(0, lengths.slice(0, i).reduce((a, b) => a + b, 0) * unit - cut / rate));
    // "24" is said as two words, so count what each start of the line turns into.
    const written = line.split(/\s+/), words = [];
    tts.dry = true;
    for (let n = 1, before = 0; n <= written.length; n++) {
      await tts.generate(spoken(written.slice(0, n).join(' ')), { voice });
      const upTo = Math.min(groups(tts.letters).length, at.length), from = Math.min(before, at.length - 1);
      words.push({ text: written[n - 1], at: at[from], parts: at.slice(from, Math.max(upTo, from + 1)) });
      before = upTo;
    }
    tts.dry = false;
    clips.push({ samples, length: samples.length / rate, words });
  }
  return { rate, clips };
}
