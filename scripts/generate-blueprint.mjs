import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT_DIR, slugify, ensureDir, probeDurationSec, runCmd } from './lib/env.mjs';
import { buildSfxCatalog } from './lib/sfx-catalog.mjs';
import { detectTopicProfile, directSentenceBeat } from './lib/story-director.mjs';
import { getAssetLicenseEntry, isAssetLicenseApproved, recordVerifiedAsset } from './lib/asset-licenses.mjs';
import { normalizeNiche, routeChapterScenes } from './lib/scene-router.mjs';
import { processVoiceover } from './process-voiceover.mjs';

const ZOOM_CYCLE = [0.76, 0.84, 0.72, 0.88];
const TRANSITION_FRAMES = 15;

const FILLER_WORDS = new Set([
  'a','an','the','and','or','but','nor','so','yet','for','in','on','at','by','to','of','from','with','into','onto',
  'upon','over','under','above','below','between','among','through','during','before','after','since','until','while',
  'when','where','as','like','than','about','around','against','within','without','is','am','are','was','were','be',
  'been','being','has','have','had','do','does','did','will','would','shall','should','can','could','may','might',
  'must','it','its','this','that','these','those','he','him','his','she','her','hers','they','them','their','theirs',
  'we','us','our','ours','you','your','yours','i','me','my','mine','who','whom','whose','which','what','there','here',
  'then','now','not','no','only','just','even','also','very','more','most','some','many','much','such','each','every',
  'all','both','few','still','already','soon','finally','however','therefore','meanwhile',
]);

const titleCase = (slug) =>
  String(slug || 'documentary')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

function splitIntoBeats(scriptText) {
  const paragraphs = String(scriptText || '')
    .split(/\r?\n\s*\r?\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const sentences = [];
  for (const para of paragraphs) {
    sentences.push(...para.split(/(?<=[.!?]["')]*)\s+/).map((s) => s.trim()).filter(Boolean));
  }

  // Sub-split long sentences (>11 words) at clauses so visual beats land every ~1.5-2.5 seconds
  const beats = [];
  for (const sent of sentences) {
    const words = sent.split(/\s+/).filter(Boolean);
    if (words.length <= 11) {
      beats.push(sent);
      continue;
    }
    const clauses = sent.split(/(?<=[,;:])\s+|\s+(?=(?:and|but|while|because|which|when|where|as)\b)/i);
    let buf = '';
    for (const clause of clauses) {
      const candidate = buf ? `${buf} ${clause}` : clause;
      if (buf && candidate.split(/\s+/).length > 10 && buf.split(/\s+/).length >= 4) {
        beats.push(buf.trim());
        buf = clause;
      } else {
        buf = candidate;
      }
    }
    if (buf.trim()) {
      const remWords = buf.trim().split(/\s+/);
      if (remWords.length > 12) {
        for (let i = 0; i < remWords.length; i += 8) {
          beats.push(remWords.slice(i, i + 8).join(' '));
        }
      } else {
        beats.push(buf.trim());
      }
    }
  }
  return beats;
}

function groupSentencesIntoChapters(sentences, numChapters) {
  if (numChapters <= 1) return [sentences.length ? sentences : ['']];
  if (sentences.length < numChapters) {
    const words = sentences.join(' ').trim().split(/\s+/).filter(Boolean);
    return Array.from({ length: numChapters }, (_, i) => {
      const c = words
        .slice(Math.floor((i * words.length) / numChapters), Math.floor(((i + 1) * words.length) / numChapters))
        .join(' ');
      return c ? [c] : [];
    });
  }
  const lengths = sentences.map((s) => Math.max(1, s.length));
  const total = lengths.reduce((a, b) => a + b, 0);
  const groups = [];
  let idx = 0;
  let cum = 0;
  for (let ch = 1; ch <= numChapters; ch++) {
    if (ch === numChapters) {
      groups.push(sentences.slice(idx));
      break;
    }
    const target = (ch / numChapters) * total;
    const maxEnd = sentences.length - (numChapters - ch);
    const bucket = [];
    while (idx < maxEnd) {
      const nextCum = cum + lengths[idx];
      if (bucket.length > 0 && Math.abs(nextCum - target) > Math.abs(cum - target)) break;
      bucket.push(sentences[idx]);
      cum = nextCum;
      idx++;
    }
    if (!bucket.length && idx < maxEnd) {
      bucket.push(sentences[idx]);
      cum += lengths[idx];
      idx++;
    }
    groups.push(bucket);
  }
  return groups;
}

function parseSrtTimestampSec(ts) {
  const m = /(\d+):(\d{2}):(\d{2})[,.](\d{3})/.exec(ts.trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000 : 0;
}

function formatSrtTimestamp(sec) {
  const totalMs = Math.round(Math.max(0, sec) * 1000);
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function sliceSrtForChapter(srtPath, startSec, endSec, outSrtPath) {
  const blocks = fs.readFileSync(srtPath, 'utf8').trim().split(/\r?\n\s*\r?\n+/);
  const segDur = Math.max(0.1, endSec - startSec);
  const out = [];
  let cue = 1;
  for (const b of blocks) {
    const lines = b.split(/\r?\n/);
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti === -1) continue;
    const [rs, re] = lines[ti].split('-->');
    const s = parseSrtTimestampSec(rs);
    const e = parseSrtTimestampSec(re);
    if (e <= startSec || s >= endSec) continue;
    const as = Math.max(0, s - startSec);
    const ae = Math.min(segDur, e - startSec);
    if (ae <= as) continue;
    const txt = lines.slice(ti + 1).join('\n').trim();
    if (txt) out.push(`${cue++}\n${formatSrtTimestamp(as)} --> ${formatSrtTimestamp(ae)}\n${txt}`);
  }
  fs.writeFileSync(outSrtPath, out.join('\n\n') + (out.length ? '\n' : ''), 'utf8');
  return outSrtPath;
}

function extractMeaningfulWords(sentence) {
  const raw = String(sentence || '')
    .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter(Boolean);
  const m = raw.filter((w) => !FILLER_WORDS.has(w.toLowerCase()) && w.length > 1);
  return m.length ? m : raw;
}

const buildShortDesc = (s) =>
  slugify(extractMeaningfulWords(s).slice(0, 3).join(' ') || 'scene')
    .slice(0, 20)
    .replace(/-+$/g, '') || 'scene';

const buildImageNeeded = (s) =>
  `Historical photo of ${extractMeaningfulWords(s).slice(0, 7).join(' ').trim() || 'archival scene'}`;

function buildLabelText(sentence) {
  const ym = sentence.match(/\b(1[0-9]{3}|20[0-2][0-9]|[1-9][0-9]{2})\b/);
  const w = extractMeaningfulWords(sentence).slice(0, 4).join(' ');
  const p = ym && !w.includes(ym[1]) ? `${ym[1]} | ` : '';
  const words = `${p}${w}`.toUpperCase().split(/\s+/); let out = ''; for (const wd of words) { if ((out + ' ' + wd).trim().length <= 32) out = (out + ' ' + wd).trim(); else break; } return out || 'ARCHIVE RECORD';
}

function buildIndexCardData(sentence, startFrame) {
  const title = extractMeaningfulWords(sentence).slice(0, 3).join(' ').toUpperCase().slice(0, 24) || 'CASE NOTES';
  const clauses = sentence
    .split(/[,;:]|\s+[-]\s+/)
    .map((c) => c.trim())
    .filter(Boolean);
  let bullets =
    clauses.length >= 2
      ? clauses.slice(0, 3).map((c) => `- ${c.split(/\s+/).slice(0, 6).join(' ').toUpperCase()}`)
      : [];
  if (!bullets.length) {
    const words = sentence.replace(/["']/g, '').split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length && bullets.length < 3; i += 5) {
      bullets.push(`- ${words.slice(i, i + 5).join(' ').toUpperCase()}`);
    }
  }
  return { title, bullets: bullets.map((text, idx) => ({ text, startFrame: startFrame + 10 + idx * 18 })) };
}

function alignSentencesToCaptions(sentences, captions, totalDurationMs) {
  if (!sentences.length) return [];
  if (!captions.length) {
    const totalChars = Math.max(1, sentences.reduce((a, s) => a + Math.max(1, s.length), 0));
    let acc = 0;
    return sentences.map((s, i) => {
      const st = i === 0 ? 0 : Math.round(acc);
      acc += (Math.max(1, s.length) / totalChars) * totalDurationMs;
      return st;
    });
  }
  const capTokens = [];
  for (const c of captions) {
    for (const p of String(c.text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)) {
      capTokens.push({ token: p, startMs: Number(c.startMs) || 0 });
    }
  }
  if (!capTokens.length) return sentences.map((_, i) => Math.round((i * totalDurationMs) / sentences.length));
  const sw = sentences.map((s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );
  const totalWords = Math.max(1, sw.reduce((a, w) => a + w.length, 0));
  const starts = [];
  let cur = 0;
  let cum = 0;
  for (let b = 0; b < sentences.length; b++) {
    if (b === 0) {
      starts.push(Math.min(capTokens[0].startMs, 150));
      cum += sw[b].length;
      continue;
    }
    const anchor = sw[b].slice(0, 3);
    const approx = Math.floor((cum / totalWords) * capTokens.length);
    let match = -1;
    for (let i = Math.max(cur + 1, approx - 20); i <= Math.min(capTokens.length - 1, approx + 30); i++) {
      if (anchor[0] && capTokens[i].token === anchor[0] && (!anchor[1] || capTokens[i + 1]?.token === anchor[1])) {
        match = i;
        break;
      }
    }
    cur = match !== -1 ? match : Math.min(capTokens.length - 1, Math.max(cur + 1, approx));
    starts.push(capTokens[cur].startMs);
    cum += sw[b].length;
  }
  return starts;
}

const msToFrame = (ms, fps) => Math.max(0, Math.round((ms / 1000) * fps));
const rand = (min, max) => min + Math.random() * (max - min);
const normMusic = (m) =>
  !m
    ? ''
    : String(m)
        .replace(/\\/g, '/')
        .replace(/^public\//, '')
        .replace(/^(?!audio\/)(?!.*\/)/, 'audio/');

function createSfxPicker(sfxCatalog, sfxConfig) {
  const enabled = sfxConfig?.enabledCategories || null;
  const assigned = sfxConfig?.categoryFiles || null;
  return {
    pick(category) {
      if (enabled && enabled[category] === false) return undefined;
      if (assigned && assigned[category]) {
        const chosen = String(assigned[category]).trim();
        if (chosen) {
          const normalized = chosen.startsWith('audio/') ? chosen : `audio/${chosen}`;
          if (!isAssetLicenseApproved(normalized)) {
            throw new Error(`Selected SFX is not verified in assets-license.json: public/${normalized}`);
          }
          return normalized;
        }
      }
      return sfxCatalog.pick(category);
    },
  };
}

export function syncGeneratedRegistry() {
  const dataRoot = path.join(ROOT_DIR, 'src', 'data');
  if (!fs.existsSync(dataRoot)) return;
  const entries = fs.readdirSync(dataRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  const imports = [];
  const vars = [];
  let idx = 0;
  for (const dir of entries) {
    const epDir = path.join(dataRoot, dir.name);
    const chapters = fs
      .readdirSync(epDir)
      .filter((f) => /^chapter-\d+\.json$/i.test(f))
      .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));
    for (const chFile of chapters) {
      const varName = `epCh${++idx}`;
      imports.push(`import ${varName} from './${dir.name}/${chFile}';`);
      vars.push(`${varName} as EpisodeData`);
    }
  }
  const content =
    `import type { EpisodeData } from '../DocumentaryEngine';\n` +
    (imports.length ? `${imports.join('\n')}\n` : '') +
    `\nexport const generatedChapters: EpisodeData[] = [${vars.join(', ')}];\n`;
  fs.writeFileSync(path.join(dataRoot, 'generatedRegistry.ts'), content, 'utf8');
}

async function createDuckedMusic(bgRel, voPath, outDir, durSec) {
  if (!bgRel) return '';
  const bgAbs = path.join(ROOT_DIR, 'public', bgRel);
  if (!fs.existsSync(bgAbs)) throw new Error(`Verified background music file is missing: ${bgAbs}`);
  const out = path.join(outDir, 'music-ducked.mp3');
  const fade = Math.max(0.5, durSec - 1.5).toFixed(2);
  const filter = `[0:a]volume=0.32,afade=t=in:st=0:d=1.2,afade=t=out:st=${fade}:d=1.5[bg];[1:a]apad=whole_dur=${durSec.toFixed(2)}[vo];[bg][vo]sidechaincompress=threshold=0.025:ratio=6:attack=35:release=420:makeup=1[ducked]`;
  await runCmd('ffmpeg', [
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      bgAbs,
      '-i',
      voPath,
      '-filter_complex',
      filter,
      '-map',
      '[ducked]',
      '-t',
      durSec.toFixed(2),
      '-ar',
      '48000',
      '-ac',
      '2',
      '-b:a',
      '160k',
      out,
  ]);
  return path.relative(path.join(ROOT_DIR, 'public'), out).replace(/\\/g, '/');
}

async function extractChapterAudio(fullPath, startSec, durSec, outMp3) {
  if (path.extname(fullPath).toLowerCase() === '.mp3') {
    try {
      await runCmd('ffmpeg', ['-y', '-i', fullPath, '-ss', startSec.toFixed(3), '-t', durSec.toFixed(3), '-c', 'copy', outMp3]);
      return;
    } catch {
      // Fall back to re-encode
    }
  }
  await runCmd('ffmpeg', [
    '-y',
    '-i',
    fullPath,
    '-ss',
    startSec.toFixed(3),
    '-t',
    durSec.toFixed(3),
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    outMp3,
  ]);
}

export async function generateBlueprint({
  slug,
  scriptText,
  audioPath,
  srtPath,
  musicTrack,
  sfxConfig,
  format = 'balanced',
  niche = 'general',
  installWhisper = false,
  fps = 30,
}) {
  const selectedNiche = normalizeNiche(niche);
  const episodeSlug = slugify(slug);
  const episodeTitle = titleCase(episodeSlug);
  const resolvedAudio = path.resolve(audioPath);
  const resolvedSrt = srtPath ? path.resolve(srtPath) : undefined;
  const durationSec = await probeDurationSec(resolvedAudio);
  if (!durationSec) throw new Error(`Invalid audio: ${resolvedAudio}`);

  const numChapters = Math.max(1, Math.ceil(durationSec / 120));
  const chapterDur = durationSec / numChapters;
  const groups = groupSentencesIntoChapters(splitIntoBeats(scriptText), numChapters);
  const profile = detectTopicProfile(episodeTitle, scriptText);
  const sfxCatalog = await buildSfxCatalog();
  const sfx = createSfxPicker(sfxCatalog, sfxConfig);
  const baseMusic = musicTrack === 'none' ? '' : normMusic(musicTrack);
  if (baseMusic && !isAssetLicenseApproved(baseMusic)) {
    throw new Error(`Selected music is not verified in assets-license.json: public/${baseMusic}`);
  }

  const dataDir = path.join(ROOT_DIR, 'src', 'data', episodeSlug);
  ensureDir(dataDir);
  ensureDir(path.join(ROOT_DIR, 'public', 'images', episodeSlug));

  const chapterFiles = [];
  const storyboardChapters = [];
  let totalDurationSec = 0;

  for (let i = 1; i <= numChapters; i++) {
    const startSec = (i - 1) * chapterDur;
    const segDur = Math.max(0.1, (i === numChapters ? durationSec : i * chapterDur) - startSec);
    const chAudioDir = path.join(ROOT_DIR, 'public', 'audio', episodeSlug, `chapter-${i}`);
    ensureDir(chAudioDir);
    const chVo = path.join(chAudioDir, 'voiceover.mp3');
    await extractChapterAudio(resolvedAudio, startSec, segDur, chVo);

    const sentences = groups[i - 1] || [];
    const chSrt = resolvedSrt
      ? numChapters === 1
        ? resolvedSrt
        : sliceSrtForChapter(resolvedSrt, startSec, startSec + segDur, path.join(chAudioDir, 'chapter.srt'))
      : undefined;

    await processVoiceover({
      audioPath: chVo,
      scriptText: sentences.join(' '),
      ...(chSrt ? { srtPath: chSrt } : {}),
      outDir: chAudioDir,
      fps,
      installWhisper: installWhisper && i === 1,
    });
    const sourceLicense = getAssetLicenseEntry(audioPath);
    const chapterVoiceoverPath = `public/audio/${episodeSlug}/chapter-${i}/voiceover.mp3`;
    if (sourceLicense?.status === 'verified') {
      recordVerifiedAsset({
        assetPath: chapterVoiceoverPath,
        sourceUrl: sourceLicense.sourceUrl,
        license: sourceLicense.license,
        attribution: sourceLicense.attribution,
      });
    }

    const captions = JSON.parse(fs.readFileSync(path.join(chAudioDir, 'captions.json'), 'utf8'));
    const meta = JSON.parse(fs.readFileSync(path.join(chAudioDir, 'audio-meta.json'), 'utf8'));
    const chDurSec = Number(((meta.durationSec ?? segDur) + 1.2).toFixed(2));
    const totalMs = Math.round(chDurSec * 1000);
    const totalFrames = Math.ceil(chDurSec * fps);
    const duckedMusic = await createDuckedMusic(baseMusic, chVo, chAudioDir, chDurSec);
    const starts = alignSentencesToCaptions(sentences, captions, totalMs);

    const items = [];
    const keyframes = [];
    const sceneCandidates = [];
    let prevCenter = null;
    let prevZoom = ZOOM_CYCLE[0];
    let prevStart = -1;
    let prevMode = null;

    for (let b = 0; b < sentences.length; b++) {
      const sent = sentences[b];
      const beatNum = b + 1;
      const dir = directSentenceBeat(sent, b, profile, prevMode);
      prevMode = dir.mode;

      const rawStart = b === 0 ? 0 : Math.max(prevStart + TRANSITION_FRAMES + 1, msToFrame(starts[b], fps));
      const startFrame = rawStart;
      prevStart = startFrame;

      const row = Math.floor(b / 4);
      const col = row % 2 === 0 ? b % 4 : 3 - (b % 4);
      const x = Math.round(col * 1180 + 180 + rand(0, 70));
      const y = Math.round(row * 820 + 180 + rand(0, 70));
      const tilt = Number(rand(-5, 5).toFixed(1));
      let sceneImage;
      let cx = x + 280;
      let cy = y + 200;

      if (dir.mode === 'geomap') {
        items.push({
          type: 'geomap',
          startFrame,
          x,
          y,
          width: 980,
          height: 560,
          title: buildLabelText(sent),
          center: dir.geo.center,
          scale: 980,
          cities: dir.geo.cities.map((c, ci) => ({ ...c, appearFrame: startFrame + ci * 14 })),
          routes: dir.geo.routes.map((r, ri) => ({ ...r, startFrame: startFrame + 18 + ri * 14 })),
          sfx: sfx.pick('whoosh'),
        });
        cx = x + 490;
        cy = y + 280;
      } else if (dir.mode === 'globe3d') {
        items.push({
          type: 'globe3d',
          startFrame,
          x,
          y,
          width: 920,
          height: 560,
          caption: buildLabelText(sent),
          focusLon: dir.geo.center[0],
          focusLat: dir.geo.center[1],
          cities: dir.geo.cities,
          arcs: dir.geo.routes,
          sfx: sfx.pick('whoosh'),
        });
        cx = x + 460;
        cy = y + 280;
      } else if (dir.mode === 'terrain3d') {
        items.push({
          type: 'terrain3d',
          startFrame,
          x,
          y,
          width: 920,
          height: 560,
          caption: buildLabelText(sent),
          palette: dir.terrainPalette,
          sfx: sfx.pick('whoosh'),
        });
        cx = x + 460;
        cy = y + 280;
      } else if (dir.mode === 'indexCard') {
        const card = buildIndexCardData(sent, startFrame);
        items.push({
          type: 'indexCard',
          startFrame,
          x,
          y,
          width: 450,
          height: 300,
          tilt,
          title: card.title,
          bullets: card.bullets,
          sfx: sfx.pick('click'),
        });
        cx = x + 225;
        cy = y + 150;
      } else {
        const relImage = `images/${episodeSlug}/ch${i}-b${beatNum}-${buildShortDesc(sent)}.jpg`;
        const subj = extractMeaningfulWords(sent).slice(0, 4).join(' ').toUpperCase().slice(0, 28) || 'ARCHIVE EVIDENCE';
        const imagePath = path.join(ROOT_DIR, 'public', relImage);
        const licensedImage = fs.existsSync(imagePath) && isAssetLicenseApproved(relImage);
        if (licensedImage) sceneImage = relImage;
        items.push({
          type: 'polaroid',
          startFrame,
          x,
          y,
          width: 500,
          height: 360,
          tilt,
          ...(licensedImage ? { image: relImage } : {}),
          placeholder: subj,
          caption: subj,
          sfx: sfx.pick('shutter'),
          circle: b % 2 === 0 ? { x: 130, y: 90, w: 190, h: 120, startFrame: startFrame + 22 } : undefined,
        });
        cx = x + 250;
        cy = y + 180;
      }

      sceneCandidates.push({ text: sent, startFrame, ...(sceneImage ? { image: sceneImage } : {}) });

      items.push({
        type: 'label',
        startFrame: startFrame + 10,
        x,
        y: y - 48,
        text: buildLabelText(sent),
        variant: b % 2 === 0 ? 'blackPill' : 'redPill',
        fontSize: 19,
        sfx: sfx.pick('typing'),
      });

      if (dir.stampText) {
        items.push({
          type: 'stamp',
          startFrame: startFrame + 24,
          x: cx - 40,
          y: cy + 30,
          label: dir.stampText,
          tiltDeg: b % 2 === 0 ? -8 : 7,
          fontSize: 32,
          sfx: sfx.pick('stamp'),
        });
      }

      const ym = sent.match(/\b(1[0-9]{3}|20[0-2][0-9])\b/);
      if (ym) {
        const yr = Number(ym[1]);
        items.push({
          type: 'odometer',
          startFrame: startFrame + 16,
          x: cx - 170,
          y: cy + 195,
          from: Math.max(100, yr - 12),
          to: yr,
          topLabel: 'YEAR',
          durationFrames: 24,
          fontSize: 74,
          sfx: sfx.pick('gears'),
        });
      }

      if (prevCenter) {
        items.push({
          type: 'yarn',
          startFrame: Math.max(0, startFrame - 5),
          x1: prevCenter.x,
          y1: prevCenter.y - 50,
          x2: cx,
          y2: cy - 50,
          sag: 75,
        });
      }

      const zoom = dir.mode === 'geomap' || dir.mode === 'globe3d' || dir.mode === 'terrain3d' ? 0.94 : ZOOM_CYCLE[b % ZOOM_CYCLE.length];
      if (b === 0) {
        keyframes.push({ frame: 0, x: cx, y: cy, zoom: zoom + 0.12, sfx: sfx.pick('whoosh'), sfxVolume: 0.55 });
        keyframes.push({ frame: 16, x: cx, y: cy, zoom });
      } else {
        const panStart = Math.max(keyframes[keyframes.length - 1].frame + 1, startFrame - TRANSITION_FRAMES);
        // Prevent any static hold > 2.5s by adding subtle creeping zoom halfway if gap is long
        const prevKf = keyframes[keyframes.length - 1];
        if (panStart - prevKf.frame > fps * 2.5) {
          const midFrame = Math.round((prevKf.frame + panStart) / 2);
          keyframes.push({ frame: midFrame, x: prevKf.x, y: prevKf.y, zoom: Number((prevKf.zoom + 0.06).toFixed(3)) });
        }
        if (panStart > keyframes[keyframes.length - 1].frame && prevCenter) {
          keyframes.push({ frame: panStart, x: prevCenter.x, y: prevCenter.y, zoom: prevZoom });
        }
        keyframes.push({ frame: startFrame, x: cx, y: cy, zoom, sfx: sfx.pick('whoosh'), sfxVolume: 0.55 });
      }
      prevCenter = { x: cx, y: cy };
      prevZoom = zoom;
    }

    const outroStart = Math.max(60, totalFrames - 48);
    if (outroStart > (keyframes[keyframes.length - 1]?.frame || 0) + 10) {
      keyframes.push({ frame: outroStart, x: 2350, y: 1550, zoom: 0.44, sfx: sfx.pick('riser'), sfxVolume: 0.45 });
      keyframes.push({ frame: totalFrames, x: 2350, y: 1550, zoom: 0.48 });
    }

    const scribbleChoice = sfx.pick('scribble');
    const scenes = routeChapterScenes({
      beats: sceneCandidates,
      durationFrames: totalFrames,
      fps,
      format,
      niche: selectedNiche,
    });
    const chJsonPath = path.join(dataDir, `chapter-${i}.json`);
    fs.writeFileSync(
      chJsonPath,
      JSON.stringify(
        {
          id: `${episodeSlug}-ch${i}`,
          title: `${episodeTitle} - Chapter ${i}`,
          niche: selectedNiche,
          chapterIndex: i,
          totalChapters: numChapters,
          fps,
          durationSeconds: chDurSec,
          hasVoiceover: true,
          voiceoverPath: `audio/${episodeSlug}/chapter-${i}/voiceover.mp3`,
          musicPath: duckedMusic,
          musicVolume: 0.92,
          scribbleSfx: scribbleChoice === undefined ? '' : scribbleChoice,
          letterbox: true,
          keyframes,
          items,
          scenes,
          captions,
        },
        null,
        2
      ),
      'utf8'
    );

    chapterFiles.push(path.relative(ROOT_DIR, chJsonPath).replace(/\\/g, '/'));
    storyboardChapters.push({
      chapter: i,
      title: `${episodeTitle} - Chapter ${i}`,
      durationSeconds: chDurSec,
      scenes: scenes.map((scene) => ({
        type: scene.type,
        startSeconds: Number((scene.startFrame / fps).toFixed(2)),
        durationSeconds: Number(((scene.endFrame - scene.startFrame) / fps).toFixed(2)),
        title: scene.title || scene.headline || scene.empireTitle || scene.quote || scene.leftTitle || '',
      })),
    });
    totalDurationSec += chDurSec;
  }

  const storyboardPath = path.join(dataDir, 'storyboard.json');
  fs.writeFileSync(
    storyboardPath,
    JSON.stringify({ version: 1, slug: episodeSlug, title: episodeTitle, format, niche: selectedNiche, reviewRequired: true, chapters: storyboardChapters }, null, 2),
    'utf8'
  );
  const manifest = {
    slug: episodeSlug,
    title: episodeTitle,
    format,
    niche: selectedNiche,
    chapters: chapterFiles,
    storyboard: path.relative(ROOT_DIR, storyboardPath).replace(/\\/g, '/'),
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  syncGeneratedRegistry();
  console.log(`Blueprint generated for "${episodeTitle}" (${numChapters} ch, ${manifest.totalDurationSec}s)`);
  return manifest;
}

const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const args = process.argv.slice(2);
  const getArg = (f) => {
    const idx = args.indexOf(f);
    return idx !== -1 ? args[idx + 1] : undefined;
  };
  const hasFlag = (f) => args.includes(f);
  const slug = getArg('--slug');
  const scriptFile = getArg('--script');
  const audioPath = getArg('--audio');
  if (!slug || !scriptFile || !audioPath) {
    console.error(
      'Usage: node scripts/generate-blueprint.mjs --slug <slug> --script <file> --audio <mp3> [--srt <srt>] [--music <track>] [--format balanced|campaign|portrait|systems|cinematic] [--niche general|military|geopolitical|biography|political|economy] [--sfx-config <json>] [--install-whisper]'
    );
    process.exit(1);
  }
  let sfxConfig;
  const sfxArg = getArg('--sfx-config');
  if (sfxArg) {
    sfxConfig = fs.existsSync(sfxArg) ? JSON.parse(fs.readFileSync(sfxArg, 'utf8')) : JSON.parse(sfxArg);
  }
  generateBlueprint({
    slug,
    scriptText: fs.readFileSync(path.resolve(scriptFile), 'utf8'),
    audioPath,
    srtPath: getArg('--srt'),
    musicTrack: getArg('--music'),
    format: getArg('--format') || 'balanced',
    niche: getArg('--niche') || 'general',
    sfxConfig,
    installWhisper: hasFlag('--install-whisper'),
    fps: getArg('--fps') ? Number(getArg('--fps')) : 30,
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
