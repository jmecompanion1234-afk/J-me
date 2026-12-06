// J-me overlay: the live queue as a draggable panel on the page (injected on demand), or as the
// body of the extension's side panel (the same file, loaded by panel.html). Cards carry the web
// links, an "Ask <your AI>" hand-off, and the pictures that feed the strip across the top.
(() => {
  if (window.__jme) { window.__jme.show(); return; }
  // The desktop app's page sets __jmePanel: the same panel, filling its window.
  const PANEL = location.protocol === 'chrome-extension:' || !!window.__jmePanel;
  const host = document.createElement('div');
  host.id = 'jme-overlay';
  host.style.cssText = PANEL
    ? 'all:initial;display:block;width:100%;height:100%;'
    : 'all:initial;position:fixed;right:16px;bottom:16px;width:340px;max-height:70vh;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  const MAXH = PANEL ? '100%' : '70vh';
  root.innerHTML = `
<style>
:host{all:initial}
*{box-sizing:border-box}
.box{display:flex;flex-direction:column;max-height:${MAXH};${PANEL ? 'height:100%;border:0;border-radius:0;box-shadow:none;' : ''}background:#0f1115;color:#e8e8ec;border:1px solid #262a33;border-radius:12px;
  font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.5);overflow:hidden}
.bar{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #262a33;cursor:${PANEL ? 'default' : 'move'};user-select:none}
.bar b{font-weight:700}.bar .st{color:#8a8f9c;font-size:12px;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar button{all:unset;cursor:pointer;color:#8a8f9c;padding:0 4px;font-size:16px}
.bar button.pause{font-size:14px}.bar button.pause.on{color:#f2b84b}
.bar button.mode{font-size:11px;border:1px solid #262a33;border-radius:10px;padding:1px 7px;color:#5c616d;line-height:16px}.bar button.mode.on{color:#e8e8ec;border-color:#f2b84b}
.box.paused .list{outline:1px solid #f2b84b;outline-offset:-1px}
.imgs{display:none;gap:4px;overflow-x:auto;padding:6px 8px;border-bottom:1px solid #262a33;scrollbar-width:thin}
.imgs.on{display:flex}
.imgs a{flex:0 0 auto;height:84px;border-radius:6px;overflow:hidden;background:#171a21;opacity:.95;transition:opacity .4s}
.imgs a:hover{opacity:1;outline:1px solid #f2b84b}.imgs img{height:84px;width:auto;max-width:150px;display:block;object-fit:cover}
.vids{display:none;gap:4px;overflow-x:auto;padding:6px 8px;border-bottom:1px solid #262a33;scrollbar-width:thin}
.vids.on{display:flex}
.vids a{flex:0 0 auto;position:relative;width:150px;height:84px;border-radius:6px;overflow:hidden;background:#171a21}
.vids a:hover{outline:1px solid #f2b84b}.vids img{width:150px;height:84px;display:block;object-fit:cover}
.vids .d{position:absolute;right:4px;bottom:4px;background:rgba(0,0,0,.75);color:#fff;font-size:11px;padding:1px 4px;border-radius:3px}
.vids .p{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:14px;display:flex;align-items:center;justify-content:center}
.vids .t{position:absolute;left:0;right:0;top:0;padding:3px 5px;background:linear-gradient(rgba(0,0,0,.8),transparent);color:#fff;font-size:11px;line-height:1.2;max-height:2.4em;overflow:hidden}
.player{display:none;border-bottom:1px solid #262a33;background:#000}
.player.on{display:block}.player iframe{width:100%;aspect-ratio:16/9;border:0;display:block}
.player .pb{display:flex;gap:8px;align-items:center;padding:4px 8px;background:#0f1115;font-size:12px}
.player .pb span{flex:1;color:#8a8f9c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.player .pb a{color:#6ea8fe;text-decoration:none}.player .pb button{all:unset;cursor:pointer;color:#8a8f9c;padding:0 4px;font-size:14px}
.list{overflow:auto;padding:8px;display:flex;flex-direction:column;gap:6px;flex:1}
.empty{color:#8a8f9c;font-size:13px;padding:8px}
.card{background:#171a21;border:1px solid #262a33;border-radius:8px;padding:8px 10px;cursor:pointer;transition:opacity .4s}
.card:hover{background:#1e222b}.card.pinned{border-color:#f2b84b}.card.prompt{border-left:3px solid #c792ea}
.card.math{background:#3a1416;border:1px solid #f27b7b;border-left:6px solid #f2403f;order:-1}
.card.math .flag{color:#ff6b6b;font-weight:800;font-size:13px;letter-spacing:.02em;text-transform:uppercase;margin-bottom:4px}
.card.math .t span{color:#ffd9d9}.card.math .answer{color:#fff;font-size:15px;font-weight:700;margin-top:6px;line-height:1.35}
.card.math .why{color:#e8a0a0}
.bar.flash{animation:jmeflash 1.2s ease-out 3}
@keyframes jmeflash{0%{background:#f2403f}100%{background:transparent}}
.card .t{display:flex;gap:6px;align-items:flex-start}.card .t span{flex:1}
.card .add{all:unset;cursor:pointer;color:#8a8f9c;font-size:15px;padding:0 5px;line-height:1}.card .add:hover{color:#7bd88f}.card .add.in{color:#7bd88f;cursor:default}.card .add:focus-visible{outline:2px solid #f2b84b;border-radius:3px}.card .pin{all:unset;cursor:pointer;color:#8a8f9c;font-size:14px}.card.pinned .pin{color:#f2b84b}
.card .why{color:#8a8f9c;font-size:12px;margin-top:2px}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#7bd88f;margin-right:6px;vertical-align:middle}
.res{margin-top:6px;border-top:1px solid #262a33;padding-top:6px;font-size:13px}
.res a{color:#6ea8fe;text-decoration:none;display:block;margin-top:4px}.res a:hover{text-decoration:underline}
.res p{margin:1px 0 0;color:#8a8f9c;font-size:12px}.answer{white-space:pre-wrap;font-size:13px}
.res .doc{background:#1f2a1f;border:1px solid #2f4a2f;border-radius:6px;padding:6px 8px;margin-top:6px}.res .doc b{color:#9fe0a8;font-weight:600}.res .doc p{color:#cfe5d2;white-space:pre-wrap}
.hand{margin-top:6px}
.ti{display:flex;gap:10px;margin-top:8px;align-items:flex-start}
.ti img{flex:0 0 auto;width:64px;border-radius:6px;display:block;background:#0f1115}
.ti.song img{height:64px;object-fit:cover}
.ti .tb{flex:1;min-width:0;font-size:12.5px;color:#b9bdc8}
.ti .tb div{margin-bottom:3px}.ti .tb .bl{color:#8a8f9c}
.ti audio{width:100%;height:30px;margin-top:2px;display:block;color-scheme:dark}
.tl{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}
.tl a{border:1px solid #3a4050;border-radius:11px;padding:1px 9px;color:#e8e8ec;text-decoration:none;font-size:12px;line-height:18px}
.tl a:hover{border-color:#f2b84b;color:#f2b84b}.tl a[data-copy]{background:#f2b84b;color:#111;border-color:#f2b84b;font-weight:600}
.card.title{border-left:3px solid #6ea8fe}
a.ai{display:inline-block;background:#c792ea;color:#111;border-radius:6px;padding:4px 10px;font-weight:600;font-size:12px;text-decoration:none}
a.ai.small{background:transparent;color:#c792ea;padding:4px 0}a.ai:hover{filter:brightness(1.1)}
a.ai.here{background:#c792ea;color:#111;padding:4px 10px}.answer{margin-top:6px}
.tr{padding:4px 10px 6px;color:#aab0bd;font-size:12.5px;line-height:1.45;height:var(--tr-h,3.9em);overflow-y:auto;flex:0 0 auto;scrollbar-width:thin}
.tr div{margin:0 0 3px}.tr b{color:#e8e8ec;font-weight:600}
/* the parts of the panel: each can be folded away by its name, and the transcript drawn taller by its top edge */
.sec{all:unset;display:block;cursor:pointer;font-size:11px;letter-spacing:.3px;color:#8a8f9c;padding:3px 10px 1px}.sec:hover{color:#e8e8ec}.sec:focus-visible{outline:2px solid #f2b84b;outline-offset:-2px}.sec[hidden]{display:none}
.grip{height:6px;flex:0 0 auto;cursor:row-resize;border-top:1px solid #262a33;touch-action:none}.grip:hover,.grip.on{background:#f2b84b}
.box.noi .imgs,.box.nov .vids,.box.notr .tr{display:none}
${PANEL ? '' : '.sec,.grip{display:none}.tr{border-top:1px solid #262a33;height:auto;max-height:3.9em;overflow:hidden}'}
.ask{display:flex;gap:6px;padding:8px;border-top:1px solid #262a33}
.ask input{flex:1;background:#171a21;color:#e8e8ec;border:1px solid #262a33;border-radius:6px;padding:6px 8px;font:inherit;font-size:13px}
.ask button{all:unset;cursor:pointer;background:#f2b84b;color:#111;border-radius:6px;padding:6px 10px;font-weight:600;font-size:13px}
</style>
<div class="box">
  <div class="bar"><b>J-me</b><span class="st">starting…</span><button class="mode docs" title="Search your documents (the folder chosen in settings)">📄 docs</button><button class="mode web" title="Search the web">🌐 web</button><button class="pause" title="Hold the cards still (the transcript keeps going); press again to catch up">⏸</button>${PANEL ? '' : '<button class="min" title="Collapse">–</button><button class="x" title="Hide">×</button>'}</div>
  <div class="player"><div class="pb"><span></span><a target="_blank" rel="noopener">open on YouTube ↗</a><button title="Close">×</button></div></div>
  <button class="sec si" hidden></button>
  <div class="imgs"></div>
  <button class="sec sv" hidden></button>
  <div class="vids"></div>
  <div class="list"><div class="empty">Listening builds the queue. Nothing staged yet.</div></div>
  <div class="grip" title="Drag to show more or less of the transcript"></div>
  <button class="sec stx"></button>
  <div class="tr" tabindex="0" aria-label="Transcript"></div>
  <form class="ask"><input placeholder="Ask something… it jumps the queue"><button>Ask</button></form>
</div>`;
  (PANEL ? document.getElementById('jme-root') || document.body : document.documentElement).appendChild(host);
  const q = (s) => root.querySelector(s);
  const list = q('.list'), st = q('.st'), tr = q('.tr'), imgs = q('.imgs'), vids = q('.vids'), player = q('.player'), askForm = q('.ask'), askInput = q('.ask input');
  let items = [], open = null, collapsed = false;
  // ---- the parts of the panel ----
  // Pictures, videos and the transcript each fold away under their name; the transcript is as
  // tall as its top edge is dragged. What was chosen is kept.
  const box = q('.box'), grip = q('.grip');
  const SEC = { noi: [q('.si'), 'Pictures'], nov: [q('.sv'), 'Videos'], notr: [q('.stx'), 'Transcript'] };
  let ui = {};
  try { ui = JSON.parse(localStorage.getItem('jme-ui') || '{}') || {}; } catch {}
  const keepUi = () => { try { localStorage.setItem('jme-ui', JSON.stringify(ui)); } catch {} };
  const showUi = () => {
    for (const k in SEC) {
      box.classList.toggle(k, !!ui[k]);
      SEC[k][0].textContent = (ui[k] ? '▸ ' : '▾ ') + SEC[k][1];
      SEC[k][0].setAttribute('aria-expanded', ui[k] ? 'false' : 'true');
    }
    grip.style.display = ui.notr ? 'none' : '';
    if (ui.trh) box.style.setProperty('--tr-h', ui.trh + 'px'); else box.style.removeProperty('--tr-h');
  };
  for (const k in SEC) SEC[k][0].onclick = () => { ui[k] = !ui[k]; keepUi(); showUi(); if (k === 'notr' && !ui[k]) tr.scrollTop = tr.scrollHeight; };
  showUi();
  grip.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('on');
    const from = e.clientY, was = tr.getBoundingClientRect().height;
    const move = (ev) => { ui.trh = Math.round(Math.max(22, Math.min(box.getBoundingClientRect().height * 0.75, was + from - ev.clientY))); box.style.setProperty('--tr-h', ui.trh + 'px'); };
    const done = () => { grip.classList.remove('on'); grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', done); grip.removeEventListener('pointercancel', done); keepUi(); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', done);
    grip.addEventListener('pointercancel', done);
  };
  grip.ondblclick = () => { delete ui.trh; keepUi(); showUi(); };
  // The transcript: every line of this listen, the newest in view unless the person has scrolled up to read.
  const KEEP = PANEL ? 4000 : 6;
  function said(seg) {
    const atEnd = tr.scrollHeight - tr.scrollTop - tr.clientHeight < 30;
    const d = document.createElement('div');
    if (seg.speaker) { const b = document.createElement('b'); b.textContent = seg.speaker + ': '; d.append(b); }
    d.append(seg.text);
    tr.append(d);
    while (tr.childElementCount > KEEP) tr.firstElementChild.remove();
    if (atEnd || !PANEL) tr.scrollTop = tr.scrollHeight;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const send = (msg) => chrome.runtime.sendMessage({ target: 'offscreen', type: 'ws', msg }).catch(() => {});

  // The AI the card hands off to. Chosen on the settings page; ChatGPT until then.
  const SERVICES = {
    chatgpt: ['ChatGPT', (p) => 'https://chatgpt.com/?q=' + p],
    claude: ['Claude', (p) => 'https://claude.ai/new?q=' + p],
    perplexity: ['Perplexity', (p) => 'https://www.perplexity.ai/search?q=' + p],
  };
  let svc = 'chatgpt';
  // "Answer here": a frontier model with the user's own key, answering inside the card.
  let frontier = null;
  // The person's plan (the desktop app): what is in it, so a card can say so and be added to it.
  let planHas = null;
  const planKey = (it) => (it.info && (it.info.medium === 'song') ? it.info.title + (it.info.by ? ' by ' + it.info.by : '') : it.text).toLowerCase();
  const hasStorage = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  const readSettings = (v) => {
    if (v.aiService && SERVICES[v.aiService]) svc = v.aiService;
    if ('frontier' in v) frontier = v.frontier && (v.frontier.key || v.frontier.provider === 'custom') ? v.frontier : null;
    if ('plan' in v) planHas = v.plan && Array.isArray(v.plan.items) ? new Set(v.plan.items.map((p) => String(p.text).toLowerCase())) : null;
  };
  if (hasStorage) {
    chrome.storage.local.get(['aiService', 'frontier', 'plan']).then((v) => { readSettings(v || {}); render(); }).catch(() => {});
    chrome.storage.onChanged.addListener((ch) => { const v = {}; for (const k in ch) v[k] = ch[k].newValue; readSettings(v); render(); });
  }
  // The AI's page opens in a small window beside the video, so the tab being listened to keeps
  // playing and keeps focus. The service worker opens it (a page script cannot).
  const openBeside = (url, kind) => chrome.runtime.sendMessage({ target: 'sw', type: 'open', url, kind, screen: { w: screen.availWidth, h: screen.availHeight } }).catch(() => { window.open(url, '_blank', 'noopener'); });
  const promptFor = (it) => {
    const moment = (it.anchor && it.anchor.text ? it.anchor.text : '').replace(/\s+/g, ' ').slice(0, 240);
    const ctx = moment ? `\n\nContext, from a conversation I am listening to: "${moment}"` : '';
    return it.kind === 'prompt' ? it.text + ctx : `${it.text}\n\nWhat should I know about this?` + ctx;
  };
  // A card born from "let's ask Perplexity…" hands off to the AI that was named, whatever the default.
  const svcFor = (it) => (it.service && SERVICES[it.service] ? it.service : svc);
  const aiLink = (it, small) => (frontier ? `<a class="ai${small ? ' small' : ''} here" href="#" data-answer="${esc(it.id)}">Answer here</a> ` : '') +
    `<a class="ai${small || frontier ? ' small' : ''}" href="${esc(SERVICES[svcFor(it)][1](encodeURIComponent(promptFor(it))))}" target="_blank" rel="noopener" data-beside="ai">${frontier ? 'or in ' : 'Ask '}${SERVICES[svcFor(it)][0]} ↗</a>`;

  // Rendering is keyed by item (and by picture): a tick updates nodes in place, so nothing
  // flickers, the list keeps its scroll position and pictures are not reloaded.
  const picNodes = new Map();
  function renderImages() {
    // Newest items first, so the strip reads as a stream of what was just said.
    const seen = new Set();
    const pics = [];
    for (const it of [...items].sort((a, b) => b.born - a.born)) {
      for (const im of it.images || []) {
        if (seen.has(im.thumb)) continue;
        seen.add(im.thumb);
        pics.push({ ...im, score: it.score });
        if (pics.length >= 16) break;
      }
      if (pics.length >= 16) break;
    }
    imgs.classList.toggle('on', pics.length > 0);
    SEC.noi[0].hidden = !pics.length;
    for (const [k, n] of picNodes) if (!seen.has(k)) { n.remove(); picNodes.delete(k); }
    pics.forEach((p, i) => {
      let n = picNodes.get(p.thumb);
      if (!n) {
        n = document.createElement('a');
        n.href = p.page; n.target = '_blank'; n.rel = 'noopener'; n.title = p.title;
        n.onclick = (e) => { e.preventDefault(); openBeside(p.page, 'reader'); };
        n.innerHTML = `<img src="${esc(p.thumb)}" alt="${esc(p.title)}" referrerpolicy="no-referrer" loading="lazy">`;
        picNodes.set(p.thumb, n);
      }
      n.style.opacity = (0.5 + 0.5 * p.score).toFixed(2);
      if (imgs.children[i] !== n) imgs.insertBefore(n, imgs.children[i] || null);
    });
  }

  // The video strip. In the side panel a click plays the video right there (an embedded
  // player); on a page it opens YouTube in a new tab, since pages often forbid frames.
  const vidNodes = new Map();
  function play(v) {
    // In the desktop app a video opens beside the cards, like a link, so the cards stay in view.
    if (window.jmeDesktop) { openBeside(v.url, 'reader'); return; }
    const f = player.querySelector('iframe');
    if (f) f.remove();
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}?autoplay=1&rel=0`;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    player.insertBefore(iframe, player.firstChild);
    player.querySelector('.pb span').textContent = v.title + (v.channel ? ' · ' + v.channel : '');
    const out = player.querySelector('.pb a'); out.href = v.url; out.onclick = (e) => { e.preventDefault(); openBeside(v.url, 'reader'); };
    player.classList.add('on');
  }
  player.querySelector('.pb button').onclick = () => { player.classList.remove('on'); const f = player.querySelector('iframe'); if (f) f.remove(); };
  function renderVideos() {
    const seen = new Set();
    const vs = [];
    for (const it of [...items].sort((a, b) => b.born - a.born)) {
      for (const v of it.videos || []) {
        if (seen.has(v.id)) continue;
        seen.add(v.id);
        vs.push({ ...v, score: it.score });
        if (vs.length >= 12) break;
      }
      if (vs.length >= 12) break;
    }
    vids.classList.toggle('on', vs.length > 0);
    SEC.nov[0].hidden = !vs.length;
    for (const [k, n] of vidNodes) if (!seen.has(k)) { n.remove(); vidNodes.delete(k); }
    vs.forEach((v, i) => {
      let n = vidNodes.get(v.id);
      if (!n) {
        n = document.createElement('a');
        n.href = v.url; n.target = '_blank'; n.rel = 'noopener'; n.title = v.title + (v.channel ? ' · ' + v.channel : '');
        n.innerHTML = `<img src="${esc(v.thumb)}" alt="" referrerpolicy="no-referrer" loading="lazy"><div class="t">${esc(v.title)}</div><div class="p">▶</div>${v.duration ? `<div class="d">${esc(v.duration)}</div>` : ''}`;
        n.onclick = (e) => { e.preventDefault(); if (PANEL) play(v); else openBeside(v.url, 'reader'); };
        vidNodes.set(v.id, n);
      }
      n.style.opacity = (0.5 + 0.5 * v.score).toFixed(2);
      if (vids.children[i] !== n) vids.insertBefore(n, vids.children[i] || null);
    });
  }

  const cardNodes = new Map();
  // A song, film or show that was named: the cover or poster, who made it and when, a sample
  // of the song, and where to hear or watch it. The sample's player is kept from one drawing
  // of the card to the next, so it goes on playing while the card is opened or updated.
  const ICON = { song: '♪', album: '♪', movie: '🎬', show: '📺' };
  const audioNodes = new Map();
  function titleHtml(it, full) {
    const f = it.info;
    const lines = [];
    if (f.detail) lines.push(`<div>${esc(f.detail)}</div>`);
    if (f.cast && f.cast.length) lines.push(`<div>With ${esc(f.cast.join(', '))}</div>`);
    // Opened, the whole blurb; closed, a line of it when there is nothing else to say.
    if (f.blurb && (full || !lines.length)) lines.push(`<div class="bl">${esc(full || f.blurb.length < 130 ? f.blurb : f.blurb.slice(0, 120).replace(/\s+\S*$/, '') + '…')}</div>`);
    if (f.preview) lines.push('<div class="au"></div>');
    const copy = f.copy ? `<a href="#" data-copy="${esc(f.copy)}">${esc(f.copyLabel || 'Copy the link')}</a>` : '';
    lines.push(`<div class="tl">${copy}${f.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener" data-beside="${l.own ? 'own' : 'reader'}">${esc(l.label)}</a>`).join('')}</div>`);
    return `<div class="ti ${f.medium === 'song' || f.medium === 'album' ? 'song' : ''}">${f.art ? `<img src="${esc(f.art)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ''}<div class="tb">${lines.join('')}</div></div>`;
  }
  function placeAudio(it, c) {
    const slot = c.querySelector('.au');
    if (!slot) return;
    let a = audioNodes.get(it.id);
    if (!a || a.dataset.src !== it.info.preview) {
      a = document.createElement('audio');
      a.controls = true; a.preload = 'none'; a.src = it.info.preview; a.dataset.src = it.info.preview;
      a.title = 'A 30-second sample';
      audioNodes.set(it.id, a);
    }
    slot.appendChild(a);
  }
  const heading = (it) => it.info ? `${ICON[it.info.medium] || ''} ${it.info.title}${it.info.by ? ' · ' + it.info.by : ''}${it.info.year ? ' (' + it.info.year + ')' : ''}` : it.kind === 'math' ? it.text.replace(/^Do the numbers add up\? /, '') : it.text;
  // the line that is there before the first card (it is in the panel from the start)
  let emptyNode = list.querySelector('.empty');
  function cardHtml(it) {
    const ready = (it.results && it.results.length) || it.answer;
    let html = (it.kind === 'math' ? '<div class="flag">⚠ The numbers do not add up</div>' : '') + `<div class="t">${ready ? '<i class="dot"></i>' : ''}<span>${esc(heading(it))}</span>${planHas ? (planHas.has(planKey(it)) ? '<button class="add in" title="In your plan" disabled>✓</button>' : '<button class="add" title="Add to your plan">＋</button>') : ''}<button class="pin" title="${it.state === 'pinned' ? 'Release it back into the stream' : 'Keep it'}">${it.state === 'pinned' ? '★' : '☆'}</button></div><div class="why">${esc(it.why || '')}</div>`;
    if (it.kind === 'prompt') html += `<div class="hand">${aiLink(it, false)}</div>`;
    if (it.info) html += titleHtml(it, open === it.id);
    if ((it.kind === 'prompt' || it.kind === 'math') && it.answer && open !== it.id) html += `<div class="answer">${esc(it.answer)}</div>`;
    if (open === it.id) {
      html += '<div class="res">';
      if (it.answer) html += `<div class="answer">${esc(it.answer)}</div>`;
      for (const r of it.results || []) html += r.source === 'docs'
        ? `<div class="doc"><b>📄 ${esc(r.title)}</b><p>${esc(r.snippet || '')}</p></div>`
        : `<a href="${esc(r.url)}" target="_blank" rel="noopener" data-beside="reader">${esc(r.title || r.url)}</a><p>${esc(r.snippet || '')}</p>`;
      if (!ready) html += `<p>${it.state === 'candidate' ? 'Not fetched yet. Pin it to fetch now.' : it.state === 'staged' ? 'Fetching…' : 'No results.'}</p>`;
      if (it.kind !== 'prompt') html += `<div class="hand">${aiLink(it, true)}</div>`;
      html += '</div>';
    }
    return html;
  }
  function render() {
    renderImages();
    renderVideos();
    const ids = new Set(items.map((it) => it.id));
    for (const [id, n] of cardNodes) if (!ids.has(id)) { n.remove(); cardNodes.delete(id); const a = audioNodes.get(id); if (a) { a.pause(); audioNodes.delete(id); } }
    if (!items.length) {
      if (!emptyNode) { emptyNode = document.createElement('div'); emptyNode.className = 'empty'; emptyNode.textContent = 'Listening builds the queue. Nothing staged yet.'; }
      if (!emptyNode.isConnected) list.appendChild(emptyNode);
      return;
    }
    if (emptyNode) emptyNode.remove();
    // Newest at the top, always: a new card is seen without scrolling, and the older ones move down.
    [...items].sort((a, b) => b.born - a.born).forEach((it, i) => {
      let c = cardNodes.get(it.id);
      if (!c) { c = document.createElement('div'); cardNodes.set(it.id, c); c.dataset.sig = ''; }
      c.className = 'card' + (it.state === 'pinned' ? ' pinned' : '') + (it.kind === 'prompt' ? ' prompt' : '') + (it.kind === 'math' ? ' math' : '') + (it.info ? ' title' : '');
      c.style.opacity = (0.4 + 0.6 * it.score).toFixed(2);
      const sig = [planHas ? planHas.has(planKey(it)) : '', it.state, it.text, it.why, (it.results || []).length, it.answer ? it.answer.length : 0, open === it.id, svcFor(it), !!frontier, it.info ? it.info.title + (it.info.preview || '') : ''].join('\u0001');
      if (c.dataset.sig !== sig) {
        c.dataset.sig = sig;
        c.innerHTML = cardHtml(it);
        if (it.info && it.info.preview) placeAudio(it, c);
        const add = c.querySelector('.add:not(.in)');
        if (add) add.onclick = (e) => { e.stopPropagation(); send({ type: 'plan-add', id: it.id }); };
        c.querySelector('.pin').onclick = (e) => { e.stopPropagation(); send({ type: it.state === 'pinned' ? 'unpin' : 'pin', id: it.id }); };
        c.onclick = (e) => {
          if (e.target.tagName === 'AUDIO') return;
          if (e.target.tagName === 'A' && e.target.dataset.copy) {
            // the link, to paste into a message to someone
            e.preventDefault();
            const a = e.target;
            navigator.clipboard.writeText(a.dataset.copy).then(() => { a.textContent = 'Copied ✓'; }, () => { a.textContent = a.dataset.copy; });
            return;
          }
          if (e.target.tagName === 'A') {
            if (e.target.dataset.answer) { e.preventDefault(); open = it.id; send({ type: 'answer', id: it.id, frontier }); render(); }
            else if (e.target.dataset.beside) { e.preventDefault(); openBeside(e.target.href, e.target.dataset.beside); }
            return;
          }
          open = open === it.id ? null : it.id; if (open) send({ type: 'pull', id: it.id }); render();
        };
      }
      if (list.children[i] !== c) list.insertBefore(c, list.children[i] || null);
    });
  }
  function handle(ev) {
    if (ev.type === 'queue') { items = ev.items; render(); }
    else if (ev.type === 'item' && ev.change === 'born' && ev.item.kind === 'math') { const bar = q('.bar'); bar.classList.remove('flash'); void bar.offsetWidth; bar.classList.add('flash'); }
    else if (ev.type === 'segment') said(ev.segment);
    else if (ev.type === 'status') { if (!/^stt /.test(ev.text)) st.textContent = ev.text; } // the ear's timing lines are for the log
    else if (ev.type === 'hello') { st.textContent = ev.title ? 'listening to: ' + ev.title : 'listening'; tr.textContent = ''; }
    else if (ev.type === 'error') st.textContent = '⚠ ' + ev.text;
    else if (ev.type === 'off') { st.textContent = 'off'; setPaused(false); }
    else if (ev.type === 'paused') setPaused(!!ev.paused);
  }
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (PANEL) { if (msg.target === 'panel' && msg.ev) handle(msg.ev); }
      else if (msg.type) handle(msg);
    });
  }

  let paused = false;
  const pauseBtn = q('.pause');
  const setPaused = (p) => { paused = p; pauseBtn.textContent = p ? '▶' : '⏸'; pauseBtn.classList.toggle('on', p); q('.box').classList.toggle('paused', p); pauseBtn.title = p ? 'Let the cards run again and catch up on what was said' : 'Hold the cards still (the transcript keeps going); press again to catch up'; };
  pauseBtn.onclick = () => send({ type: paused ? 'resume' : 'pause' });
  // The two search switches: your documents, the web. Stored, so the service worker tells the
  // engine and every J-me view shows the same state.
  const modes = { docs: true, web: true };
  const modeBtn = { docs: q('.mode.docs'), web: q('.mode.web') };
  const showModes = () => { for (const k in modeBtn) modeBtn[k].classList.toggle('on', modes[k]); };
  chrome.storage.local.get(['searchDocs', 'searchWeb']).then((v) => { modes.docs = v.searchDocs !== false; modes.web = v.searchWeb !== false; showModes(); });
  chrome.storage.onChanged.addListener((ch, area) => { if (area !== 'local') return; if (ch.searchDocs) modes.docs = ch.searchDocs.newValue !== false; if (ch.searchWeb) modes.web = ch.searchWeb.newValue !== false; showModes(); });
  modeBtn.docs.onclick = () => chrome.storage.local.set({ searchDocs: !modes.docs });
  modeBtn.web.onclick = () => chrome.storage.local.set({ searchWeb: !modes.web });
  askForm.onsubmit = (e) => { e.preventDefault(); const t = askInput.value.trim(); if (t) { send({ type: 'ask', text: t }); askInput.value = ''; } };
  if (!PANEL) {
    q('.x').onclick = () => { host.style.display = 'none'; };
    q('.min').onclick = () => { collapsed = !collapsed; list.style.display = tr.style.display = askForm.style.display = collapsed ? 'none' : ''; imgs.style.display = vids.style.display = collapsed ? 'none' : ''; };
    // Drag by the bar.
    const bar = q('.bar');
    let drag = null;
    bar.onpointerdown = (e) => { if (e.target.tagName === 'BUTTON') return; const r = host.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; bar.setPointerCapture(e.pointerId); };
    bar.onpointermove = (e) => { if (!drag) return; host.style.left = Math.max(0, e.clientX - drag.dx) + 'px'; host.style.top = Math.max(0, e.clientY - drag.dy) + 'px'; host.style.right = 'auto'; host.style.bottom = 'auto'; };
    bar.onpointerup = () => { drag = null; };
    // Stay visible when the player goes fullscreen: move into the fullscreen element and back.
    document.addEventListener('fullscreenchange', () => { (document.fullscreenElement || document.documentElement).appendChild(host); });
  }

  window.__jme = { show: () => { host.style.display = ''; }, handle };
})();
