import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Chat } from './brain.ts';

/**
 * The built-in brain: the same Qwen 2.5 model J-me was tuned on, run inside J-me itself by
 * llama.cpp (node-llama-cpp), on the GPU when there is one. It exists so the installed app needs
 * nothing else: no Ollama. The model file is downloaded once, when the person asks for it, into
 * the data folder. Nothing here is loaded until it is used.
 */
export interface LocalModel {
  id: string;
  /** what the status line and settings call it */
  name: string;
  uri: string;
  /** download size, for the button */
  gb: number;
}
const LARGE: LocalModel = { id: 'qwen2.5-7b', name: 'Qwen 2.5 7B (built in)', uri: 'hf:bartowski/Qwen2.5-7B-Instruct-GGUF:Q4_K_M', gb: 4.7 };
const SMALL: LocalModel = { id: 'qwen2.5-3b', name: 'Qwen 2.5 3B (built in)', uri: 'hf:bartowski/Qwen2.5-3B-Instruct-GGUF:Q4_K_M', gb: 1.9 };
// For a machine with no graphics card of its own: half the 3B's work, and Apache 2.0.
const LIGHT: LocalModel = { id: 'qwen2.5-1.5b', name: 'Qwen 2.5 1.5B (built in)', uri: 'hf:bartowski/Qwen2.5-1.5B-Instruct-GGUF:Q4_K_M', gb: 1.0 };
/** Which size the person wants: the one that suits the machine, or one they chose. */
export type BrainSize = 'auto' | 'large' | 'small' | 'light';
const BY_SIZE = { large: LARGE, small: SMALL, light: LIGHT };

/** llama.cpp's JSON grammar (grammars/json.gbnf), kept here: the library reads its copy from a
 *  folder it cannot find inside an installed app's archive. */
const JSON_GRAMMAR = String.raw`root   ::= object
value  ::= object | array | string | number | ("true" | "false" | "null") ws
object ::=
  "{" ws (
            string ":" ws value
    ("," ws string ":" ws value)*
  )? "}" ws
array  ::=
  "[" ws (
            value
    ("," ws value)*
  )? "]" ws
string ::=
  "\"" (
    [^"\\\x7F\x00-\x1F] |
    "\\" (["\\bfnrt] | "u" [0-9a-fA-F]{4})
  )* "\"" ws
number ::= ("-"? ([0-9] | [1-9] [0-9]{0,15})) ("." [0-9]+)? ([eE] [-+]? [0-9] [1-9]{0,15})? ws
ws ::= | " " | "\n" [ \t]{0,20}
`;

type LlamaModule = typeof import('node-llama-cpp');
type Llama = Awaited<ReturnType<LlamaModule['getLlama']>>;
let mod: Promise<{ m: LlamaModule; llama: Llama }> | null = null;
/** llama.cpp itself, loaded once. Never compiles: only the binaries that shipped. */
function runtime(): Promise<{ m: LlamaModule; llama: Llama }> {
  if (!mod) {
    mod = (async () => {
      const m = await import('node-llama-cpp');
      const llama = await m.getLlama({ build: 'never', progressLogs: false, logLevel: m.LlamaLogLevel.error });
      return { m, llama };
    })();
    mod.catch(() => { mod = null; });
  }
  return mod;
}

/** The model for this machine. Automatic: 7B with 6 GB or more of memory on a graphics card of
 *  its own, 3B with 3 GB or more, else 1.5B. Memory that a processor's built-in graphics shares
 *  with the system does not count: it is as slow as the processor it belongs to (a Mac with
 *  Apple's own chip aside, where the shared memory is what the graphics run on). */
export async function suitableModel(size: BrainSize = 'auto'): Promise<LocalModel & { gpu: string; size: Exclude<BrainSize, 'auto'>; auto: Exclude<BrainSize, 'auto'> }> {
  const { llama } = await runtime();
  const gpu = llama.gpu ? String(llama.gpu) : 'cpu';
  let own = 0;
  try {
    if (llama.gpu) {
      const v = await llama.getVramState();
      own = v.total - (v.unifiedSize || 0);
      const names = (await llama.getGpuDeviceNames().catch(() => [] as string[])).join(' | ');
      const builtIn = /\b(UHD|HD|Iris|Xe)\b.*Graphics|Radeon\(TM\)\s*(\d+\w*\s*)?Graphics|Radeon\s+Vega|Adreno|Microsoft Basic/i.test(names);
      const card = /\b(RTX|GTX|Quadro|Tesla|Arc\b|RX\s?\d|Radeon Pro)/i.test(names);
      if (builtIn && !card) own = 0;
      // Apple's own chips are the exception: all of their memory is shared and it is fast.
      if (gpu === 'metal' && process.arch === 'arm64') own = v.total;
    }
  } catch {}
  const auto = own >= 6e9 ? 'large' : own >= 3e9 ? 'small' : 'light';
  const pick = size === 'auto' ? auto : size;
  return { ...BY_SIZE[pick], gpu, size: pick, auto };
}

interface Marker { id: string; name: string; file: string }
// One marker for each model that is whole on disk, so going back to one already fetched costs
// nothing. (brain.json is where the first versions kept their only one.)
const markerOf = (dir: string, id: string) => path.join(dir, `brain-${id}.json`);
const readMarker = (dir: string, file: string): Marker | null => {
  try {
    const m = JSON.parse(readFileSync(file, 'utf8')) as Marker;
    return m.file && existsSync(path.join(dir, m.file)) ? m : null;
  } catch {
    return null;
  }
};

/** A downloaded model, if it is whole on disk: the one asked for, or any. */
export function downloadedModel(dir: string, id?: string): Marker | null {
  const old = readMarker(dir, path.join(dir, 'brain.json'));
  if (id) return readMarker(dir, markerOf(dir, id)) ?? (old?.id === id ? old : null);
  for (const m of Object.values(BY_SIZE)) { const got = readMarker(dir, markerOf(dir, m.id)); if (got) return got; }
  return old;
}

/** Download the model for this machine (or the size chosen). `onProgress` gets 0..1. */
export async function downloadModel(dir: string, onProgress: (fraction: number, model: LocalModel) => void, size: BrainSize = 'auto'): Promise<Marker> {
  const { m } = await runtime();
  const model = await suitableModel(size);
  mkdirSync(dir, { recursive: true });
  const dl = await m.createModelDownloader({
    modelUri: model.uri,
    dirPath: dir,
    showCliProgress: false,
    onProgress: ({ totalSize, downloadedSize }) => { if (totalSize) onProgress(downloadedSize / totalSize, model); },
  });
  const file = await dl.download();
  // The marker is written last: a download cut short leaves no marker and is resumed next time.
  const marker: Marker = { id: model.id, name: model.name, file: path.relative(dir, file) };
  writeFileSync(markerOf(dir, model.id), JSON.stringify(marker, null, 2) + '\n');
  return marker;
}

export interface LocalBrain {
  chat: Chat;
  name: string;
  /** 'cuda', 'vulkan', 'metal' or 'cpu' */
  gpu: string;
}

let loaded: { dir: string; file: string; brain: Promise<LocalBrain>; drop?: () => void } | null = null;

/** Load the downloaded model (once; it stays in memory) and give back a brain. */
export function loadLocalBrain(dir: string, id?: string): Promise<LocalBrain> {
  const marker = downloadedModel(dir, id);
  if (!marker) return Promise.reject(new Error('the built-in brain is not downloaded yet'));
  if (loaded && loaded.dir === dir && loaded.file === marker.file) return loaded.brain;
  // another size was chosen: the one in memory makes room
  const before = loaded;
  loaded = null;
  let mine: { drop?: () => void } = {};
  const brain = (async (): Promise<LocalBrain> => {
    const { m, llama } = await runtime();
    if (before) { await before.brain.catch(() => {}); try { before.drop?.(); } catch {} }
    const model = await llama.loadModel({ modelPath: path.join(dir, marker.file) });
    // Room for the instructions, a minute of talk and the answer; more when the memory is there
    // (catching up after a pause reads up to ten minutes).
    const context = await model.createContext({ contextSize: { min: 4096, max: 8192 } });
    const sequence = context.getSequence();
    mine.drop = () => { void context.dispose().then(() => model.dispose()).catch(() => {}); };
    const json = new m.LlamaGrammar(llama, { grammar: JSON_GRAMMAR });
    let queue: Promise<unknown> = Promise.resolve();
    const chat: Chat = (messages, o) => {
      // One at a time: there is one context. Each call is a fresh, short chat; the model keeps
      // the instructions it has already read (they open every call) and reads only what is new.
      const run = queue.catch(() => {}).then(async () => {
        const system = messages.filter((x) => x.role === 'system').map((x) => x.content).join('\n\n');
        const user = messages.filter((x) => x.role !== 'system').map((x) => x.content).join('\n\n');
        const session = new m.LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false, ...(system ? { systemPrompt: system } : {}) });
        try {
          return await session.prompt(user, {
            temperature: o.temperature ?? 0.3,
            maxTokens: o.maxTokens ?? 600,
            signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
            ...(o.json ? { grammar: json } : {}),
          });
        } finally {
          session.dispose();
        }
      });
      queue = run;
      return run;
    };
    return { chat, name: marker.name, gpu: llama.gpu ? String(llama.gpu) : 'cpu' };
  })();
  const entry = { dir, file: marker.file, brain, get drop() { return mine.drop; } };
  loaded = entry;
  brain.catch(() => { if (loaded && loaded.brain === brain) loaded = null; });
  return brain;
}
