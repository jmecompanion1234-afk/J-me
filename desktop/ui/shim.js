// The card panel (overlay.js) was written for the extension and talks to chrome.runtime and
// chrome.storage. Here the engine is a WebSocket away, so this file stands in for those two:
// commands go down the socket, engine events come back as panel messages, and "storage" is the
// engine's settings file, the same on every screen. The panel itself is used unchanged.
(() => {
  window.__jmePanel = true;
  const msgListeners = [];
  const storageListeners = [];
  const evListeners = [];
  let values = {};
  let gotSettings;
  const settingsReady = new Promise((r) => (gotSettings = r));
  let ws = null;
  let firstHello = true;
  const pending = [];

  const toPanel = (ev) => { for (const f of msgListeners) f({ target: 'panel', ev }); };
  const emit = (ev) => { for (const f of evListeners) f(ev); };

  function applySettings(v) {
    const changes = {};
    for (const k of new Set([...Object.keys(values), ...Object.keys(v)])) {
      if (JSON.stringify(values[k]) !== JSON.stringify(v[k])) changes[k] = { oldValue: values[k], newValue: v[k] };
    }
    values = v;
    gotSettings();
    if (Object.keys(changes).length) for (const f of storageListeners) f(changes, 'local');
  }

  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
    ws.binaryType = 'arraybuffer';
    firstHello = true;
    ws.onopen = () => { for (const m of pending.splice(0)) ws.send(m); emit({ type: '_open' }); };
    ws.onclose = () => { emit({ type: '_closed' }); toPanel({ type: 'status', text: 'the engine is not answering, retrying…' }); setTimeout(connect, 1500); };
    ws.onmessage = (e) => {
      const ev = JSON.parse(e.data);
      if (ev.type === 'settings') applySettings(ev.values || {});
      // The hello on connecting only means "the engine is there"; a later one is a listen starting.
      else if (ev.type === 'hello' && firstHello) { firstHello = false; toPanel({ type: 'status', text: 'ready' }); }
      else toPanel(ev);
      emit(ev);
    };
  }

  const send = (obj) => {
    const s = JSON.stringify(obj);
    if (ws && ws.readyState === 1) ws.send(s); else pending.push(s);
  };

  const pick = (keys) => {
    if (keys == null) return { ...values };
    const out = {};
    for (const k of Array.isArray(keys) ? keys : [keys]) if (k in values) out[k] = values[k];
    return out;
  };

  window.chrome = Object.assign(window.chrome || {}, {
    runtime: {
      sendMessage(m) {
        if (m && m.target === 'offscreen' && m.type === 'ws' && m.msg) {
          // The key stays in the engine; a card only names itself.
          const { frontier, ...msg } = m.msg;
          send(msg);
        } else if (m && m.target === 'sw' && m.type === 'open' && /^https?:\/\//.test(m.url)) {
          // In the app the shell decides: the reader beside the cards, or the person's browser.
          if (window.jmeDesktop && window.jmeDesktop.openLink) window.jmeDesktop.openLink(m.url, m.kind === 'ai' ? 'ai' : 'reader');
          else window.open(m.url, '_blank', 'noopener');
        }
        return Promise.resolve({ ok: true });
      },
      onMessage: { addListener: (f) => msgListeners.push(f) },
    },
    storage: {
      local: {
        get: (keys) => settingsReady.then(() => pick(keys)),
        set: (obj) => { send({ type: 'set', values: obj }); return Promise.resolve(); },
      },
      onChanged: { addListener: (f) => storageListeners.push(f) },
    },
  });

  window.jme = {
    send,
    /** audio: a Float32Array buffer of 16 kHz mono samples; dropped while the engine is away */
    sendAudio: (buf) => { if (ws && ws.readyState === 1) ws.send(buf); },
    on: (f) => evListeners.push(f),
    panel: toPanel,
    set: (obj) => send({ type: 'set', values: obj }),
    get settings() { return values; },
    ready: settingsReady,
  };
  connect();
})();
