// Check that an installed J-me fetches a newer version and puts it in (Windows).
//
//   node tools/update_test.mjs --exe "%LOCALAPPDATA%\Programs\j-me\J-me.exe" --feed dist [--quit]
//
// Serves the folder --feed (latest.yml, the installer and its .blockmap, as `npm run dist`
// leaves them) on a local port, starts the installed app with $JME_UPDATE_URL pointing at it,
// waits for the line "J-me X is ready", and presses "Restart now": the app closes, the installer
// runs without a window, and the new version opens. With --quit the app is closed instead, the
// way a person closes it, and the installer runs then. Either way the version in the registry is
// read afterwards. The installed app must be older than the one in --feed.
import { _electron as electron } from 'playwright';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const exe = opt('exe', null), feed = path.resolve(opt('feed', 'dist'));
if (!exe || !existsSync(exe) || !existsSync(path.join(feed, 'latest.yml'))) { console.error('usage: node tools/update_test.mjs --exe INSTALLED/J-me.exe --feed DIR_WITH_latest.yml [--quit]'); process.exit(2); }

const installed = () => {
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', "(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | ? { $_.DisplayName -match 'J-?me' }).DisplayVersion"], { encoding: 'utf8' }).trim();
  } catch { return ''; }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const asked = [];
const server = createServer((req, res) => {
  const name = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '');
  const file = path.join(feed, name);
  asked.push(`${req.method} ${name}${req.headers.range ? ' (' + req.headers.range + ')' : ''}`);
  if (!name || name.includes('..') || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const size = statSync(file).size;
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (m) {
    const from = Number(m[1]), to = m[2] ? Number(m[2]) : size - 1;
    res.writeHead(206, { 'content-range': `bytes ${from}-${to}/${size}`, 'content-length': to - from + 1, 'accept-ranges': 'bytes' });
    createReadStream(file, { start: from, end: to }).pipe(res);
  } else {
    res.writeHead(200, { 'content-length': size, 'accept-ranges': 'bytes' });
    createReadStream(file).pipe(res);
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const before = installed();
console.log(`installed before: ${before}   feed: ${url}`);
const app = await electron.launch({ executablePath: exe, args: [], env: { ...process.env, JME_UPDATE_URL: url } });
app.process().stderr?.on('data', (d) => process.stdout.write(String(d).replace(/^/gm, '  stderr| ')));
const page = await app.firstWindow();
let ok = false;
try {
  await page.waitForSelector('#update.on', { timeout: 180_000 });
  const line = await page.textContent('#updatetext'), button = await page.textContent('#updatego');
  console.log(`the line: "${line}"  [${button}]`);
  console.log(`settings say: "${await page.textContent('#updatesnote')}"`);
  if (argv.includes('--quit')) await app.close().catch(() => {});
  else await page.click('#updatego').catch(() => {});
  // the installer runs once the app is gone
  for (let i = 0; i < 40 && installed() === before; i++) await sleep(3000);
  await sleep(8000);
  const after = installed();
  console.log(`installed after: ${after}`);
  ok = !!after && after !== before;
} catch (e) {
  console.error('FAIL', e && e.message ? e.message : e);
  await app.close().catch(() => {});
}
console.log('asked of the feed:\n  ' + asked.join('\n  '));
server.close();
console.log(ok ? 'update test: ok' : 'update test: FAIL');
process.exit(ok ? 0 : 1);
