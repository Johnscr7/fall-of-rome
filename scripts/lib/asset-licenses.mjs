import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';

const REGISTRY_PATH = path.join(ROOT_DIR, 'assets-license.json');
const ALLOWED_LICENSES = new Set(['public domain', 'cc0', 'self-made']);

export function normalizeAssetPath(value) {
  const clean = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean) return '';
  return clean.startsWith('public/') ? clean : `public/${clean}`;
}

export function loadAssetLicenseRegistry() {
  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
  if (!Array.isArray(registry.assets)) {
    throw new Error('assets-license.json must contain an assets array.');
  }
  return registry;
}

export function isAssetLicenseApproved(assetPath, registry = loadAssetLicenseRegistry()) {
  const normalizedPath = normalizeAssetPath(assetPath);
  const entry = registry.assets.find((asset) => normalizeAssetPath(asset.path) === normalizedPath);
  if (!entry || entry.status !== 'verified') return false;
  const license = String(entry.license || '').trim().toLowerCase();
  return ALLOWED_LICENSES.has(license) && Boolean(entry.sourceUrl?.trim()) && Boolean(entry.attribution?.trim());
}

export function getAssetLicenseEntry(assetPath, registry = loadAssetLicenseRegistry()) {
  const normalizedPath = normalizeAssetPath(assetPath);
  return registry.assets.find((asset) => normalizeAssetPath(asset.path) === normalizedPath) || null;
}

export function collectEpisodeAssetRefs(episode) {
  const refs = new Set();
  const mediaKeys = new Set([
    'image',
    'video',
    'fallbackImage',
    'leftImage',
    'rightImage',
    'charImage',
    'fgImage',
    'musicPath',
    'voiceoverPath',
    'scribbleSfx',
  ]);
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, nested] of Object.entries(value)) {
      if (key === 'sfx' && typeof nested === 'string') {
        if (nested.includes('/') || /\.[a-z0-9]+$/i.test(nested)) refs.add(normalizeAssetPath(nested));
        continue;
      }
      if (mediaKeys.has(key) && typeof nested === 'string' && nested.trim()) {
        refs.add(normalizeAssetPath(nested));
      } else if (Array.isArray(nested)) {
        nested.forEach(visit);
      } else {
        visit(nested);
      }
    }
  };
  visit(episode);
  return [...refs].sort();
}

export function getUnlicensedEpisodeAssets(episode, registry = loadAssetLicenseRegistry()) {
  return collectEpisodeAssetRefs(episode).filter((assetPath) => !isAssetLicenseApproved(assetPath, registry));
}

export function assertEpisodeAssetsLicensed(episode, registry = loadAssetLicenseRegistry()) {
  if (episode.hasVoiceover && !episode.voiceoverPath) {
    throw new Error('Render blocked: an episode with voiceover enabled must specify voiceoverPath.');
  }
  const unlicensed = getUnlicensedEpisodeAssets(episode, registry);
  if (unlicensed.length) {
    throw new Error(
      `Render blocked: media must be verified in assets-license.json as Public Domain, CC0, or self-made with source URL and attribution:\n${unlicensed.map((item) => `- ${item}`).join('\n')}`
    );
  }
}

export function recordVerifiedAsset({ assetPath, sourceUrl, license, attribution }) {
  const normalizedPath = normalizeAssetPath(assetPath);
  const normalizedLicense = String(license || '').trim().toLowerCase();
  if (!normalizedPath.startsWith('public/')) throw new Error('Licensed media must be stored under public/.');
  if (!ALLOWED_LICENSES.has(normalizedLicense)) {
    throw new Error(`Unsupported media license "${license}". Use Public Domain, CC0, or self-made.`);
  }
  if (!sourceUrl?.trim() || !attribution?.trim()) {
    throw new Error('A source URL and attribution are required for every approved asset.');
  }
  if (!fs.existsSync(path.join(ROOT_DIR, normalizedPath))) {
    throw new Error(`Cannot license missing asset: ${normalizedPath}`);
  }

  const registry = loadAssetLicenseRegistry();
  const updated = {
    path: normalizedPath,
    sourceUrl: sourceUrl.trim(),
    license: normalizedLicense === 'cc0' ? 'CC0' : normalizedLicense === 'self-made' ? 'self-made' : 'Public Domain',
    attribution: attribution.trim(),
    status: 'verified',
  };
  const index = registry.assets.findIndex((asset) => normalizeAssetPath(asset.path) === normalizedPath);
  if (index === -1) registry.assets.push(updated);
  else registry.assets[index] = updated;
  registry.assets.sort((a, b) => a.path.localeCompare(b.path));
  fs.writeFileSync(REGISTRY_PATH, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
  return updated;
}
