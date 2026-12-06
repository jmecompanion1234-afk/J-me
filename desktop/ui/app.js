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
const showOnTop = (on) => { ontopBtn.classList.toggle('on', on); ontopBox.checked = on; ontopBtn.title = on ? 'Staying on top of other windows (click to release)' : 'Stay on top of other windows'; };
if (desk) {
  desk.getWindow().then((w) => w && showOnTop(w.onTop));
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
    ? `<span class="ok">${d.files} file${d.files === 1 ? '' : 's'}, ${d.chunks} paragraphs on hand.</span>${v.searchDocs === false ? ' The 📄 docs switch is off.' : ''}`
    : '<span class="bad">Nothing readable in that folder (.md and .txt files are read).</span>';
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
jme.on((ev) => { if (ev.type === 'settings') { showSettings(ev.values || {}); if (!setEl.hidden) renderBrain(); } });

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

$('gear').onclick = () => { setEl.hidden = false; showSettings(jme.settings); showBrain(); $('closeset').focus(); };
$('closeset').onclick = () => { setEl.hidden = true; $('gear').focus(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !setEl.hidden) $('closeset').click(); });
