import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, slugify } from './lib/env.mjs';

const args = process.argv.slice(2);
const epIdx = args.indexOf('--episode');
const rawSlug = epIdx !== -1 ? args[epIdx + 1] : args[0];
if (!rawSlug) { console.error('Usage: node scripts/sync-media.mjs --episode <slug>'); process.exit(1); }

const slug = slugify(rawSlug);
const dataDir = path.join(ROOT_DIR, 'src', 'data', slug);
const imgDir = path.join(ROOT_DIR, 'public', 'images', slug);
const vidDir = path.join(ROOT_DIR, 'public', 'videos', slug);
if (!fs.existsSync(dataDir)) { console.error(`Episode not found: ${dataDir}`); process.exit(1); }

const normSlash = (p) => (typeof p === 'string' ? p.replace(/\\/g, '/').replace(/^public\//, '') : p);
const findExistingMedia = (relPath) => {
  if (!relPath) return null;
  const clean = normSlash(relPath);
  const abs = path.join(ROOT_DIR, 'public', clean);
  if (fs.existsSync(abs) && fs.statSync(abs).size > 1000) return clean;
  const parsed = path.parse(clean);
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.webm']) {
    const candidate = `${parsed.dir}/${parsed.name}${ext}`;
    const candAbs = path.join(ROOT_DIR, 'public', candidate);
    if (fs.existsSync(candAbs) && fs.statSync(candAbs).size > 1000) return candidate;
  }
  return null;
};

const manifestPath = path.join(dataDir, 'MEDIA_MANIFEST.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { assets: [] };
const videoFiles = fs.existsSync(vidDir) ? fs.readdirSync(vidDir).filter((f) => /\.(mp4|webm|mov)$/i.test(f)) : [];
const chapterFiles = fs.readdirSync(dataDir).filter((f) => /^chapter-\d+\.json$/.test(f)).sort();

let wiredVideos = 0, readyImages = 0, missingImages = 0;

for (const chFile of chapterFiles) {
  const chPath = path.join(dataDir, chFile);
  const ch = JSON.parse(fs.readFileSync(chPath, 'utf8'));
  ch.voiceoverPath = normSlash(ch.voiceoverPath);
  ch.musicPath = normSlash(ch.musicPath);

  for (const item of ch.items || []) {
    if (item.image) {
      const found = findExistingMedia(item.image);
      if (found) { item.image = found; readyImages++; }
      else { item.image = normSlash(item.image); missingImages++; }
    }
    if (item.video) item.video = findExistingMedia(item.video) || normSlash(item.video);
  }

  (ch.scenes || []).forEach((sc, idx) => {
    for (const key of ['image', 'fallbackImage', 'leftImage', 'rightImage']) {
      if (sc[key]) sc[key] = findExistingMedia(sc[key]) || normSlash(sc[key]);
    }
    if (sc.type === 'aiVideo') {
      const mEntry = (manifest.assets || []).find((a) => a.chapter === chFile && a.sceneIndex === idx);
      const expectedRel = mEntry?.targetVideo ? normSlash(mEntry.targetVideo) : `videos/${slug}/${chFile.replace('.json', '')}-sc${idx}.mp4`;
      const foundVid = findExistingMedia(sc.video || expectedRel) ||
        (videoFiles.find((vf) => vf.startsWith(`${chFile.replace('.json', '')}-sc${idx}`)) ? `videos/${slug}/${videoFiles.find((vf) => vf.startsWith(`${chFile.replace('.json', '')}-sc${idx}`))}` : null);
      if (foundVid) { sc.video = foundVid; wiredVideos++; }
    }
  });

  fs.writeFileSync(chPath, JSON.stringify(ch, null, 2), 'utf8');
}

console.log(`Sync complete for "${slug}": ${readyImages} image(s) ready, ${missingImages} image(s) missing, ${wiredVideos} AI video(s) wired.`);
