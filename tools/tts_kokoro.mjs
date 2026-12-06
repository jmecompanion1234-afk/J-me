// Turn a [m:ss] transcript into a spoken wav with natural voices: the Kokoro model (open,
// Apache 2.0) run on this machine by sherpa-onnx, two voices alternating by line. Nothing is
// sent anywhere. This is how the desktop app's demo recording is made.
//
//   node tools/tts_kokoro.mjs samples/tour.txt sessions/tour.wav [--voices 6,1] [--speed 1.0] [--model models/tts/kokoro-en-v0_19]
//
// The model (about 330 MB) is not in the repository. Get it once:
//   https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2
// and unpack it into models/tts/. Voices in that model, by number: 0 af, 1 af_bella, 2 af_nicole,
// 3 af_sarah, 4 af_sky, 5 am_adam, 6 am_michael, 7 bf_emma, 8 bf_isabella, 9 bm_george, 10 bm_lewis.
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const [input, output] = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
if (!input || !output) { console.error('usage: node tools/tts_kokoro.mjs IN.txt OUT.wav [--voices 6,1] [--speed 1.0] [--model DIR]'); process.exit(2); }
const dir = path.resolve(opt('model', path.join(ROOT, 'models', 'tts', 'kokoro-en-v0_19')));
if (!existsSync(path.join(dir, 'model.onnx'))) { console.error(`no voice model in ${dir}: see the top of this file for where to get it`); process.exit(2); }
const voices = opt('voices', '6,1').split(',').map(Number);
const speed = Number(opt('speed', '1.0'));

const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
const tts = new sherpa.OfflineTts({
  model: { kokoro: { model: path.join(dir, 'model.onnx'), voices: path.join(dir, 'voices.bin'), tokens: path.join(dir, 'tokens.txt'), dataDir: path.join(dir, 'espeak-ng-data') }, numThreads: 4, provider: 'cpu' },
  maxNumSentences: 1,
});

// How the names are said, where the spelling would be read wrong.
const SAY = [[/\bJ-me\b/g, 'Jamie'], [/\bAntikythera\b/g, 'Anti-kith-era'], [/\bA\.I\.(?=\s|$)/g, 'A I']];
const lines = readFileSync(input, 'utf8').split(/\r?\n/).map((l) => l.replace(/^\[\d+:\d+\]\s*/, '').trim()).filter(Boolean);
const parts = [];
let rate = 24000;
lines.forEach((line, i) => {
  let text = line;
  for (const [from, to] of SAY) text = text.replace(from, to);
  const audio = tts.generate({ text, sid: voices[i % voices.length], speed });
  rate = audio.sampleRate;
  parts.push(Float32Array.from(audio.samples), new Float32Array(Math.round(rate * 0.55)));
  process.stdout.write(`\r${i + 1}/${lines.length}`);
});
const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
let at = 0;
for (const p of parts) { all.set(p, at); at += p.length; }
sherpa.writeWave(path.resolve(output), { samples: all, sampleRate: rate });
console.log(`\nwrote ${output}: ${(all.length / rate).toFixed(0)} s, voices ${voices.join(' and ')}`);
