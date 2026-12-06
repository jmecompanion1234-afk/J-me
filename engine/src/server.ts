import http from 'node:http';
import { Speakers } from './speakers.ts';
import { promises as fs, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import type { EngineEvent, Mode } from './types.ts';
import { Engine, type EngineOptions } from './engine.ts';
import { LiveSource } from './sources/live.ts';
import { SessionLog, newSessionId } from './session_log.ts';
import { LocalDocs } from './providers/localdocs.ts';
import { frontierAnswer, type FrontierSettings } from './frontier.ts';
import { ensureSpeechModels, haveSpeechModels } from './models.ts';
import { PLAN_FILE, parsePlanText, planItemSaid, planText, readPlan, type PlanItem } from './plan.ts';
import { downloadedModel, downloadModel, loadLocalBrain, suitableModel, type BrainSize } from './localbrain.ts';
import type { Chat } from './brain.ts';

export interface ServeOptions {
  port: number;
  host: string;
  uiDir: string;
  modelsDir: string;
  sessionsDir: string;
  mode: Mode;
  docsDir?: string;
  /** brain, window and cadence; mode and docs come from the fields above */
  engine?: Partial<EngineOptions>;
  /** extra files served by URL path (the desktop page borrows the extension's card panel) */
  statics?: Record<string, string>;
  /** where the settings live (a JSON file); absent: in memory, for this run only */
  settingsFile?: string;
  /** where the plan (what was got ready ahead) is kept; without it the plan lasts as long as the server */
  planFile?: string;
  /** when the port is taken, take any free one instead of failing */
  portFallback?: boolean;
  /** where the built-in brain's model file lives; absent: Ollama is the only brain */
  localBrainDir?: string;
  /** download the speech models into modelsDir when they are not there (the installed app) */
  fetchModels?: boolean;
  /** write the once-a-second queue snapshots to the session log (default true) */
  logQueue?: boolean;
  log: (line: string) => void;
}

export interface Served {
  port: number;
  close(): Promise<void>;
}

/** What a person can change while it runs. Stored in the settings file, shown on every screen. */
export interface Settings {
  /** which brain: Ollama when it is running, else the built-in one (auto), or one of them always */
  brain?: 'auto' | 'ollama' | 'builtin';
  /** the built-in brain's size: what suits the machine, or one the person chose */
  brainSize?: BrainSize;
  /** the Ollama model */
  model?: string;
  /** the AI a card hands off to */
  aiService?: 'chatgpt' | 'claude' | 'perplexity';
  searchDocs?: boolean;
  searchWeb?: boolean;
  /** the folder of the person's own documents */
  docsDir?: string;
  /** "Answer here": a frontier model with the person's own key */
  frontier?: FrontierSettings | null;
  /** the first-run screen has been seen and closed */
  welcomed?: boolean;
}
/** Any screen may flip these; the rest only the machine itself (a phone on the Wi-Fi must not
 *  point J-me at a folder or read a key). */
const OPEN_KEYS = new Set(['aiService', 'searchDocs', 'searchWeb']);
const LOCAL_KEYS = new Set(['brain', 'brainSize', 'model', 'docsDir', 'frontier', 'welcomed']);
/** A stored API key never goes back to a screen; this stands in for it. */
const KEY_MASK = '••••••••';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ogg': 'audio/ogg',
};

const isLoopback = (addr: string | undefined) => !!addr && (addr === '::1' || addr.startsWith('127.') || addr.startsWith('::ffff:127.'));

/** The models an Ollama server has pulled, or null when it does not answer. */
async function ollamaModels(host: string): Promise<string[] | null> {
  try {
    const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = (await res.json()) as { models?: { name: string }[] };
    return (data.models ?? []).map((m) => m.name);
  } catch {
    return null;
  }
}

/**
 * The live server: serves the page, takes audio PCM over WebSocket, broadcasts engine events to
 * every connected screen. One engine, one session, many screens. The desktop app runs this
 * inside itself; `npm start` runs it for a browser tab.
 */
export async function serve(o: ServeOptions): Promise<Served> {
  const sessionId = newSessionId(o.mode);
  const log = new SessionLog(o.sessionsDir, sessionId);
  const started = Date.now();
  const clock = () => (Date.now() - started) / 1000;
  // who the room's page shows as speaking; a line is written a moment after it was said
  const speakers = new Speakers();
  const HEARD_LATE = 0.6;
  const sockets = new Set<WebSocket>();
  const send = (ws: WebSocket, ev: unknown) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(ev)); };
  const broadcast = (ev: unknown) => { for (const ws of sockets) send(ws, ev); };

  // ---- settings: one JSON file, the same on every screen ----
  let stored: Record<string, unknown> = {};
  if (o.settingsFile) {
    try { stored = JSON.parse(readFileSync(o.settingsFile, 'utf8')) as Record<string, unknown>; } catch {}
  }
  const settings = stored as Settings;
  // What the command line named wins over what was stored.
  if (o.docsDir) settings.docsDir = o.docsDir;
  if (o.engine?.anticipator?.model) settings.model = o.engine.anticipator.model;
  const saveSettings = () => {
    if (!o.settingsFile) return;
    try {
      mkdirSync(path.dirname(o.settingsFile), { recursive: true });
      writeFileSync(o.settingsFile, JSON.stringify(stored, null, 2) + '\n');
    } catch (e) {
      o.log(`  ! could not save settings: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // the ear's models: there already, or fetched once by the installed app on first run
  let earOk = !o.fetchModels || haveSpeechModels(o.modelsDir);
  let earFailed = false;

  let docs: LocalDocs | undefined;
  let docsInfo: { dir: string; files: number; chunks: number; unread: number; reading?: boolean } | null = null;
  let docsLoad = 0;
  async function loadDocs(): Promise<void> {
    const mine = ++docsLoad;
    docs = undefined;
    docsInfo = null;
    if (settings.docsDir) {
      const d = new LocalDocs(settings.docsDir);
      docsInfo = { dir: settings.docsDir, files: 0, chunks: 0, unread: 0, reading: true };
      const chunks = await d.index();
      // a newer choice of folder was made while this one was being read
      if (mine !== docsLoad) return;
      docs = d;
      docsInfo = { dir: settings.docsDir, files: d.names().length, chunks, unread: d.unread.length };
      o.log(`local docs: ${chunks} chunks indexed from ${settings.docsDir}`);
    }
    applySettings();
  }

  /** What a screen sees: everything but the key. */
  const settingsEvent = () => ({
    type: 'settings',
    values: {
      model: engine.anticipator.opts.model,
      aiService: settings.aiService ?? 'chatgpt',
      searchDocs: settings.searchDocs !== false,
      searchWeb: settings.searchWeb !== false,
      docsDir: settings.docsDir ?? '',
      docsInfo,
      welcomed: !!settings.welcomed,
      ear: earOk ? 'ready' : earFailed ? 'failed' : 'getting',
      brain: settings.brain ?? 'auto',
      brainInfo: { builtin: !!o.localBrainDir, downloaded: o.localBrainDir ? (downloadedModel(o.localBrainDir, wantBrain)?.name ?? null) : null, size: settings.brainSize ?? 'auto', downloading: brainDownload, active: brainName, note: brainNote, checked: brainChecked },
      plan: { file: planFolderFile(), notes: plan.notes, lines: plan.lines, loading: plan.loading, problems: plan.problems, items: plan.items.map((i) => ({ kind: i.kind, text: i.text, used: !!i.used })) },
      frontier: settings.frontier ? { ...settings.frontier, key: settings.frontier.key ? KEY_MASK : '' } : null,
    },
  });

  // ---- the engine: rebuilt when a listen starts in another mode (room / media) ----
  let mode = o.mode;
  let context: string | undefined;
  let wantBrain: string | undefined;
  // ---- the plan: what was got ready before the room opened ----
  // With a documents folder chosen, the plan is a file in it ("J-me plan.md"), so each project
  // folder carries its own: choosing the folder brings its plan, and the file can be written by
  // hand. With no folder it is kept with the settings. The songs a playlist opened into are
  // remembered beside the settings, so a plan that has not changed is not fetched again.
  const plan: { notes: string; lines: string; items: PlanItem[]; problems: string[]; loading: boolean } = { notes: '', lines: '', items: [], problems: [], loading: false };
  type Kept = { notes: string; lines: string; items: PlanItem[] };
  const planFolderFile = () => (settings.docsDir ? path.join(settings.docsDir, PLAN_FILE) : '');
  const keptPlans = (): Record<string, Kept> => {
    if (!o.planFile) return {};
    try { const all = JSON.parse(readFileSync(o.planFile, 'utf8')) as Record<string, Kept>; return all && typeof all === 'object' ? all : {}; } catch { return {}; }
  };
  const savePlan = (folderToo = true) => {
    const where = planFolderFile();
    try {
      if (where && folderToo) {
        if (plan.notes.trim() || plan.lines.trim() || existsSync(where)) writeFileSync(where, planText(plan.notes, plan.lines));
      }
      if (o.planFile) {
        const all = keptPlans();
        all[settings.docsDir ?? ''] = { notes: plan.notes, lines: plan.lines, items: plan.items.map(({ used, ...i }) => i) };
        mkdirSync(path.dirname(o.planFile), { recursive: true });
        writeFileSync(o.planFile, JSON.stringify(all, null, 2) + '\n');
      }
    } catch (e) { o.log(`  ! could not save the plan: ${e instanceof Error ? e.message : String(e)}`); }
  };
  let planLoad = 0;
  async function setPlan(notes: string, lines: string, known?: PlanItem[], fromFile = false): Promise<void> {
    const mine = ++planLoad;
    plan.notes = notes.slice(0, 2000);
    const same = lines.slice(0, 20000) === plan.lines && (plan.items.length > 0 || !lines.trim());
    plan.lines = lines.slice(0, 20000);
    plan.loading = false;
    if (known) { plan.items = known.map((i) => ({ ...i, used: false })); plan.problems = []; }
    else if (!same) {
      plan.loading = true;
      plan.problems = [];
      plan.items = [];
      broadcast(settingsEvent());
      const read = await readPlan(plan.lines, (t) => engine.status(t)).catch((e) => ({ items: [] as PlanItem[], problems: [e instanceof Error ? e.message : String(e)] }));
      if (mine !== planLoad) return;
      plan.items = read.items;
      plan.problems = read.problems;
      plan.loading = false;
      const n = plan.items.length;
      engine.status(n ? `${n} thing${n === 1 ? '' : 's'} ready in your plan` : 'the plan is empty');
    }
    savePlan(!fromFile);
    broadcast(settingsEvent());
  }
  /** The plan that goes with the documents folder as it is now (at the start, and when the folder changes). */
  function loadPlan(): void {
    const where = planFolderFile();
    const kept = keptPlans()[settings.docsDir ?? ''];
    let notes = '', lines = '';
    if (where) {
      try { ({ notes, lines } = parsePlanText(readFileSync(where, 'utf8'))); } catch {}
    } else if (kept) { notes = String(kept.notes ?? ''); lines = String(kept.lines ?? ''); }
    const known = kept && kept.lines === lines.slice(0, 20000) && Array.isArray(kept.items) ? kept.items : !lines.trim() ? [] : undefined;
    plan.lines = '';
    plan.items = [];
    void setPlan(notes, lines, known, true);
  }
  // The plan as a running list: a card is added to it (a request that just came in), an item is
  // taken off (it has been played). The lines are then written again from the items, one to a
  // line, so the file in the folder says what the list is now; a song keeps its own Spotify
  // address at the start of its line, which is how it is read back.
  const lineOf = (it: PlanItem) => (it.kind === 'link' ? it.url ?? it.text : it.kind === 'song' && it.url ? `${it.url}  ${it.text}` : it.text);
  function planChanged(): void {
    plan.lines = plan.items.map(lineOf).join('\n').slice(0, 20000);
    plan.problems = [];
    savePlan();
    broadcast(settingsEvent());
  }
  function planAdd(id: string): void {
    const card = engine.queue.snapshot().find((i) => i.id === id) ?? engine.queue.history.find((i) => i.id === id);
    if (!card || plan.loading) return;
    const own = card.info?.copy && /^https:\/\/open\.spotify\.com\/track\//.test(card.info.copy) ? card.info.copy : undefined;
    const it: PlanItem = card.kind === 'song' && card.info
      ? { kind: 'song', text: card.info.by ? `${card.info.title} by ${card.info.by}` : card.info.title, info: card.info, ...(own ? { url: own } : {}), used: true }
      : card.kind === 'prompt' ? { kind: 'prompt', text: card.text, used: true } : { kind: 'lookup', text: card.text, used: true };
    if (plan.items.some((p) => p.kind === it.kind && p.text.toLowerCase() === it.text.toLowerCase())) return;
    if (plan.items.length >= 300) { engine.status('the plan is full (300 things)'); return; }
    plan.items.push(it);
    engine.status(`added to your plan: ${it.text}`);
    planChanged();
  }
  function planRemove(i: number): void {
    if (!plan.items[i] || plan.loading) return;
    plan.items.splice(i, 1);
    planChanged();
  }
  function openPlanItem(i: number, why?: string): void {
    const it = plan.items[i];
    if (!it) return;
    engine.prepared(it, why);
    it.used = true;
    broadcast(settingsEvent());
  }

  const onEvent = (ev: EngineEvent) => {
    // The talk came to something on the shelf: its card goes up.
    if (ev.type === 'segment' && plan.items.length) {
      plan.items.forEach((it, i) => { if (!it.used && planItemSaid(it, ev.segment.text)) openPlanItem(i, 'from your plan: it just came up'); });
    }
    // With no brain the status line has already said so; the same failure every 15 seconds adds nothing.
    if (ev.type === 'error' && brainChecked && !brainName && ev.text.startsWith('anticipator:')) return;
    if (o.logQueue !== false || ev.type !== 'queue') log.write(ev);
    if (ev.type !== 'queue') o.log(describe(ev));
    broadcast(ev);
  };
  const makeEngine = () => {
    const e = new Engine({ ...(o.engine ?? {}), mode, ...(context ? { context } : {}) });
    e.on(onEvent);
    return e;
  };
  let engine = makeEngine();
  /** the built-in brain, once loaded and chosen; undefined means Ollama */
  let activeChat: Chat | undefined;
  let brainName = '';
  /** why the brain in use is not the built-in one that was asked for; '' when it is as asked */
  let brainNote = '';
  /** the first look for a brain is over: until then "none" only means "not looked yet" */
  let brainChecked = false;
  /** 0..1 while the built-in brain's model is downloading */
  let brainDownload: number | null = null;
  function applySettings(): void {
    engine.anticipator.opts.chat = activeChat;
    engine.opts.fetchWeb = settings.searchWeb !== false;
    engine.opts.docs = settings.searchDocs !== false && docs?.ready ? docs : undefined;
    if (settings.model) engine.anticipator.opts.model = settings.model;
  }
  applySettings();
  // The folder is read while the window opens: a shelf of PDFs takes a while.
  loadPlan();
  void loadDocs().then(() => broadcast(settingsEvent()), (e) => o.log(`  ! documents: ${e instanceof Error ? e.message : String(e)}`));
  const ticker = setInterval(() => engine.tick(clock()), 1000);
  ticker.unref();

  /** Which brain is in use. Says so on the status line and in settings, instead of failing
   *  quietly every 15 seconds; what settings show is always the brain the cards come from. */
  async function checkBrain(): Promise<void> {
    const a = engine.anticipator.opts;
    const pref = settings.brain ?? 'auto';
    const dir = o.localBrainDir;
    const was = `${brainName}|${brainNote}|${brainChecked}`;
    const useOllama = (models: string[]) => {
      activeChat = undefined;
      a.chat = undefined;
      if (!(models.includes(a.model) || models.includes(`${a.model}:latest`))) {
        const pick = ['qwen2.5:7b', 'qwen2.5:3b'].find((m) => models.includes(m)) ?? models[0];
        engine.status(`brain: ${pick} (${a.model} is not pulled)`);
        a.model = pick;
      }
      brainName = `${a.model} (Ollama)`;
    };
    try {
      const models = await ollamaModels(a.host);
      if (!dir || pref === 'ollama' || (pref === 'auto' && models?.length)) {
        brainNote = '';
        if (models?.length) return useOllama(models);
        brainName = '';
        onEvent({ type: 'error', now: engine.now, text: models ? `no brain: Ollama has no model yet (run: ollama pull ${a.model})` : 'no brain: Ollama is not running on this machine (ollama.com). The calculator and spoken cues still work.' });
        return;
      }
      // The built-in brain is wanted. When it cannot be used, Ollama stands in if it is there,
      // and the note says why.
      let why: string;
      // which of the built-in models: the one for this machine, or the size that was chosen
      wantBrain = await suitableModel(settings.brainSize ?? 'auto').then((m) => m.id, () => undefined);
      const downloaded = !!downloadedModel(dir, wantBrain);
      if (!downloaded) {
        why = brainDownload === null ? 'the built-in brain is not downloaded yet' : 'the built-in brain is still downloading';
      } else {
        try {
          if (!activeChat) engine.status('loading the built-in brain…');
          const b = await loadLocalBrain(dir, wantBrain);
          activeChat = b.chat;
          applySettings();
          if (brainName !== `${b.name} on ${b.gpu}`) engine.status(`brain: ${b.name} on ${b.gpu}`);
          brainName = `${b.name} on ${b.gpu}`;
          brainNote = '';
          return;
        } catch (e) {
          why = `the built-in brain did not load (${e instanceof Error ? e.message : String(e)})`;
        }
      }
      activeChat = undefined;
      a.chat = undefined;
      if (models?.length) {
        useOllama(models);
        if (brainNote !== why) engine.status(`brain: ${brainName}; ${why}`);
        brainNote = why;
        return;
      }
      brainName = '';
      brainNote = downloaded ? why : '';
      if (downloaded) onEvent({ type: 'error', now: engine.now, text: `no brain: ${why}. The calculator and spoken cues still work.` });
      else if (brainDownload === null) onEvent({ type: 'error', now: engine.now, text: 'no brain yet: open settings (⚙) and get the built-in brain, or start Ollama. The calculator and spoken cues still work.' });
    } finally {
      brainChecked = true;
      if (`${brainName}|${brainNote}|${brainChecked}` !== was) broadcast(settingsEvent());
    }
  }

  /** Download the built-in brain's model (the person pressed the button), then switch to it. */
  function getBrain(): void {
    const dir = o.localBrainDir;
    if (!dir || brainDownload !== null) return;
    brainDownload = 0;
    broadcast(settingsEvent());
    let last = -1;
    downloadModel(dir, (f, model) => {
      const pct = Math.floor(f * 100);
      if (pct === last) return;
      last = pct;
      brainDownload = f;
      engine.status(`getting the built-in brain (${model.gb} GB, once): ${pct}%`);
      broadcast(settingsEvent());
    }, settings.brainSize ?? 'auto').then(
      () => { brainDownload = null; broadcast(settingsEvent()); return checkBrain(); },
      (e) => { brainDownload = null; broadcast(settingsEvent()); onEvent({ type: 'error', now: engine.now, text: `the built-in brain did not download: ${e instanceof Error ? e.message : String(e)}` }); },
    );
  }

  function setSettings(values: Record<string, unknown>, local: boolean): void {
    let reloadDocs = false;
    let recheckBrain = false;
    for (const [k, v] of Object.entries(values ?? {})) {
      if (!(OPEN_KEYS.has(k) || (local && LOCAL_KEYS.has(k)))) continue;
      if (k === 'aiService' && (v === 'chatgpt' || v === 'claude' || v === 'perplexity')) settings.aiService = v;
      else if ((k === 'searchDocs' || k === 'searchWeb') && typeof v === 'boolean') settings[k] = v;
      else if (k === 'model' && typeof v === 'string' && v.trim()) { settings.model = v.trim(); recheckBrain = true; }
      else if (k === 'brain' && (v === 'auto' || v === 'ollama' || v === 'builtin')) { settings.brain = v; recheckBrain = true; }
      else if (k === 'brainSize' && (v === 'auto' || v === 'large' || v === 'small' || v === 'light')) { settings.brainSize = v; recheckBrain = true; }
      else if (k === 'welcomed' && typeof v === 'boolean') settings.welcomed = v;
      else if (k === 'docsDir' && typeof v === 'string') { const was = settings.docsDir; settings.docsDir = v.trim() || undefined; reloadDocs = true; if (was !== settings.docsDir) loadPlan(); }
      else if (k === 'frontier') {
        const f = v as FrontierSettings | null;
        if (!f || !f.provider) settings.frontier = null;
        else settings.frontier = {
          provider: f.provider,
          // the mask coming back means "the key I already gave you"
          key: f.key === KEY_MASK ? (settings.frontier?.key ?? '') : String(f.key ?? ''),
          model: String(f.model ?? ''),
          ...(f.baseUrl ? { baseUrl: String(f.baseUrl) } : {}),
        };
      }
    }
    saveSettings();
    applySettings();
    if (recheckBrain) void checkBrain();
    const done = () => {
      broadcast(settingsEvent());
      const on = [engine.opts.docs ? `your documents (${docsInfo?.files ?? 0} files)` : '', engine.opts.fetchWeb ? 'the web' : ''].filter(Boolean);
      engine.status(`searching: ${on.join(' + ') || 'nothing, both switches off'}`);
    };
    if (reloadDocs) { const reading = loadDocs(); broadcast(settingsEvent()); reading.then(done, (e) => { onEvent({ type: 'error', now: engine.now, text: `documents: ${e instanceof Error ? e.message : String(e)}` }); done(); }); }
    else done();
  }

  /** Answer one card with the person's frontier model (their own key, kept on this machine). */
  async function answerHere(id: string): Promise<void> {
    const e = engine;
    const it = e.queue.snapshot().find((i) => i.id === id);
    if (!it) return;
    const f = settings.frontier;
    if (!f || (!f.key && f.provider !== 'custom')) { e.setAnswer(id, 'No key yet: open settings and add your API key under "Answer inside J-me".', 'frontier'); return; }
    e.setAnswer(id, '…', 'frontier');
    try {
      const question = it.kind === 'prompt' ? it.text : `${it.text}\n\nWhat should I know about this?`;
      const fromDocs = (it.results ?? []).filter((r) => r.source === 'docs').slice(0, 3).map((r) => `- ${r.title}: ${(r.snippet || '').slice(0, 240)}`);
      const asked = fromDocs.length ? `${question}\n\nFrom my own documents (use them when they answer it, and say which):\n${fromDocs.join('\n')}` : question;
      const text = await frontierAnswer(f, asked, (it.anchor?.text ?? '').replace(/\s+/g, ' ').slice(0, 300));
      e.setAnswer(id, text || '(no answer)', 'frontier');
    } catch (err) {
      e.setAnswer(id, 'could not answer: ' + (err instanceof Error ? err.message : String(err)), 'frontier');
    }
  }

  // ---- the ear's models: fetched once by the installed app, on first run ----
  let earLoading: Promise<void> | null = null;
  function ensureEar(): void {
    if (earOk || earLoading) return;
    if (earFailed) { earFailed = false; broadcast(settingsEvent()); }
    earLoading = ensureSpeechModels(o.modelsDir, (t) => engine.status(t)).then(
      () => { earOk = true; engine.status('speech models ready'); broadcast(settingsEvent()); },
      (e) => { earLoading = null; earFailed = true; broadcast(settingsEvent()); onEvent({ type: 'error', now: engine.now, text: `${e instanceof Error ? e.message : String(e)}. Check the connection, then switch listening off and on.` }); },
    );
  }

  const uiRoot = path.resolve(o.uiDir);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    // The transcript of this listen, to keep: only for this machine.
    if (url.pathname === '/api/transcript') {
      if (!isLoopback(req.socket.remoteAddress)) { res.writeHead(403).end(); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(engine.record()));
      return;
    }
    if (url.pathname === '/api/brain') {
      // The settings view's model list. Only this machine may ask.
      if (!isLoopback(req.socket.remoteAddress)) { res.writeHead(403).end(); return; }
      const a = engine.anticipator.opts;
      const models = await ollamaModels(a.host);
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      // What the built-in brain would be on this machine (this loads llama.cpp, not a model).
      const suitable = o.localBrainDir ? await suitableModel(settings.brainSize ?? 'auto').then((m) => ({ name: m.name, gb: m.gb, gpu: m.gpu, size: m.size, auto: m.auto }), () => null) : null;
      res.end(JSON.stringify({ host: a.host, model: a.model, running: !!models, models: models ?? [], suitable }));
      return;
    }
    let full = o.statics?.[url.pathname];
    if (!full) {
      const file = url.pathname === '/' ? '/index.html' : url.pathname;
      full = path.join(uiRoot, path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
      if (!full.startsWith(uiRoot)) {
        res.writeHead(403).end();
        return;
      }
    }
    try {
      const body = await fs.readFile(full);
      res.writeHead(200, { 'content-type': MIME[path.extname(full)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });

  const listen = (port: number) => new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, o.host, () => { server.off('error', reject); resolve(); });
  });
  try {
    await listen(o.port);
  } catch (e) {
    if (!(o.portFallback && (e as NodeJS.ErrnoException).code === 'EADDRINUSE')) throw e;
    await listen(0);
  }
  const port = (server.address() as AddressInfo).port;

  // A web page in any browser tab can open a WebSocket to localhost, so only this server's own
  // page is let in: the Origin must be the address the page was loaded from. Tools with no
  // Origin (scripts, tests) connect as before.
  const wss = new WebSocketServer({
    server,
    verifyClient: ({ origin, req }: { origin?: string; req: http.IncomingMessage }) => {
      if (!origin) return true;
      try { return new URL(origin).host === req.headers.host; } catch { return false; }
    },
  });
  wss.on('connection', (ws, req) => {
    sockets.add(ws);
    const local = isLoopback(req.socket.remoteAddress);
    let live: LiveSource | null = null;
    send(ws, { type: 'hello', mode, sessionId, now: clock() } satisfies EngineEvent);
    send(ws, settingsEvent());
    send(ws, { type: 'queue', now: clock(), items: engine.queue.snapshot() } satisfies EngineEvent);
    for (const s of engine.transcript.window(clock(), 120)) send(ws, { type: 'segment', segment: s } satisfies EngineEvent);
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        if (!earOk) return; // still downloading: this audio is not heard
        if (!live) {
          try {
            live = new LiveSource({
              modelsDir: o.modelsDir,
              sampleRate: 16000,
              numThreads: 4,
              clock,
              onSegment: (seg) => { const who = speakers.during(seg.t0 - HEARD_LATE, seg.t1 - HEARD_LATE); void engine.addSegment(who ? { ...seg, speaker: who } : seg); },
              onStatus: (t) => engine.status(t),
            });
          } catch (e) {
            onEvent({ type: 'error', now: engine.now, text: `the ear did not load (speech models missing? run: npm run setup): ${e instanceof Error ? e.message : String(e)}` });
            return;
          }
          engine.status('audio connected');
        }
        const buf = data as Buffer;
        live.push(new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
        return;
      }
      let msg: { type: string; id?: string; text?: string; who?: string; notes?: string; lines?: string; i?: number; mode?: string; context?: string; values?: Record<string, unknown> };
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg.type === 'pin' && msg.id) engine.pin(msg.id);
      else if (msg.type === 'unpin' && msg.id) engine.unpin(msg.id);
      else if (msg.type === 'pull' && msg.id) {
        const it = engine.pull(msg.id);
        if (it) send(ws, { type: 'item', now: clock(), item: it, change: 'pulled' } satisfies EngineEvent);
      } else if (msg.type === 'ask' && msg.text) engine.ask(msg.text);
      else if (msg.type === 'answer' && msg.id) void answerHere(msg.id);
      else if (msg.type === 'pause') engine.pause();
      else if (msg.type === 'resume') void engine.resume();
      else if (msg.type === 'set' && msg.values) setSettings(msg.values, local);
      else if (msg.type === 'brain-get' && local) getBrain();
      else if (msg.type === 'ear-get' && local) ensureEar();
      else if (msg.type === 'share') engine.share('asked for');
      else if (msg.type === 'plan-set' && local) void setPlan(typeof msg.notes === 'string' ? msg.notes : '', typeof msg.lines === 'string' ? msg.lines : '');
      else if (msg.type === 'plan-open' && typeof msg.i === 'number') openPlanItem(msg.i);
      else if (msg.type === 'plan-add' && local && typeof msg.id === 'string') planAdd(msg.id);
      else if (msg.type === 'plan-remove' && local && typeof msg.i === 'number') planRemove(msg.i);
      else if (msg.type === 'speaking' && local && Array.isArray(msg.who)) speakers.now(clock(), msg.who.filter((h: unknown): h is string => typeof h === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(h)).slice(0, 6));
      else if (msg.type === 'comment' && local && typeof msg.text === 'string') void engine.comment(typeof msg.who === 'string' ? msg.who : '', msg.text);
      else if (msg.type === 'start') {
        // The switch flipped on: a new listen starts from an empty queue, in the mode that
        // suits the source (the room decays faster than a podcast).
        const want = msg.mode === 'room' || msg.mode === 'media' ? msg.mode : mode;
        // what is playing, from the page; or what the person wrote this is for, in the plan
        const ctx = typeof msg.context === 'string' && msg.context.trim() ? msg.context.trim().slice(0, 1200) : plan.notes.trim() ? `The person's own notes on what this is: ${plan.notes.trim().slice(0, 1100)}` : undefined;
        for (const it of plan.items) it.used = false;
        engine.reset();
        if (want !== mode || ctx !== context) {
          mode = want;
          context = ctx;
          engine = makeEngine();
          applySettings();
        }
        broadcast({ type: 'hello', mode, sessionId, now: clock() } satisfies EngineEvent);
        engine.status('listening');
        ensureEar();
        void checkBrain();
      } else if (msg.type === 'stop') {
        live?.flush();
        engine.status('stopped listening');
      }
    });
    ws.on('close', () => {
      sockets.delete(ws);
      live?.flush();
    });
  });

  ensureEar();
  // The desktop app warms its brain while the window opens, so the first card is not late.
  if (o.localBrainDir) void checkBrain();
  o.log(`J-me listening at http://localhost:${port}  (session ${sessionId}, log ${log.file})`);
  return {
    port,
    close: async () => {
      clearInterval(ticker);
      for (const ws of sockets) ws.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await log.close();
    },
  };
}

function describe(ev: EngineEvent): string {
  switch (ev.type) {
    case 'segment':
      return `  [${ev.segment.t0.toFixed(0)}s] ${ev.segment.text}`;
    case 'item':
      return `  ${ev.change.padEnd(7)} ${ev.item.kind.padEnd(6)} ${ev.item.text}  (score ${ev.item.score.toFixed(2)})`;
    case 'status':
      return `  · ${ev.text}`;
    case 'error':
      return `  ! ${ev.text}`;
    default:
      return `  ${ev.type}`;
  }
}
