const PLACES = {
  rome: [12.49, 41.9], italy: [12.56, 41.87], ravenna: [12.2, 44.41],
  constantinople: [28.97, 41.01], istanbul: [28.97, 41.01], greece: [21.82, 39.07], athens: [23.72, 37.98],
  carthage: [10.32, 36.85], egypt: [30.8, 26.82], cairo: [31.23, 30.04], alexandria: [29.91, 31.2],
  london: [-0.12, 51.5], britain: [-1.5, 52.5], england: [-1.5, 52.5],
  paris: [2.35, 48.85], france: [2.21, 46.22], normandy: [-0.37, 49.18],
  berlin: [13.4, 52.52], germany: [10.45, 51.16], munich: [11.58, 48.13],
  poland: [19.14, 51.91], warsaw: [21.01, 52.22], vienna: [16.37, 48.2],
  moscow: [37.61, 55.75], russia: [55.0, 56.0], stalingrad: [44.51, 48.7],
  chernobyl: [30.09, 51.27], ukraine: [31.16, 48.37], kyiv: [30.52, 50.45],
  baghdad: [44.36, 33.31], babylon: [44.42, 32.53], jerusalem: [35.21, 31.76],
  india: [78.96, 20.59], delhi: [77.2, 28.61], lucknow: [80.94, 26.84], kakori: [80.78, 26.87],
  nepal: [84.12, 28.39], kathmandu: [85.32, 27.71],
  china: [104.19, 35.86], beijing: [116.4, 39.9],
  japan: [138.25, 36.2], tokyo: [139.69, 35.68], hiroshima: [132.45, 34.38], nagasaki: [129.87, 32.75],
  korea: [127.76, 35.9], vietnam: [108.27, 14.05],
  america: [-95.71, 37.09], usa: [-95.71, 37.09], washington: [-77.03, 38.9],
  'new york': [-74.0, 40.71], 'los alamos': [-106.3, 35.88],
  'cape canaveral': [-80.6, 28.49], houston: [-95.36, 29.76],
  'pearl harbor': [-157.95, 21.35], pacific: [-160.0, 15.0], atlantic: [-40.0, 42.0],
};

const STAMP_MAP = [
  [/\b(war|invasion|invaded|attack|attacked|strike|bombed)\b/i, 'WAR DECLARED'],
  [/\b(secret|classified|covert|hidden|espionage|spy)\b/i, 'CLASSIFIED'],
  [/\b(kill|killed|murder|assassinated|executed|hanged|died|death)\b/i, 'FATAL BLOW'],
  [/\b(collapse|collapsed|fell|fall|ruin|destroyed|sacked)\b/i, 'COLLAPSED'],
  [/\b(surrender|surrendered|defeat|defeated|deposed|captured)\b/i, 'DEFEATED'],
  [/\b(betray|betrayed|treason|plot|conspiracy)\b/i, 'BETRAYED'],
  [/\b(victory|won|triumph|liberated|freedom|independent)\b/i, 'TURNING POINT'],
];

export function detectPlaces(text) {
  const lower = String(text || '').toLowerCase();
  const found = [];
  for (const [key, coords] of Object.entries(PLACES)) {
    const re = new RegExp(`\\b${key}\\b`, 'i');
    if (re.test(lower)) {
      found.push({ name: key.toUpperCase(), lon: coords[0], lat: coords[1] });
    }
  }
  return found;
}

export function detectTopicProfile(topic, fullScript) {
  const combined = `${topic} ${fullScript}`.toLowerCase();
  let terrainPalette = 'alpine';
  if (/\b(ocean|sea|naval|fleet|ship|titanic|pacific|atlantic|island|pearl harbor)\b/.test(combined)) {
    terrainPalette = 'ocean';
  } else if (/\b(desert|egypt|cairo|babylon|baghdad|los alamos|trinity|sand|sahara)\b/.test(combined)) {
    terrainPalette = 'desert';
  }

  let defaultArtifact = 'monolith';
  if (/\b(nuclear|atomic|atom|uranium|plutonium|manhattan|chernobyl|radiation|reactor|bomb)\b/.test(combined)) {
    defaultArtifact = 'atom';
  } else if (/\b(space|moon|apollo|rocket|orbit|nasa|sputnik|missile|saturn)\b/.test(combined)) {
    defaultArtifact = 'rocket';
  } else if (/\b(king|queen|emperor|empire|crown|throne|rome|roman|dynasty|monarch|czar)\b/.test(combined)) {
    defaultArtifact = 'crown';
  }

  const allPlaces = detectPlaces(combined);
  const defaultFocus = allPlaces[0] || { name: 'EUROPE', lon: 15, lat: 45 };
  return { terrainPalette, defaultArtifact, defaultFocus, allPlaces };
}

export function directSentenceBeat(sentence, beatIndex, profile, prevType) {
  const lower = String(sentence || '').toLowerCase();
  const places = detectPlaces(sentence);
  const stampMatch = STAMP_MAP.find(([re]) => re.test(lower));

  const isGeoIntent =
    places.length >= 2 ||
    (places.length === 1 && /\b(crossed|invaded|marched|sailed|flew|border|empire|route|spread|global|across)\b/.test(lower)) ||
    /\b(globe|world|continent|atlantic|pacific|europe|asia)\b/.test(lower);

  const isTerrainIntent = /\b(mountain|ridge|alps|valley|river|ocean|sea|desert|island|trench|frontline|battlefield|beach)\b/.test(lower);
  const isArtifactIntent = /\b(crown|throne|bomb|reactor|rocket|weapon|machine|engine|train|ship|gold|coin|artifact|core|missile)\b/.test(lower);
  const isCardIntent = (sentence.match(/,/g) || []).length >= 2 || /\b(because|reasons|inside|plan|system|three|steps|factors)\b/.test(lower);

  let mode = 'polaroid';
  if (isGeoIntent && prevType !== 'globe3d' && prevType !== 'geomap') {
    mode = beatIndex % 2 === 0 ? 'geomap' : 'globe3d';
  } else if (isTerrainIntent && prevType !== 'terrain3d') {
    mode = 'terrain3d';
  } else if (isArtifactIntent && prevType !== 'artifact3d') {
    mode = 'artifact3d';
  } else if (isCardIntent && prevType !== 'indexCard') {
    mode = 'indexCard';
  } else if (beatIndex > 0 && beatIndex % 6 === 3 && prevType !== 'globe3d') {
    mode = 'globe3d';
  } else if (beatIndex > 0 && beatIndex % 6 === 5 && prevType !== 'artifact3d') {
    mode = 'artifact3d';
  }

  let artifactVariant = profile.defaultArtifact;
  if (/\b(atom|nuclear|bomb|reactor)\b/.test(lower)) artifactVariant = 'atom';
  else if (/\b(rocket|apollo|moon|missile|space)\b/.test(lower)) artifactVariant = 'rocket';
  else if (/\b(crown|king|emperor|throne)\b/.test(lower)) artifactVariant = 'crown';

  const centerPlace = places[0] || profile.defaultFocus;
  const cities = places.length ? places : profile.allPlaces.slice(0, 3);
  const routes = [];
  for (let i = 0; i < cities.length - 1; i++) {
    routes.push({ from: [cities[i].lon, cities[i].lat], to: [cities[i + 1].lon, cities[i + 1].lat] });
  }

  return {
    mode,
    stampText: stampMatch ? stampMatch[1] : null,
    terrainPalette: profile.terrainPalette,
    artifactVariant,
    geo: {
      center: [centerPlace.lon, centerPlace.lat],
      cities,
      routes,
    },
  };
}

export function applyMultiStyleDirector(chapterData, topicName = '') {
  const fps = chapterData.fps || 30;
  const totalFrames = Math.ceil((chapterData.durationSeconds || 60) * fps);
  const profile = detectTopicProfile(topicName || chapterData.title || '', (chapterData.captions || []).map((c) => c.text).join(''));
  const items = Array.isArray(chapterData.items) ? chapterData.items : [];
  const mainItems = items.filter((it) => ['polaroid', 'indexCard', 'label', 'geomap', 'map', 'globe3d', 'terrain3d', 'artifact3d', 'cutout'].includes(it.type));
  if (!mainItems.length) return chapterData;

  const scenes = [];
  const caps = chapterData.captions || [];
  let lastSceneEnd = -30;

  for (let i = 0; i < mainItems.length; i++) {
    const it = mainItems[i];
    const start = it.startFrame || 0;
    if (start < lastSceneEnd + 45) continue; // Leave Dark Evidence Board breathing room between fullscreen switches
    const nextStart = i + 1 < mainItems.length ? mainItems[i + 1].startFrame : totalFrames - 36;
    const end = Math.min(totalFrames - 20, Math.max(start + 75, nextStart));
    if (end - start < 65) continue;

    const spoken = caps.filter((c) => (c.startMs / 1000) * fps >= start - 10 && (c.startMs / 1000) * fps <= end).map((c) => c.text).join('').trim();
    const text = spoken || it.caption || it.title || it.text || chapterData.title || 'HISTORY';
    const lower = text.toLowerCase();
    const places = detectPlaces(text);
    const center = places[0] || profile.defaultFocus;
    const shortHead = text.split(/[.!?]/)[0].slice(0, 76).trim() || chapterData.title;

    if (i === 0) {
      scenes.push({ type: 'fullBleed', startFrame: 0, endFrame: Math.min(end, 135), image: it.image, label: (chapterData.title || 'DOCUMENTARY').toUpperCase(), quote: shortHead });
      lastSceneEnd = Math.min(end, 135);
      continue;
    }

    if (/\b(army|armies|soldier|soldiers|troops|warriors|march|rebel|battle|legion|emperor|king|general)\b/.test(lower)) {
      const layout = /\b(army|armies|march|legion|troops|warriors)\b/.test(lower) ? 'march' : /\b(vs|versus|against|rival|general|confront)\b/.test(lower) ? 'duel' : 'lone';
      scenes.push({ type: 'stickman', startFrame: start, endFrame: end, layout, headline: shortHead, leftLabel: places[0]?.name || 'ROME', rightLabel: places[1]?.name || 'RIVAL', prop: profile.defaultArtifact === 'crown' ? 'crown' : 'sword', mood: layout === 'march' ? 'ember' : 'storm', bgImage: it.image });
    } else if (/\b(split|two|west|east|versus|however|while|unlike|contrast|divide)\b/.test(lower)) {
      scenes.push({ type: 'splitScreen', startFrame: start, endFrame: end, leftTitle: places[0]?.name || 'THE OLD ORDER', leftSub: shortHead, rightTitle: places[1]?.name || 'THE NEW FORCE', rightSub: (it.caption || 'TURNING POINT').toUpperCase() });
    } else if (/\b(million|thousand|percent|price|tax|silver|coin|economy|years|century|population|inflation)\b/.test(lower)) {
      scenes.push({ type: 'voxPaper', startFrame: start, endFrame: end, kicker: 'KEY DATA & CONTEXT', headline: shortHead, highlightWord: (text.match(/\b\d[\d,]*\b/)?.[0] || 'TURNING POINT') + ' | ARCHIVE RECORD', bars: [{ label: 'SCALE / IMPACT', value: 86, max: 100 }, { label: 'STABILITY INDEX', value: 28, max: 100 }] });
    } else if (/\b(sacked|declared|betrayed|news|letter|message|surrender|collapsed|murdered|executed)\b/.test(lower)) {
      scenes.push({ type: 'newspaper', startFrame: start, endFrame: end, masthead: 'HISTORICAL CHRONICLE', dateLine: (text.match(/\b\d{3,4}\b/)?.[0] || 'ARCHIVE') + ' EDITION', headline: shortHead, subhead: text.slice(0, 140) });
    } else if (places.length >= 1 || i % 5 === 2) {
      const mode = i % 2 === 0 ? 'globe' : 'terrain';
      scenes.push({ type: 'fullscreen3d', startFrame: start, endFrame: end, mode, title: (it.caption || center.name || 'THEATRE OF HISTORY').toUpperCase(), focusLon: center.lon, focusLat: center.lat, cities: places.length ? places : profile.allPlaces.slice(0, 3), palette: profile.terrainPalette, variant: profile.defaultArtifact });
    } else {
      continue; // Keep this beat on the Dark Evidence Board for contrast!
    }
    lastSceneEnd = end;
  }

  return { ...chapterData, scenes };
}
