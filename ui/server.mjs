import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSfxCatalog } from '../scripts/lib/sfx-catalog.mjs';
import { DEFAULT_WHISPER_MODEL, isWhisperReady } from '../scripts/process-voiceover.mjs';
import { KOKORO_VOICES } from '../scripts/kokoro-tts.mjs';
import { SUPPORTED_NICHES } from '../scripts/lib/scene-router.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI_PUBLIC_DIR = path.join(ROOT_DIR, 'ui', 'public');
const AUDIO_DIR = path.join(ROOT_DIR, 'public', 'audio');
const DATA_DIR = path.join(ROOT_DIR, 'src', 'data');
const PORT = 3001;

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg']);
const VO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac', '.webm']);
let remotionStudioProc = null;

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
};

function sanitizeSlug(input) {
  return (
    String(input || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || ''
  );
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function serveStaticFile(res, filePath, contentType) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        sendJson(res, 404, { error: 'Not found' });
      } else {
        sendJson(res, 500, { error: err.message });
      }
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
    });
    res.end(data);
  });
}

function parseMultipart(body, boundary) {
  if (!Buffer.isBuffer(body) || !boundary) return [];

  const delimBuf = Buffer.from(`--${boundary}`);
  const headerSepCrlf = Buffer.from('\r\n\r\n');
  const headerSepLf = Buffer.from('\n\n');
  const parts = [];

  let pos = body.indexOf(delimBuf);
  while (pos !== -1) {
    let partStart = pos + delimBuf.length;

    if (body[partStart] === 0x2d && body[partStart + 1] === 0x2d) {
      break;
    }

    if (body[partStart] === 0x0d && body[partStart + 1] === 0x0a) {
      partStart += 2;
    } else if (body[partStart] === 0x0a) {
      partStart += 1;
    }

    const nextPos = body.indexOf(delimBuf, partStart);
    if (nextPos === -1) break;

    let partEnd = nextPos;
    if (partEnd >= 2 && body[partEnd - 2] === 0x0d && body[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    } else if (partEnd >= 1 && body[partEnd - 1] === 0x0a) {
      partEnd -= 1;
    }

    const partBuf = body.subarray(partStart, partEnd);
    let sepIdx = partBuf.indexOf(headerSepCrlf);
    let sepLen = 4;
    if (sepIdx === -1) {
      sepIdx = partBuf.indexOf(headerSepLf);
      sepLen = 2;
    }

    if (sepIdx !== -1) {
      const headerText = partBuf.subarray(0, sepIdx).toString('utf8');
      const data = partBuf.subarray(sepIdx + sepLen);

      let name = null;
      let filename = null;
      let contentType = null;

      for (const line of headerText.split(/\r?\n/)) {
        if (/^content-disposition:/i.test(line)) {
          const nameMatch = line.match(/\bname="([^"]*)"/i) || line.match(/\bname=([^;\s]+)/i);
          const fileMatch = line.match(/\bfilename="([^"]*)"/i) || line.match(/\bfilename=([^;\s]+)/i);
          if (nameMatch) name = nameMatch[1];
          if (fileMatch) filename = fileMatch[1];
        } else if (/^content-type:/i.test(line)) {
          contentType = line.replace(/^content-type:\s*/i, '').trim();
        }
      }

      parts.push({ name, filename, contentType, data });
    }

    pos = nextPos;
  }

  return parts;
}

function findEpisodeAudioFile(slug) {
  const epAudioDir = path.join(AUDIO_DIR, slug);
  if (!fs.existsSync(epAudioDir)) return null;

  const entries = fs.readdirSync(epAudioDir, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => e.name);

  for (const preferred of ['voiceover.mp3', 'voiceover.wav', 'voiceover.m4a', 'voiceover.ogg']) {
    if (files.includes(preferred)) {
      return `public/audio/${slug}/${preferred}`;
    }
  }

  const anyVo = files.find((f) => /^voiceover\./i.test(f) && VO_EXTS.has(path.extname(f).toLowerCase()));
  if (anyVo) return `public/audio/${slug}/${anyVo}`;

  const anyAudio = files.find((f) => VO_EXTS.has(path.extname(f).toLowerCase()));
  return anyAudio ? `public/audio/${slug}/${anyAudio}` : null;
}

function findEpisodeSrtFile(slug) {
  const epAudioDir = path.join(AUDIO_DIR, slug);
  if (!fs.existsSync(epAudioDir)) return null;

  const defaultSrt = path.join(epAudioDir, 'subtitles.srt');
  if (fs.existsSync(defaultSrt)) {
    return `public/audio/${slug}/subtitles.srt`;
  }

  const entries = fs.readdirSync(epAudioDir, { withFileTypes: true });
  const anySrt = entries.find((e) => e.isFile() && path.extname(e.name).toLowerCase() === '.srt');
  return anySrt ? `public/audio/${slug}/${anySrt.name}` : null;
}

function streamProcessSse(res, scriptArgs, onBeforeEnd) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const sendEvent = (obj) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(obj)}\n\n`);
    }
  };

  const child = spawn(process.execPath, scriptArgs, {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const makeLineEmitter = () => {
    let buffer = '';
    return {
      push(chunk) {
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n|\r/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line.length > 0) {
            sendEvent({ type: 'log', text: line });
          }
        }
      },
      flush() {
        if (buffer.length > 0) {
          sendEvent({ type: 'log', text: buffer });
          buffer = '';
        }
      },
    };
  };

  const stdoutEmitter = makeLineEmitter();
  const stderrEmitter = makeLineEmitter();

  child.stdout.on('data', (chunk) => stdoutEmitter.push(chunk));
  child.stderr.on('data', (chunk) => stderrEmitter.push(chunk));

  let finished = false;
  const finish = (exitCode = 0) => {
    if (finished) return;
    finished = true;
    stdoutEmitter.flush();
    stderrEmitter.flush();
    if (typeof onBeforeEnd === 'function') {
      try {
        onBeforeEnd(exitCode);
      } catch {
        // Ignore cleanup errors
      }
    }
    sendEvent({ type: 'done', code: exitCode });
    if (!res.writableEnded) {
      res.end();
    }
  };

  child.on('error', (err) => {
    sendEvent({ type: 'error', text: `Process error: ${err.message}` });
    finish(1);
  });

  child.on('close', (code) => {
    if (code !== 0 && code !== null) {
      sendEvent({ type: 'error', text: `Process exited with code ${code}` });
    }
    finish(code ?? 0);
  });

  res.on('close', () => {
    if (!finished && !child.killed) {
      child.kill();
    }
  });
}

async function handleAudioFiles(res) {
  const { catalog, bgMusicFile } = await buildSfxCatalog();
  sendJson(res, 200, { catalog, bgMusicFile });
}

async function handleUpload(req, res) {
  const contentType = req.headers['content-type'] || '';
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) {
    sendJson(res, 400, { error: 'Missing multipart boundary' });
    return;
  }

  const boundary = match[1] || match[2];
  const rawBody = await readBody(req);
  const parts = parseMultipart(rawBody, boundary);

  const fields = {};
  let filePart = null;

  for (const part of parts) {
    if (part.name === 'file' || part.filename !== null) {
      filePart = part;
    } else if (part.name) {
      fields[part.name] = part.data.toString('utf8').trim();
    }
  }

  const slug = sanitizeSlug(fields.slug);
  const type = (fields.type || '').toLowerCase();

  if (!slug) {
    sendJson(res, 400, { error: 'Valid slug is required' });
    return;
  }
  if (!['voiceover', 'srt', 'script'].includes(type)) {
    sendJson(res, 400, { error: 'type must be "voiceover", "srt", or "script"' });
    return;
  }
  if (!filePart || !filePart.data) {
    sendJson(res, 400, { error: 'File upload is required' });
    return;
  }

  let targetPath;
  if (type === 'voiceover') {
    const origExt = path.extname(path.basename(filePart.filename || '')).toLowerCase();
    const ext = VO_EXTS.has(origExt) ? origExt : '.mp3';
    targetPath = path.join(AUDIO_DIR, slug, `voiceover${ext}`);
  } else if (type === 'srt') {
    targetPath = path.join(AUDIO_DIR, slug, 'subtitles.srt');
  } else {
    targetPath = path.join(DATA_DIR, slug, 'script.txt');
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, filePart.data);

  const relPath = path.relative(ROOT_DIR, targetPath).replace(/\\/g, '/');
  sendJson(res, 200, { ok: true, slug, type, path: relPath, filename: path.basename(targetPath) });
}

async function handleGenerate(req, res) {
  let payload;
  try {
    const raw = await readBody(req);
    payload = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body' });
    return;
  }

  const slug = sanitizeSlug(payload.slug);
  if (!slug) {
    sendJson(res, 400, { error: 'Valid slug is required' });
    return;
  }

  const scriptRel = `src/data/${slug}/script.txt`;
  const scriptAbs = path.join(ROOT_DIR, scriptRel);
  if (typeof payload.scriptText === 'string' && payload.scriptText.trim()) {
    fs.mkdirSync(path.dirname(scriptAbs), { recursive: true });
    fs.writeFileSync(scriptAbs, payload.scriptText, 'utf8');
  } else if (!fs.existsSync(scriptAbs)) {
    sendJson(res, 404, { error: `Script not found: ${scriptRel}` });
    return;
  }

  const audioRel = findEpisodeAudioFile(slug);
  if (!audioRel) {
    sendJson(res, 404, { error: `Voiceover audio not found in public/audio/${slug}/` });
    return;
  }

  const args = [
    path.join(ROOT_DIR, 'scripts', 'generate-blueprint.mjs'),
    '--slug',
    slug,
    '--script',
    scriptRel,
    '--audio',
    audioRel,
  ];

  const srtRel = findEpisodeSrtFile(slug);
  if (srtRel) {
    args.push('--srt', srtRel);
  }

  const musicTrack = payload.music || payload.musicTrack;
  if (typeof musicTrack === 'string' && musicTrack.trim()) {
    args.push('--music', musicTrack.trim());
  }
  const format = String(payload.format || 'balanced');
  if (!['balanced', 'campaign', 'portrait', 'systems', 'cinematic'].includes(format)) {
    sendJson(res, 400, { error: 'format must be balanced, campaign, portrait, systems, or cinematic' });
    return;
  }
  args.push('--format', format);
  const niche = String(payload.niche || 'general');
  if (!SUPPORTED_NICHES.includes(niche)) {
    sendJson(res, 400, { error: `niche must be one of: ${SUPPORTED_NICHES.join(', ')}` });
    return;
  }
  args.push('--niche', niche);

  let sfxConfigPath = null;
  if (payload.sfxConfig && typeof payload.sfxConfig === 'object') {
    sfxConfigPath = path.join(DATA_DIR, slug, '.sfx-config.json');
    fs.mkdirSync(path.dirname(sfxConfigPath), { recursive: true });
    fs.writeFileSync(sfxConfigPath, JSON.stringify(payload.sfxConfig, null, 2), 'utf8');
    args.push('--sfx-config', sfxConfigPath);
  }

  if (payload.installWhisper) {
    args.push('--install-whisper');
  }

  streamProcessSse(res, args, () => {
    if (sfxConfigPath && fs.existsSync(sfxConfigPath)) {
      fs.rmSync(sfxConfigPath, { force: true });
    }
  });
}

async function handleTts(req, res) {
  let payload;
  try {
    const raw = await readBody(req);
    payload = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body' });
    return;
  }

  const slug = sanitizeSlug(payload.slug);
  const scriptText = String(payload.scriptText || '').trim();
  const voice = String(payload.voice || 'bm_george');
  if (!slug || !scriptText) {
    sendJson(res, 400, { error: 'Valid slug and non-empty scriptText are required' });
    return;
  }
  if (!KOKORO_VOICES.some((candidate) => candidate.id === voice)) {
    sendJson(res, 400, { error: `Unknown Kokoro voice: ${voice}` });
    return;
  }
  const scriptPath = path.join(DATA_DIR, slug, 'script.txt');
  const outputPath = path.join(AUDIO_DIR, slug, 'voiceover.mp3');
  fs.mkdirSync(path.dirname(scriptPath), { recursive: true });
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(scriptPath, scriptText, 'utf8');
  streamProcessSse(res, [
    path.join(ROOT_DIR, 'scripts', 'kokoro-tts.mjs'),
    '--script',
    scriptPath,
    '--slug',
    slug,
    '--voice',
    voice,
    '--out',
    outputPath,
  ]);
}

async function handleInstallWhisper(req, res) {
  streamProcessSse(res, [path.join(ROOT_DIR, 'scripts', 'process-voiceover.mjs'), '--setup-whisper']);
}

async function handleRender(req, res) {
  let payload;
  try {
    const raw = await readBody(req);
    payload = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body' });
    return;
  }

  const slug = sanitizeSlug(payload.slug);
  if (!slug) {
    sendJson(res, 400, { error: 'Valid slug is required' });
    return;
  }

  const args = [path.join(ROOT_DIR, 'scripts', 'render-episode.mjs'), '--episode', slug];

  if (payload.chapter !== undefined && payload.chapter !== null && String(payload.chapter).trim() !== '') {
    const ch = Number(payload.chapter);
    if (!Number.isInteger(ch) || ch < 1) {
      sendJson(res, 400, { error: 'chapter must be a positive integer' });
      return;
    }
    args.push('--chapter', String(ch));
  }

  streamProcessSse(res, args);
}

function handleOpenStudio(res) {
  if (!remotionStudioProc || remotionStudioProc.killed) {
    remotionStudioProc = spawn(process.execPath, [path.join(ROOT_DIR, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'), 'studio'], {
      cwd: ROOT_DIR,
      stdio: 'ignore',
      windowsHide: true,
    });
    remotionStudioProc.on('exit', () => {
      remotionStudioProc = null;
    });
  }
  sendJson(res, 200, { url: 'http://localhost:3000' });
}

function handleStoryboard(res, rawSlug) {
  const slug = sanitizeSlug(decodeURIComponent(rawSlug));
  if (!slug) {
    sendJson(res, 400, { error: 'Valid slug is required' });
    return;
  }

  const storyboardPath = path.join(DATA_DIR, slug, 'storyboard.json');
  if (!fs.existsSync(storyboardPath)) {
    sendJson(res, 404, { error: `storyboard.json not found for ${slug}` });
    return;
  }

  sendJson(res, 200, JSON.parse(fs.readFileSync(storyboardPath, 'utf8')));
}

function handleEpisodes(res) {
  if (!fs.existsSync(DATA_DIR)) {
    sendJson(res, 200, []);
    return;
  }

  const manifests = [];
  for (const ent of fs.readdirSync(DATA_DIR, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const manifestPath = path.join(DATA_DIR, ent.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifests.push(data);
    } catch {
      // Skip invalid JSON
    }
  }

  manifests.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  sendJson(res, 200, manifests);
}

async function handler(req, res) {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (method === 'GET' && pathname === '/') {
      serveStaticFile(res, path.join(UI_PUBLIC_DIR, 'index.html'), STATIC_MIME['.html']);
      return;
    }
    if (method === 'GET' && pathname === '/style.css') {
      serveStaticFile(res, path.join(UI_PUBLIC_DIR, 'style.css'), STATIC_MIME['.css']);
      return;
    }
    if (method === 'GET' && pathname === '/app.js') {
      serveStaticFile(res, path.join(UI_PUBLIC_DIR, 'app.js'), STATIC_MIME['.js']);
      return;
    }
    if (method === 'GET' && pathname.startsWith('/audio/')) {
      const rel = decodeURIComponent(pathname.slice('/audio/'.length));
      const resolved = path.resolve(AUDIO_DIR, rel);
      const ext = path.extname(resolved).toLowerCase();
      if (!resolved.startsWith(AUDIO_DIR + path.sep) || !STATIC_MIME[ext]) {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      serveStaticFile(res, resolved, STATIC_MIME[ext]);
      return;
    }
    if (method === 'GET' && pathname === '/api/audio-files') {
      await handleAudioFiles(res);
      return;
    }
    if (method === 'GET' && pathname === '/api/whisper-status') {
      sendJson(res, 200, { ready: isWhisperReady(), model: DEFAULT_WHISPER_MODEL, version: '1.5.5' });
      return;
    }
    if (method === 'POST' && pathname === '/api/install-whisper') {
      await handleInstallWhisper(req, res);
      return;
    }
    if (method === 'POST' && pathname === '/api/upload') {
      await handleUpload(req, res);
      return;
    }
    if (method === 'POST' && pathname === '/api/generate') {
      await handleGenerate(req, res);
      return;
    }
    if (method === 'POST' && pathname === '/api/tts') {
      await handleTts(req, res);
      return;
    }
    if (method === 'GET' && pathname === '/api/tts-voices') {
      sendJson(res, 200, KOKORO_VOICES);
      return;
    }
    if (method === 'POST' && pathname === '/api/open-studio') {
      handleOpenStudio(res);
      return;
    }
    if (method === 'POST' && pathname === '/api/render') {
      await handleRender(req, res);
      return;
    }
    if (method === 'GET' && pathname.startsWith('/api/storyboard/')) {
      const rawSlug = pathname.slice('/api/storyboard/'.length);
      if (!rawSlug || rawSlug.includes('/')) {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      handleStoryboard(res, rawSlug);
      return;
    }
    if (method === 'GET' && pathname === '/api/episodes') {
      handleEpisodes(res);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

const server = http.createServer(handler);
server.listen(PORT, () => console.log(`Creator Studio running at http://localhost:${PORT}`));
