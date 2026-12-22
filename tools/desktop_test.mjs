// Drive the desktop app end to end: launch it with a speech file standing in for the
// microphone, flip the switch, wait for cards, and take screenshots.
//
//   node tools/desktop_test.mjs sessions/cues.wav [--seconds 90] [--docs samples/docs] [--shots DIR] [--system]
//       [--brain builtin|ollama|auto] [--brain-dir DIR]   which brain; builtin downloads the model
//                                            into DIR first when it is not there (GBs, once)
//   node tools/desktop_test.mjs --demo [--seconds 120]   play the built-in demo (muted) and check its captions
//       [--plan]                             write a plan in a project folder (a playlist, a song, a question, a link),
//                                            and check the shelf, the cards and the file in the folder
//       [--chat]                             open a stand-in for a live post's replies in the reader, switch
//                                            comment reading on, and check that song requests become cards
//       [--no-ollama]                        as on a machine without Ollama (the first-run screen shows)
//       [--reader URL]                       open URL in the reader beside the cards and check the window
//       [--exe dist/win-unpacked/J-me.exe]   the built app instead of the J-me folder; with a
//                                            fresh data folder it downloads the speech models first
//
// --system also switches to "this computer's sound" for a few seconds and reports whether the
// capture opened (it hears whatever the machine is playing; silence is fine for the check).
import { _electron as electron } from 'playwright';
import path from 'node:path';
import os from 'node:os';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const wav = argv[0] && !argv[0].startsWith('--') ? path.resolve(argv[0]) : null;
const demoRun = argv.includes('--demo');
if (!wav && !demoRun) { console.error('usage: node tools/desktop_test.mjs FILE.wav [--seconds N] [--docs DIR] [--shots DIR] [--system]'); process.exit(2); }
const seconds = Number(opt('seconds', 90));
const shots = opt('shots', null) ? path.resolve(opt('shots')) : null;
const docs = opt('docs', null) ? path.resolve(opt('docs')) : null;
if (shots) mkdirSync(shots, { recursive: true });
// --data DIR: a data folder that is kept (its settings and its downloaded brain), instead of a new empty one
const data = opt('data', null) ? path.resolve(opt('data')) : mkdtempSync(path.join(os.tmpdir(), 'jme-desktop-test-'));

const exe = opt('exe', null) ? path.resolve(opt('exe')) : null;
const app = await electron.launch({
  cwd: ROOT,
  ...(exe ? { executablePath: exe } : {}),
  // (a Mac's sandboxed audio service cannot read the file: "Failed to read ... as input to the
  // fake device", so for the test alone that one sandbox is off there)
  args: [...(exe ? [] : ['desktop/main.mjs']), ...(wav ? ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`, ...(process.platform === 'darwin' ? ['--disable-features=AudioServiceSandbox'] : [])] : ['--mute-audio'])],
  env: { ...process.env, JME_DATA: data, JME_PORT: opt('port', '8797'), ...(opt('brain-dir', null) ? { JME_BRAIN: path.resolve(opt('brain-dir')) } : {}), ...(argv.includes('--no-ollama') ? { JME_OLLAMA: 'http://127.0.0.1:9' } : {}) },
});
app.process().stdout?.on('data', (d) => process.stdout.write(String(d).replace(/^/gm, '  engine| ')));
app.process().stderr?.on('data', (d) => { const s = String(d); if (!/DevTools|GPU|cache/i.test(s)) process.stderr.write(s.replace(/^/gm, '  stderr| ')); });
let failed = false;
const fail = (m) => { failed = true; console.log('FAIL ' + m); };
try {
  const page = await app.firstWindow();
  page.on('pageerror', (e) => fail('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('  console| ' + m.text()); });
  await page.waitForSelector('#jme-overlay');
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
  const panel = () => page.evaluate(() => {
    const r = document.querySelector('#jme-overlay').shadowRoot;
    return {
      status: r.querySelector('.st').textContent,
      transcript: r.querySelector('.tr').textContent,
      cards: [...r.querySelectorAll('.card')].map((c) => ({ text: c.querySelector('.t span').textContent, why: c.querySelector('.why').textContent, pinned: c.classList.contains('pinned'), ready: !!c.querySelector('.dot') })),
      pictures: r.querySelectorAll('.imgs img').length,
      videos: r.querySelectorAll('.vids a').length,
      note: document.getElementById('note').textContent,
      level: document.getElementById('lvl').style.width,
    };
  });
  await page.waitForFunction(() => document.querySelector('#jme-overlay').shadowRoot.querySelector('.st').textContent !== 'starting…', null, { timeout: 15000 });
  console.log('window up:', JSON.stringify(await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return { title: w.getTitle(), onTop: w.isAlwaysOnTop(), bounds: w.getBounds() }; })));
  await shot('1-ready');

  // The first-run screen: there when the ear or the brain is missing, and it must step aside.
  await page.waitForFunction(() => window.jme.settings.brainInfo && (window.jme.settings.brainInfo.checked || !document.getElementById('welcome').hidden), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  if (await page.isVisible('#welcome')) {
    await page.waitForFunction(() => !/^Looking/.test(document.getElementById('w-braintext').textContent), null, { timeout: 60000 });
    const w = await page.evaluate(() => ({ ear: document.querySelector('#w-ear .st').textContent, brain: document.getElementById('w-braintext').textContent, get: document.getElementById('w-get').hidden ? null : document.getElementById('w-get').textContent, done: document.getElementById('w-done').textContent }));
    console.log('first-run screen:', JSON.stringify(w));
    await shot('0-welcome');
    await page.click('#w-done');
    await page.waitForFunction(() => window.jme.settings.welcomed === true);
    if (await page.isVisible('#welcome')) fail('the first-run screen did not close');
  } else {
    console.log('first-run screen: not shown (nothing is missing)');
    if (argv.includes('--no-ollama') && !opt('brain-dir', null)) console.log('  (the built-in brain is already downloaded in this data folder)');
  }

  if (docs) {
    await page.evaluate((dir) => window.jme.set({ docsDir: dir }), docs);
    await page.waitForFunction(() => window.jme.settings.docsInfo && window.jme.settings.docsInfo.chunks > 0, null, { timeout: 10000 });
    console.log('documents:', JSON.stringify(await page.evaluate(() => window.jme.settings.docsInfo)));
  }

  // A first run downloads the speech models; audio is not heard until they are there.
  await page.waitForTimeout(3000);
  if (/speech models|unpacking/.test((await panel()).status)) {
    console.log('first run: waiting for the speech models…');
    const t = Date.now();
    await page.waitForFunction(() => /speech models ready|⚠/.test(document.querySelector('#jme-overlay').shadowRoot.querySelector('.st').textContent), null, { timeout: 15 * 60000, polling: 1000 });
    console.log(`  ${(await panel()).status} after ${Math.round((Date.now() - t) / 1000)} s`);
  }
  const brain = opt('brain', null);
  if (brain) {
    await page.evaluate((b) => window.jme.set({ brain: b }), brain);
    await page.waitForFunction((b) => window.jme.settings.brain === b, brain);
    if (brain === 'builtin' && !(await page.evaluate(() => window.jme.settings.brainInfo.downloaded))) {
      console.log('getting the built-in brain…');
      const t = Date.now();
      await page.evaluate(() => window.jme.send({ type: 'brain-get' }));
      await page.waitForFunction(() => window.jme.settings.brainInfo.downloaded || /did not download/.test(document.querySelector('#jme-overlay').shadowRoot.querySelector('.st').textContent), null, { timeout: 60 * 60000, polling: 2000 });
      console.log(`  ${(await panel()).status} after ${Math.round((Date.now() - t) / 1000)} s`);
    }
    if (brain === 'builtin') await page.waitForFunction(() => window.jme.settings.brainInfo.active || /did not|no brain/.test(document.querySelector('#jme-overlay').shadowRoot.querySelector('.st').textContent), null, { timeout: 5 * 60000, polling: 1000 });
    console.log('brain:', JSON.stringify(await page.evaluate(() => window.jme.settings.brainInfo)));
  }
  // --demo: the built-in demo plays its own recording; the captions it shows are listed.
  const captions = [];
  if (demoRun) {
    await page.exposeFunction('jmeTestCaption', (k) => { if (k && !captions.includes(k)) { captions.push(k); console.log('  caption: ' + k); } });
    await page.evaluate(() => new MutationObserver(() => window.jmeTestCaption(document.getElementById('democap').dataset.key)).observe(document.getElementById('democap'), { childList: true, attributes: true, characterData: true }));
    await page.evaluate(() => window.jmeDemo());
  } else {
    await page.selectOption('#source', 'mic');
    await page.click('.sw');
  }
  let peak = 0;
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < seconds * 1000) {
    await page.waitForTimeout(5000);
    const p = await panel();
    peak = Math.max(peak, parseInt(p.level) || 0);
    const line = `${Math.round((Date.now() - t0) / 1000)}s  cards ${p.cards.length}  pics ${p.pictures}  vids ${p.videos}  · ${p.status}${p.note ? '  NOTE ' + p.note : ''}`;
    if (line !== last) console.log(line);
    last = line;
  }
  const end = await panel();
  console.log('transcript tail:', end.transcript.slice(-200));
  for (const c of end.cards) console.log(`  ${c.pinned ? '★' : ' '}${c.ready ? '●' : ' '} ${c.text}   (${c.why})`);
  if (!peak) fail('the level meter never moved: no audio reached the page');
  if (!end.transcript) fail('no transcript: the ear heard nothing');
  if (!end.cards.length) fail('no cards');
  await shot('2-listening');
  // open the first ready card
  await page.evaluate(() => { const r = document.querySelector('#jme-overlay').shadowRoot; const c = [...r.querySelectorAll('.card')].find((x) => x.querySelector('.dot')); if (c) c.querySelector('.t span').click(); });
  await page.waitForTimeout(500);
  await shot('3-card-open');
  if (demoRun) {
    const want = ['intro', 'ear', 'ask', 'images', 'math', 'videos', 'share'];
    const missing = want.filter((k) => !captions.includes(k));
    if (missing.length) fail('the demo never explained: ' + missing.join(', '));
    console.log('demo captions:', captions.join(', '), '| bar:', await page.textContent('#democap'));
  }
  if (await page.isChecked('#listen')) await page.click('.sw');
  await page.click('#gear');
  await page.waitForFunction(() => !/^Looking/.test(document.getElementById('brainstate').textContent));
  console.log('brain at the end:', JSON.stringify(await page.evaluate(() => window.jme.settings.brainInfo)));
  console.log('settings · brain:', await page.textContent('#brainstate'), '· model:', await page.inputValue('#model'), '· docs:', await page.textContent('#docsstate'));
  await shot('4-settings');
  await page.click('#closeset');

  const readerUrl = opt('reader', null);
  if (readerUrl) {
    const bounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
    const before = await bounds();
    await page.evaluate((u) => window.jmeDesktop.openLink(u, 'reader'), readerUrl);
    await page.waitForFunction(() => document.body.classList.contains('reading') && !/^Loading/.test(document.getElementById('readertitle').textContent), null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const wide = await bounds();
    const view = await app.evaluate(({ BrowserWindow }) => { const v = BrowserWindow.getAllWindows()[0].contentView.children[0]; return v ? { bounds: v.getBounds(), url: v.webContents.getURL(), title: v.webContents.getTitle() } : null; });
    console.log('reader:', JSON.stringify({ before, wide, view, bar: await page.textContent('#readertitle'), side: await page.evaluate(() => document.body.classList.contains('reader-left') ? 'left' : 'right') }));
    if (!view || view.bounds.width < 300 || view.bounds.height < 200) fail('the reader has no room: ' + JSON.stringify(view));
    if (wide.width <= before.width) fail('the window did not widen for the reader');
    await shot('5-reader-panel');
    if (shots) await app.evaluate(async ({ BrowserWindow }, file) => { const v = BrowserWindow.getAllWindows()[0].contentView.children[0]; process.getBuiltinModule('node:fs').writeFileSync(file, (await v.webContents.capturePage()).toPNG()); }, path.join(shots, '5-reader-page.png')).catch((e) => console.log('  (no picture of the reader page: ' + e.message + ')'));
    await page.click('#rclose');
    await page.waitForFunction(() => !document.body.classList.contains('reading'));
    await page.waitForTimeout(500);
    const after = await bounds();
    console.log('reader closed:', JSON.stringify(after));
    if (after.width !== before.width || after.x !== before.x) fail('the window did not go back to where it was');
  }

  if (argv.includes('--plan')) {
    // A plan in a project folder: a playlist, a song, a question, a link and a topic.
    const os = await import('node:os');
    const fsx = await import('node:fs');
    const folder = fsx.mkdtempSync(path.join(os.tmpdir(), 'jme-project-'));
    fsx.writeFileSync(path.join(folder, 'notes.txt'), 'The indemnity clause caps liability at twelve months of fees.\n');
    await page.evaluate((d) => window.jme.set({ docsDir: d }), folder);
    await page.waitForFunction((d) => window.jme.settings.docsDir === d && window.jme.settings.plan && !window.jme.settings.plan.loading, folder, { timeout: 20000 });
    await page.click('#planbtn');
    await page.fill('#plannotes', 'A song request night with a co-host.');
    await page.fill('#planlines', ['https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', 'Dreams - Fleetwood Mac', 'Is the 2019 figure still right?', 'https://example.com/agenda', 'the indemnity clause'].join('\n'));
    await page.click('#plansave');
    await page.waitForFunction(() => { const p = window.jme.settings.plan; return p && !p.loading && p.items.length > 4; }, null, { timeout: 60000 });
    const p = await page.evaluate(() => window.jme.settings.plan);
    console.log('  plan: ' + p.items.length + ' items; ' + (await page.textContent('#planstate')));
    if (p.problems.length) fail('the plan had problems: ' + p.problems.join('; '));
    const kinds = (k) => p.items.filter((i) => i.kind === k).length;
    if (kinds('song') < 10) fail('the playlist did not open into its songs');
    if (kinds('prompt') !== 1 || kinds('link') !== 1 || kinds('lookup') !== 1) fail('the question, the link and the topic were not sorted: ' + JSON.stringify(p.items.slice(-4)));
    const file = path.join(folder, 'J-me plan.md');
    if (!fsx.existsSync(file)) fail('the plan was not written into the project folder');
    else console.log('  plan file: ' + fsx.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(0, 4).join(' | '));
    await shot('7-plan');
    await page.click('#closeplan');
    await page.click('#shelfhead');
    await page.fill('#shelffind', 'dreams');
    await page.click('#shelflist button');
    await page.fill('#shelffind', '');
    await page.click('#shelflist button');   // the playlist's first song
    await page.fill('#shelffind', 'agenda');
    await page.click('#shelflist button');
    await page.fill('#shelffind', '');
    await page.waitForTimeout(9000);
    const cards = (await panel()).cards;
    for (const c of cards) console.log('  plan card: ' + c.text + '   (' + c.why + ')');
    if (!cards.some((c) => /Dreams.*Fleetwood Mac/.test(c.text))) fail('the song picked from the plan did not get its card');
    if (!cards.some((c) => /example\.com\/agenda/.test(c.text))) fail('the link picked from the plan did not get its card');
    if ((await page.evaluate(() => window.jme.settings.plan.items.filter((i) => i.used).length)) !== 3) fail('the picked items were not marked');
    await shot('8-shelf');
    // another project folder has its own (empty) plan; coming back brings this one, without fetching again
    const other = fsx.mkdtempSync(path.join(os.tmpdir(), 'jme-project-'));
    await page.evaluate((d) => window.jme.set({ docsDir: d }), other);
    await page.waitForFunction(() => window.jme.settings.plan.items.length === 0, null, { timeout: 20000 });
    await page.evaluate((d) => window.jme.set({ docsDir: d }), folder);
    await page.waitForFunction((n) => window.jme.settings.plan.items.length === n, p.items.length, { timeout: 20000 }).catch(() => fail('the folder\'s plan did not come back with the folder'));
    await page.evaluate(() => window.jme.set({ docsDir: '' }));
  }

  if (argv.includes('--chat')) {
    // A page built like the replies under a post on X; new replies arrive while it is read.
    const http = await import('node:http');
    const reply = (id, who, text) => '<article data-testid="tweet"><div data-testid="User-Name"><a href="/' + who + '">' + who + '</a></div><a href="/' + who + '/status/' + id + '">1m</a><div data-testid="tweetText">' + text + '</div></article>';
    const later = [['alice', 'play Clocks by Coldplay pls'], ['bob', 'Dreams Fleetwood Mac'], ['cara', 'love this space'], ['dan', 'what year did Rumours come out?'], ['erin', 'can you play clocks by coldplay']];
    const mock = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Song request space</title><body><h1>Replies</h1><div id="l">' + reply(1, 'host', 'Song request space is live, drop your requests') + reply(2, 'early', 'play Yellow by Coldplay') + '</div><script>const later=' + JSON.stringify(later) + ';let n=10;setInterval(()=>{const c=later.shift();if(!c)return;const d=document.createElement("div");d.innerHTML=' + JSON.stringify(reply('ID', 'WHO', 'TEXT')) + '.replace("ID",n++).replace(/WHO/g,c[0]).replace("TEXT",c[1]);document.getElementById("l").appendChild(d.firstChild)},2500)</' + 'script>');
    });
    await new Promise((ok) => mock.listen(8799, '127.0.0.1', ok));
    await page.click('#openpage');
    await page.waitForTimeout(3000);
    await page.waitForFunction(() => document.body.classList.contains('reading'), null, { timeout: 15000 });
    await page.fill('#raddr', 'http://127.0.0.1:8799/');
    await page.press('#raddr', 'Enter');
    await page.waitForFunction(() => /8799/.test(document.getElementById('raddr').value) && document.activeElement !== document.getElementById('raddr'), null, { timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.click('#rread');
    await page.waitForFunction(() => document.getElementById('rread').classList.contains('on'));
    await page.waitForTimeout(26000);
    const cards = (await panel()).cards;
    for (const c of cards) console.log('  chat card: ' + c.text + '   (' + c.why + ')');
    const has = (re) => cards.some((c) => re.test(c.text + ' ' + c.why));
    if (!has(/Clocks.*Coldplay.*@alice.*@erin|Clocks.*Coldplay.*requested by @alice/)) fail('the request for Clocks did not become a card');
    if (!has(/@alice, @erin/)) fail('the second request for the same song did not add its name');
    if (!has(/Dreams.*Fleetwood Mac.*@bob/)) fail('the request for Dreams did not become a card');
    if (has(/Yellow/)) fail('a reply that was already there was taken for a new request');
    if (has(/love this space/i)) fail('chat was taken for a request');
    if (!has(/what year did Rumours come out.*@dan/)) fail('the question from the chat did not become a card');
    await shot('6-chat');
    await page.click('#rread');
    await page.click('#rclose');
    await page.waitForFunction(() => !document.body.classList.contains('reading'));
    mock.close();
  }

  if (argv.includes('--system')) {
    await page.selectOption('#source', 'system');
    await page.click('.sw');
    await page.waitForTimeout(4000);
    const p = await panel();
    const on = await page.isChecked('#listen');
    console.log(`system sound: switch ${on ? 'on' : 'OFF'}, level ${p.level || '0'}, status "${p.status}"${p.note ? ', note "' + p.note + '"' : ''}`);
    if (!on) fail('the computer\'s sound did not open: ' + p.note);
    if (on) await page.click('.sw');
  }
} catch (e) {
  fail(e && e.stack ? e.stack : String(e));
} finally {
  await app.close().catch(() => {});
  if (!opt('data', null)) { try { rmSync(data, { recursive: true, force: true }); } catch {} }
}
console.log(failed ? 'desktop test: FAILED' : 'desktop test: ok');
process.exit(failed ? 1 : 0);
