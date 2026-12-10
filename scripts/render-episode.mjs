import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ensureDir, ROOT_DIR, runCmd, slugify } from './lib/env.mjs';
import { assertEpisodeAssetsLicensed } from './lib/asset-licenses.mjs';

function spawnLive(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: false,
      windowsHide: false,
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

function getChapterFiles(episodeDir, onlyChapter) {
  const manifestPath = path.join(episodeDir, 'manifest.json');
  let files = [];
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    files = (manifest.chapters || []).map((rel) => path.resolve(ROOT_DIR, rel));
  } else {
    files = fs
      .readdirSync(episodeDir)
      .filter((f) => /^chapter-\d+\.json$/i.test(f))
      .sort((a, b) => {
        const na = Number(a.match(/\d+/)?.[0] || 0);
        const nb = Number(b.match(/\d+/)?.[0] || 0);
        return na - nb;
      })
      .map((f) => path.join(episodeDir, f));
  }

  if (onlyChapter !== undefined) {
    files = files.filter((f) => new RegExp(`chapter-${onlyChapter}\\.json$`, 'i').test(path.basename(f)));
  }
  return files;
}

export async function renderEpisode({
  episode,
  onlyChapter,
  frames,
  skipRender = false,
  concurrency,
}) {
  const episodeSlug = slugify(episode);
  const episodeDataDir = path.join(ROOT_DIR, 'src', 'data', episodeSlug);
  if (!fs.existsSync(episodeDataDir)) {
    throw new Error(`Episode data folder not found: ${episodeDataDir}\nRun Creator Studio (npm.cmd run studio-ui) or: node scripts/generate-blueprint.mjs --slug "${episodeSlug}" ...`);
  }

  const chapterJsonFiles = getChapterFiles(episodeDataDir, onlyChapter);
  if (!chapterJsonFiles.length) {
    throw new Error(`No chapter JSON files found in ${episodeDataDir}`);
  }

  for (const chapterJsonPath of chapterJsonFiles) {
    assertEpisodeAssetsLicensed(JSON.parse(fs.readFileSync(chapterJsonPath, 'utf8')));
  }

  const outEpisodeDir = path.join(ROOT_DIR, 'out', episodeSlug);
  ensureDir(outEpisodeDir);

  const remotionCli = path.join(ROOT_DIR, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
  const renderedChapters = [];

  if (!skipRender) {
    // Bundle once so multi-chapter renders don't rebuild Rspack for every chapter
    const bundleDir = path.join(outEpisodeDir, '.bundle');
    console.log(`\n[1/3] Bundling Remotion project once for ${episodeSlug}...`);
    await spawnLive(process.execPath, [remotionCli, 'bundle', 'src/index.ts', '--out-dir', bundleDir]);

    console.log(`\n[2/3] Rendering ${chapterJsonFiles.length} chapter(s)...`);
    for (let i = 0; i < chapterJsonFiles.length; i++) {
      const jsonPath = chapterJsonFiles[i];
      const baseName = path.basename(jsonPath, '.json');
      const outMp4 = path.join(outEpisodeDir, `${baseName}.mp4`);

      const renderArgs = [
        remotionCli,
        'render',
        bundleDir,
        'DocumentaryChapter',
        outMp4,
        `--props=${jsonPath}`,
        '--is-production=false',
      ];
      if (frames) renderArgs.push(`--frames=${frames}`);
      if (concurrency) renderArgs.push(`--concurrency=${concurrency}`);

      console.log(`      -> Rendering ${baseName} (${i + 1}/${chapterJsonFiles.length})...`);
      await spawnLive(process.execPath, renderArgs);
      renderedChapters.push(outMp4);
    }

    fs.rmSync(bundleDir, { recursive: true, force: true });
  } else {
    for (const jsonPath of chapterJsonFiles) {
      const baseName = path.basename(jsonPath, '.json');
      const outMp4 = path.join(outEpisodeDir, `${baseName}.mp4`);
      if (fs.existsSync(outMp4)) renderedChapters.push(outMp4);
    }
  }

  if (onlyChapter !== undefined || renderedChapters.length === 0) {
    console.log(`\nRendered chapter(s): ${renderedChapters.join(', ')}`);
    return { chapters: renderedChapters, finalMp4: null };
  }

  // Stitch all rendered chapters into out/<episode-slug>-final.mp4
  const finalMp4 = path.join(ROOT_DIR, 'out', `${episodeSlug}-final.mp4`);
  const concatTxt = path.join(outEpisodeDir, 'concat.txt');
  fs.writeFileSync(
    concatTxt,
    renderedChapters.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n'),
    'utf8'
  );

  console.log(`\n[3/3] Stitching ${renderedChapters.length} chapters into ${path.relative(ROOT_DIR, finalMp4)}...`);
  try {
    await runCmd('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatTxt, '-c', 'copy', finalMp4]);
  } catch {
    await runCmd('ffmpeg', [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatTxt,
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      finalMp4,
    ]);
  }

  console.log(`\nDone! Final documentary: ${finalMp4}`);
  return { chapters: renderedChapters, finalMp4 };
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : undefined;
  };
  const hasFlag = (flag) => args.includes(flag);

  const episode = getArg('--episode') || getArg('--topic');
  const chapterArg = getArg('--chapter');
  const frames = getArg('--frames');
  const skipRender = hasFlag('--skip-render');
  const concurrency = getArg('--concurrency');

  if (!episode) {
    console.error(
      'Usage: node scripts/render-episode.mjs --episode <slug-or-topic> [--chapter 1] [--frames 0-60] [--skip-render] [--concurrency 4]'
    );
    process.exit(1);
  }

  renderEpisode({
    episode,
    onlyChapter: chapterArg ? Number(chapterArg) : undefined,
    frames,
    skipRender,
    concurrency: concurrency ? Number(concurrency) : undefined,
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
