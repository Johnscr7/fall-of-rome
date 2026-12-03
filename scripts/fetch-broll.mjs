import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, probeDurationSec, ROOT_DIR, runCmd, slugify } from './lib/env.mjs';

export async function fetchBrollClip({
  query,
  url,
  episodeSlug,
  clipSlug,
  startSec = 5,
  durationSec = 6,
}) {
  const outDir = path.join(ROOT_DIR, 'public', 'videos', slugify(episodeSlug));
  ensureDir(outDir);
  const safeName = slugify(clipSlug || query || 'broll');
  const finalPath = path.join(outDir, `${safeName}.mp4`);

  if (fs.existsSync(finalPath) && fs.statSync(finalPath).size > 20000) {
    return path.relative(path.join(ROOT_DIR, 'public'), finalPath).replace(/\\/g, '/');
  }

  const tmpRaw = path.join(outDir, `.raw-${safeName}.mp4`);
  const target = url || `ytsearch1:${query}`;

  try {
    await runCmd('yt-dlp', [
      '--no-playlist',
      '--max-filesize',
      '35M',
      '--match-filter',
      'duration < 600',
      '-f',
      'bestvideo[height<=720][ext=mp4]/best[height<=720][ext=mp4]/best[height<=720]',
      '-o',
      tmpRaw,
      target,
    ]);

    if (!fs.existsSync(tmpRaw)) return null;

    await runCmd('ffmpeg', [
      '-y',
      '-ss',
      String(startSec),
      '-i',
      tmpRaw,
      '-t',
      String(durationSec),
      '-an',
      '-vf',
      'scale=1280:-2:flags=lanczos',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      finalPath,
    ]);

    const dur = await probeDurationSec(finalPath);
    if (dur < 0.5) {
      fs.rmSync(finalPath, { force: true });
      return null;
    }
    return path.relative(path.join(ROOT_DIR, 'public'), finalPath).replace(/\\/g, '/');
  } catch {
    return null;
  } finally {
    fs.rmSync(tmpRaw, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : undefined;
  };
  const query = getArg('--query');
  const url = getArg('--url');
  const episode = getArg('--episode') || 'custom';
  const slug = getArg('--slug') || 'clip-1';
  const startSec = Number(getArg('--start') || 5);
  const durationSec = Number(getArg('--duration') || 6);

  if (!query && !url) {
    console.error('Usage: node scripts/fetch-broll.mjs --episode my-topic --query "archival footage ..." [--url https://...] [--start 5] [--duration 6]');
    process.exit(1);
  }

  fetchBrollClip({ query, url, episodeSlug: episode, clipSlug: slug, startSec, durationSec })
    .then((res) => console.log(res ? `Saved B-roll: public/${res}` : 'B-roll fetch failed'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
