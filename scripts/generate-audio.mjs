import fs from 'node:fs';
import path from 'node:path';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { ensureDir, loadEnv, probeDurationSec, ROOT_DIR, runCmd } from './lib/env.mjs';

loadEnv();

/**
 * Align raw word tokens from TTS metadata back to original narration text
 * so Remotion's createTikTokStyleCaptions preserves leading spaces & punctuation.
 */
function alignWordsToOriginalText(originalText, wordTimings) {
  if (!wordTimings.length) return [];

  const captions = [];
  let cursor = 0;
  const lowerOrig = originalText.toLowerCase();

  for (let i = 0; i < wordTimings.length; i++) {
    const wt = wordTimings[i];
    const cleanWord = String(wt.word || '').trim();
    if (!cleanWord) continue;

    let displayText = '';
    const idx = lowerOrig.indexOf(cleanWord.toLowerCase(), cursor);
    if (idx !== -1 && idx - cursor <= 24) {
      // Include any leading space/punctuation between cursor and the end of this word + trailing punctuation
      let endIdx = idx + cleanWord.length;
      while (endIdx < originalText.length && /[.,!?;:'")\]—–-]/.test(originalText[endIdx])) {
        endIdx++;
      }
      displayText = originalText.slice(cursor, endIdx);
      cursor = endIdx;
    } else {
      displayText = i === 0 ? cleanWord : ` ${cleanWord}`;
    }

    if (i === 0 && displayText.startsWith(' ')) {
      displayText = displayText.trimStart();
    } else if (i > 0 && !displayText.startsWith(' ') && !/^[,.;:!?]/.test(displayText)) {
      displayText = ` ${displayText}`;
    }

    captions.push({
      text: displayText,
      startMs: Math.max(0, Math.round(wt.startMs)),
      endMs: Math.max(Math.round(wt.startMs) + 60, Math.round(wt.endMs)),
      timestampMs: null,
      confidence: null,
    });
  }

  for (let i = 0; i < captions.length - 1; i++) {
    if (captions[i].endMs > captions[i + 1].startMs) {
      captions[i].endMs = Math.max(captions[i].startMs + 20, captions[i + 1].startMs);
    }
    if (captions[i + 1].startMs < captions[i].endMs) {
      captions[i + 1].startMs = captions[i].endMs;
      captions[i + 1].endMs = Math.max(captions[i + 1].startMs + 40, captions[i + 1].endMs);
    }
  }

  return captions;
}

/**
 * Split narration into <= maxChars chunks at sentence boundaries.
 */
function splitIntoChunks(text, maxChars = 1600) {
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  const chunks = [];
  let current = '';
  for (const s of sentences) {
    if ((current + ' ' + s).trim().length > maxChars && current.length > 0) {
      chunks.push(current.trim());
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [text.trim()];
}

async function synthesizeWithEdgeTTS(text, outDir, voice = process.env.EDGE_TTS_VOICE || 'en-US-AndrewNeural') {
  const chunks = splitIntoChunks(text, 1500);
  const tmpDir = path.join(outDir, '.tmp-edge');
  ensureDir(tmpDir);

  const chunkFiles = [];
  const allWordTimings = [];
  let offsetMs = 0;

  try {
    for (let i = 0; i < chunks.length; i++) {
      const chunkDir = path.join(tmpDir, `chunk-${i}`);
      ensureDir(chunkDir);
      const tts = new MsEdgeTTS();
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
        wordBoundaryEnabled: true,
        sentenceBoundaryEnabled: true,
      });

      const { audioFilePath, metadataFilePath } = await tts.toFile(chunkDir, chunks[i], {
        rate: process.env.EDGE_TTS_RATE || '+0%',
        pitch: process.env.EDGE_TTS_PITCH || '+0Hz',
      });
      tts.close();

      const chunkDurSec = await probeDurationSec(audioFilePath);
      const chunkDurMs = chunkDurSec * 1000;

      if (metadataFilePath && fs.existsSync(metadataFilePath)) {
        const meta = JSON.parse(fs.readFileSync(metadataFilePath, 'utf8'));
        for (const entry of meta.Metadata || []) {
          if (entry.Type === 'WordBoundary' && entry.Data) {
            const startMs = offsetMs + Number(entry.Data.Offset || 0) / 10000;
            const durMs = Number(entry.Data.Duration || 0) / 10000;
            const word = entry.Data.text?.Text ?? '';
            if (word) {
              allWordTimings.push({
                word,
                startMs,
                endMs: startMs + Math.max(80, durMs),
              });
            }
          }
        }
      }

      chunkFiles.push(audioFilePath);
      offsetMs += chunkDurMs;
    }

    const rawMp3 = path.join(outDir, 'voiceover-raw.mp3');
    if (chunkFiles.length === 1) {
      fs.copyFileSync(chunkFiles[0], rawMp3);
    } else {
      const concatListPath = path.join(tmpDir, 'concat.txt');
      fs.writeFileSync(
        concatListPath,
        chunkFiles.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n'),
        'utf8'
      );
      await runCmd('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', rawMp3]);
    }

    const captions = alignWordsToOriginalText(text, allWordTimings);
    return { rawMp3, captions, provider: 'edge-tts', voice };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function synthesizeWithElevenLabs(text, outDir) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('ELEVENLABS_API_KEY is not set');
  const voiceId = process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB'; // Adam
  const modelId = process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2';

  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text,
      model_id: modelId,
      voice_settings: { stability: 0.48, similarity_boost: 0.78 },
    }),
  });
  if (!res.ok) {
    throw new Error(`ElevenLabs TTS failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  const rawMp3 = path.join(outDir, 'voiceover-raw.mp3');
  fs.writeFileSync(rawMp3, Buffer.from(data.audio_base64, 'base64'));

  const captions = [];
  const align = data.alignment;
  if (align?.characters?.length) {
    let curText = '';
    let curStartMs = null;
    let curEndMs = 0;

    for (let i = 0; i < align.characters.length; i++) {
      const ch = align.characters[i];
      const sMs = Math.round((align.character_start_times_seconds[i] || 0) * 1000);
      const eMs = Math.round((align.character_end_times_seconds[i] || 0) * 1000);

      if (ch === ' ' && curText.trim().length > 0) {
        captions.push({
          text: curText,
          startMs: curStartMs ?? sMs,
          endMs: Math.max((curStartMs ?? sMs) + 60, curEndMs),
          timestampMs: null,
          confidence: null,
        });
        curText = ' ';
        curStartMs = null;
      } else {
        if (curStartMs === null && ch !== ' ') curStartMs = sMs;
        curText += ch;
        curEndMs = eMs;
      }
    }
    if (curText.trim().length > 0) {
      captions.push({
        text: curText,
        startMs: curStartMs ?? curEndMs,
        endMs: Math.max((curStartMs ?? curEndMs) + 60, curEndMs),
        timestampMs: null,
        confidence: null,
      });
    }
  }

  return { rawMp3, captions, provider: 'elevenlabs', voice: voiceId };
}

async function synthesizeWithOpenAI(text, outDir) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  const voice = process.env.OPENAI_TTS_VOICE || 'onyx';
  const model = process.env.OPENAI_TTS_MODEL || 'tts-1-hd';

  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model, voice, input: text, response_format: 'mp3' }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI TTS failed (${res.status}): ${await res.text()}`);
  }
  const rawMp3 = path.join(outDir, 'voiceover-raw.mp3');
  fs.writeFileSync(rawMp3, Buffer.from(await res.arrayBuffer()));

  // Transcribe with Whisper word timestamps
  let wordTimings = [];
  try {
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(rawMp3)], { type: 'audio/mpeg' }), 'voiceover.mp3');
    form.append('model', 'whisper-1');
    form.append('response_format', 'verbose_json');
    form.append('timestamp_granularities[]', 'word');

    const trRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (trRes.ok) {
      const trData = await trRes.json();
      wordTimings = (trData.words || []).map((w) => ({
        word: w.word,
        startMs: Math.round((w.start || 0) * 1000),
        endMs: Math.round((w.end || 0) * 1000),
      }));
    }
  } catch {
    // Fallback below
  }

  if (!wordTimings.length) {
    const durMs = (await probeDurationSec(rawMp3)) * 1000;
    const words = text.trim().split(/\s+/);
    const totalChars = words.reduce((acc, w) => acc + w.length + 1, 0);
    let accMs = 0;
    wordTimings = words.map((w) => {
      const slice = (durMs * (w.length + 1)) / Math.max(1, totalChars);
      const item = { word: w, startMs: accMs, endMs: accMs + slice };
      accMs += slice;
      return item;
    });
  }

  return { rawMp3, captions: alignWordsToOriginalText(text, wordTimings), provider: 'openai', voice };
}

/**
 * Normalize voiceover loudness and create sidechain-ducked background music.
 */
async function postProcessAudio(rawMp3, outDir, bgMusicPath) {
  const voiceoverPath = path.join(outDir, 'voiceover.mp3');
  await runCmd('ffmpeg', [
    '-y',
    '-i',
    rawMp3,
    '-af',
    'highpass=f=80,loudnorm=I=-14:TP=-1.0:LRA=11',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-b:a',
    '192k',
    voiceoverPath,
  ]);
  fs.rmSync(rawMp3, { force: true });

  const voDurationSec = await probeDurationSec(voiceoverPath);
  const totalDurationSec = Math.ceil((voDurationSec + 1.5) * 10) / 10;

  let duckedMusicFile = null;
  if (bgMusicPath && fs.existsSync(bgMusicPath)) {
    duckedMusicFile = path.join(outDir, 'music-ducked.mp3');
    const fadeOutStart = Math.max(0.5, totalDurationSec - 1.5).toFixed(2);
    const filter = [
      `[0:a]volume=0.34,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart}:d=1.5[bg]`,
      `[1:a]apad=whole_dur=${totalDurationSec.toFixed(2)}[vo]`,
      `[bg][vo]sidechaincompress=threshold=0.025:ratio=6:attack=35:release=420:makeup=1[ducked]`,
    ].join(';');

    await runCmd('ffmpeg', [
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      bgMusicPath,
      '-i',
      voiceoverPath,
      '-filter_complex',
      filter,
      '-map',
      '[ducked]',
      '-t',
      totalDurationSec.toFixed(2),
      '-ar',
      '48000',
      '-ac',
      '2',
      '-b:a',
      '160k',
      duckedMusicFile,
    ]);
  }

  return { voiceoverPath, duckedMusicFile, voDurationSec, totalDurationSec };
}

export async function generateChapterAudio({
  text,
  outDir,
  provider = process.env.TTS_PROVIDER || 'auto',
  voice,
  bgMusicPath = path.join(ROOT_DIR, 'public', 'audio', 'music.mp3'),
}) {
  ensureDir(outDir);

  let selected = provider;
  if (selected === 'auto') {
    if (process.env.ELEVENLABS_API_KEY) selected = 'elevenlabs';
    else if (process.env.OPENAI_API_KEY && process.env.USE_OPENAI_TTS === 'true') selected = 'openai';
    else selected = 'edge';
  }

  let synth;
  if (selected === 'elevenlabs') {
    synth = await synthesizeWithElevenLabs(text, outDir);
  } else if (selected === 'openai') {
    synth = await synthesizeWithOpenAI(text, outDir);
  } else {
    synth = await synthesizeWithEdgeTTS(text, outDir, voice);
  }

  const processed = await postProcessAudio(synth.rawMp3, outDir, bgMusicPath);

  // Fallback captions if metadata returned empty
  let captions = synth.captions;
  if (!captions.length && text.trim()) {
    const words = text.trim().split(/\s+/);
    const totalMs = processed.voDurationSec * 1000;
    const perWord = totalMs / Math.max(1, words.length);
    captions = words.map((w, i) => ({
      text: i === 0 ? w : ` ${w}`,
      startMs: Math.round(i * perWord),
      endMs: Math.round((i + 1) * perWord),
      timestampMs: null,
      confidence: null,
    }));
  }

  const captionsPath = path.join(outDir, 'captions.json');
  fs.writeFileSync(captionsPath, JSON.stringify(captions, null, 2), 'utf8');

  const meta = {
    provider: synth.provider,
    voice: synth.voice,
    voDurationSec: Number(processed.voDurationSec.toFixed(3)),
    durationSeconds: Number(processed.totalDurationSec.toFixed(2)),
    durationMs: Math.round(processed.totalDurationSec * 1000),
    wordCount: captions.length,
    voiceoverFile: path.relative(path.join(ROOT_DIR, 'public'), processed.voiceoverPath).replace(/\\/g, '/'),
    musicFile: processed.duckedMusicFile
      ? path.relative(path.join(ROOT_DIR, 'public'), processed.duckedMusicFile).replace(/\\/g, '/')
      : 'audio/music.mp3',
  };

  fs.writeFileSync(path.join(outDir, 'audio-meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  return { ...meta, captions };
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : undefined;
  };
  const textArg = getArg('--text');
  const textFile = getArg('--text-file');
  const outDirArg = getArg('--out') || path.join(ROOT_DIR, 'public', 'audio', 'test-chapter');
  const providerArg = getArg('--provider') || 'auto';
  const voiceArg = getArg('--voice');
  const bgMusicArg = getArg('--music') || path.join(ROOT_DIR, 'public', 'audio', 'music.mp3');

  const text = textFile ? fs.readFileSync(path.resolve(textFile), 'utf8') : textArg;
  if (!text) {
    console.error('Usage: node scripts/generate-audio.mjs --text "..." --out public/audio/<slug>/chapter-1 [--provider edge|elevenlabs|openai] [--voice en-US-AndrewNeural]');
    process.exit(1);
  }

  generateChapterAudio({
    text,
    outDir: path.resolve(outDirArg),
    provider: providerArg,
    voice: voiceArg,
    bgMusicPath: path.resolve(bgMusicArg),
  })
    .then((res) => {
      console.log(`Audio generated (${res.provider}, ${res.voice}): ${res.durationSeconds}s, ${res.wordCount} words -> ${outDirArg}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
