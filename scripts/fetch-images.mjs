import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureDir, ROOT_DIR, runCmd } from './lib/env.mjs';
import { recordVerifiedAsset } from './lib/asset-licenses.mjs';

const USER_AGENT = 'FallOfRomeDocumentaryEngine/1.0 (local asset importer)';

function stripHtml(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Wikimedia Commons returned HTTP ${response.status}.`);
  return response.json();
}

function resolveLicense(metadata) {
  const shortName = stripHtml(metadata?.LicenseShortName?.value);
  const terms = stripHtml(metadata?.UsageTerms?.value);
  const label = `${shortName} ${terms}`.trim();
  if (/cc0/i.test(label)) return 'CC0';
  if (/\bpublic domain\b|^PD(?:[-\s]|$)/i.test(label)) return 'Public Domain';
  throw new Error(`Commons file is not Public Domain or CC0 (license reported: ${shortName || 'unknown'}).`);
}

function resolveAttribution(metadata, license) {
  const artist = stripHtml(metadata?.Artist?.value);
  const credit = stripHtml(metadata?.Credit?.value);
  const attributed = stripHtml(metadata?.Attribution?.value);
  return artist || credit || attributed || `No attribution required (${license}).`;
}

function imageExtension(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return '.jpg';
  if (buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return '.png';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return '';
}

function resolveOutputPath(value) {
  if (!value) throw new Error('Provide --out public/images/<episode>/<filename>.jpg.');
  const output = path.resolve(ROOT_DIR, value);
  const imageRoot = path.resolve(ROOT_DIR, 'public', 'images');
  const relative = path.relative(imageRoot, output);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || path.extname(output).toLowerCase() !== '.jpg') {
    throw new Error('Output must be a .jpg file inside public/images/.');
  }
  return output;
}

export async function fetchCommonsFileById({ pageId, outputPath }) {
  if (!/^\d+$/.test(String(pageId || ''))) throw new Error('A numeric Wikimedia Commons file page ID is required.');
  const output = resolveOutputPath(outputPath);
  const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
  apiUrl.search = new URLSearchParams({
    action: 'query',
    pageids: String(pageId),
    prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata',
    iiurlwidth: '1400',
    format: 'json',
  }).toString();
  const data = await fetchJson(apiUrl);
  const page = data?.query?.pages?.[String(pageId)];
  const info = page?.imageinfo?.[0];
  if (!info || page?.missing !== undefined) throw new Error(`Wikimedia Commons file page ${pageId} was not found.`);
  const mime = String(info.mime || '').toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    throw new Error(`Unsupported Commons media type "${mime || 'unknown'}". Only JPEG, PNG, and WebP are accepted.`);
  }

  const license = resolveLicense(info.extmetadata);
  const attribution = resolveAttribution(info.extmetadata, license);
  const sourceUrl = `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title || '').replace(/ /g, '_'))}`;
  const imageUrl = info.thumburl || info.url;
  if (!imageUrl) throw new Error(`Commons file page ${pageId} did not provide a download URL.`);

  const response = await fetch(imageUrl, { headers: { 'User-Agent': USER_AGENT } });
  if (!response.ok) throw new Error(`Image download returned HTTP ${response.status}.`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const detectedExtension = imageExtension(buffer);
  if (!detectedExtension || buffer.length < 2_000) throw new Error('Downloaded file is not a valid supported image.');

  ensureDir(path.dirname(output));
  const tempPath = `${output}.source${detectedExtension}`;
  fs.writeFileSync(tempPath, buffer);
  try {
    await runCmd('ffmpeg', [
      '-y',
      '-i',
      tempPath,
      '-vf',
      "scale='min(1400,iw)':-2",
      '-frames:v',
      '1',
      '-q:v',
      '2',
      output,
    ]);
  } finally {
    if (fs.existsSync(tempPath)) fs.rmSync(tempPath, { force: true });
  }

  recordVerifiedAsset({
    assetPath: `public/${path.relative(path.join(ROOT_DIR, 'public'), output).replace(/\\/g, '/')}`,
    sourceUrl,
    license,
    attribution,
  });
  return { path: output, sourceUrl, license, attribution, pageId: String(pageId) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
  };
  const pageId = getArg('--commons-file-id');
  const outputPath = getArg('--out');
  if (!pageId || !outputPath) {
    console.error('Usage: node scripts/fetch-images.mjs --commons-file-id <numeric-page-id> --out public/images/<episode>/<filename>.jpg');
    process.exit(1);
  }
  fetchCommonsFileById({ pageId, outputPath })
    .then(({ path: savedPath, license, sourceUrl }) => {
      console.log(`Saved ${path.relative(ROOT_DIR, savedPath)} (${license}; ${sourceUrl})`);
    })
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
