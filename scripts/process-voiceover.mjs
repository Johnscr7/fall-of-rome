import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseSrt as remotionParseSrt } from '@remotion/captions';
import {
  downloadWhisperModel,
  installWhisperCpp,
  toCaptions,
  transcribe,
} from '@remotion/install-whisper-cpp';
import { ensureDir, probeDurationSec, ROOT_DIR, runCmd } from './lib/env.mjs';

export const WHISPER_DIR = path.join(ROOT_DIR, '.whisper');
export const WHISPER_VERSION = '1.5.5';
export const DEFAULT_WHISPER_MODEL = process.env.WHISPER_MODEL || 'base.en';

function getLocalWhisperExePath() {
  return process.platform === 'win32'
    ? path.join(WHISPER_DIR, 'main.exe')
    : path.join(WHISPER_DIR, 'main');
}

function getLocalModelPath(model = DEFAULT_WHISPER_MODEL) {
  return path.join(WHISPER_DIR, `ggml-${model}.bin`);
}

export function isWhisperReady(model = DEFAULT_WHISPER_MODEL) {
  return fs.existsSync(getLocalWhisperExePath()) && fs.existsSync(getLocalModelPath(model));
}

async function installWhisperOnWindows() {
  const url = WHISPER_VERSION === '1.5.5'
    ? 'https://remotion-ffmpeg-binaries.s3.eu-central-1.amazonaws.com/whisper-bin-x64-1-5-5.zip'
    : `https://github.com/ggerganov/whisper.cpp/releases/download/v${WHISPER_VERSION}/whisper-bin-x64.zip`;
  const archivePath = path.join(os.tmpdir(), `whisper-bin-x64-${process.pid}.zip`);
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Whisper.cpp download failed with HTTP ${response.status}: ${url}`);
  }

  try {
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(archivePath));
    ensureDir(WHISPER_DIR);
    await new Promise((resolve, reject) => {
      const child = spawn('tar.exe', ['-xf', archivePath, '-C', WHISPER_DIR], {
        stdio: 'inherit',
        windowsHide: true,
      });
      child.once('error', reject);
      child.once('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Whisper.cpp ZIP extraction with tar.exe failed with exit code ${code}.`));
      });
    });
  } finally {
    fs.rmSync(archivePath, { force: true });
  }
}

export async function setupWhisper(model = DEFAULT_WHISPER_MODEL) {
  if (!fs.existsSync(getLocalWhisperExePath()) && fs.existsSync(WHISPER_DIR)) {
    fs.rmSync(WHISPER_DIR, { recursive: true, force: true });
  }
  console.log(`[Whisper] Installing whisper.cpp v${WHISPER_VERSION} to ${WHISPER_DIR}...`);
  if (!fs.existsSync(getLocalWhisperExePath())) {
    if (process.platform === 'win32') {
      await installWhisperOnWindows();
    } else {
      await installWhisperCpp({
        to: WHISPER_DIR,
        version: WHISPER_VERSION,
        printOutput: true,
      });
    }
  }
  console.log(`[Whisper] Ensuring local model "${model}"...`);
  await downloadWhisperModel({
    model,
    folder: WHISPER_DIR,
    printOutput: true,
  });
  return {
    ready: isWhisperReady(model),
    whisperDir: WHISPER_DIR,
    version: WHISPER_VERSION,
    model,
  };
}

function distributeWordsInRange(text, startMs, endMs, isFirstGlobal) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const spanMs = Math.max(80, endMs - startMs);
  const totalChars = words.reduce((sum, w) => sum + Math.max(1, w.length), 0);
  const out = [];
  let cursor = startMs;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const slice = (spanMs * Math.max(1, w.length)) / totalChars;
    const s = Math.round(cursor);
    const e = i === words.length - 1 ? Math.round(endMs) : Math.max(s + 20, Math.round(cursor + slice));
    out.push({
      text: isFirstGlobal && i === 0 ? w : ` ${w}`,
      startMs: s,
      endMs: e,
      timestampMs: s,
      confidence: 1,
    });
    cursor += slice;
  }
  return out;
}

export function parseSrt(srtContent) {
  const normalized = String(srtContent || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!normalized) return [];

  const { captions: parsed } = remotionParseSrt({ input: normalized });
  const wordCaptions = [];
  for (const cue of parsed) {
    const cleaned = String(cue.text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const startMs = Math.max(0, Number(cue.startMs) || 0);
    const endMs = Math.max(startMs + 80, Number(cue.endMs) || startMs + 200);
    wordCaptions.push(...distributeWordsInRange(cleaned, startMs, endMs, wordCaptions.length === 0));
  }
  return wordCaptions;
}

export function splitSentences(scriptText) {
  const trimmed = String(scriptText || '').trim();
  if (!trimmed) return [];
  return trimmed
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function buildFallbackCaptions(scriptText, durationSec) {
  const sentences = splitSentences(scriptText);
  if (!sentences.length || !Number.isFinite(durationSec) || durationSec <= 0) return [];

  const totalMs = Math.max(1, Math.round(durationSec * 1000));
  const totalChars = Math.max(1, sentences.reduce((sum, s) => sum + Math.max(1, s.length), 0));
  const captions = [];
  let cursorMs = 0;

  for (let i = 0; i < sentences.length; i++) {
    const sent = sentences[i];
    const sentMs = (totalMs * Math.max(1, sent.length)) / totalChars;
    const endMs = i === sentences.length - 1 ? totalMs : cursorMs + sentMs;
    captions.push(...distributeWordsInRange(sent, cursorMs, endMs, captions.length === 0));
    cursorMs = endMs;
  }
  return captions;
}

export async function normalizeVoiceover(inputPath, outputPath) {
  const resolvedIn = path.resolve(inputPath);
  const resolvedOut = path.resolve(outputPath);
  const inPlace = resolvedIn === resolvedOut;
  const targetOut = inPlace ? path.join(path.dirname(resolvedOut), `.tmp-${path.basename(resolvedOut)}`) : resolvedOut;
  try {
    await runCmd('ffmpeg', [
      '-y',
      '-i',
      resolvedIn,
      '-af',
      'highpass=f=80,loudnorm=I=-14:TP=-1.0:LRA=11',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-b:a',
      '192k',
      targetOut,
    ]);
    if (inPlace) fs.renameSync(targetOut, resolvedOut);
  } finally {
    if (inPlace && fs.existsSync(targetOut)) fs.rmSync(targetOut, { force: true });
  }
  return resolvedOut;
}

async function transcribeWithLocalWhisper(audioPath, outDir, model = DEFAULT_WHISPER_MODEL) {
  const wavPath = path.join(outDir, '.tmp-whisper-16k.wav');
  try {
    await runCmd('ffmpeg', [
      '-y',
      '-i',
      audioPath,
      '-ar',
      '16000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      wavPath,
    ]);

    const whisperCppOutput = await transcribe({
      inputPath: wavPath,
      whisperPath: WHISPER_DIR,
      whisperCppVersion: WHISPER_VERSION,
      model,
      modelFolder: WHISPER_DIR,
      tokenLevelTimestamps: true,
      printOutput: false,
    });

    const { captions } = toCaptions({ whisperCppOutput });
    return Array.isArray(captions) ? captions : [];
  } finally {
    if (fs.existsSync(wavPath)) {
      fs.rmSync(wavPath, { force: true });
    }
  }
}

export async function processVoiceover({
  audioPath,
  srtPath,
  scriptText,
  outDir,
  fps = 30,
  installWhisper = false,
  whisperModel = DEFAULT_WHISPER_MODEL,
}) {
  if (!audioPath) throw new Error('audioPath is required');
  const resolvedAudioPath = path.resolve(audioPath);
  if (!fs.existsSync(resolvedAudioPath)) {
    throw new Error(`Voiceover audio file not found: ${resolvedAudioPath}`);
  }

  const resolvedOutDir = path.resolve(outDir || path.join(ROOT_DIR, 'public', 'audio', 'voiceover'));
  ensureDir(resolvedOutDir);

  const validFps = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 30;
  const inputDurationSec = await probeDurationSec(resolvedAudioPath);
  const voiceoverPath = path.join(resolvedOutDir, 'voiceover.mp3');
  await normalizeVoiceover(resolvedAudioPath, voiceoverPath);

  const probedOutSec = await probeDurationSec(voiceoverPath);
  const durationSec = Number((probedOutSec > 0 ? probedOutSec : inputDurationSec).toFixed(3));
  const durationFrames = Math.ceil(durationSec * validFps);

  let captions = [];
  let captionSource = 'proportional-fallback';

  if (srtPath) {
    const resolvedSrtPath = path.resolve(srtPath);
    if (!fs.existsSync(resolvedSrtPath)) throw new Error(`SRT file not found: ${resolvedSrtPath}`);
    captions = parseSrt(fs.readFileSync(resolvedSrtPath, 'utf8'));
    captionSource = 'srt';
  } else {
    if (installWhisper && !isWhisperReady(whisperModel)) {
      try {
        await setupWhisper(whisperModel);
      } catch (err) {
        console.warn(`[Whisper] Setup failed (${err.message}); falling back to proportional script alignment.`);
      }
    }

    if (isWhisperReady(whisperModel)) {
      try {
        console.log(`[Whisper] Transcribing ${path.basename(voiceoverPath)} locally (model=${whisperModel})...`);
        const whisperCaptions = await transcribeWithLocalWhisper(voiceoverPath, resolvedOutDir, whisperModel);
        if (whisperCaptions.length > 0) {
          captions = whisperCaptions;
          captionSource = 'whisper-cpp';
        }
      } catch (err) {
        console.warn(`[Whisper] Transcription failed (${err.message}); falling back to proportional script alignment.`);
      }
    }

    if (!captions.length) {
      captions = buildFallbackCaptions(scriptText || '', durationSec);
      captionSource = 'proportional-fallback';
    }
  }

  fs.writeFileSync(path.join(resolvedOutDir, 'captions.json'), JSON.stringify(captions, null, 2), 'utf8');
  const meta = { durationSec, durationFrames, captionSource };
  fs.writeFileSync(path.join(resolvedOutDir, 'audio-meta.json'), JSON.stringify(meta, null, 2), 'utf8');

  return { ...meta, voiceoverPath, captions };
}

export async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined;
  };
  const hasFlag = (flag) => args.includes(flag);

  if (hasFlag('--setup-whisper')) {
    const model = getArg('--model') || DEFAULT_WHISPER_MODEL;
    const status = await setupWhisper(model);
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  const audioPath = getArg('--audio');
  const srtPath = getArg('--srt');
  const scriptPath = getArg('--script');
  const outDir = getArg('--outdir') || path.join(ROOT_DIR, 'public', 'audio', 'voiceover');
  const fps = getArg('--fps') ? Number(getArg('--fps')) : 30;
  const installWhisper = hasFlag('--install-whisper');

  if (!audioPath) {
    console.error(
      'Usage: node scripts/process-voiceover.mjs --audio <path> [--srt <path>] [--script <text-file>] [--outdir <path>] [--install-whisper] | --setup-whisper'
    );
    process.exit(1);
  }
  const scriptText = scriptPath ? fs.readFileSync(path.resolve(scriptPath), 'utf8') : undefined;
  const result = await processVoiceover({ audioPath, srtPath, scriptText, outDir, fps, installWhisper });
  console.log(`Voiceover processed (${result.captionSource}): ${result.durationSec}s, ${result.captions.length} words -> ${outDir}`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
