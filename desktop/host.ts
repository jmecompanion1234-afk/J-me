// The desktop app's engine process: the same live server `npm start` runs, started by the
// Electron shell (desktop/main.mjs) with its folders in the environment. It runs apart from the
// window so speech recognition never stalls the interface. Reports its port to the shell.
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../engine/src/server.ts';

const env = process.env;
// The shell says where the app's files are (inside the installed app this file is a bundle
// in desktop/dist, so its own place is no guide).
const ROOT = env.JME_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = env.JME_DATA ?? ROOT;
const settingsFile = path.join(data, 'settings.json');

// First run: start from the brain `npm run setup` chose for this machine, when it ran.
let model: string | undefined;
try {
  readFileSync(settingsFile);
} catch {
  try { model = JSON.parse(readFileSync(path.join(ROOT, 'jme.local.json'), 'utf8')).model; } catch {}
}

const parent = (process as unknown as { parentPort?: { postMessage(m: unknown): void } }).parentPort;
try {
  const served = await serve({
    port: Number(env.JME_PORT ?? 8787),
    portFallback: true,
    host: env.JME_HOST ?? '127.0.0.1',
    uiDir: path.join(ROOT, 'desktop', 'ui'),
    statics: {
      '/overlay.js': path.join(ROOT, 'extension', 'overlay.js'),
      '/worklet.js': path.join(ROOT, 'ui', 'worklet.js'),
      '/icon.png': path.join(ROOT, 'extension', 'icons', '128.png'),
    },
    // The developer install has the speech models in the J-me folder; the installed app
    // downloads them into the user's data folder the first time it runs.
    modelsDir: env.JME_MODELS ?? (existsSync(path.join(ROOT, 'models', 'silero_vad.onnx')) ? path.join(ROOT, 'models') : path.join(data, 'models')),
    fetchModels: true,
    localBrainDir: env.JME_BRAIN ?? path.join(data, 'models', 'brain'),
    sessionsDir: path.join(data, 'sessions'),
    settingsFile,
    planFile: path.join(data, 'plan.json'),
    mode: 'media',
    logQueue: false,
    engine: { anticipator: { ...(model ? { model } : {}), ...(env.JME_OLLAMA ? { host: env.JME_OLLAMA } : {}) } },
    log: (line) => console.log(line),
  });
  parent?.postMessage({ port: served.port });
} catch (e) {
  console.error(e);
  parent?.postMessage({ error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
}
