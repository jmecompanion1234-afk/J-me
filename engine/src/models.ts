import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

/**
 * The two on-device speech models (Silero VAD and Moonshine, about 250 MB together). The
 * developer install fetches them with `npm run setup`; the installed desktop app fetches them
 * itself the first time it runs, into the user's app-data folder. One download, then offline.
 */
const BASE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/';
const MOONSHINE = 'sherpa-onnx-moonshine-base-en-int8';

export function haveSpeechModels(dir: string): boolean {
  return existsSync(path.join(dir, 'silero_vad.onnx')) && existsSync(path.join(dir, MOONSHINE, 'tokens.txt'));
}

/** Download to a .part file and rename, so a download cut short is never taken for a model. */
async function download(name: string, dest: string, onProgress: (fraction: number) => void): Promise<void> {
  const res = await fetch(BASE + name, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`download failed: ${name} (${res.status})`);
  const total = Number(res.headers.get('content-length') ?? 0);
  const part = dest + '.part';
  const out = createWriteStream(part);
  let got = 0;
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      got += chunk.length;
      if (!out.write(chunk)) await new Promise<void>((r) => out.once('drain', () => r()));
      if (total) onProgress(got / total);
    }
    await new Promise<void>((resolve, reject) => out.end((e?: Error | null) => (e ? reject(e) : resolve())));
  } catch (e) {
    out.destroy();
    rmSync(part, { force: true });
    throw e;
  }
  renameSync(part, dest);
}

/** `tar` ships with Windows 10+, macOS and Linux. On Windows it is named by its full path: a
 *  GNU tar earlier on the PATH (Git's) reads a drive letter as a remote host and fails. */
function untar(archive: string, into: string): Promise<void> {
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe') : 'tar';
  return new Promise((resolve, reject) => {
    const p = spawn(tar, ['-xjf', archive, '-C', into], { stdio: 'ignore', windowsHide: true });
    p.on('error', (e) => reject(new Error(`could not unpack the speech model (is tar installed?): ${e.message}`)));
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`could not unpack the speech model (tar exit ${code})`))));
  });
}

/** Fetch whatever is missing. `say` gets a status line as it goes ("speech models: 43%"). */
export async function ensureSpeechModels(dir: string, say: (text: string) => void): Promise<void> {
  if (haveSpeechModels(dir)) return;
  mkdirSync(dir, { recursive: true });
  let last = -1;
  const progress = (from: number, to: number) => (f: number) => {
    const pct = Math.floor((from + (to - from) * f) * 20) * 5;
    if (pct !== last) { last = pct; say(`getting the speech models, once (about 250 MB): ${pct}%`); }
  };
  say('getting the speech models, once (about 250 MB)…');
  const vad = path.join(dir, 'silero_vad.onnx');
  if (!existsSync(vad)) await download('silero_vad.onnx', vad, progress(0, 0.01));
  if (!existsSync(path.join(dir, MOONSHINE, 'tokens.txt'))) {
    const archive = path.join(dir, 'moonshine.tar.bz2');
    await download(`${MOONSHINE}.tar.bz2`, archive, progress(0.01, 1));
    say('unpacking the speech models…');
    // Unpack beside, then move into place: a half-unpacked folder is never taken for the model.
    const tmp = path.join(dir, '.unpack');
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp);
    try {
      await untar(archive, tmp);
      rmSync(path.join(dir, MOONSHINE), { recursive: true, force: true });
      renameSync(path.join(tmp, MOONSHINE), path.join(dir, MOONSHINE));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
      rmSync(archive, { force: true });
    }
  }
  if (!haveSpeechModels(dir)) throw new Error('the speech models did not arrive whole');
}
