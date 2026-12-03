import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, ROOT_DIR, runCmd, slugify } from './lib/env.mjs';

const USER_AGENT = 'FallOfRomeDocPipeline/1.0 (https://remotion.dev; local-automation)';
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

function detectImageType(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadAndVerifyImage(url, destBasePath) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'follow',
  });
  if (!res.ok) return null;

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.startsWith('image/')) return null;

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 5000) return null;

  const ext = detectImageType(buf);
  if (!ext) return null;

  const tmpPath = `${destBasePath}.tmp.${ext}`;
  const finalPath = `${destBasePath}.jpg`;
  fs.writeFileSync(tmpPath, buf);

  try {
    await runCmd('ffmpeg', [
      '-y',
      '-i',
      tmpPath,
      '-vf',
      "scale='min(1400,iw)':-2",
      '-q:v',
      '2',
      finalPath,
    ]);
  } catch {
    if (ext === 'jpg') {
      fs.copyFileSync(tmpPath, finalPath);
    } else {
      fs.rmSync(tmpPath, { force: true });
      return null;
    }
  } finally {
    fs.rmSync(tmpPath, { force: true });
  }

  return fs.existsSync(finalPath) && fs.statSync(finalPath).size > 2000 ? finalPath : null;
}

async function searchWikipediaImages(query) {
  const candidates = [];
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=4&prop=pageimages&piprop=thumbnail|original&pithumbsize=1400&format=json`;
    const data = await fetchJson(searchUrl);
    const pages = Object.values(data?.query?.pages || {});
    for (const p of pages) {
      const thumb = p.thumbnail;
      if (thumb?.source && (thumb.width || 0) >= 480) {
        candidates.push({ url: thumb.source, width: thumb.width || 0, height: thumb.height || 0, title: p.title || query });
      } else if (p.original?.source && /\.(jpe?g|png|webp)$/i.test(p.original.source)) {
        candidates.push({ url: p.original.source, width: p.original.width || 800, height: p.original.height || 600, title: p.title || query });
      }
    }
  } catch {}
  return candidates;
}

async function searchWikimediaCommons(query) {
  const candidates = [];
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1400&format=json`;
    const data = await fetchJson(url);
    const pages = Object.values(data?.query?.pages || {});
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const titleLower = (p.title || '').toLowerCase();
      if (/(icon|logo|symbol|stub|flag_of|coat_of_arms|signature)/i.test(titleLower)) continue;

      const mime = (info.mime || '').toLowerCase();
      const targetUrl = info.thumburl || info.url;
      if (!targetUrl) continue;
      if (!ALLOWED_MIME.has(mime) && !info.thumburl) continue;
      if (/\.(svg|pdf|djvu|ogv|webm)(\?|$)/i.test(targetUrl)) continue;

      const w = info.thumbwidth || info.width || 0;
      if (w > 0 && w < 480) continue;
      candidates.push({ url: targetUrl, width: w, height: info.thumbheight || info.height || 0, title: p.title || query });
    }
  } catch {}
  return candidates;
}

export async function fetchImageForQuery({ query, outDir, fileSlug, usedUrls }) {
  ensureDir(outDir);
  const baseSlug = slugify(fileSlug || query);
  const destBasePath = path.join(outDir, baseSlug);

  const existingJpg = `${destBasePath}.jpg`;
  if (fs.existsSync(existingJpg) && fs.statSync(existingJpg).size > 2000) {
    return path.relative(path.join(ROOT_DIR, 'public'), existingJpg).replace(/\\/g, '/');
  }

  const wikiCandidates = await searchWikipediaImages(query);
  const commonsCandidates = await searchWikimediaCommons(query);
  const all = [...commonsCandidates, ...wikiCandidates];

  for (const candidate of all) {
    if (usedUrls && usedUrls.has(candidate.url)) continue;
    try {
      const saved = await downloadAndVerifyImage(candidate.url, destBasePath);
      if (saved) {
        if (usedUrls) usedUrls.add(candidate.url);
        return path.relative(path.join(ROOT_DIR, 'public'), saved).replace(/\\/g, '/');
      }
    } catch {}
  }

  return null;
}

export async function fetchImagesBatch({ episodeSlug, queries }) {
  const outDir = path.join(ROOT_DIR, 'public', 'images', slugify(episodeSlug));
  ensureDir(outDir);
  const results = {};
  for (let i = 0; i < queries.length; i++) {
    const item = typeof queries[i] === 'string' ? { query: queries[i], slug: `${i + 1}-${slugify(queries[i])}` } : queries[i];
    results[item.query] = await fetchImageForQuery({
      query: item.query,
      outDir,
      fileSlug: item.slug || `${i + 1}-${slugify(item.query)}`,
    });
    await new Promise((r) => setTimeout(r, 150));
  }
  return results;
}

export async function fetchImagesFromTodo({ slug }) {
  const todoPath = path.join(ROOT_DIR, 'src', 'data', slugify(slug), 'IMAGE_TODO.md');
  if (!fs.existsSync(todoPath)) {
    throw new Error('IMAGE_TODO.md not found: ' + todoPath);
  }
  const lines = fs.readFileSync(todoPath, 'utf8').split('\n');
  const usedUrls = new Set();
  const missing = [];
  let fetched = 0;
  let failed = 0;

  for (const line of lines) {
    const match = line.match(/^\|\s*\d+\s*\|\s*`([^`]+)`\s*\|\s*"?([^"|]*)"?\s*\|\s*(.+?)\s*\|$/);
    if (!match) continue;

    const [, filePath, , description] = match;
    const fullPath = path.join(ROOT_DIR, filePath);
    const dir = path.dirname(fullPath);
    const base = path.basename(fullPath, path.extname(fullPath));
    ensureDir(dir);

    if (fs.existsSync(path.join(dir, `${base}.jpg`))) {
      console.log('  [skip] ' + filePath);
      fetched++;
      continue;
    }

    const result = await fetchImageForQuery({
      query: description.trim(),
      outDir: dir,
      fileSlug: base,
      usedUrls,
    });

    if (result) {
      console.log('  [ok] ' + filePath);
      fetched++;
    } else {
      console.log('  [MISS] ' + filePath + ' -> ' + description.trim());
      missing.push({ filePath, description: description.trim() });
      failed++;
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  console.log(`\nDone: ${fetched} fetched, ${failed} missing`);
  return { fetched, failed, missing };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = process.argv.slice(2);
  const queries = [];
  let episodeSlug = 'custom';
  let todoSlug = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--episode' && args[i + 1]) episodeSlug = args[++i];
    else if (args[i] === '--query' && args[i + 1]) queries.push(args[++i]);
    else if (args[i] === '--todo' && args[i + 1]) todoSlug = args[++i];
  }
  if (todoSlug) {
    fetchImagesFromTodo({ slug: todoSlug }).catch((err) => { console.error(err); process.exit(1); });
  } else if (queries.length) {
    fetchImagesBatch({ episodeSlug, queries }).then((res) => console.log(JSON.stringify(res, null, 2))).catch((err) => { console.error(err); process.exit(1); });
  } else {
    console.error('Usage: node scripts/fetch-images.mjs --todo <slug> | --episode my-topic --query "Roman Colosseum"');
    process.exit(1);
  }
}
