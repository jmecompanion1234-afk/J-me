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
let audioCtx = null, streams = [], busy = false, demoEl = null;

async function systemAudio() {
  // In the app this is the computer's own sound, no dialog; in a browser the share dialog asks
  // (pick a tab or the screen, and tick "share audio"). The picture is dropped at once.
  // On a Mac the system asks the person once, and until they have said yes there is nothing to hear.
  const MAC = 'this Mac gave no sound to listen to: allow J-me under System Settings, Privacy & Security, Screen & System Audio Recording, then open J-me again (macOS 14.2 or later)';
  const mac = desk && desk.platform === 'darwin';
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    if (mac) throw new Error(MAC);
    throw e;
  }
  for (const t of s.getVideoTracks()) t.stop();
  if (!s.getAudioTracks().length) {
    s.getTracks().forEach((t) => t.stop());
    throw new Error(desk ? (mac ? MAC : desk.platform === 'win32' ? 'this computer gave no sound to listen to' : "this computer's sound can only be captured on Windows and macOS so far: use the microphone") : 'no audio in that share: pick a tab or the screen and tick "share audio"');
  }
  return s;
}
const micAudio = (withSystem) => navigator.mediaDevices.getUserMedia({
  // Alone, the microphone should hear a call's far end through the speakers, so no echo
  // cancelling. Beside the computer's own sound it must not hear the speakers twice.
  audio: { channelCount: 1, echoCancellation: withSystem, noiseSuppression: withSystem, autoGainControl: true },
  video: false,
});

async function start(kind = sourceEl.value) {
  try {
    if (kind === 'system' || kind === 'both') streams.push(await systemAudio());
    if (kind === 'mic' || kind === 'both') streams.push(await micAudio(kind === 'both'));
    note('');
    // Anything that is a conversation I am part of decays like a room; a video like media.
    jme.send({ type: 'start', mode: kind === 'system' || kind === 'demo' ? 'media' : 'room', ...(kind === 'demo' ? { context: 'A demo: two podcast hosts talking about the Antikythera mechanism.' } : {}) });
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
    if (kind === 'demo') {
      // The recording goes to the ear and to the speakers, so what J-me hears is heard too.
      demoEl = new Audio('demo.ogg');
      const src = audioCtx.createMediaElementSource(demoEl);
      src.connect(node);
      src.connect(audioCtx.destination);
      demoEl.onended = () => demoOver();
      await demoEl.play();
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
    if (kind === 'demo') { demoEl = null; audioCtx?.close(); audioCtx = null; }
    note(kind === 'demo' ? 'the demo could not play: ' + (e && e.message ? e.message : e) : denied ? (kind === 'system' ? 'nothing was shared' : 'the microphone is not allowed (check the system privacy settings)') : 'could not listen: ' + (e && e.message ? e.message : e));
    return false;
  }
}

function stop() {
  jme.send({ type: 'stop' });
  if (demoEl) { demoEl.onended = null; demoEl.pause(); demoEl = null; }
  endDemo();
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

// ---- a newer J-me ----
// Windows fetches it by itself and it goes in when J-me is closed ('ready'); elsewhere the
// person downloads it ('available').
function showUpdate(u) {
  if (!u || !u.version) return;
  const ready = u.state === 'ready';
  $('updatetext').textContent = ready ? `J-me ${u.version} is ready. It goes in when you close J-me.` : `J-me ${u.version} is out.`;
  $('updatego').textContent = ready ? 'Restart now' : 'Get it';
  $('update').classList.add('on');
}
function aboutUpdates(version) {
  const win = desk && desk.platform === 'win32';
  $('updatesnote').textContent = `This is J-me ${version || ''}. ` + (win
    ? 'A newer one is fetched in the background and goes in when you close J-me, so the next time it opens it is the new one. '
    : 'When there is a newer one, a line at the top says so and opens the download page. ')
    + 'Only the question "what is the latest release?" goes out, to GitHub, where J-me is published.';
}

// ---- stay on top ----
const ontopBtn = $('ontop'), ontopBox = $('ontopbox');
const linksEl = $('linkspref');
const showOnTop = (on) => { ontopBtn.classList.toggle('on', on); ontopBox.checked = on; ontopBtn.title = on ? 'Staying on top of other windows (click to release)' : 'Stay on top of other windows'; };
if (desk) {
  desk.getWindow().then((w) => { if (w) { showOnTop(w.onTop); linksEl.value = w.links || 'inside'; $('aipref').value = w.ai || 'inside'; $('updatesbox').checked = w.updates !== false; aboutUpdates(w.version); showUpdate(w.update); } });
  if (desk.platform === 'darwin') for (const k of document.querySelectorAll('kbd.modkey')) k.textContent = 'Cmd';
  $('updatesbox').onchange = async (e) => { e.target.checked = await desk.setUpdates(e.target.checked); };
  desk.onUpdate(showUpdate);
  $('updatego').onclick = () => desk.updateNow();
  $('updatehide').onclick = () => $('update').classList.remove('on');
  linksEl.onchange = async () => { linksEl.value = await desk.setLinks(linksEl.value); };
  $('inspect').onclick = async () => {
    const st = $('inspectstate'), b = $('inspect');
    if (!document.body.classList.contains('reading')) { st.textContent = 'Open the room first: 🌐, then the Space, and come back here.'; return; }
    b.disabled = true;
    st.textContent = 'Recording for ten seconds…';
    const text = await desk.inspectRoom();
    b.disabled = false;
    if (!text) { st.textContent = 'There is no page open.'; return; }
    const where = await desk.saveText('J-me room record', text);
    st.textContent = where ? 'Saved: ' + where : 'Not saved.';
  };
  $('aipref').onchange = async (e) => { e.target.value = await desk.setAi(e.target.value); };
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
  $('brainsize').value = info.size || 'auto';
  $('sizerow').style.display = info.builtin ? '' : 'none';
  if (b && b.suitable && b.suitable.auto) $('brainsize').options[0].textContent = 'Automatic: what suits this machine (' + ({ large: '7B', small: '3B', light: '1.5B' })[b.suitable.auto] + ')';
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
// Another size: the one already fetched is kept, the new one is offered as a download.
$('brainsize').onchange = (e) => { jme.set({ brainSize: e.target.value }); setTimeout(showBrain, 500); };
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
  $('w-foot').textContent = ok ? (desk ? (desk.platform === 'darwin' ? 'Cmd' : 'Ctrl') + '+Shift+J shows or hides J-me from anywhere. Everything here is also under ⚙.' : 'Everything here is also under ⚙.') : 'Without a brain, cards come only from the calculator and the spoken cues ("pull up a picture of…"). You can get it later under ⚙.';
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
  const place = () => { if (!document.body.classList.contains('reading')) return; if (document.body.classList.contains('splitting')) { desk.reader.bounds({ x: 0, y: 0, width: 0, height: 0 }); return; } const r = hole.getBoundingClientRect(); desk.reader.bounds({ x: r.left, y: r.top, width: r.width, height: r.height }); };
  new ResizeObserver(place).observe(hole);
  window.addEventListener('resize', place);
  // The line between the cards and the page can be dragged (or moved with the arrow keys). The
  // width chosen is kept. While it is dragged the page steps aside: it is a separate view that
  // would otherwise take the mouse as soon as the pointer crossed onto it.
  const split = $('split');
  let openW = 430;
  const setPanel = (w) => {
    const max = Math.max(240, document.documentElement.clientWidth - 320);
    const px = Math.round(Math.max(240, Math.min(max, w)));
    document.body.style.setProperty('--panel-w', px + 'px');
    split.setAttribute('aria-valuenow', String(px));
    return px;
  };
  const keep = (px) => { try { localStorage.setItem('jme-panel-w', String(px)); } catch {} };
  split.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    document.body.classList.add('splitting');
    place();
    const left = document.body.classList.contains('reader-left');
    let px = 0;
    // The page has stepped aside, so the whole window is ours to follow the pointer over.
    const move = (ev) => { if (!(ev.buttons & 1)) { done(); return; } px = setPanel(left ? document.documentElement.clientWidth - ev.clientX : ev.clientX); };
    const done = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', done, true);
      window.removeEventListener('pointercancel', done, true);
      window.removeEventListener('blur', done);
      document.body.classList.remove('splitting');
      if (px) keep(px);
      requestAnimationFrame(place);
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', done, true);
    window.addEventListener('pointercancel', done, true);
    window.addEventListener('blur', done);
  };
  split.onkeydown = (e) => {
    const left = document.body.classList.contains('reader-left');
    const step = e.key === 'ArrowLeft' ? -24 : e.key === 'ArrowRight' ? 24 : 0;
    if (!step) return;
    e.preventDefault();
    keep(setPanel((parseFloat(getComputedStyle(document.body).getPropertyValue('--panel-w')) || openW) + (left ? -step : step)));
    requestAnimationFrame(place);
  };
  split.ondblclick = () => { try { localStorage.removeItem('jme-panel-w'); } catch {} setPanel(openW); requestAnimationFrame(place); };
  window.addEventListener('resize', () => { if (document.body.classList.contains('reading')) setPanel(parseFloat(getComputedStyle(document.body).getPropertyValue('--panel-w')) || openW); });
  desk.reader.onState((st) => {
    document.body.classList.toggle('reading', !!st.open);
    document.body.classList.toggle('reader-left', st.open && st.side === 'left');
    if (!st.open) return;
    openW = st.panelW;
    setPanel(Number(localStorage.getItem('jme-panel-w')) || st.panelW);
    let host = '';
    try { host = new URL(st.url).host.replace(/^www\./, ''); } catch {}
    const t = $('readertitle');
    t.textContent = '';
    const b = document.createElement('b');
    b.textContent = st.loading ? 'Loading…' : st.title || host;
    t.append(b, host ? '  ' + host : '');
    t.title = st.url || '';
    // the pages open in the reader, when there is more than one
    const tabsEl = $('readertabs'), tabs = st.tabs || [];
    tabsEl.hidden = tabs.length < 2;
    tabsEl.textContent = '';
    const NAME = { room: '🌐 ', link: '', ai: '✦ ' };
    for (const tb of tabs) {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', tb.active ? 'true' : 'false');
      b.textContent = (NAME[tb.slot] || '') + (tb.reading ? '💬 ' : '') + (tb.title || (tb.slot === 'ai' ? 'Your AI' : tb.slot === 'room' ? 'The room' : 'Page'));
      b.title = b.textContent;
      b.onclick = () => desk.reader.tab(tb.slot);
      tabsEl.append(b);
    }
    $('rback').disabled = !st.canBack;
    $('rfwd').disabled = !st.canForward;
    const addr = $('raddr');
    if (document.activeElement !== addr) addr.value = st.url || '';
    addr.title = st.title || '';
    $('rread').classList.toggle('on', !!st.reading);
    $('rread').setAttribute('aria-pressed', st.reading ? 'true' : 'false');
    requestAnimationFrame(place);
  });
  $('rback').onclick = () => desk.reader.back();
  $('rfwd').onclick = () => desk.reader.forward();
  $('rreload').onclick = () => desk.reader.reload();
  $('rout').onclick = () => desk.reader.external();
  $('rclose').onclick = () => desk.reader.close();
  $('raddr').onkeydown = (e) => { if (e.key === 'Enter') { desk.reader.go(e.target.value); e.target.blur(); } };
  $('raddr').onfocus = (e) => e.target.select();
  $('openpage').onclick = () => desk.openPage();
  // Reading the page's comments: each new one goes to the engine, which knows a song request from chat.
  $('rread').onclick = () => {
    const on = !$('rread').classList.contains('on');
    desk.reader.read(on);
    note(on ? 'reading new comments on this page: a song asked for becomes a request card, a question a question card' : '');
  };
  desk.reader.onSpeaking((who) => jme.send({ type: 'speaking', who }));
  desk.reader.onComments((list) => { for (const c of list) jme.send({ type: 'comment', who: c.who, text: c.text }); });
}

// ---- the demo: a recorded conversation through the real ear, brain and queue ----
// Nothing on J-me's side is staged: the recording plays out loud and into the ear, and the
// cards are whatever J-me makes of it. A line says what just happened, each kind once, set off
// by the card itself, so it is in step with the screen however fast the brain is.
const hintEl = $('demohint'), barEl = $('demobar'), capEl = $('democap');
let demoOn = false, capQueue = [], capTimer = null, capSeen = new Set(), demoTail = null;
const CAPTIONS = {
  intro: 'A recorded conversation is playing. J-me is listening to it the way it listens to a video or a call; the cards are whatever it makes of it.',
  nobrain: 'There is no brain yet (see ⚙), so only the spoken requests and the calculator will make cards in this demo.',
  ear: 'The ear: speech becomes text on this computer. The last words run along the bottom.',
  brain: 'The brain read the talk and put this card up on its own. Tap a card for its links, ☆ keeps it, and cards fade as the talk moves on.',
  ask: '"Let\u2019s ask Perplexity…": said out loud, a question becomes a card with a button that hands it to that AI.',
  images: '"Pull up a picture of…": the pictures run along the top.',
  math: 'The calculator: 35% + 50% + 30% cannot be parts of one whole. Caught at once, without any AI.',
  movie: 'A film was named: its card has the poster, the director, and where to watch it.',
  song: 'A song was named: its card has the artist, a sample to play, and Spotify.',
  show: 'A series was named: its card has the cast and where to watch it.',
  videos: '"Pull up a video of…": the videos run in the second strip. Click one and it plays here.',
  share: 'J-me\u2019s own card: "Copy the link" puts the download page on the clipboard, to send to a friend.',
  outro: 'That is the demo. Flip the switch at the top to listen to your own video or call. Your documents, the brain and the AI you hand off to are under ⚙.',
};
function nextCaption() {
  capTimer = null;
  const key = capQueue.shift();
  if (!key) return;
  capEl.textContent = CAPTIONS[key];
  capEl.dataset.key = key;
  capEl.classList.remove('new'); void capEl.offsetWidth; capEl.classList.add('new');
  capTimer = setTimeout(nextCaption, 6500);
}
function caption(key) {
  if (!demoOn || capSeen.has(key)) return;
  capSeen.add(key);
  capQueue.push(key);
  if (!capTimer) nextCaption();
}
function endDemo() {
  if (!demoOn) return;
  demoOn = false;
  clearTimeout(demoTail);
  // the last line stays up until it is dismissed
  capQueue = capSeen.has('outro') ? [] : ['outro'];
  clearTimeout(capTimer); capTimer = null;
  if (capQueue.length) nextCaption();
  clearTimeout(capTimer); capTimer = null;
  $('demostop').textContent = 'Close';
}
/** The recording ended: the last cards are still arriving, then the switch goes off. */
function demoOver() {
  // (the hosts asked for J-me's own card; if the ear missed the name, it comes up all the same)
  if (demoOn && !capSeen.has('share')) jme.send({ type: 'share' });
  demoTail = setTimeout(() => { if (demoOn && listenEl.checked) { listenEl.checked = false; stop(); } }, 20000);
}
async function playDemo() {
  if (busy) return;
  if (jme.settings.ear && jme.settings.ear !== 'ready') { note('the speech models are still downloading: the demo can play as soon as they are here'); return; }
  busy = true;
  try {
    if (listenEl.checked) stop();
    setEl.hidden = true;
    hintEl.classList.remove('on');
    try { localStorage.setItem('jme:demo', '1'); } catch {}
    capSeen = new Set(); capQueue = []; clearTimeout(capTimer); capTimer = null;
    demoOn = true;
    barEl.classList.add('on');
    $('demostop').textContent = 'End demo';
    listenEl.checked = true;
    if (!(await start('demo'))) { listenEl.checked = false; demoOn = false; barEl.classList.remove('on'); return; }
    caption('intro');
    if (!(jme.settings.brainInfo && jme.settings.brainInfo.active)) caption('nobrain');
  } finally { busy = false; }
}
window.jmeDemo = playDemo;
$('demostop').onclick = () => { if (demoOn && listenEl.checked) { listenEl.checked = false; stop(); } else barEl.classList.remove('on'); };
$('demoplay').onclick = playDemo;
$('setdemo').onclick = playDemo;
$('setshare').onclick = () => { setEl.hidden = true; jme.send({ type: 'share' }); };
$('w-demo').onclick = () => { $('w-done').click(); playDemo(); };
$('demohide').onclick = () => { hintEl.classList.remove('on'); try { localStorage.setItem('jme:demo', '1'); } catch {} };
try { if (!localStorage.getItem('jme:demo')) hintEl.classList.add('on'); } catch {}
listenEl.addEventListener('change', () => hintEl.classList.remove('on'));
jme.on((ev) => {
  if (!demoOn) return;
  if (ev.type === 'segment') caption('ear');
  else if (ev.type === 'item' && ev.item) {
    const it = ev.item, asked = /^asked out loud/.test(it.why || '');
    if (ev.change === 'born') {
      if (it.kind === 'math') caption('math');
      else if (asked && it.wants === 'images') caption('images');
      else if (asked && it.wants === 'videos') caption('videos');
      else if (asked && it.kind === 'prompt') caption('ask');
      else if (!asked && (it.kind === 'search' || it.kind === 'lookup')) caption('brain');
    }
    if (it.info) caption(it.info.medium === 'app' ? 'share' : it.info.medium === 'movie' ? 'movie' : it.info.medium === 'show' ? 'show' : 'song');
  }
});

// ---- the plan: what was got ready before the room opened ----
// A playlist, topics, questions and links, written one to a line. The engine reads them into
// items (a playlist into its songs); they wait above the cards, and one goes up as a card when
// it is picked here or when the talk comes to it.
const planEl = $('plan');
const ICON = { song: '♪', prompt: '?', link: '🔗', lookup: '🔎' };
let planOpen = false;
function renderPlan() {
  const p = jme.settings.plan || { notes: '', lines: '', items: [], problems: [] };
  const n = p.items.length, left = p.items.filter((i) => !i.used).length;
  $('shelf').hidden = !n;
  $('shelfcount').textContent = '📋 Your plan: ' + (left === n ? n + (n === 1 ? ' thing' : ' things') + ' ready' : left + ' of ' + n + ' still to come');
  const find = $('shelffind').value.trim().toLowerCase();
  const list = $('shelflist');
  list.textContent = '';
  p.items.forEach((it, i) => {
    if (find && !it.text.toLowerCase().includes(find)) return;
    const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('span');
    b.className = it.used ? 'used' : '';
    b.title = it.used ? 'Already up: put it up again' : 'Put its card up';
    b.append((ICON[it.kind] || '') + ' ');
    t.textContent = it.text;
    b.append(t);
    if (it.used) b.append('✓');
    b.onclick = () => jme.send({ type: 'plan-open', i });
    // off the list: it has been played, or is not wanted after all
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '×';
    x.title = 'Take it off the plan';
    x.setAttribute('aria-label', 'Take ' + it.text + ' off the plan');
    x.onclick = () => jme.send({ type: 'plan-remove', i });
    li.append(b, x);
    list.append(li);
  });
  if (!planEl.hidden) {
    const st = $('planstate');
    st.className = p.problems && p.problems.length ? 'bad' : '';
    st.textContent = p.loading ? 'Reading the plan…' : p.problems && p.problems.length ? 'Could not read: ' + p.problems.join(' · ') : n ? n + (n === 1 ? ' thing is' : ' things are') + ' ready (' + ['song', 'prompt', 'link', 'lookup'].map((k) => [p.items.filter((i) => i.kind === k).length, k]).filter((x) => x[0]).map((x) => x[0] + ' ' + ({ song: 'song', prompt: 'question', link: 'link', lookup: 'lookup' })[x[1]] + (x[0] === 1 ? '' : 's')).join(', ') + ').' : '';
    $('planwhere').textContent = p.file ? 'Kept in your documents folder as “' + p.file.split(/[\\/]/).pop() + '”: each project folder has its own plan, and the file can be written by hand. Choose the folder in settings.' : 'Choose a documents folder in settings and the plan is kept in it, one plan to a project folder.';
  }
}
$('planbtn').onclick = () => {
  const p = jme.settings.plan || {};
  planEl.hidden = false;
  $('plannotes').value = p.notes || '';
  $('planlines').value = p.lines || '';
  renderPlan();
  $('planlines').focus();
};
$('closeplan').onclick = () => { planEl.hidden = true; $('planbtn').focus(); };
$('plansave').onclick = () => jme.send({ type: 'plan-set', notes: $('plannotes').value, lines: $('planlines').value });
$('planclear').onclick = () => { $('plannotes').value = ''; $('planlines').value = ''; $('plansave').click(); };
$('shelfhead').onclick = () => { planOpen = !planOpen; $('shelfbody').hidden = !planOpen; $('shelfhead').setAttribute('aria-expanded', String(planOpen)); };
$('shelffind').oninput = renderPlan;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !planEl.hidden) $('closeplan').click(); });
jme.on((ev) => { if (ev.type === 'settings') renderPlan(); });
renderPlan();

// ---- the invitation: a link for listeners ----
// A page on J-me's own site that says what the room is and how to listen along with J-me. The
// four lines travel in the link itself, after the #, so no server keeps them; the plan stays here.
const INVITE_PAGE = 'https://jmecompanion1234-afk.github.io/J-me/invite/';
const INV = { t: 'invtitle', h: 'invhost', w: 'invwhen', l: 'invlink' };
try { const kept = JSON.parse(localStorage.getItem('jme-invite') || '{}'); for (const k in INV) $(INV[k]).value = kept[k] || ''; } catch {}
function inviteLink() {
  const st = $('invstate'), v = {};
  for (const k in INV) v[k] = $(INV[k]).value.trim();
  st.className = 'bad';
  if (!v.t && !v.h) { st.textContent = 'Give it a name, or say who is hosting.'; return ''; }
  if (v.l && !/^https:\/\/\S+\.\S+/.test(v.l)) { st.textContent = 'The room’s link should start with https://'; return ''; }
  st.className = '';
  try { localStorage.setItem('jme-invite', JSON.stringify(v)); } catch {}
  const q = new URLSearchParams();
  for (const k in v) if (v[k]) q.set(k, v[k]);
  return INVITE_PAGE + '#' + q.toString();
}
$('invcopy').onclick = () => {
  const url = inviteLink();
  if (!url) return;
  navigator.clipboard.writeText(url).then(() => { $('invstate').textContent = 'Copied. Paste it in the room’s post, a message, anywhere.'; }, () => { $('invstate').textContent = url; });
};
$('invsee').onclick = () => {
  const url = inviteLink();
  if (!url) return;
  if (window.jmeDesktop) { $('closeplan').click(); window.jmeDesktop.openLink(url, 'reader'); } else window.open(url, '_blank', 'noopener');
};

// ---- keeping the transcript ----
// What was said in this listen (or the last one, until the next has begun), with the cards that
// came up, as a text file where the person says.
$('savebtn').onclick = async () => {
  let rec = null;
  try { rec = await (await fetch('/api/transcript')).json(); } catch {}
  if (!rec || !rec.lines) { note('nothing has been said yet: there is no transcript to save'); return; }
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const name = 'J-me transcript ' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + p(d.getMinutes());
  const text = rec.text.replace('J-me transcript\n', 'J-me transcript\nSaved: ' + d.toLocaleString() + '\n');
  if (window.jmeDesktop && window.jmeDesktop.saveText) {
    const where = await window.jmeDesktop.saveText(name, text);
    if (where) note('transcript saved: ' + where);
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
};
