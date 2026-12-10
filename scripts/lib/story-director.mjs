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

  const allPlaces = detectPlaces(combined);
  const defaultFocus = allPlaces[0] || { name: 'EUROPE', lon: 15, lat: 45 };
  return { terrainPalette, defaultFocus, allPlaces };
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
  const isCardIntent = (sentence.match(/,/g) || []).length >= 2 || /\b(because|reasons|inside|plan|system|three|steps|factors)\b/.test(lower);

  let mode = 'polaroid';
  if (isGeoIntent && prevType !== 'globe3d' && prevType !== 'geomap') {
    mode = beatIndex % 2 === 0 ? 'geomap' : 'globe3d';
  } else if (isTerrainIntent && prevType !== 'terrain3d') {
    mode = 'terrain3d';
  } else if (isCardIntent && prevType !== 'indexCard') {
    mode = 'indexCard';
  } else if (beatIndex > 0 && beatIndex % 6 === 3 && prevType !== 'globe3d') {
    mode = 'globe3d';
  }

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
    geo: {
      center: [centerPlace.lon, centerPlace.lat],
      cities,
      routes,
    },
  };
}
