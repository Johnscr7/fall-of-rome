import fs from 'node:fs';
import path from 'node:path';
import { generateChapterAudio } from './generate-audio.mjs';
import { ensureDir, ROOT_DIR, slugify } from './lib/env.mjs';
import { buildSfxCatalog } from './lib/sfx-catalog.mjs';
import { createEpisodePlan } from './lib/topic-planner.mjs';
import { normalizeNiche, routeChapterScenes } from './lib/scene-router.mjs';

// Serpentine non-overlapping evidence-board cluster anchors on the 5000x3400 canvas
const CLUSTER_ANCHORS = [
  { cx: 860, cy: 620 },
  { cx: 2320, cy: 640 },
  { cx: 3820, cy: 640 },
  { cx: 3880, cy: 1780 },
  { cx: 2380, cy: 1780 },
  { cx: 880, cy: 1780 },
  { cx: 1580, cy: 2740 },
  { cx: 3260, cy: 2740 },
];

/**
 * Find the exact startMs in captions.json matching the start of each beat's narration.
 */
function alignBeatsToCaptions(beats, captions, totalDurationMs) {
  if (!beats.length) return [];
  if (!captions.length) {
    const step = totalDurationMs / beats.length;
    return beats.map((_, i) => Math.round(i * step));
  }

  let capIdx = 0;
  const startsMs = [];

  for (let b = 0; b < beats.length; b++) {
    if (b === 0) {
      startsMs.push(Math.min(captions[0].startMs, 150));
      continue;
    }

    const words = beats[b].narration
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    const anchorWords = words.slice(0, 3);
    let matchedIdx = -1;

    // Search forward from expected proportional window
    const approxIdx = Math.floor((b / beats.length) * captions.length);
    const searchStart = Math.max(capIdx + 3, approxIdx - 18);
    const searchEnd = Math.min(captions.length - 1, approxIdx + 28);

    for (let i = searchStart; i <= searchEnd; i++) {
      const tok = captions[i].text.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (tok && tok === anchorWords[0]) {
        const nextTok = captions[i + 1]?.text.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!anchorWords[1] || nextTok === anchorWords[1]) {
          matchedIdx = i;
          break;
        }
      }
    }

    if (matchedIdx !== -1) {
      capIdx = matchedIdx;
      startsMs.push(captions[matchedIdx].startMs);
    } else {
      const fallbackIdx = Math.min(captions.length - 1, Math.max(capIdx + 4, approxIdx));
      capIdx = fallbackIdx;
      startsMs.push(captions[fallbackIdx].startMs);
    }
  }

  return startsMs;
}

function msToFrame(ms, fps) {
  return Math.max(0, Math.round((ms / 1000) * fps));
}

function compileChapterJson({
  episodeSlug,
  chapterPlan,
  totalChapters,
  audioResult,
  sfxCatalog,
  fps = 30,
  format = 'balanced',
  niche = 'general',
}) {
  const { beats } = chapterPlan;
  const durationSeconds = audioResult.durationSeconds;
  const totalFrames = Math.ceil(durationSeconds * fps);
  const beatStartsMs = alignBeatsToCaptions(beats, audioResult.captions, audioResult.durationMs);

  const items = [];
  const keyframes = [];
  const sceneCandidates = [];

  for (let b = 0; b < beats.length; b++) {
    const beat = beats[b];
    const startFrame = msToFrame(beatStartsMs[b], fps);
    sceneCandidates.push({ text: beat.narration, startFrame });
    const nextStartFrame =
      b + 1 < beats.length ? msToFrame(beatStartsMs[b + 1], fps) : Math.max(startFrame + 60, totalFrames - 36);
    const beatSpan = Math.max(45, nextStartFrame - startFrame);

    const anchor = CLUSTER_ANCHORS[b % CLUSTER_ANCHORS.length];
    const prevAnchor = b > 0 ? CLUSTER_ANCHORS[(b - 1) % CLUSTER_ANCHORS.length] : null;
    const hasMap = Boolean(beat.map);
    const hasCard = Boolean(beat.indexCard);

    // Camera whip-pan (14 frames easeInOutQuint) + continuous MotionMaxxing push-in
    const whipDuration = 14;
    if (b === 0) {
      keyframes.push({ frame: 0, x: anchor.cx, y: anchor.cy, zoom: 1.18 });
      keyframes.push({ frame: Math.min(20, Math.floor(beatSpan * 0.25)), x: anchor.cx, y: anchor.cy, zoom: 1.06 });
    } else {
      const panStart = Math.max(0, startFrame - whipDuration);
      const lastKf = keyframes[keyframes.length - 1];
      if (!lastKf || panStart > lastKf.frame + 4) {
        keyframes.push({
          frame: panStart,
          x: prevAnchor.cx,
          y: prevAnchor.cy,
          zoom: 1.09,
        });
      }
      keyframes.push({
        frame: startFrame,
        x: anchor.cx,
        y: anchor.cy,
        zoom: hasMap ? 0.96 : 1.02,
        sfx: sfxCatalog.pick('whoosh'),
        sfxVolume: 0.55,
      });
    }

    // Sub-beat gentle zoom/pan drift every ~2s so there are ZERO static holds
    const midFrame = startFrame + Math.floor(beatSpan * 0.48);
    if (midFrame > startFrame + 18 && midFrame < nextStartFrame - 18) {
      keyframes.push({
        frame: midFrame,
        x: anchor.cx + (b % 2 === 0 ? 45 : -45),
        y: anchor.cy + (hasCard ? 35 : -25),
        zoom: hasMap ? 1.03 : 1.1,
      });
    }

    // Yarn connecting previous cluster to current cluster
    if (prevAnchor) {
      items.push({
        type: 'yarn',
        startFrame: Math.max(0, startFrame - 6),
        x1: prevAnchor.cx,
        y1: prevAnchor.cy - 40,
        x2: anchor.cx,
        y2: anchor.cy - 40,
        sag: 75,
      });
    }

    const tilt = b % 2 === 0 ? -1.8 : 2.1;

    if (hasMap) {
      const mapSpec = beat.map;
      const mapStart = startFrame + 4;
      items.push({
        type: 'map',
        startFrame: mapStart,
        x: anchor.cx - 560,
        y: anchor.cy - 310,
        width: 1120,
        height: 620,
        title: mapSpec.title || beat.title,
        theme: mapSpec.theme || 'sepia',
        bounds: mapSpec.bounds,
        cities: (mapSpec.cities || []).map((c, idx) => ({
          ...c,
          appearFrame: mapStart + idx * 18,
        })),
        borders: (mapSpec.borders || []).map((bd, idx) => ({
          ...bd,
          startFrame: mapStart + 24 + idx * 25,
        })),
        routes: (mapSpec.routes || []).map((rt, idx) => ({
          ...rt,
          startFrame: mapStart + Math.round((rt.offsetSec ?? 1.5 + idx * 1.4) * fps),
          durationFrames: 42,
        })),
        sfx: sfxCatalog.pick('whoosh'),
      });
    } else {
      // Use a code-rendered archive card until a verified local asset is assigned.
      items.push({
        type: 'polaroid',
        startFrame,
        x: anchor.cx - (hasCard ? 470 : 300),
        y: anchor.cy - 220,
        width: hasCard ? 520 : 600,
        height: hasCard ? 340 : 380,
        tilt,
        placeholder: beat.title || 'ARCHIVE EVIDENCE',
        caption: beat.caption || beat.title,
        sfx: sfxCatalog.pick('whoosh'),
        circle:
          b % 3 === 0
            ? {
                x: 155,
                y: 95,
                w: 185,
                h: 120,
                startFrame: startFrame + Math.min(55, Math.floor(beatSpan * 0.42)),
              }
            : undefined,
      });
    }

    // Beat +1.5s: Typewriter pill label
    if (beat.label) {
      items.push({
        type: 'label',
        startFrame: startFrame + Math.min(18, Math.floor(beatSpan * 0.16)),
        x: anchor.cx - (hasMap ? 540 : hasCard ? 460 : 290),
        y: anchor.cy - (hasMap ? 360 : 275),
        text: beat.label,
        variant: b % 2 === 0 ? 'blackPill' : 'redPill',
        fontSize: 20,
        sfx: sfxCatalog.pick('click'),
      });
    }

    // Beat +2.5s: Index Card with typed bullets
    if (hasCard && beat.indexCard) {
      const cardStart = startFrame + Math.min(36, Math.floor(beatSpan * 0.25));
      items.push({
        type: 'indexCard',
        startFrame: cardStart,
        x: anchor.cx + 90,
        y: anchor.cy - 180,
        width: 470,
        height: 315,
        tilt: -1.4,
        title: beat.indexCard.title || beat.title,
        sfx: sfxCatalog.pick('typing'),
        bullets: (beat.indexCard.bullets || []).slice(0, 3).map((txt, idx) => ({
          text: txt,
          startFrame: cardStart + 14 + idx * 32,
        })),
      });
    }

    // Beat +3.5s: Odometer timeline/metric reveal
    if (beat.odometer && typeof beat.odometer.from === 'number' && typeof beat.odometer.to === 'number') {
      items.push({
        type: 'odometer',
        startFrame: startFrame + Math.min(52, Math.floor(beatSpan * 0.35)),
        x: anchor.cx - 210,
        y: anchor.cy + (hasMap ? 335 : 220),
        from: beat.odometer.from,
        to: beat.odometer.to,
        suffix: beat.odometer.suffix || '',
        topLabel: beat.odometer.topLabel || 'KEY METRIC',
        durationFrames: 26,
        fontSize: 82,
        sfx: sfxCatalog.pick('gears'),
      });
    }

    // Beat +4.5s: Rubber Stamp slam
    if (beat.stamp) {
      items.push({
        type: 'stamp',
        startFrame: startFrame + Math.min(72, Math.floor(beatSpan * 0.55)),
        x: anchor.cx + (hasCard ? 160 : 80),
        y: anchor.cy + (hasMap ? 120 : 60),
        label: beat.stamp,
        tiltDeg: b % 2 === 0 ? -8 : 7,
        fontSize: 32,
        sfx: sfxCatalog.pick('stamp'),
      });
    }
  }

  // Chapter outro overview zoom-out so all connected evidence & red yarn shine
  const outroStart = Math.max(60, totalFrames - 54);
  keyframes.push({
    frame: outroStart,
    x: 2350,
    y: 1650,
    zoom: 0.42,
    sfx: sfxCatalog.pick('riser'),
    sfxVolume: 0.45,
  });
  keyframes.push({
    frame: totalFrames,
    x: 2350,
    y: 1650,
    zoom: 0.46,
  });

  // Sort keyframes chronologically and deduplicate identical frames
  keyframes.sort((a, b) => a.frame - b.frame);
  const cleanKeyframes = [];
  for (const kf of keyframes) {
    if (!cleanKeyframes.length || kf.frame > cleanKeyframes[cleanKeyframes.length - 1].frame) {
      cleanKeyframes.push(kf);
    }
  }

  return {
    id: `${episodeSlug}-ch${chapterPlan.chapterIndex}`,
    title: chapterPlan.title,
    chapterIndex: chapterPlan.chapterIndex,
    totalChapters,
    fps,
    width: 1920,
    height: 1080,
    durationSeconds,
    hasVoiceover: true,
    voiceoverPath: audioResult.voiceoverFile,
    musicPath: audioResult.musicFile,
    musicVolume: 0.28,
    keyframes: cleanKeyframes,
    items,
    scenes: routeChapterScenes({ beats: sceneCandidates, durationFrames: totalFrames, fps, format, niche }),
    niche,
    captions: audioResult.captions,
  };
}

export async function createEpisode({
  topic,
  targetMinutes = 8,
  voice = 'bm_george',
  format = 'balanced',
  niche = 'general',
  customPlanPath,
}) {
  const selectedNiche = normalizeNiche(niche);
  const episodeSlug = slugify(topic);
  const dataDir = path.join(ROOT_DIR, 'src', 'data', episodeSlug);
  ensureDir(dataDir);

  console.log(`\n[1/4] Planning ${targetMinutes}-minute documentary for: "${topic}"`);
  const plan = await createEpisodePlan({ topic, targetMinutes, customPlanPath });
  const totalChapters = plan.chapters.length;
  console.log(`      -> Planned ${totalChapters} chapter(s) (~2 min each)`);

  console.log(`[2/4] Scanning verified public/audio/ SFX catalog...`);
  const sfxCatalog = await buildSfxCatalog();

  const chapterFiles = [];
  let totalRuntimeSec = 0;

  for (let c = 0; c < totalChapters; c++) {
    const chPlan = plan.chapters[c];
    const chNum = chPlan.chapterIndex || c + 1;
    const fullNarration = chPlan.beats.map((b) => b.narration).join(' ');

    console.log(`\n[3/4] Chapter ${chNum}/${totalChapters}: Synthesizing voiceover + word captions...`);
    const audioOutDir = path.join(ROOT_DIR, 'public', 'audio', episodeSlug, `chapter-${chNum}`);
    const audioResult = await generateChapterAudio({
      text: fullNarration,
      outDir: audioOutDir,
      voice,
    });
    console.log(
      `      -> ${audioResult.durationSeconds}s (${audioResult.wordCount} words via ${audioResult.provider})`
    );

    console.log(`      Building code-first historical visuals; media downloads require verified file IDs.`);

    const chapterJson = compileChapterJson({
      episodeSlug,
      chapterPlan: chPlan,
      totalChapters,
      audioResult,
      sfxCatalog,
      format,
      niche: selectedNiche,
    });

    const chapterPath = path.join(dataDir, `chapter-${chNum}.json`);
    fs.writeFileSync(chapterPath, JSON.stringify(chapterJson, null, 2), 'utf8');
    chapterFiles.push(path.relative(ROOT_DIR, chapterPath).replace(/\\/g, '/'));
    totalRuntimeSec += chapterJson.durationSeconds;
  }

  const manifest = {
    topic,
    title: plan.title || topic,
    episodeSlug,
    format,
    niche: selectedNiche,
    createdAt: new Date().toISOString(),
    totalChapters,
    totalDurationSeconds: Number(totalRuntimeSec.toFixed(2)),
    chapters: chapterFiles,
    storyboard: `src/data/${episodeSlug}/storyboard.json`,
  };
  const storyboard = {
    version: 1,
    slug: episodeSlug,
    title: manifest.title,
    format,
    niche: selectedNiche,
    reviewRequired: true,
    chapters: chapterFiles.map((file, index) => {
      const chapter = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, file), 'utf8'));
      return {
        chapter: index + 1,
        title: chapter.title,
        durationSeconds: chapter.durationSeconds,
        scenes: (chapter.scenes || []).map((scene) => ({
          type: scene.type,
          startSeconds: Number((scene.startFrame / chapter.fps).toFixed(2)),
          durationSeconds: Number(((scene.endFrame - scene.startFrame) / chapter.fps).toFixed(2)),
          title: scene.title || scene.headline || scene.empireTitle || scene.quote || scene.leftTitle || '',
        })),
      };
    }),
  };
  fs.writeFileSync(path.join(dataDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2), 'utf8');
  const manifestPath = path.join(dataDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  console.log(`\n[4/4] Episode ready!`);
  console.log(`      Manifest: ${path.relative(ROOT_DIR, manifestPath)}`);
  console.log(`      Total duration: ${(totalRuntimeSec / 60).toFixed(2)} min (${totalChapters} chapters)`);
  console.log(`      Next step -> Render & stitch: node scripts/render-episode.mjs --episode ${episodeSlug}`);

  return manifest;
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : undefined;
  };
  const hasFlag = (flag) => args.includes(flag);

  const topic = getArg('--topic');
  const minutes = Number(getArg('--minutes') || 8);
  const voice = getArg('--voice') || 'bm_george';
  const format = getArg('--format') || 'balanced';
  const niche = getArg('--niche') || 'general';
  const customPlanPath = getArg('--plan');

  if (!topic && !customPlanPath) {
    console.error(
      'Usage: node scripts/create-episode.mjs --topic "The Rise and Fall of Constantinople" [--minutes 8] [--voice bm_george] [--format balanced|campaign|portrait|systems|cinematic] [--niche general|military|geopolitical|biography|political|economy] [--plan path/to/plan.json]'
    );
    process.exit(1);
  }

  const finalTopic = topic || JSON.parse(fs.readFileSync(path.resolve(customPlanPath), 'utf8')).topic || 'Documentary';
  createEpisode({
    topic: finalTopic,
    targetMinutes: minutes,
    voice,
    format,
    niche,
    customPlanPath: customPlanPath ? path.resolve(customPlanPath) : undefined,
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
