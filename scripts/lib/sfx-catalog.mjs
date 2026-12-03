import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, probeDurationSec, ROOT_DIR } from './env.mjs';
import { isAssetLicenseApproved } from './asset-licenses.mjs';

const SFX_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg']);

function classifyAudioFile(filename, durationSec) {
  const lower = filename.toLowerCase();
  if (/(troll|bike|knocking)/i.test(lower)) return 'ignore';
  if (durationSec >= 25) {
    if (/(music|aphelion|drone|ambient|soundtrack)/i.test(lower)) return 'music';
    return 'long';
  }
  if (/(whoosh|woosh|transition)/i.test(lower)) return 'whoosh';
  if (/(shutter|flash)/i.test(lower)) return 'shutter';
  if (/(stamp|boom)/i.test(lower)) return 'stamp';
  if (/(scribble)/i.test(lower)) return 'scribble';
  if (/(typing|keyboard)/i.test(lower)) return 'typing';
  if (/(riser)/i.test(lower)) return 'riser';
  if (/(glitch)/i.test(lower)) return 'glitch';
  if (/(gear)/i.test(lower)) return 'gears';
  if (/(click|pop)/i.test(lower)) return 'click';
  return 'misc';
}

export async function buildSfxCatalog() {
  const audioDir = path.join(ROOT_DIR, 'public', 'audio');
  const cachePath = path.join(ROOT_DIR, 'out', '.cache', 'audio-duration.json');
  ensureDir(path.dirname(cachePath));
  let cache = {};
  if (fs.existsSync(cachePath)) {
    try {
      cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    } catch {
      cache = {};
    }
  }

  const entries = fs.readdirSync(audioDir, { withFileTypes: true });
  const catalog = {
    whoosh: [],
    click: [],
    shutter: [],
    stamp: [],
    scribble: [],
    typing: [],
    riser: [],
    glitch: [],
    gears: [],
    music: [],
    misc: [],
  };

  let cacheDirty = false;
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (!SFX_EXTS.has(ext)) continue;
    const assetPath = `audio/${ent.name}`;
    if (!isAssetLicenseApproved(assetPath)) continue;

    const fullPath = path.join(audioDir, ent.name);
    const stat = fs.statSync(fullPath);
    const cacheKey = `${ent.name}:${stat.size}:${stat.mtimeMs}`;

    let dur = cache[cacheKey];
    if (typeof dur !== 'number') {
      dur = await probeDurationSec(fullPath);
      if (!Number.isFinite(dur) || dur <= 0) throw new Error(`Could not read audio duration: ${fullPath}`);
      cache[cacheKey] = dur;
      cacheDirty = true;
    }

    const cat = classifyAudioFile(ent.name, dur);
    if (cat === 'long' || cat === 'ignore') continue;
    if (!catalog[cat]) catalog[cat] = [];
    catalog[cat].push({
      file: `audio/${ent.name}`,
      name: ent.name,
      durationSec: Number(dur.toFixed(2)),
    });
  }

  if (cacheDirty) {
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
  }

  // Ensure crisp defaults exist at front of arrays
  const prefer = (arr, preferredNames) =>
    arr.sort((a, b) => {
      const ai = preferredNames.some((p) => a.name.toLowerCase() === p.toLowerCase()) ? 0 : 1;
      const bi = preferredNames.some((p) => b.name.toLowerCase() === p.toLowerCase()) ? 0 : 1;
      return ai - bi || a.durationSec - b.durationSec;
    });

  prefer(catalog.whoosh, ['whoosh.mp3', 'fast-whoosh-118248.mp3', 'woosh-sound-effect.mp3']);
  prefer(catalog.click, ['click.mp3', 'Mouse Click.mp3', 'pop-up-something-160353.mp3']);
  prefer(catalog.stamp, ['stamp.mp3', 'vine-boom.mp3']);
  prefer(catalog.scribble, ['scribble.mp3']);
  prefer(catalog.music, ['music.mp3']);

  const cursors = {};
  const pick = (category) => {
    const list = catalog[category]?.length ? catalog[category] : catalog.click;
    if (!list.length) return undefined;
    const idx = cursors[category] || 0;
    cursors[category] = idx + 1;
    return list[idx % list.length].file;
  };

  const bgMusicFile = catalog.music[0]?.file || '';

  return { catalog, pick, bgMusicFile };
}
