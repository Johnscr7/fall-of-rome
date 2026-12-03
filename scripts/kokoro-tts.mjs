import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KokoroTTS } from 'kokoro-js';
import { ensureDir, ROOT_DIR, runCmd, slugify } from './lib/env.mjs';
import { recordVerifiedAsset } from './lib/asset-licenses.mjs';

export const KOKORO_VOICES = [
  { id: 'bm_george', label: 'George (British Male - Documentary)' },
  { id: 'am_michael', label: 'Michael (American Male - Warm)' },
  { id: 'am_onyx', label: 'Onyx (American Male - Deep Baritone)' },
  { id: 'bm_daniel', label: 'Daniel (British Male - Crisp)' },
  { id: 'bm_lewis', label: 'Lewis (British Male - Classic)' },
  { id: 'af_heart', label: 'Heart (American Female - Top Graded)' },
  { id: 'bf_emma', label: 'Emma (British Female - Documentary)' },
];

let cachedTts = null;
async function getKokoro() {
  if (!cachedTts) {
    console.log('[Kokoro] Loading local Kokoro-82M (q8)... first run downloads ~86MB once.');
    cachedTts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
      dtype: 'q8',
      device: 'cpu',
    });
  }
  return cachedTts;
}

function splitScriptChunks(text, maxChars = 340) {
  const sentences = String(text || '').replace(/\r?\n+/g, ' ').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if ((buf + ' ' + s).trim().length <= maxChars) {
      buf = (buf + ' ' + s).trim();
    } else {
      if (buf) chunks.push(buf);
      buf = s.length <= maxChars ? s : s.slice(0, maxChars);
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export async function generateKokoroVoiceover({ text, voice = 'bm_george', speed = 0.96, outPath, onLog }) {
  const log = (m) => { console.log(m); if (onLog) onLog(m); };
  const chunks = splitScriptChunks(text);
  if (!chunks.length) throw new Error('Script text is empty.');

  const resolvedOut = path.resolve(outPath);
  const tmpDir = path.join(path.dirname(resolvedOut), `.kokoro-tmp-${Date.now()}`);
  ensureDir(path.dirname(resolvedOut));
  ensureDir(tmpDir);

  try {
    const tts = await getKokoro();
    const listFile = path.join(tmpDir, 'concat.txt');
    const entries = [];
    for (let i = 0; i < chunks.length; i++) {
      log(`[Kokoro] Synthesizing chunk ${i + 1}/${chunks.length}...`);
      const audio = await tts.generate(chunks[i], { voice, speed });
      const wavPath = path.join(tmpDir, `chunk-${String(i).padStart(4, '0')}.wav`);
      await audio.save(wavPath);
      entries.push(`file '${wavPath.replace(/'/g, "'\\''")}'`);
    }
    fs.writeFileSync(listFile, entries.join('\n') + '\n', 'utf8');

    const rawWav = path.join(tmpDir, 'merged.wav');
    await runCmd('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', rawWav]);
    await runCmd('ffmpeg', [
      '-y', '-i', rawWav,
      '-af', 'highpass=f=80,loudnorm=I=-14:TP=-1.0:LRA=11',
      '-ar', '48000', '-ac', '2', '-b:a', '192k', resolvedOut,
    ]);
    const publicDir = path.join(ROOT_DIR, 'public');
    const relativeOut = path.relative(publicDir, resolvedOut);
    if (relativeOut && !relativeOut.startsWith('..') && !path.isAbsolute(relativeOut)) {
      recordVerifiedAsset({
        assetPath: `public/${relativeOut.replace(/\\/g, '/')}`,
        sourceUrl: 'self-made://kokoro-js',
        license: 'self-made',
        attribution: 'Generated locally with Kokoro-82M-ONNX via kokoro-js.',
      });
    }
    log(`[Kokoro] Saved mastered voiceover: ${resolvedOut}`);
    return resolvedOut;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const getArg = (f) => { const i = args.indexOf(f); return i !== -1 ? args[i + 1] : undefined; };
  const scriptFile = getArg('--script');
  const slug = slugify(getArg('--slug') || 'test');
  const voice = getArg('--voice') || 'bm_george';
  const out = getArg('--out') || path.join(ROOT_DIR, 'public', 'audio', slug, 'kokoro-voiceover.mp3');
  if (!scriptFile) {
    console.error('Usage: node scripts/kokoro-tts.mjs --script <file.txt> [--slug my-topic] [--voice bm_george] [--out out.mp3]');
    process.exit(1);
  }
  generateKokoroVoiceover({ text: fs.readFileSync(path.resolve(scriptFile), 'utf8'), voice, outPath: out })
    .catch((e) => { console.error(e); process.exit(1); });
}
