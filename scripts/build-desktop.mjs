// Build the desktop app's installer.   npm run dist
//   1. bundle the engine process (desktop/host.ts and the engine's TypeScript) into one file,
//      desktop/dist/host.mjs: an installed app cannot run TypeScript from its archive
//   2. hand over to electron-builder, configured under "build" in package.json
// `node scripts/build-desktop.mjs --bundle` stops after step 1; `--dir` makes the unpacked app
// (dist/win-unpacked) without the installer, which is quicker to test.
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
const args = ['electron-builder', '--win', '--x64', ...(process.argv.includes('--dir') ? ['--dir'] : [])];
const r = spawnSync('npx', args, { cwd: ROOT, stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);
