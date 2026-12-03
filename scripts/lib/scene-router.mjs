import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectPlaces } from './story-director.mjs';
import { isAssetLicenseApproved } from './asset-licenses.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STYLE_PROFILE = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'config', 'reference-style-profile.json'), 'utf8')
);

const BATTLE_TERMS = /\b(battle|war|army|armies|legion|troops|soldiers|invasion|campaign|frontline|siege)\b/i;
const DATA_TERMS = /\b(percent|population|tax|trade|economy|coin|silver|gold|cost|million|thousand|rate|decline|growth)\b/i;
const CONTRAST_TERMS = /\b(divided|east|west|versus|against|however|while|unlike|collapse|rise|fall|turning point)\b/i;
const NEWS_TERMS = /\b(declared|surrendered|assassinated|executed|deposed|edict|treaty|letter|announced)\b/i;
const YEAR_PATTERN = /\b(?:[1-9]\d{2}|1\d{3}|20[0-2]\d)\b/;
export const SUPPORTED_NICHES = Object.keys(STYLE_PROFILE.visuals.niches);

export function normalizeNiche(niche = 'general') {
  if (!SUPPORTED_NICHES.includes(niche)) {
    throw new Error(`Unknown niche "${niche}". Choose one of: ${SUPPORTED_NICHES.join(', ')}.`);
  }
  return niche;
}

function chooseType(text, format, niche, index, places, voxRemaining) {
  const pool = STYLE_PROFILE.visuals.formats[format] || STYLE_PROFILE.visuals.formats.balanced;
  const allowed = pool.filter((type) => type !== 'voxPaper');
  if (!allowed.length) return null;

  if (DATA_TERMS.test(text) && pool.includes('voxPaper') && voxRemaining && index % 4 === 0) return 'voxPaper';
  if (places.length > 0 && allowed.includes('mapHud')) return 'mapHud';
  if (NEWS_TERMS.test(text) && allowed.includes('newspaper')) return 'newspaper';
  if (BATTLE_TERMS.test(text) && allowed.includes('tacticalBattle')) return 'tacticalBattle';
  if ((DATA_TERMS.test(text) || YEAR_PATTERN.test(text)) && allowed.includes('paintingChart')) return 'paintingChart';
  if (CONTRAST_TERMS.test(text) && allowed.includes('splitContrast')) return 'splitContrast';

  const nichePool = STYLE_PROFILE.visuals.niches[niche].filter((type) => allowed.includes(type));
  const routePool = nichePool.length ? nichePool : allowed;
  return routePool[index % routePool.length];
}

function shortTitle(text) {
  const sentence = String(text || '').replace(/\s+/g, ' ').trim();
  return sentence.length > 92 ? `${sentence.slice(0, 89).trimEnd()}...` : sentence;
}

function sceneFor(type, beat, index, fps) {
  const { text, startFrame, endFrame, places } = beat;
  const title = shortTitle(text) || 'A TURNING POINT';
  const firstPlace = places[0] || { name: 'EUROPE', lon: 15, lat: 45 };
  const route = places.length > 1
    ? [{ from: [places[0].lon, places[0].lat], to: [places[1].lon, places[1].lat], label: 'CAMPAIGN ROUTE' }]
    : [];
  const year = text.match(YEAR_PATTERN)?.[0] || 'ARCHIVE';

  if (type === 'mapHud') {
    return {
      type,
      startFrame,
      endFrame,
      title: title.toUpperCase(),
      subtitle: 'A historical geography, drawn from the spoken account',
      center: [firstPlace.lon, firstPlace.lat],
      highlights: places.map((place) => ({ match: place.name })),
      arrows: route,
      statTitle: 'CHRONICLE',
      statBig: year,
    };
  }
  if (type === 'paintingChart') {
    return {
      type,
      startFrame,
      endFrame,
      title: title.toUpperCase(),
      subtitle: 'Historical chronology and scale',
      statTitle: 'DOCUMENTED DATE',
      statBig: year,
      timeline: [{ year, label: title.slice(0, 44) }],
    };
  }
  if (type === 'empireMap') {
    return {
      type,
      startFrame,
      endFrame,
      center: [firstPlace.lon, firstPlace.lat],
      yearLabel: year,
      empireTitle: title.toUpperCase(),
      statBadge: 'CHRONICLE',
      highlights: places.map((place) => ({ match: place.name, color: '#8b1e1e' })),
      cities: places.map(({ name, lon, lat }) => ({ name, lon, lat })),
      arrows: route,
    };
  }
  if (type === 'tacticalBattle') {
    return {
      type,
      startFrame,
      endFrame,
      title: title.toUpperCase(),
      clockText: year,
      units: [
        { id: `advance-${index}`, side: 'red', x1: 520, y1: 440, x2: 900, y2: 500, label: 'ADVANCE' },
        { id: `hold-${index}`, side: 'blue', x1: 1390, y1: 590, x2: 1080, y2: 570, label: 'HOLD' },
      ],
      flashPoints: [{ x: 990, y: 520, offset: Math.min(20, Math.round(fps * 0.7)) }],
    };
  }
  if (type === 'voxPaper') {
    return {
      type,
      startFrame,
      endFrame,
      kicker: 'ARCHIVE DATA',
      headline: title.toUpperCase(),
      highlightWord: year,
      bars: [{ label: 'DOCUMENTED IMPACT', value: 72, max: 100 }],
    };
  }
  if (type === 'newspaper') {
    return {
      type,
      startFrame,
      endFrame,
      masthead: 'HISTORICAL CHRONICLE',
      dateLine: `${year} EDITION`,
      headline: title.toUpperCase(),
      subhead: text,
    };
  }
  if (type === 'splitContrast') {
    return {
      type,
      startFrame,
      endFrame,
      leftTitle: places[0]?.name || 'THE OLD ORDER',
      leftSub: title,
      rightTitle: places[1]?.name || 'THE TURNING POINT',
      rightSub: year,
    };
  }
  if (type === 'parallaxPainting') {
    return {
      type,
      startFrame,
      endFrame,
      image: beat.image,
      badgeText: year,
      subBadgeText: firstPlace.name,
      cameraMove: index % 2 ? 'panRight' : 'pushIn',
      particles: index % 2 ? 'embers' : 'dust',
    };
  }
  return {
    type: 'fullBleed',
    startFrame,
    endFrame,
    label: `${year} • ${firstPlace.name}`,
    quote: title,
  };
}

export function routeChapterScenes({ beats, durationFrames, fps = 30, format = 'balanced', niche = 'general' }) {
  if (!Array.isArray(beats) || !beats.length) return [];
  const knownFormat = STYLE_PROFILE.visuals.formats[format] ? format : 'balanced';
  const knownNiche = normalizeNiche(niche);
  const voxLimit = Math.floor(beats.length * STYLE_PROFILE.visuals.voxMaximumShare);
  let voxCount = 0;
  let lastEnd = -1;
  const scenes = [];

  beats.forEach((beat, index) => {
    if (index % 3 !== 1) return;
    const startFrame = Math.max(0, Math.round(beat.startFrame || 0));
    const endFrame = Math.min(durationFrames - 1, startFrame + Math.round(fps * 2.5));
    if (startFrame >= endFrame || startFrame < lastEnd) return;
    const text = String(beat.text || '');
    const places = detectPlaces(text);
    const hasApprovedImage = beat.image && isAssetLicenseApproved(beat.image);
    let type = chooseType(text, knownFormat, knownNiche, scenes.length, places, voxCount < voxLimit);
    if (!type) return;
    if (type === 'parallaxPainting' && !hasApprovedImage) {
      type = allowedFallbackType(knownFormat);
      if (!type) return;
    }

    scenes.push(sceneFor(type, { ...beat, startFrame, endFrame, text, places }, index, fps));
    if (type === 'voxPaper') voxCount++;
    lastEnd = endFrame;
  });

  return scenes;
}

function allowedFallbackType(format) {
  const pool = STYLE_PROFILE.visuals.formats[format] || STYLE_PROFILE.visuals.formats.balanced;
  return pool.find((type) => type === 'fullBleed') || pool.find((type) => type !== 'parallaxPainting' && type !== 'voxPaper') || null;
}
