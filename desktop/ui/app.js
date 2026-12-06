// The desktop window's own strip: the listen switch, what to listen to, and settings. The cards
// below it are the extension's panel (overlay.js) talking to the engine through shim.js. The
// same page works in a browser tab (the engine serves it); there the browser asks what to share.
const $ = (id) => document.getElementById(id);
const desk = window.jmeDesktop || null;
if (desk) document.body.classList.add('desktop');
const listenEl = $('listen'), sourceEl = $('source'), noteEl = $('note'), lvlEl = $('lvl');
const jme = window.jme;

const note = (t) => { noteEl.textContent = t || ''; noteEl.classList.toggle('on', !!t); };
try { const s = localStorage.getItem('jme:source'); if (s && [...sourceEl.options].some((o) => o.value === s)) sourceEl.value = s; } catch {}
sourceEl.onchange = () => { try { localStorage.setItem('jme:source', sourceEl.value); } catch {} };

// ---- listening ----
let audioCtx = null, streams = [], busy = false;

async function systemAudio() {
  // In the app this is the computer's own sound, no dialog; in a browser the share dialog asks
  // (pick a tab or the screen, and tick "share audio"). The picture is dropped at once.
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  for (const t of s.getVideoTracks()) t.stop();
  if (!s.getAudioTracks().length) {
    s.getTracks().forEach((t) => t.stop());
    throw new Error(desk ? (desk.platform === 'win32' ? 'this computer gave no sound to listen to' : "this computer's sound can only be captured on Windows so far: use the microphone") : 'no audio in that share: pick a tab or the screen and tick "share audio"');
  }
  return s;
}
const micAudio = (withSystem) => navigator.mediaDevices.getUserMedia({
  // Alone, the microphone should hear a call's far end through the speakers, so no echo
  // cancelling. Beside the computer's own sound it must not hear the speakers twice.
  audio: { channelCount: 1, echoCancellation: withSystem, noiseSuppression: withSystem, autoGainControl: true },
  video: false,
});

async function start() {
  const kind = sourceEl.value;
  try {
    if (kind !== 'mic') streams.push(await systemAudio());
    if (kind !== 'system') streams.push(await micAudio(kind === 'both'));
    note('');
    // Anything that is a conversation I am part of decays like a room; a video like media.
    jme.send({ type: 'start', mode: kind === 'system' ? 'media' : 'room' });
    audioCtx = new AudioContext({ sampleRate: 16000 });
    await audioCtx.audioWorklet.addModule('worklet.js');
    const node = new AudioWorkletNode(audioCtx, 'pcm-forwarder');
    let peak = 0;
    node.port.onmessage = (e) => {
      const a = e.data;
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) sum += a[i] * a[i];
      peak = Math.max(Math.sqrt(sum / (a.length / 4)), peak * 0.7);
      lvlEl.style.width = Math.min(100, Math.round(peak * 400)) + '%';
      jme.sendAudio(a.buffer);
    };
    for (const s of streams) {
      audioCtx.createMediaStreamSource(s).connect(node);
      // The source went away (the device was unplugged, the share was stopped): switch off.
      s.getAudioTracks()[0].onended = () => { if (listenEl.checked) { listenEl.checked = false; stop(); note('the sound source stopped'); } };
    }
    // keep the graph running without playing anything back
    const sink = audioCtx.createGain();
    sink.gain.value = 0;
    node.connect(sink);
    sink.connect(audioCtx.destination);
    sourceEl.disabled = true;
    desk?.listening(true);
    return true;
  } catch (e) {
    for (const s of streams) s.getTracks().forEach((t) => t.stop());
    streams = [];
    const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    note(denied ? (kind === 'system' ? 'nothing was shared' : 'the microphone is not allowed (check the system privacy settings)') : 'could not listen: ' + (e && e.message ? e.message : e));
    return false;
  }
}

function stop() {
  jme.send({ type: 'stop' });
  for (const s of streams) s.getTracks().forEach((t) => t.stop());
  streams = [];
  audioCtx?.close();
  audioCtx = null;
  lvlEl.style.width = '0';
  sourceEl.disabled = false;
  desk?.listening(false);
  jme.panel({ type: 'off' });
}

listenEl.onchange = async () => {
  if (busy) return;
  busy = true;
  try {
    if (listenEl.checked) { if (!(await start())) listenEl.checked = false; }
    else stop();
  } finally { busy = false; }
};
// The tray and the hotkey flip the same switch.
window.jmeToggleListen = () => { if (busy) return; listenEl.checked = !listenEl.checked; listenEl.onchange(); };

// ---- stay on top ----
const ontopBtn = $('ontop'), ontopBox = $('ontopbox');
const linksEl = $('linkspref');
const showOnTop = (on) => { ontopBtn.classList.toggle('on', on); ontopBox.checked = on; ontopBtn.title = on ? 'Staying on top of other windows (click to release)' : 'Stay on top of other windows'; };
if (desk) {
  desk.getWindow().then((w) => { if (w) { showOnTop(w.onTop); linksEl.value = w.links || 'inside'; } });
  linksEl.onchange = async () => { linksEl.value = await desk.setLinks(linksEl.value); };
  desk.onWindow((w) => showOnTop(!!w.onTop));
  ontopBtn.onclick = async () => showOnTop(await desk.setOnTop(!ontopBtn.classList.contains('on')));
  ontopBox.onchange = async () => showOnTop(await desk.setOnTop(ontopBox.checked));
}

// ---- settings ----
const setEl = $('settings');
const MASK = '••••••••';
const DEFAULT_MODEL = { openai: 'gpt-4.1-mini', anthropic: 'claude-sonnet-5-5', custom: 'qwen2.5:7b' };

// The brain: Ollama when it is running, else the model built into J-me (downloaded on request).
let brainApi = null;
async function showBrain() {
  try { brainApi = await (await fetch('/api/brain')).json(); } catch { brainApi = null; }
  renderBrain();
}
function renderBrain() {
  const st = $('brainstate'), sel = $('model'), get = $('brainget');
  const v = jme.settings, b = brainApi, info = v.brainInfo || {};
  $('brainpref').value = v.brain || 'auto';
  if (!b) { st.textContent = 'Looking…'; get.hidden = true; return; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lines = [];
  // What is in use is what the cards come from. The note is why it is not the built-in brain
  // that was asked for (it did not load, or is not downloaded), with Ollama standing in.
  const note = info.note && info.downloading == null ? esc(info.note[0].toUpperCase() + info.note.slice(1)) : '';
  if (info.active) lines.push(`<span class="ok">In use: ${esc(info.active)}.</span>${note ? ` <span class="bad">${note}</span>, so Ollama is standing in.` : ''}`);
  else if (note) lines.push(`<span class="bad">No brain: ${esc(info.note)}.</span> Until there is one, cards come only from the calculator and spoken cues.`);
  else if (info.downloading == null) lines.push('<span class="bad">No brain yet.</span> Until there is one, cards come only from the calculator and spoken cues.');
  lines.push(b.running ? (b.models.length ? 'Ollama is running.' : 'Ollama is running but has no model (in a terminal: <kbd>ollama pull qwen2.5:7b</kbd>).') : 'Ollama is not running.');
  if (info.builtin) {
    if (info.downloading != null) lines.push(`Getting the built-in brain: ${Math.floor(info.downloading * 100)}%. J-me can be used meanwhile.`);
    else if (info.downloaded) lines.push(`The built-in brain is on this machine: ${esc(info.downloaded)}.`);
    else if (b.suitable) lines.push(`The built-in brain needs nothing else installed. For this machine: ${esc(b.suitable.name.replace(' (built in)', ''))}, a ${b.suitable.gb} GB download, once${b.suitable.gpu === 'cpu' ? ' (no GPU was found, so it will be slow)' : ''}.`);
    else lines.push('The built-in brain cannot run on this machine.');
  }
  st.innerHTML = lines.join(' ');
  get.hidden = !(info.builtin && !info.downloaded && info.downloading == null && b.suitable);
  if (!get.hidden) get.textContent = `Get the built-in brain (${b.suitable.gb} GB)`;
  // The Ollama model list, when Ollama is there to use.
  $('modelrow').style.display = b.running && b.models.length && (v.brain || 'auto') !== 'builtin' ? '' : 'none';
  const current = v.model || b.model;
  const names = b.models.includes(current) || !current ? b.models : [current, ...b.models];
  sel.innerHTML = names.map(() => '<option></option>').join('');
  [...sel.options].forEach((o, i) => { o.value = o.textContent = names[i]; o.selected = names[i] === current; });
}
$('model').onchange = (e) => jme.set({ model: e.target.value });
$('brainpref').onchange = (e) => jme.set({ brain: e.target.value });
$('brainget').onclick = () => { $('brainget').hidden = true; jme.send({ type: 'brain-get' }); };

function showSettings(v) {
  for (const r of document.querySelectorAll('input[name=ai]')) r.checked = r.value === (v.aiService || 'chatgpt');
  if (document.activeElement !== $('docsdir')) $('docsdir').value = v.docsDir || '';
  const d = v.docsInfo;
  $('docsstate').innerHTML = !v.docsDir ? 'No folder chosen.' : d && d.chunks
    ? `<span class="ok">${d.files} file${d.files === 1 ? '' : 's'}, ${d.chunks} paragraphs on hand.</span>${d.unread ? ` ${d.unread} file${d.unread === 1 ? '' : 's'} gave no text (a scanned PDF has none).` : ''}${v.searchDocs === false ? ' The 📄 docs switch is off.' : ''}`
    : d && d.reading ? 'Reading the folder…'
    : '<span class="bad">Nothing readable in that folder (PDF, Word .docx, text, markdown, HTML and CSV files are read).</span>';
  const f = v.frontier;
  const typing = [$('fkey'), $('fmodel'), $('furl')].includes(document.activeElement);
  if (!typing) {
    $('fprov').value = f ? f.provider : '';
    $('fkey').value = f ? f.key : '';
    $('fmodel').value = f ? f.model : '';
    $('furl').value = f && f.baseUrl ? f.baseUrl : '';
  }
  $('furlrow').style.display = $('fprov').value === 'custom' ? '' : 'none';
  $('fmodel').placeholder = DEFAULT_MODEL[$('fprov').value] || 'default for the provider';
}
jme.on((ev) => { if (ev.type === 'settings') { showSettings(ev.values || {}); if (!setEl.hidden) renderBrain(); renderWelcome(); } });

for (const r of document.querySelectorAll('input[name=ai]')) r.onchange = () => jme.set({ aiService: r.value });
const setDocs = (dir) => jme.set({ docsDir: dir });
$('docsdir').onchange = (e) => setDocs(e.target.value.trim());
$('docsuse').onclick = () => setDocs($('docsdir').value.trim());
$('docsforget').onclick = () => { $('docsdir').value = ''; setDocs(''); };
if (desk) $('docspick').onclick = async () => { const dir = await desk.pickFolder(); if (dir) { $('docsdir').value = dir; setDocs(dir); } };

const saveFrontier = () => {
  const provider = $('fprov').value;
  $('furlrow').style.display = provider === 'custom' ? '' : 'none';
  if (!provider) { jme.set({ frontier: null }); return; }
  jme.set({ frontier: { provider, key: $('fkey').value.trim() || (jme.settings.frontier && jme.settings.frontier.key ? MASK : ''), model: $('fmodel').value.trim(), ...(provider === 'custom' && $('furl').value.trim() ? { baseUrl: $('furl').value.trim() } : {}) } });
};
for (const id of ['fprov', 'fkey', 'fmodel', 'furl']) $(id).onchange = saveFrontier;

$('gear').onclick = () => { setEl.hidden = false; showSettings(jme.settings); renderBrain(); showBrain(); $('closeset').focus(); };
$('closeset').onclick = () => { setEl.hidden = true; $('gear').focus(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !setEl.hidden) $('closeset').click(); });

// ---- the first run: what J-me needs before it is useful, on one screen ----
// Shown once, when the ear or the brain is not there yet (a fresh install with no Ollama).
// Both downloads carry on if it is closed.
const welEl = $('welcome');
let welcomeDecided = false, earPct = null, brainErr = '';
function renderWelcome() {
  const v = jme.settings, info = v.brainInfo || {};
  if (!welcomeDecided) {
    if (!('welcomed' in v)) return;
    // A missing ear is known at once; "no brain" means nothing until the engine has looked once.
    const earMissing = !v.welcomed && v.ear !== 'ready';
    if (!earMissing && !info.checked) return;
    welcomeDecided = true;
    const needed = earMissing || (!v.welcomed && info.builtin && !info.active);
    if (!needed) { if (!v.welcomed) jme.set({ welcomed: true }); return; }
    welEl.hidden = false;
    showBrain().then(renderWelcome);
  }
  if (welEl.hidden) return;
  const step = (id, done, st, cls) => { const li = $(id); li.classList.toggle('done', done); const s = li.querySelector('.st'); s.textContent = st; s.className = 'st ' + (cls || ''); };
  const bar = (id, f) => { const b = $(id).querySelector('.bar'); b.hidden = f == null; if (f != null) b.firstElementChild.style.width = Math.round(f * 100) + '%'; };

  const ear = v.ear || 'ready';
  step('w-ear', ear === 'ready', ear === 'ready' ? 'ready' : ear === 'failed' ? 'did not download' : earPct != null ? 'downloading: ' + earPct + '%' : 'downloading…', ear === 'ready' ? 'ok' : ear === 'failed' ? 'bad' : '');
  bar('w-ear', ear === 'getting' ? (earPct || 0) / 100 : null);
  $('w-eartext').innerHTML = ear === 'failed' ? 'The speech models did not arrive. Check the connection, then <button class="link" id="w-earretry">try again</button>.' : 'Speech recognition, about 250 MB. It downloads by itself, once.';
  const retry = $('w-earretry');
  if (retry) retry.onclick = () => { earPct = null; jme.send({ type: 'ear-get' }); };

  const b = brainApi, get = $('w-get');
  const getting = info.downloading != null;
  let text = '', showGet = false;
  if (info.active) text = 'In use: ' + info.active + '.';
  else if (getting) text = 'Downloading the brain, once. You can start meanwhile: the calculator and the spoken cues work already, and the brain joins in when it arrives.';
  else if (info.downloaded) text = 'On this computer: ' + info.downloaded + '. Loading it…';
  else if (!b) text = 'Looking at this computer…';
  else if (b.suitable) {
    text = 'The brain is a language model that reads the talk and decides what is worth pulling up. For this computer: ' + b.suitable.name.replace(' (built in)', '') + ', a ' + b.suitable.gb + ' GB download, once. It runs here; nothing is sent away.'
      + (b.suitable.gpu === 'cpu' ? ' No graphics card was found, so it will think slowly.' : '')
      + (b.running ? '' : ' (Already use Ollama? Start it and J-me uses that instead.)');
    showGet = true;
  } else text = 'The built-in brain cannot run on this computer. Install Ollama (ollama.com) and J-me will use it.';
  $('w-braintext').textContent = text;
  if (brainErr && !getting && !info.active) { const e = document.createElement('span'); e.className = 'bad'; e.textContent = ' ' + brainErr; $('w-braintext').appendChild(e); }
  step('w-brain', !!info.active, info.active ? 'ready' : getting ? 'downloading: ' + Math.floor(info.downloading * 100) + '%' : '', info.active ? 'ok' : '');
  bar('w-brain', getting ? info.downloading : null);
  get.hidden = !showGet;
  if (showGet) get.textContent = 'Get the brain (' + b.suitable.gb + ' GB)';
  const ok = info.active || getting;
  $('w-done').textContent = ok ? 'Start using J-me' : 'Skip the brain for now';
  $('w-foot').textContent = ok ? (desk ? 'Ctrl+Shift+J shows or hides J-me from anywhere. Everything here is also under ⚙.' : 'Everything here is also under ⚙.') : 'Without a brain, cards come only from the calculator and the spoken cues ("pull up a picture of…"). You can get it later under ⚙.';
}
$('w-get').onclick = () => { brainErr = ''; $('w-get').hidden = true; jme.send({ type: 'brain-get' }); };
$('w-done').onclick = () => { welEl.hidden = true; jme.set({ welcomed: true }); listenEl.focus(); };
jme.on((ev) => {
  if (welEl.hidden || !ev.text) return;
  const m = /speech models.*?(\d+)%/.exec(ev.text);
  if (m) { earPct = Number(m[1]); renderWelcome(); }
  else if (ev.type === 'error' && /built-in brain did not download/.test(ev.text)) { brainErr = 'The download stopped: ' + ev.text.replace(/^.*?did not download:\s*/, '') + '. Try again.'; renderWelcome(); }
});

// ---- the reader: a card's link, shown beside the cards ----
if (desk && desk.reader) {
  const hole = $('readerhole');
  const place = () => { if (!document.body.classList.contains('reading')) return; const r = hole.getBoundingClientRect(); desk.reader.bounds({ x: r.left, y: r.top, width: r.width, height: r.height }); };
  new ResizeObserver(place).observe(hole);
  window.addEventListener('resize', place);
  desk.reader.onState((st) => {
    document.body.classList.toggle('reading', !!st.open);
    document.body.classList.toggle('reader-left', st.open && st.side === 'left');
    if (!st.open) return;
    document.body.style.setProperty('--panel-w', st.panelW + 'px');
    let host = '';
    try { host = new URL(st.url).host.replace(/^www\./, ''); } catch {}
    const t = $('readertitle');
    t.textContent = '';
    const b = document.createElement('b');
    b.textContent = st.loading ? 'Loading…' : st.title || host;
    t.append(b, host ? '  ' + host : '');
    t.title = st.url || '';
    $('rback').disabled = !st.canBack;
    $('rfwd').disabled = !st.canForward;
    requestAnimationFrame(place);
  });
  $('rback').onclick = () => desk.reader.back();
  $('rfwd').onclick = () => desk.reader.forward();
  $('rreload').onclick = () => desk.reader.reload();
  $('rout').onclick = () => desk.reader.external();
  $('rclose').onclick = () => desk.reader.close();
}
