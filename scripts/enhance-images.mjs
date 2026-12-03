import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT_DIR, runCmd, slugify } from './lib/env.mjs';

const args = process.argv.slice(2);
const epIdx = args.indexOf('--episode');
const cutIdx = args.indexOf('--cutout');
const episode = epIdx !== -1 ? slugify(args[epIdx + 1]) : null;
const cutoutTarget = cutIdx !== -1 ? path.resolve(args[cutIdx + 1]) : null;

function hasCmd(cmd) {
  try { execFileSync('where.exe', [cmd], { stdio: 'ignore' }); return true; } catch { return false; }
}

const realesrganExe = fs.existsSync(path.join(ROOT_DIR, 'tools', 'realesrgan', 'realesrgan-ncnn-vulkan.exe'))
  ? path.join(ROOT_DIR, 'tools', 'realesrgan', 'realesrgan-ncnn-vulkan.exe')
  : (hasCmd('realesrgan-ncnn-vulkan.exe') ? 'realesrgan-ncnn-vulkan.exe' : null);

if (cutoutTarget) {
  const outPng = cutoutTarget.replace(/\.[^.]+$/, '-cutout.png');
  if (hasCmd('rembg')) {
    await runCmd('rembg', ['i', cutoutTarget, outPng]);
    console.log(`Cutout created with rembg: ${outPng}`);
  } else {
    console.log('rembg not installed yet. Install free with: pip install "rembg[cli]"');
  }
}

if (episode) {
  const imgDir = path.join(ROOT_DIR, 'public', 'images', episode);
  if (!fs.existsSync(imgDir)) { console.error(`Missing ${imgDir}`); process.exit(1); }
  const files = fs.readdirSync(imgDir).filter((f) => /\.(jpg|jpeg|png)$/i.test(f) && !f.endsWith('-cutout.png'));
  for (const f of files) {
    const abs = path.join(imgDir, f);
    const { stdout } = await runCmd('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', abs]);
    const w = Number(stdout.trim()) || 0;
    if (w > 0 && w < 1000) {
      const tmp = `${abs}.up.jpg`;
      if (realesrganExe) {
        await runCmd(realesrganExe, ['-i', abs, '-o', tmp, '-s', '2']);
      } else {
        await runCmd('ffmpeg', ['-y', '-i', abs, '-vf', 'scale=iw*2:-2:flags=lanczos,unsharp=5:5:0.75', '-q:v', '2', tmp]);
      }
      if (fs.existsSync(tmp)) { fs.renameSync(tmp, abs); console.log(`Upscaled (${realesrganExe ? 'Real-ESRGAN' : 'FFmpeg'}): ${f}`); }
    }
  }
  if (!realesrganExe) console.log('Tip: Drop realesrgan-ncnn-vulkan.exe into tools/realesrgan/ for AI 2x upscaling (used FFmpeg Lanczos+Unsharp fallback).');
}
