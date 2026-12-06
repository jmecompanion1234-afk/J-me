(async () => {
  // What a live room's page looks like to a program, and what on it changes while people talk.
  // Only labels and short texts of the parts that have to do with the room: no pictures, no
  // addresses, nothing typed. Runs for ten seconds.
  const WANT = /space|speak|talk|listen|mute|mic|host|audio|live|participant|raise/i;
  const cut = (v, n) => { v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n) + '…' : v; };
  const own = (el) => cut([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '), 40);
  const tag = (el) => el.tagName.toLowerCase() + (el.getAttribute('data-testid') ? '[' + cut(el.getAttribute('data-testid'), 40) + ']' : '') + (el.getAttribute('role') ? '(' + el.getAttribute('role') + ')' : '');
  const where = (el) => { const p = []; for (let n = el, i = 0; n && n.nodeType === 1 && i < 5; n = n.parentElement) { if (n === el || n.getAttribute('data-testid') || n.getAttribute('role') || n.getAttribute('aria-label')) { p.unshift(tag(n)); i++; } } return p.join(' > '); };
  const label = (el) => (el.getAttribute('data-testid') || '') + ' ' + (el.getAttribute('aria-label') || '');
  const roots = [...document.querySelectorAll('[data-testid],[aria-label]')].filter((el) => WANT.test(label(el)));
  const top = roots.filter((el) => !roots.some((o) => o !== el && o.contains(el)));
  const inRoom = (n) => { const el = n && n.nodeType === 1 ? n : n && n.parentElement; return !!el && top.some((t) => t.contains(el)); };
  const SEL = '[data-testid^="UserAvatar-Container-"]';
  // the part of the room that belongs to one person: as far up from their picture as holds only them
  const cellOf = (a) => { let c = a; while (c.parentElement && c.parentElement.querySelectorAll(SEL).length === 1) c = c.parentElement; return c; };
  const whose = (el) => { for (const a of document.querySelectorAll(SEL)) { if (cellOf(a).contains(el)) return '@' + a.getAttribute('data-testid').slice(21) + ' '; } return ''; };
  const small = (el) => { const b = el.getBoundingClientRect(); return el.tagName.toLowerCase() + ' ' + Math.round(b.width) + 'x' + Math.round(b.height); };
  const depth = (el, root) => { let d = 0; for (let n = el; n && n !== root; n = n.parentElement) d++; return d; };
  const out = ['J-me page record', 'Page: ' + location.hostname + location.pathname.replace(/\d{6,}/g, '#').replace(/[A-Za-z0-9]{12,}/g, '#'), 'Width: ' + innerWidth, 'Parts that have to do with the room: ' + top.length, ''];
  let n = 0;
  for (const root of top.slice(0, 12)) {
    out.push('== ' + where(root));
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const al = el.getAttribute('aria-label'), t = own(el);
      if (!(el === root || el.getAttribute('data-testid') || al || el.getAttribute('role') || t)) continue;
      if (++n > 500) break;
      out.push('  '.repeat(Math.min(12, depth(el, root))) + tag(el) + (al ? ' aria-label="' + cut(al, 80) + '"' : '') + (t ? ' "' + t + '"' : '') + (el.tagName === 'IMG' ? ' <img>' : '') + (el.tagName === 'svg' || el.tagName === 'SVG' ? ' <svg>' : '') + (el.getAnimations && el.getAnimations().length ? ' (animated)' : ''));
    }
  }
  // what changes in ten seconds
  const seen = new Map();
  const note = (el, what, was, now) => {
    if (!inRoom(el)) return;
    const at = el.nodeType === 1 ? el : el.parentElement;
    const k = whose(at) + where(at) + ' <' + small(at) + '> | ' + what;
    const e = seen.get(k) || { count: 0, first: Math.round(performance.now() - t0), samples: [] };
    e.count++;
    const s = cut(was, 70) + ' -> ' + cut(now, 70);
    if (e.samples.length < 3 && !e.samples.includes(s)) e.samples.push(s);
    seen.set(k, e);
  };
  const t0 = performance.now();
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') note(m.target, '@' + m.attributeName, m.oldValue, m.target.getAttribute(m.attributeName));
      else if (m.type === 'characterData') note(m.target, 'text', m.oldValue, m.target.textContent);
      else { for (const a of m.addedNodes) note(m.target, 'added', '', a.nodeType === 1 ? tag(a) + (a.getAttribute('aria-label') ? ' aria-label="' + a.getAttribute('aria-label') + '"' : '') : a.textContent); for (const r of m.removedNodes) note(m.target, 'removed', r.nodeType === 1 ? tag(r) : r.textContent, ''); }
    }
  });
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true });
  // each half second: the people beside whom something is drawn or moving, and what
  const marks = [];
  for (let i = 0; i < 20; i++) {
    await new Promise((ok) => setTimeout(ok, 500));
    const row = [];
    for (const a of document.querySelectorAll('[data-testid^="SpaceDock"] ' + SEL)) {
      const c = cellOf(a), bits = [];
      for (const v of c.querySelectorAll('canvas')) bits.push(small(v));
      for (const v of c.querySelectorAll('*')) { if (v.getAnimations && v.getAnimations().length) bits.push('moving ' + small(v)); }
      if (bits.length) row.push('@' + a.getAttribute('data-testid').slice(21) + ' [' + [...new Set(bits)].slice(0, 4).join(', ') + ']');
    }
    marks.push((i + 1) / 2 + ' s: ' + (row.join('  ') || 'nobody'));
  }
  mo.disconnect();
  out.push('', 'Each half second, the people with something drawn or moving beside them (J-me takes a canvas as "talking"):', ...marks);
  out.push('', 'What changed in ten seconds (' + seen.size + ' kinds):');
  for (const [k, e] of [...seen].sort((a, b) => b[1].count - a[1].count).slice(0, 80)) out.push('- ' + e.count + 'x from ' + e.first + ' ms: ' + k, ...e.samples.map((s) => '      ' + s));
  return out.join('\n').slice(0, 90000);
})()
