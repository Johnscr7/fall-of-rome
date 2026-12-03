import fs from 'node:fs';
import { loadEnv } from './env.mjs';

loadEnv();

const USER_AGENT = 'FallOfRomeDocPipeline/1.0 (https://remotion.dev; local-automation)';

async function wikiFetch(params) {
  const url = `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ ...params, format: 'json', origin: '*' })}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Wikipedia API failed (${res.status})`);
  return res.json();
}

function cleanWikiText(raw) {
  return raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\/[^)]*\/[^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSections(extract) {
  const lines = String(extract || '').split('\n');
  const sections = [];
  let currentTitle = 'Overview';
  let buffer = [];

  const skipHeading = /^(see also|references|external links|further reading|notes|bibliography|sources)$/i;
  for (const line of lines) {
    const m = /^={2,3}\s*(.+?)\s*={2,3}$/.exec(line.trim());
    if (m) {
      if (buffer.join(' ').trim().length > 80 && !skipHeading.test(currentTitle)) {
        sections.push({ title: currentTitle, text: cleanWikiText(buffer.join(' ')) });
      }
      currentTitle = m[1].trim();
      buffer = [];
    } else if (line.trim()) {
      buffer.push(line.trim());
    }
  }
  if (buffer.join(' ').trim().length > 80 && !skipHeading.test(currentTitle)) {
    sections.push({ title: currentTitle, text: cleanWikiText(buffer.join(' ')) });
  }
  return sections;
}

async function fetchTopicResearch(topic) {
  const search = await wikiFetch({
    action: 'query',
    list: 'search',
    srsearch: topic,
    srlimit: '5',
  });
  const hits = search?.query?.search || [];
  if (!hits.length) {
    return { mainTitle: topic, sections: [], coordinates: [] };
  }

  const titles = hits.slice(0, 3).map((h) => h.title);
  const pagesRes = await wikiFetch({
    action: 'query',
    titles: titles.join('|'),
    prop: 'extracts|coordinates|links',
    explaintext: '1',
    pllimit: '80',
    colimit: '20',
  });

  const pages = Object.values(pagesRes?.query?.pages || {});
  const mainPage = pages.find((p) => p.title === titles[0]) || pages[0];
  const mainExtract = mainPage?.extract || '';
  let sections = splitSections(mainExtract);
  const coordinates = [];

  for (const p of pages) {
    if (p.coordinates?.[0]) {
      coordinates.push({
        name: p.title,
        lat: p.coordinates[0].lat,
        lon: p.coordinates[0].lon,
      });
    }
    if (p !== mainPage) {
      sections = sections.concat(splitSections(p.extract || '').slice(0, 4));
    }
  }

  // Prefer linked places actually referenced in the main article text for accurate map coordinates
  const linkTitles = (mainPage?.links || [])
    .map((l) => l.title)
    .filter((t) => !/:/.test(t) && t.length >= 4 && t.length < 32 && mainExtract.includes(t))
    .slice(0, 35);

  if (linkTitles.length && coordinates.length < 4) {
    try {
      const coordRes = await wikiFetch({
        action: 'query',
        titles: linkTitles.join('|'),
        prop: 'coordinates',
        colimit: '20',
      });
      for (const p of Object.values(coordRes?.query?.pages || {})) {
        if (p.coordinates?.[0] && !coordinates.some((c) => c.name === p.title)) {
          coordinates.push({
            name: p.title,
            lat: p.coordinates[0].lat,
            lon: p.coordinates[0].lon,
          });
        }
        if (coordinates.length >= 6) break;
      }
    } catch {
      // Optional enrichment
    }
  }

  return {
    mainTitle: mainPage?.title || topic,
    sections,
    coordinates,
  };
}

function extractYears(text) {
  const matches = [...text.matchAll(/\b(1[0-9]{3}|20[0-2][0-9]|[1-9][0-9]{2})\b/g)].map((m) => Number(m[1]));
  return [...new Set(matches)].filter((y) => y >= 100 && y <= 2030);
}

function extractBullets(sentences, max = 3) {
  return sentences
    .slice(0, max)
    .map((s) => {
      const words = s.replace(/["']/g, '').split(/\s+/).slice(0, 7).join(' ');
      return `• ${words.toUpperCase()}`;
    });
}

function buildGeoMapSpec(coordinates, topic, chapterIdx) {
  if (coordinates.length < 2) {
    return null;
  }
  const pts = coordinates.slice(0, 4);
  const lons = pts.map((p) => p.lon);
  const lats = pts.map((p) => p.lat);
  const spanLon = Math.max(12, Math.max(...lons) - Math.min(...lons));
  const spanLat = Math.max(8, Math.max(...lats) - Math.min(...lats));
  const centerLon = (Math.min(...lons) + Math.max(...lons)) / 2;
  const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;

  const bounds = {
    minLon: Number((centerLon - spanLon * 0.85).toFixed(2)),
    maxLon: Number((centerLon + spanLon * 0.85).toFixed(2)),
    minLat: Number((centerLat - spanLat * 0.85).toFixed(2)),
    maxLat: Number((centerLat + spanLat * 0.85).toFixed(2)),
  };

  const cities = pts.map((p, idx) => ({
    name: p.name.split(',')[0].slice(0, 18),
    lon: p.lon,
    lat: p.lat,
    role: idx === 0 ? 'capital' : idx === 1 ? 'primary' : 'secondary',
    pulse: idx === 0,
  }));

  const routes = [];
  for (let i = 0; i < pts.length - 1; i++) {
    routes.push({
      from: [pts[i].lon, pts[i].lat],
      to: [pts[i + 1].lon, pts[i + 1].lat],
      style: i % 2 === 0 ? 'arrow' : 'dashed',
      label: i === 0 ? 'KEY AXIS' : undefined,
      offsetSec: 1.8 + i * 1.4,
    });
  }

  return {
    title: `${topic.toUpperCase().slice(0, 24)} • GEOGRAPHY`,
    theme: chapterIdx % 2 === 0 ? 'sepia' : 'dark',
    bounds,
    cities,
    routes,
  };
}

function extractBeatEntity(narration, mainTitle, usedEntities) {
  const stopWords = new Set(['The', 'In', 'On', 'At', 'By', 'For', 'After', 'Before', 'During', 'When', 'While', 'As', 'It', 'This', 'That', 'These', 'Those', 'They', 'He', 'She', 'We', 'Its', 'From', 'With', 'Into', 'About', 'Over', 'Under', 'Both', 'Each', 'More', 'Most', 'Some', 'Many', 'One', 'Two', 'Three', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  const matches = narration.match(/\b[A-Z][a-zA-Z0-9'-]+(?:\s+(?:of\s+)?[A-Z0-9][a-zA-Z0-9'-]+){0,2}\b/g) || [];
  const candidates = matches
    .map((m) => m.trim())
    .filter((m) => m.length >= 4 && !stopWords.has(m.split(/\s+/)[0]) && m.toLowerCase() !== mainTitle.toLowerCase());

  for (const cand of candidates) {
    const key = cand.toLowerCase();
    if (!usedEntities.has(key)) {
      usedEntities.add(key);
      return cand;
    }
  }
  return candidates[0] || '';
}

function buildZeroKeyStoryboard(topic, targetMinutes, research) {
  const chaptersCount = Math.max(1, Math.round(targetMinutes / 2));
  const targetWordsPerChapter = 275; // ~110–120s at ~145 wpm
  const usedEntities = new Set();

  // Flatten all sentences from research sections
  const taggedSentences = [];
  for (const sec of research.sections) {
    const sents = sec.text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 25 && s.length < 280);
    for (const s of sents) {
      taggedSentences.push({ section: sec.title, text: s });
    }
  }

  // Fallback generic documentary sentences if offline or sparse article
  while (taggedSentences.length < chaptersCount * 16) {
    const idx = taggedSentences.length + 1;
    taggedSentences.push({
      section: `Chapter Context ${idx}`,
      text: `Across every archive of ${topic}, each turning point reshaped institutions, technology, and power in ways historians still trace today.`,
    });
  }

  const stampPool = ['CLASSIFIED', 'TURNING POINT', 'VERIFIED', 'CRITICAL SHIFT', 'KEY EVIDENCE', 'HISTORIC RECORD'];
  const chapters = [];
  let cursor = 0;

  for (let c = 0; c < chaptersCount; c++) {
    const chapterSentences = [];
    let wordCount = 0;
    while (cursor < taggedSentences.length && wordCount < targetWordsPerChapter) {
      const item = taggedSentences[cursor++];
      chapterSentences.push(item);
      wordCount += item.text.split(/\s+/).length;
    }
    if (!chapterSentences.length) {
      chapterSentences.push(...taggedSentences.slice(0, 12));
    }

    // Group into 7 visual beats (~15–18 seconds per cluster, with sub-beats every 1.5–2.5s)
    const beatTarget = 7;
    const perBeat = Math.max(2, Math.ceil(chapterSentences.length / beatTarget));
    const beats = [];

    for (let b = 0; b < beatTarget; b++) {
      const slice = chapterSentences.slice(b * perBeat, (b + 1) * perBeat);
      if (!slice.length) break;
      const narration = slice.map((x) => x.text).join(' ');
      const sectionLabel = slice[0].section || topic;
      const years = extractYears(narration);
      const entity = extractBeatEntity(narration, research.mainTitle, usedEntities);
      const cleanSection = /^overview$/i.test(sectionLabel) ? '' : sectionLabel;
      const headline = (entity || cleanSection || research.mainTitle).toUpperCase().slice(0, 28);
      const imageQuery =
        b === 0 && c === 0
          ? `${research.mainTitle}`
          : entity
          ? `${research.mainTitle} ${entity}`
          : cleanSection
          ? `${research.mainTitle} ${cleanSection}`
          : `${research.mainTitle} archive ${b + 1}`;

      const beat = {
        title: headline,
        narration,
        imageQuery,
        caption: headline,
        label: years.length ? `${years[0]} • ${headline.slice(0, 18)}` : headline,
        stamp: b % 2 === 1 ? stampPool[(c + b) % stampPool.length] : undefined,
        odometer:
          years.length >= 2
            ? { from: years[0], to: years[years.length - 1], topLabel: 'TIMELINE SHIFT', suffix: '' }
            : years.length === 1 && b === 1
            ? { from: Math.max(1, years[0] - 40), to: years[0], topLabel: 'KEY DATE', suffix: '' }
            : undefined,
        indexCard:
          b === 2 || b === 5
            ? {
                title: headline.slice(0, 22),
                bullets: extractBullets(slice.map((x) => x.text), 3),
              }
            : undefined,
        map: b === 3 ? buildGeoMapSpec(research.coordinates, topic, c) : undefined,
      };
      beats.push(beat);
    }

    chapters.push({
      chapterIndex: c + 1,
      title: `Chapter ${c + 1}: ${beats[0]?.title || topic}`,
      beats,
    });
  }

  return { topic, title: research.mainTitle || topic, targetMinutes, chapters };
}

async function generatePlanWithLLM(topic, targetMinutes, research) {
  const chaptersCount = Math.max(1, Math.round(targetMinutes / 2));
  const summaryContext = research.sections
    .slice(0, 10)
    .map((s) => `## ${s.title}\n${s.text.slice(0, 600)}`)
    .join('\n\n');

  const coordsContext = research.coordinates.length
    ? `Known coordinates:\n${research.coordinates.map((c) => `- ${c.name}: lon=${c.lon}, lat=${c.lat}`).join('\n')}`
    : '';

  const prompt = `You are a documentary director in the style of MagnatesMedia, ColdFusion, and Johnny Harris.
Create a ${targetMinutes}-minute documentary plan for the topic: "${topic}".
Split it into exactly ${chaptersCount} chapters (~2 minutes each, ~270-300 words per chapter).
Each chapter MUST have 6 to 8 visual beats. Return ONLY valid JSON matching this schema:
{
  "topic": string,
  "title": string,
  "chapters": [
    {
      "chapterIndex": number,
      "title": string,
      "beats": [
        {
          "title": string,
          "narration": string (35-55 words of punchy documentary voiceover),
          "imageQuery": string (descriptive historical/archival search query for Wikimedia Commons),
          "caption": string (short uppercase caption),
          "label": string (short pill badge, e.g. "1943 • LOS ALAMOS"),
          "stamp": string (optional, e.g. "TOP SECRET" or "COLLAPSE"),
          "odometer": { "from": number, "to": number, "topLabel": string, "suffix": string } (optional),
          "indexCard": { "title": string, "bullets": string[] } (optional, 3 concise uppercase bullets),
          "map": {
            "title": string,
            "theme": "sepia" | "dark" | "blueprint",
            "bounds": { "minLon": number, "maxLon": number, "minLat": number, "maxLat": number },
            "cities": [{ "name": string, "lon": number, "lat": number, "role": "capital"|"primary"|"secondary", "pulse": boolean }],
            "routes": [{ "from": [number, number], "to": [number, number], "style": "arrow"|"footsteps"|"train"|"flight"|"dashed", "label": string }]
          } (optional, include on 1 beat per chapter when geography helps!)
        }
      ]
    }
  ]
}

Factual reference context:
${summaryContext}
${coordsContext}`;

  if (process.env.OPENAI_API_KEY) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const raw = data.choices?.[0]?.message?.content;
      if (raw) return JSON.parse(raw);
    }
  }

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
        }),
      }
    );
    if (res.ok) {
      const data = await res.json();
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (raw) return JSON.parse(raw);
    }
  }

  return null;
}

export async function createEpisodePlan({ topic, targetMinutes = 8, customPlanPath }) {
  if (customPlanPath) {
    return JSON.parse(fs.readFileSync(customPlanPath, 'utf8'));
  }

  const research = await fetchTopicResearch(topic).catch(() => ({
    mainTitle: topic,
    sections: [],
    coordinates: [],
  }));

  if (process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY) {
    try {
      const llmPlan = await generatePlanWithLLM(topic, targetMinutes, research);
      if (llmPlan?.chapters?.length) {
        return llmPlan;
      }
    } catch (err) {
      console.warn(`LLM planner fallback to Wikipedia planner: ${err.message}`);
    }
  }

  return buildZeroKeyStoryboard(topic, targetMinutes, research);
}
