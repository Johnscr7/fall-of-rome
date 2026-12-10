import fs from 'node:fs';
import path from 'node:path';
import { generateKokoroVoiceover } from './kokoro-tts.mjs';
import { processVoiceover } from './process-voiceover.mjs';
import { ensureDir, ROOT_DIR, slugify } from './lib/env.mjs';
import { recordVerifiedAsset } from './lib/asset-licenses.mjs';

export async function generateChapterAudio({ text, outDir, voice = 'bm_george', fps = 30 }) {
  const resolvedOutDir = path.resolve(outDir);
  const cacheDir = path.join(ROOT_DIR, 'out', '.cache');
  ensureDir(resolvedOutDir);
  ensureDir(cacheDir);
  const sourcePath = path.join(cacheDir, `${slugify(path.basename(resolvedOutDir))}-${Date.now()}.mp3`);

  try {
    await generateKokoroVoiceover({ text, voice, outPath: sourcePath });
    const processed = await processVoiceover({
      audioPath: sourcePath,
      scriptText: text,
      outDir: resolvedOutDir,
      fps,
      installWhisper: false,
    });

    const relativeVoiceover = path.relative(path.join(ROOT_DIR, 'public'), processed.voiceoverPath).replace(/\\/g, '/');
    recordVerifiedAsset({
      assetPath: `public/${relativeVoiceover}`,
      sourceUrl: 'self-made://kokoro-js',
      license: 'self-made',
      attribution: 'Generated locally with Kokoro-82M-ONNX via kokoro-js.',
    });

    return {
      voiceoverFile: relativeVoiceover,
      musicFile: '',
      durationSeconds: processed.durationSec,
      durationMs: Math.round(processed.durationSec * 1000),
      wordCount: processed.captions.length,
      provider: 'kokoro',
      captions: processed.captions,
    };
  } finally {
    if (fs.existsSync(sourcePath)) fs.rmSync(sourcePath, { force: true });
  }
}
