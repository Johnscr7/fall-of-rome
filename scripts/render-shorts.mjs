import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ensureDir, ROOT_DIR, slugify } from './lib/env.mjs';

const args = process.argv.slice(2);
const epIdx = args.indexOf('--episode');
const episode = epIdx !== -1 ? args[epIdx + 1] : null;
if (!episode) { console.error('Usage: node scripts/render-shorts.mjs --episode <slug>'); process.exit(1); }

const slug = slugify(episode);
const ch1 = path.join(ROOT_DIR, 'src', 'data', slug, 'chapter-1.json');
if (!fs.existsSync(ch1)) { console.error(`Missing ${ch1}`); process.exit(1); }

const outDir = path.join(ROOT_DIR, 'out', slug);
ensureDir(outDir);
const bundleDir = path.join(outDir, '.bundle-short');
const outMp4 = path.join(ROOT_DIR, 'out', `${slug}-short.mp4`);
const cli = path.join(ROOT_DIR, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');

const run = (a) => new Promise((res, rej) => {
  const c = spawn(process.execPath, [cli, ...a], { cwd: ROOT_DIR, stdio: 'inherit' });
  c.on('exit', (code) => code === 0 ? res() : rej(new Error(`Exit ${code}`)));
});

await run(['bundle', 'src/index.ts', '--out-dir', bundleDir]);
await run(['render', bundleDir, 'DocumentaryShorts', outMp4, `--props=${ch1}`]);
fs.rmSync(bundleDir, { recursive: true, force: true });
console.log(`\nShort ready: ${outMp4}`);
