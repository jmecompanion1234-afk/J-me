// Build the desktop app's installer.   npm run dist
//   1. bundle the engine process (desktop/host.ts and the engine's TypeScript) into one file,
//      desktop/dist/host.mjs: an installed app cannot run TypeScript from its archive
//   2. hand over to electron-builder, configured under "build" in package.json
// `node scripts/build-desktop.mjs --bundle` stops after step 1; `--dir` makes the unpacked app
// (dist/win-unpacked, dist/mac-arm64) without the installer, which is quicker to test.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [path.join(ROOT, 'desktop', 'host.ts')],
  outfile: path.join(ROOT, 'desktop', 'dist', 'host.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  packages: 'external', // ws and the speech library stay in node_modules (one is native)
  legalComments: 'none',
  logLevel: 'info',
});
if (process.argv.includes('--bundle')) process.exit(0);
// The installer is for the kind of computer it is built on: the speech library and the brain
// are native, and npm fetches only this machine's. On a Mac that is a .dmg for this Mac's chip
// (dist/mac-arm64 or dist/mac unpacked). Without a certificate from Apple the app is signed
// "ad hoc": a Mac with Apple's chip runs nothing unsigned, and the system's permissions
// (the microphone, the computer's sound) need a signature to hold on to.
const mac = process.platform === 'darwin';
const signed = !!(process.env.CSC_LINK || process.env.CSC_NAME);
const target = mac ? ['--mac', `--${process.arch}`, '--publish', 'never', ...(signed ? [] : ['-c.mac.identity=-'])] : ['--win', '--x64'];
const args = ['electron-builder', ...target, ...(process.argv.includes('--dir') ? ['--dir'] : [])];
const r = spawnSync('npx', args, { cwd: ROOT, stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);
