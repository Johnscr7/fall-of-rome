import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT_DIR, ensureDir, runCmd, slugify } from './lib/env.mjs';
import { generateBlueprint } from './generate-blueprint.mjs';
import { fetchImagesFromTodo } from './fetch-images.mjs';

const PORT = 3001;
let activeLogs = [];
let activeJob = null;
let studioProc = null;

function pushLog(line) {
  const msg = `[${new Date().toLocaleTimeString()}] ${line}`;
  activeLogs.push(msg);
  if (activeLogs.length > 400) activeLogs.shift();
  console.log(msg);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  const maxBytes = 150 * 1024 * 1024;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Payload exceeds 150MB limit');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function listMusicOptions() {
  const dir = path.join(ROOT_DIR, 'public', 'audio');
  if (!fs.existsSync(dir)) return ['audio/music.mp3'];
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && /\.(mp3|wav|m4a|ogg)$/i.test(d.name))
    .map((d) => `audio/${d.name}`);
  files.sort((a, b) => (a === 'audio/music.mp3' ? -1 : b === 'audio/music.mp3' ? 1 : a.localeCompare(b)));
  return files;
}

function listEpisodes() {
  const dataRoot = path.join(ROOT_DIR, 'src', 'data');
  if (!fs.existsSync(dataRoot)) return [];
  return fs
    .readdirSync(dataRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dataRoot, d.name, 'manifest.json')))
    .map((d) => JSON.parse(fs.readFileSync(path.join(dataRoot, d.name, 'manifest.json'), 'utf8')));
}

function parseTodoRows(slug) {
  const todoPath = path.join(ROOT_DIR, 'src', 'data', slugify(slug), 'IMAGE_TODO.md');
  if (!fs.existsSync(todoPath)) return [];
  const lines = fs.readFileSync(todoPath, 'utf8').split(/\r?\n/);
  const rows = [];
  let chapter = 'Chapter 1';
  for (const line of lines) {
    const chMatch = line.match(/^##\s+(.+)$/);
    if (chMatch) {
      chapter = chMatch[1].trim();
      continue;
    }
    const m = line.match(/^\|\s*(\d+)\s*\|\s*`([^`]+)`\s*\|\s*"?([^"|]*)"?\s*\|\s*(.+?)\s*\|$/);
    if (!m) continue;
    const filename = m[2].trim();
    const abs = path.join(ROOT_DIR, filename);
    rows.push({
      chapter,
      index: Number(m[1]),
      filename,
      exists: fs.existsSync(abs) && fs.statSync(abs).size > 1000,
      spokenLine: m[3].trim(),
      imageNeeded: m[4].trim(),
    });
  }
  return rows;
}

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Documentary Studio UI</title>
<style>
  :root { --bg:#12100e; --card:#1b1815; --border:#332c24; --paper:#eae2cf; --muted:#a39783; --red:#c62828; --green:#2e7d32; }
  * { box-sizing:border-box; }
  body { margin:0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background:var(--bg); color:var(--paper); padding:24px; }
  .wrap { max-width:1120px; margin:0 auto; display:grid; gap:20px; }
  .card { background:var(--card); border:1px solid var(--border); padding:20px; border-radius:8px; }
  h1,h2,h3 { margin:0 0 12px 0; font-family: Georgia, serif; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
  label { display:block; font-size:12px; color:var(--muted); margin:10px 0 6px; text-transform:uppercase; letter-spacing:.08em; }
  input[type=text], select, textarea { width:100%; background:#110f0d; border:1px solid var(--border); color:var(--paper); padding:10px; border-radius:6px; font-family:inherit; font-size:13px; }
  textarea { min-height:170px; resize:vertical; }
  input[type=file] { color:var(--muted); font-size:12px; }
  .btns { display:flex; flex-wrap:wrap; gap:10px; margin-top:16px; }
  button { background:var(--red); color:#fff; border:none; padding:11px 16px; border-radius:6px; font-family:inherit; font-weight:700; cursor:pointer; }
  button.sec { background:#2d2721; border:1px solid var(--border); color:var(--paper); }
  button:disabled { opacity:.5; cursor:not-allowed; }
  .log { background:#0b0908; border:1px solid var(--border); padding:12px; height:210px; overflow:auto; font-size:12px; line-height:1.45; white-space:pre-wrap; border-radius:6px; }
  table { width:100%; border-collapse:collapse; font-size:12px; margin-top:10px; }
  th,td { border-bottom:1px solid var(--border); padding:8px; text-align:left; vertical-align:top; }
  .ok { color:#81c784; font-weight:700; }
  .miss { color:#ff8a65; font-weight:700; }
  .pill { display:inline-block; padding:4px 10px; background:#27221c; border:1px solid var(--border); border-radius:999px; font-size:12px; cursor:pointer; margin:4px 6px 0 0; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Documentary Evidence-Board Studio</h1>
    <div style="color:var(--muted);font-size:13px">Zero API Keys &bull; Upload Script + Voiceover &rarr; Auto-Sync 2-Min Chapters &rarr; Populate Images &rarr; Render MP4</div>
    <div id="episodes" style="margin-top:10px"></div>
  </div>

  <div class="card">
    <h2>1. Script &amp; Voiceover Input</h2>
    <div class="grid2">
      <div>
        <label>Episode Title or Slug</label>
        <input id="slug" type="text" placeholder="e.g. world-war-2 or the-fall-of-rome" />
      </div>
      <div>
        <label>Background Music (from public/audio/)</label>
        <select id="music"></select>
      </div>
    </div>

    <div class="grid2">
      <div>
        <label>Upload Voiceover Audio (.mp3 / .wav / .m4a) *</label>
        <input id="audioFile" type="file" accept=".mp3,.wav,.m4a,.ogg" />
      </div>
      <div>
        <label>Optional Subtitles (.srt for exact timings)</label>
        <input id="srtFile" type="file" accept=".srt" />
      </div>
    </div>

    <label>Paste Script (or load .txt / .md file: <input id="scriptFile" type="file" accept=".txt,.md" />)</label>
    <textarea id="scriptText" placeholder="Paste your 1-to-10 minute documentary narration script here..."></textarea>

    <div class="btns">
      <button onclick="buildBlueprint()">1. Build Blueprint &amp; Sync Audio</button>
      <button class="sec" onclick="autoFetchImages()">2. Auto-Fetch Images (Wikimedia)</button>
      <button class="sec" onclick="openStudio()">3. Open Remotion Studio</button>
      <button onclick="renderEpisode()">4. Render &amp; Stitch Final MP4</button>
    </div>
  </div>

  <div class="card">
    <h2>2. Image Checklist (<code>IMAGE_TODO.md</code>)</h2>
    <div style="color:var(--muted);font-size:12px;margin-bottom:8px">Click "Auto-Fetch Images" above, or manually upload any missing image directly on its row (auto-converts to .jpg).</div>
    <table>
      <thead><tr><th>Chapter</th><th>Status</th><th>Target File</th><th>Needed Image / Spoken Line</th><th>Upload</th></tr></thead>
      <tbody id="todoBody"><tr><td colspan="5" style="color:var(--muted)">No episode selected yet.</td></tr></tbody>
    </table>
  </div>

  <div class="card">
    <h3>Live Process Logs</h3>
    <div id="logs" class="log">Ready.</div>
  </div>
</div>

<script>
const $ = (id) => document.getElementById(id);

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

$('scriptFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (f) $('scriptText').value = await f.text();
});

async function refreshMeta() {
  const res = await fetch('/api/meta');
  const data = await res.json();
  $('music').innerHTML = data.music.map((m) => '<option value="' + m + '">' + m + '</option>').join('');
  $('episodes').innerHTML = data.episodes.length
    ? '<span style="color:var(--muted);font-size:12px">Saved episodes: </span>' +
      data.episodes.map((ep) => '<span class="pill" onclick="selectEpisode(\\'' + ep.slug + '\\')">' + ep.slug + ' (' + ep.chapters.length + ' ch)</span>').join('')
    : '';
}

async function selectEpisode(slug) {
  $('slug').value = slug;
  await loadTodos(slug);
}

async function loadTodos(slug) {
  if (!slug) return;
  const res = await fetch('/api/todos?slug=' + encodeURIComponent(slug));
  const data = await res.json();
  if (!data.rows.length) {
    $('todoBody').innerHTML = '<tr><td colspan="5" style="color:var(--muted)">No IMAGE_TODO.md found for ' + slug + '</td></tr>';
    return;
  }
  $('todoBody').innerHTML = data.rows.map((r) =>
    '<tr>' +
      '<td>' + r.chapter + '</td>' +
      '<td class="' + (r.exists ? 'ok' : 'miss') + '">' + (r.exists ? 'READY' : 'MISSING') + '</td>' +
      '<td><code>' + r.filename + '</code></td>' +
      '<td><b>' + r.imageNeeded + '</b><br/><span style="color:var(--muted)">' + r.spokenLine + '</span></td>' +
      '<td><input type="file" accept="image/*" onchange="uploadSlotImage(\\'' + r.filename + '\\', this.files[0])" /></td>' +
    '</tr>'
  ).join('');
}

async function uploadSlotImage(targetPath, file) {
  if (!file) return;
  const base64 = await readFileBase64(file);
  const res = await fetch('/api/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetPath, imageBase64: base64, originalName: file.name }),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Upload failed');
  await loadTodos($('slug').value.trim());
}

async function buildBlueprint() {
  const slug = $('slug').value.trim();
  const scriptText = $('scriptText').value.trim();
  const audioFile = $('audioFile').files[0];
  if (!slug || !scriptText || !audioFile) {
    return alert('Please provide Episode Slug, Script, and a Voiceover Audio file.');
  }
  const audioBase64 = await readFileBase64(audioFile);
  const srtFile = $('srtFile').files[0];
  const srtText = srtFile ? await srtFile.text() : '';
  const res = await fetch('/api/blueprint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      slug,
      scriptText,
      musicTrack: $('music').value,
      audioName: audioFile.name,
      audioBase64,
      srtText,
    }),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Failed');
  await refreshMeta();
  await loadTodos(data.manifest.slug);
}

async function autoFetchImages() {
  const slug = $('slug').value.trim();
  if (!slug) return alert('Enter an episode slug first.');
  const res = await fetch('/api/fetch-images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug }),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Failed');
  await loadTodos(slug);
}

async function openStudio() {
  const res = await fetch('/api/open-studio', { method: 'POST' });
  const data = await res.json();
  if (data.url) window.open(data.url, '_blank');
}

async function renderEpisode() {
  const slug = $('slug').value.trim();
  if (!slug) return alert('Enter an episode slug first.');
  const res = await fetch('/api/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug }),
  });
  const data = await res.json();
  if (!res.ok) alert(data.error || 'Failed');
}

setInterval(async () => {
  try {
    const res = await fetch('/api/logs');
    const data = await res.json();
    $('logs').textContent = (data.logs || []).join('\\n') || 'Ready.';
    $('logs').scrollTop = $('logs').scrollHeight;
  } catch {}
}, 1500);

refreshMeta();
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    if (req.method === 'GET' && urlObj.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(HTML);
    }
    if (req.method === 'GET' && urlObj.pathname === '/api/meta') {
      return sendJson(res, 200, { music: listMusicOptions(), episodes: listEpisodes() });
    }
    if (req.method === 'GET' && urlObj.pathname === '/api/todos') {
      const slug = urlObj.searchParams.get('slug') || '';
      return sendJson(res, 200, { rows: parseTodoRows(slug) });
    }
    if (req.method === 'GET' && urlObj.pathname === '/api/logs') {
      return sendJson(res, 200, { logs: activeLogs, running: Boolean(activeJob) });
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/blueprint') {
      const body = await readJsonBody(req);
      const slug = slugify(body.slug);
      const epAudioDir = path.join(ROOT_DIR, 'public', 'audio', slug);
      ensureDir(epAudioDir);
      const ext = path.extname(body.audioName || '.mp3') || '.mp3';
      const rawAudioPath = path.join(epAudioDir, `uploaded-voiceover${ext}`);
      fs.writeFileSync(rawAudioPath, Buffer.from(body.audioBase64, 'base64'));
      let srtPath;
      if (body.srtText && body.srtText.trim()) {
        srtPath = path.join(epAudioDir, 'uploaded.srt');
        fs.writeFileSync(srtPath, body.srtText, 'utf8');
      }
      pushLog(`Building blueprint for "${slug}"...`);
      const manifest = await generateBlueprint({
        slug,
        scriptText: body.scriptText,
        audioPath: rawAudioPath,
        srtPath,
        musicTrack: body.musicTrack,
      });
      pushLog(`Blueprint ready: ${manifest.chapters.length} chapter(s), ${manifest.totalDurationSec}s.`);
      return sendJson(res, 200, { manifest });
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/fetch-images') {
      const body = await readJsonBody(req);
      const slug = slugify(body.slug);
      pushLog(`Auto-fetching Wikimedia images for "${slug}"...`);
      const result = await fetchImagesFromTodo({ slug });
      pushLog(`Images done: ${result.fetched} ready, ${result.failed} missing.`);
      return sendJson(res, 200, result);
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/upload-image') {
      const body = await readJsonBody(req);
      const absTarget = path.resolve(ROOT_DIR, body.targetPath);
      if (!absTarget.startsWith(path.join(ROOT_DIR, 'public', 'images'))) {
        return sendJson(res, 400, { error: 'Invalid target image path' });
      }
      ensureDir(path.dirname(absTarget));
      const tmpExt = path.extname(body.originalName || '.png') || '.png';
      const tmpFile = `${absTarget}.upload${tmpExt}`;
      fs.writeFileSync(tmpFile, Buffer.from(body.imageBase64, 'base64'));
      try {
        await runCmd('ffmpeg', ['-y', '-i', tmpFile, '-vf', "scale='min(1400,iw)':-2", '-q:v', '2', absTarget]);
      } finally {
        fs.rmSync(tmpFile, { force: true });
      }
      pushLog(`Uploaded & converted: ${body.targetPath}`);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/open-studio') {
      if (!studioProc || studioProc.killed) {
        pushLog('Starting Remotion Studio on http://localhost:3000 ...');
        studioProc = spawn('cmd.exe', ['/c', 'npm.cmd', 'run', 'dev'], { cwd: ROOT_DIR, stdio: 'ignore' });
      }
      return sendJson(res, 200, { url: 'http://localhost:3000' });
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/render') {
      if (activeJob) return sendJson(res, 409, { error: 'A render job is already running.' });
      const body = await readJsonBody(req);
      const slug = slugify(body.slug);
      pushLog(`Starting 2-min chapter render + FFmpeg stitch for "${slug}"...`);
      activeJob = spawn(process.execPath, ['scripts/render-episode.mjs', '--episode', slug], { cwd: ROOT_DIR });
      activeJob.stdout.on('data', (d) => d.toString().split(/\r?\n/).filter(Boolean).forEach(pushLog));
      activeJob.stderr.on('data', (d) => d.toString().split(/\r?\n/).filter(Boolean).forEach(pushLog));
      activeJob.on('exit', (code) => {
        pushLog(code === 0 ? `DONE! Final video saved at out/${slug}-final.mp4` : `Render exited with code ${code}`);
        activeJob = null;
      });
      return sendJson(res, 200, { started: true });
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    pushLog(`ERROR: ${err.message}`);
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`\nDocumentary Studio UI running at: http://localhost:${PORT}\n`);
});
