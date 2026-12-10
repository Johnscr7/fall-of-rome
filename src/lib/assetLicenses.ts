import registry from '../../assets-license.json';
import type { EpisodeData } from '../DocumentaryEngine';

type LicenseEntry = {
  path: string;
  sourceUrl: string | null;
  license: string | null;
  attribution: string | null;
  status: string;
};

const entries = (registry as { assets: LicenseEntry[] }).assets;
const allowedLicenses = new Set(['public domain', 'cc0', 'self-made']);
const mediaKeys = new Set([
  'image',
  'video',
  'fallbackImage',
  'leftImage',
  'rightImage',
  'charImage',
  'fgImage',
  'sfx',
  'musicPath',
  'voiceoverPath',
  'scribbleSfx',
]);

function normalizeAssetPath(value: string) {
  const clean = value.replace(/\\/g, '/').replace(/^\/+/, '');
  return clean.startsWith('public/') ? clean : `public/${clean}`;
}

export function assertEpisodeAssetsLicensed(episode: EpisodeData) {
  if (episode.hasVoiceover && !episode.voiceoverPath) {
    throw new Error(`Render blocked for "${episode.id}": an episode with voiceover enabled must specify voiceoverPath.`);
  }
  const refs = new Set<string>();
  const visit = (value: unknown) => {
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

  const unlicensed = [...refs].filter((assetPath) => {
    const entry = entries.find((candidate) => normalizeAssetPath(candidate.path) === assetPath);
    if (!entry || entry.status !== 'verified') return true;
    const license = String(entry.license || '').trim().toLowerCase();
    return !allowedLicenses.has(license) || !entry.sourceUrl?.trim() || !entry.attribution?.trim();
  });

  if (unlicensed.length) {
    throw new Error(
      `Render blocked for "${episode.id}": verify these media assets in assets-license.json (Public Domain, CC0, or self-made, with source URL and attribution):\n${unlicensed.map((item) => `- ${item}`).join('\n')}`
    );
  }
}
