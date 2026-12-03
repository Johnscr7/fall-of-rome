'use strict';

function generateSlug(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMarkdown(escapedText) {
  return escapedText
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function parseTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = parseTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function renderMarkdown(md) {
  if (!md) return '';
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableRow(lines[i]));
        i++;
      }

      const thead =
        '<thead><tr>' +
        headers.map((h) => `<th>${formatInlineMarkdown(escapeHtml(h))}</th>`).join('') +
        '</tr></thead>';
      const tbody =
        '<tbody>' +
        rows
          .map(
            (row) =>
              '<tr>' +
              headers
                .map((_, idx) => `<td>${formatInlineMarkdown(escapeHtml(row[idx] ?? ''))}</td>`)
                .join('') +
              '</tr>'
          )
          .join('') +
        '</tbody>';

      html.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const tag = level === 1 ? 'h3' : 'h4';
      html.push(`<${tag}>${formatInlineMarkdown(escapeHtml(headingMatch[2]))}</${tag}>`);
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^[-*]\s+/, '');
        items.push(`<li>${formatInlineMarkdown(escapeHtml(content))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,6}\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(formatInlineMarkdown(escapeHtml(lines[i].trim())));
      i++;
    }
    html.push(`<p>${paraLines.join('<br>')}</p>`);
  }

  return html.join('\n');
}

async function streamSSE(url, body, logEl, onEvent) {
  logEl.hidden = false;
  logEl.textContent = '';

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const errBody = await res.text();
      if (errBody) errMsg = errBody;
    } catch {
      // Ignore
    }
    logEl.textContent += `Error: ${errMsg}\n`;
    throw new Error(errMsg);
  }

  if (!res.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = null;
  let hadDone = false;
  let hadError = false;

  const appendLog = (text) => {
    logEl.textContent += text + '\n';
    logEl.scrollTop = logEl.scrollHeight;
  };

  const processLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, '');
    if (line === '') {
      currentEvent = null;
      return;
    }
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (!line.startsWith('data:')) return;

    const payload = line.slice(5).trimStart();
    if (!payload) return;

    let msg = null;
    try {
      msg = JSON.parse(payload);
    } catch {
      msg = { type: currentEvent || 'log', text: payload };
    }

    const eventType = msg.type || currentEvent || 'log';
    if (eventType === 'log') {
      const text = msg.text ?? msg.message ?? '';
      if (text !== '') appendLog(text);
    } else if (eventType === 'error') {
      hadError = true;
      const errText = msg.text ?? msg.error ?? msg.message ?? 'Unknown error';
      appendLog(`ERROR: ${errText}`);
    } else if (eventType === 'done') {
      hadDone = true;
      if (typeof msg.code === 'number' && msg.code !== 0) hadError = true;
      if (msg.text || msg.message) {
        appendLog(msg.text || msg.message);
      }
    }

    if (typeof onEvent === 'function') {
      onEvent({ ...msg, type: eventType });
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      processLine(line);
    }
  }

  if (buffer.trim()) {
    processLine(buffer);
  }

  return { hadDone, hadError };
}

function setStatus(el, message, state = 'neutral') {
  el.textContent = message;
  el.classList.remove('success', 'error');
  if (state === 'success' || state === 'error') {
    el.classList.add(state);
  }
}

function setupDropZone(dropZone, fileInput, onFile) {
  dropZone.addEventListener('click', (e) => {
    if (e.target !== fileInput) {
      fileInput.click();
    }
  });

  ['dragenter', 'dragover'].forEach((evtName) => {
    dropZone.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    dropZone.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('dragover');
    });
  });

  dropZone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) onFile(file);
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) onFile(file);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const titleInput = document.getElementById('title-input');
  const slugPreview = document.getElementById('slug-preview');
  const formatSelect = document.getElementById('format-select');
  const nicheSelect = document.getElementById('niche-select');

  const scriptDrop = document.getElementById('script-drop');
  const scriptFileInput = document.getElementById('script-file');
  const scriptText = document.getElementById('script-text');
  const scriptStats = document.getElementById('script-stats');

  const voDrop = document.getElementById('vo-drop');
  const voFileInput = document.getElementById('vo-file');
  const voStatus = document.getElementById('vo-status');
  const kokoroVoice = document.getElementById('kokoro-voice');
  const kokoroBtn = document.getElementById('kokoro-tts-btn');
  const kokoroStatus = document.getElementById('kokoro-status');
  const kokoroLog = document.getElementById('kokoro-log');

  const srtFileInput = document.getElementById('srt-file');
  const srtStatus = document.getElementById('srt-status');

  const whisperToggle = document.getElementById('whisper-toggle');
  const whisperSetupBtn = document.getElementById('whisper-setup-btn');
  const whisperStatusEl = document.getElementById('whisper-status');
  const whisperLog = document.getElementById('whisper-log');

  const musicList = document.getElementById('music-list');
  const generateBtn = document.getElementById('generate-btn');
  const generateLog = document.getElementById('generate-log');

  const resultsSection = document.getElementById('results-section');
  const storyboardView = document.getElementById('storyboard-view');
  const storyboardStatus = document.getElementById('storyboard-status');
  const approveStoryboardBtn = document.getElementById('approve-storyboard-btn');
  const renderSection = document.getElementById('render-section');
  const previewBtn = document.getElementById('preview-btn');
  const renderBtn = document.getElementById('render-btn');
  const renderLog = document.getElementById('render-log');

  const episodeList = document.getElementById('episode-list');

  let voUploaded = false;
  let uploadedVoSlug = '';
  let lastVoFile = null;
  let lastSrtFile = null;
  let uploadedSrtSlug = '';
  let activeEpisodeSlug = '';
  let ttsSlug = '';
  let ttsScriptText = '';
  let storyboardApproved = false;
  let storyboardData = null;
  let isBusy = false;

  const SFX_ROLES = [
    { key: 'whoosh', label: 'Camera Whip-Pan / Map Transition' },
    { key: 'shutter', label: 'Polaroid Reveal' },
    { key: 'typing', label: 'Typewriter Labels' },
    { key: 'stamp', label: 'Rubber Stamps' },
    { key: 'click', label: 'Index Cards' },
    { key: 'scribble', label: 'Red Marker Circles' },
    { key: 'gears', label: 'Odometers / mechanical transitions' },
    { key: 'riser', label: 'Chapter Outro Riser' },
  ];

  const getSlug = () => generateSlug(titleInput.value);

  function updateGenerateButton() {
    const hasTitle = Boolean(titleInput.value.trim()) && Boolean(getSlug());
    const hasScript = scriptText.value.trim().length > 0;
    if (ttsSlug && ttsSlug !== getSlug()) {
      voUploaded = false;
      ttsSlug = '';
      ttsScriptText = '';
      setStatus(voStatus, 'Title changed after synthesis. Generate the local voiceover again.');
    }
    generateBtn.disabled = isBusy || !(hasTitle && hasScript && voUploaded);
  }

  function updateScriptStats() {
    const trimmed = scriptText.value.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const mins = words === 0 ? 0 : Math.max(1, Math.round(words / 150));
    scriptStats.textContent = `${words} words · ~${mins} min`;
    if (ttsScriptText && trimmed !== ttsScriptText) {
      voUploaded = false;
      ttsSlug = '';
      ttsScriptText = '';
      setStatus(voStatus, 'Script changed after synthesis. Generate the local voiceover again.');
    }
    updateGenerateButton();
  }

  async function uploadAsset(slug, type, file, filename) {
    const formData = new FormData();
    formData.append('slug', slug);
    formData.append('type', type);
    if (filename) {
      formData.append('file', file, filename);
    } else {
      formData.append('file', file);
    }

    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const rawText = await res.text();
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { message: rawText };
    }
    if (!res.ok || data.error) {
      throw new Error(data.error || data.message || `Upload failed (${res.status})`);
    }
    return data;
  }

  async function handleVoiceoverFile(file) {
    const slug = getSlug();
    if (!slug) {
      setStatus(voStatus, 'Please enter an episode title before uploading voiceover.', 'error');
      voFileInput.value = '';
      return;
    }

    setStatus(voStatus, `Uploading ${file.name}...`);
    try {
      const data = await uploadAsset(slug, 'voiceover', file);
      voUploaded = true;
      uploadedVoSlug = slug;
      lastVoFile = file;
      setStatus(voStatus, `Uploaded voiceover: ${data.filename || file.name}`, 'success');
    } catch (err) {
      voUploaded = false;
      setStatus(voStatus, `Voiceover upload failed: ${err.message}`, 'error');
    } finally {
      updateGenerateButton();
    }
  }

  async function handleSrtFile(file) {
    const slug = getSlug();
    if (!slug) {
      setStatus(srtStatus, 'Please enter an episode title before uploading subtitles.', 'error');
      srtFileInput.value = '';
      return;
    }

    setStatus(srtStatus, `Uploading ${file.name}...`);
    try {
      const data = await uploadAsset(slug, 'srt', file);
      uploadedSrtSlug = slug;
      lastSrtFile = file;
      setStatus(srtStatus, `Uploaded subtitles: ${data.filename || file.name}`, 'success');
    } catch (err) {
      setStatus(srtStatus, `SRT upload failed: ${err.message}`, 'error');
    }
  }

  async function handleScriptFile(file) {
    try {
      scriptText.value = await file.text();
      updateScriptStats();
    } catch (err) {
      alert(`Failed to read script file: ${err.message}`);
    }
  }

  async function checkWhisperStatus() {
    try {
      const res = await fetch('/api/whisper-status');
      const data = await res.json();
      if (data.ready) {
        setStatus(whisperStatusEl, `Local Whisper.cpp ready (${data.model}, v${data.version})`, 'success');
        whisperToggle.checked = true;
      } else {
        setStatus(
          whisperStatusEl,
          `Whisper.cpp not downloaded yet (${data.model}). Without .srt, proportional fallback will run unless enabled.`
        );
      }
    } catch {
      setStatus(whisperStatusEl, 'Unable to check Whisper status.');
    }
  }

  async function loadAudioFiles() {
    try {
      const res = await fetch('/api/audio-files');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const catalog = data.catalog || {};
      const musicTracks = Array.isArray(catalog.music) ? catalog.music : [];

      musicList.innerHTML = '';

      // Background Music Picker
      const musicGroup = document.createElement('div');
      musicGroup.className = 'audio-group';
      const musicHeading = document.createElement('h3');
      musicHeading.textContent = 'Background Music Track';
      musicHeading.style.fontSize = '1rem';
      musicHeading.style.marginBottom = '10px';
      musicGroup.appendChild(musicHeading);

      const addMusicRadio = (val, labelText, checked) => {
        const label = document.createElement('label');
        label.style.cssText = 'display:flex;align-items:center;gap:10px;font-weight:400;cursor:pointer;margin-bottom:8px;';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'music';
        radio.value = val;
        radio.checked = checked;
        radio.style.cssText = 'width:auto;margin:0;';
        const span = document.createElement('span');
        span.textContent = labelText;
        label.appendChild(radio);
        label.appendChild(span);
        musicGroup.appendChild(label);
      };

      musicTracks.forEach((t, idx) => {
        const dur = typeof t.durationSec === 'number' ? ` (${Math.round(t.durationSec)}s)` : '';
        addMusicRadio(t.file, `${t.name}${dur}`, idx === 0);
      });
      addMusicRadio('none', 'No Background Music', musicTracks.length === 0);
      musicList.appendChild(musicGroup);

      // SFX Toggles & Assignments
      const sfxGroup = document.createElement('div');
      sfxGroup.className = 'audio-group';
      sfxGroup.style.marginTop = '22px';
      const sfxHeading = document.createElement('h3');
      sfxHeading.textContent = 'SFX Triggers (Toggle & Assign)';
      sfxHeading.style.fontSize = '1rem';
      sfxHeading.style.marginBottom = '10px';
      sfxGroup.appendChild(sfxHeading);

      const sfxPool = Object.entries(catalog)
        .filter(([k]) => k !== 'music')
        .flatMap(([, list]) => (Array.isArray(list) ? list : []));
      for (const role of SFX_ROLES) {
        const row = document.createElement('div');
        row.style.cssText =
          'display:grid;grid-template-columns:minmax(210px,1fr) minmax(200px,1fr);gap:12px;align-items:center;margin-bottom:8px;';

        const checkLabel = document.createElement('label');
        checkLabel.style.cssText = 'display:flex;align-items:center;gap:8px;font-weight:400;cursor:pointer;margin:0;';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        cb.dataset.sfxEnable = role.key;
        cb.style.cssText = 'width:auto;margin:0;';
        const span = document.createElement('span');
        span.textContent = role.label;
        checkLabel.appendChild(cb);
        checkLabel.appendChild(span);

        const sel = document.createElement('select');
        sel.dataset.sfxSelect = role.key;
        const autoOpt = document.createElement('option');
        const preferred = (catalog[role.key] || [])[0];
        autoOpt.value = '';
        autoOpt.textContent = preferred ? `Auto-rotate (${preferred.name})` : 'Auto-select';
        sel.appendChild(autoOpt);

        const roleFiles = [...(catalog[role.key] || []), ...sfxPool.filter((f) => !(catalog[role.key] || []).some((r) => r.file === f.file))];
        roleFiles.forEach((f) => {
          const opt = document.createElement('option');
          opt.value = f.file;
          opt.textContent = `${f.name} (${f.durationSec ?? '?'}s)`;
          sel.appendChild(opt);
        });

        cb.addEventListener('change', () => {
          sel.disabled = !cb.checked;
        });

        row.appendChild(checkLabel);
        row.appendChild(sel);
        sfxGroup.appendChild(row);
      }

      musicList.appendChild(sfxGroup);
    } catch (err) {
      musicList.innerHTML = `<p class="status error">Failed to load audio files: ${escapeHtml(err.message)}</p>`;
    }
  }

  function collectSfxConfig() {
    const enabledCategories = {};
    const categoryFiles = {};
    document.querySelectorAll('[data-sfx-enable]').forEach((cb) => {
      enabledCategories[cb.dataset.sfxEnable] = Boolean(cb.checked);
    });
    document.querySelectorAll('[data-sfx-select]').forEach((sel) => {
      if (sel.value) {
        categoryFiles[sel.dataset.sfxSelect] = sel.value;
      }
    });
    return { enabledCategories, categoryFiles };
  }

  function renderStoryboard(data) {
    storyboardData = data;
    storyboardApproved = false;
    renderBtn.disabled = true;
    approveStoryboardBtn.disabled = false;
    if (formatSelect.querySelector(`option[value="${data.format}"]`)) formatSelect.value = data.format;
    if (nicheSelect.querySelector(`option[value="${data.niche}"]`)) nicheSelect.value = data.niche;
    const chapters = Array.isArray(data.chapters) ? data.chapters : [];
    storyboardView.innerHTML = `
      <p><strong>${escapeHtml(data.title || data.slug)}</strong> · ${escapeHtml(data.format || 'balanced')} · ${escapeHtml(data.niche || 'general')} · ${chapters.length} chapter(s)</p>
      ${chapters.map((chapter) => `
        <section class="storyboard-chapter">
          <h3>${escapeHtml(chapter.title || `Chapter ${chapter.chapter}`)}</h3>
          <small>${escapeHtml(String(chapter.durationSeconds ?? ''))} seconds</small>
          <ul>${(chapter.scenes || []).map((scene) => `
            <li><strong>${escapeHtml(scene.type)}</strong> · ${escapeHtml(scene.startSeconds)}s · ${escapeHtml(scene.title || 'Untitled visual')}</li>
          `).join('')}</ul>
        </section>
      `).join('')}
    `;
    setStatus(storyboardStatus, 'Review the scene order and visual formats before approving the storyboard.');
  }

  async function loadStoryboard(slug) {
    const res = await fetch(`/api/storyboard/${encodeURIComponent(slug)}`);
    if (!res.ok) throw new Error(`Failed to load storyboard (${res.status})`);
    renderStoryboard(await res.json());
  }

  async function loadKokoroVoices() {
    const res = await fetch('/api/tts-voices');
    if (!res.ok) throw new Error(`Failed to load Kokoro voices (${res.status})`);
    const voices = await res.json();
    kokoroVoice.replaceChildren(...voices.map((voice) => {
      const option = document.createElement('option');
      option.value = voice.id;
      option.textContent = voice.label;
      return option;
    }));
  }

  async function loadEpisodeIntoView(slug) {
    activeEpisodeSlug = slug;
    titleInput.value = slug;
    slugPreview.textContent = slug;
    try {
      await loadStoryboard(slug);
      resultsSection.hidden = false;
      renderSection.hidden = false;
    } catch {
      storyboardData = null;
      renderBtn.disabled = true;
      approveStoryboardBtn.disabled = true;
      resultsSection.hidden = true;
    }
  }

  async function loadEpisodes() {
    try {
      const res = await fetch('/api/episodes');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const episodes = Array.isArray(data) ? data : data.episodes || [];

      if (episodes.length === 0) {
        episodeList.innerHTML = '<p class="muted">No episodes found</p>';
        return;
      }

      episodeList.innerHTML = episodes
        .map((ep) => {
          const slug = ep.slug || 'unknown';
          const title = ep.title || slug;
          const chapterCount = Array.isArray(ep.chapters) ? ep.chapters.length : 0;
          const dateLabel = ep.createdAt ? new Date(ep.createdAt).toLocaleDateString() : 'Unknown date';
          return `
            <div class="episode-card" data-load-slug="${escapeHtml(slug)}" style="cursor:pointer;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                <strong>${escapeHtml(title)}</strong>
                <small>${escapeHtml(dateLabel)}</small>
              </div>
              <div style="margin-top:6px; display:flex; gap:12px; align-items:center; flex-wrap:wrap;">
                <code>${escapeHtml(slug)}</code>
                <small>${escapeHtml(String(chapterCount))} chapter${chapterCount === 1 ? '' : 's'}</small>
              </div>
            </div>
          `;
        })
        .join('');

      episodeList.querySelectorAll('[data-load-slug]').forEach((el) => {
        el.addEventListener('click', () => loadEpisodeIntoView(el.dataset.loadSlug));
      });
    } catch (err) {
      episodeList.innerHTML = `<p class="status error">Failed to load episodes: ${escapeHtml(err.message)}</p>`;
    }
  }

  titleInput.addEventListener('input', () => {
    const slug = getSlug();
    slugPreview.textContent = slug || '-';
    updateGenerateButton();
  });

  approveStoryboardBtn.addEventListener('click', () => {
    if (!storyboardData) return;
    storyboardApproved = true;
    approveStoryboardBtn.disabled = true;
    renderBtn.disabled = false;
    setStatus(storyboardStatus, 'Storyboard approved. Rendering is now enabled.', 'success');
  });

  kokoroBtn.addEventListener('click', async () => {
    const slug = getSlug();
    const text = scriptText.value.trim();
    if (!slug || !text) {
      setStatus(kokoroStatus, 'Enter an episode title and script before generating voiceover.', 'error');
      return;
    }
    kokoroBtn.disabled = true;
    generateLog.hidden = true;
    try {
      const { hadDone, hadError } = await streamSSE(
        '/api/tts',
        { slug, scriptText: text, voice: kokoroVoice.value },
        kokoroLog
      );
      if (!hadDone || hadError) throw new Error('Kokoro synthesis failed; see the log above.');
      voUploaded = true;
      uploadedVoSlug = slug;
      lastVoFile = null;
      ttsSlug = slug;
      ttsScriptText = text;
      setStatus(voStatus, 'Locally generated Kokoro voiceover is ready and licensed as self-made.', 'success');
      setStatus(kokoroStatus, 'Voiceover synthesized locally and mastered to -14 LUFS.', 'success');
      updateGenerateButton();
    } catch (err) {
      setStatus(kokoroStatus, `Kokoro synthesis failed: ${err.message}`, 'error');
    } finally {
      kokoroBtn.disabled = false;
    }
  });

  setupDropZone(scriptDrop, scriptFileInput, handleScriptFile);
  scriptText.addEventListener('input', updateScriptStats);
  setupDropZone(voDrop, voFileInput, handleVoiceoverFile);

  srtFileInput.addEventListener('change', () => {
    const file = srtFileInput.files?.[0];
    if (file) handleSrtFile(file);
  });

  whisperSetupBtn.addEventListener('click', async () => {
    whisperSetupBtn.disabled = true;
    try {
      await streamSSE('/api/install-whisper', {}, whisperLog);
      await checkWhisperStatus();
    } catch (err) {
      setStatus(whisperStatusEl, `Whisper setup error: ${err.message}`, 'error');
    } finally {
      whisperSetupBtn.disabled = false;
    }
  });

  generateBtn.addEventListener('click', async () => {
    const slug = getSlug();
    if (!slug || !scriptText.value.trim() || !voUploaded) return;

    isBusy = true;
    updateGenerateButton();
    resultsSection.hidden = true;
    renderSection.hidden = true;

    try {
      generateLog.hidden = false;
      generateLog.textContent = 'Uploading script & voiceover...\n';

      if (lastVoFile && uploadedVoSlug !== slug) {
        await uploadAsset(slug, 'voiceover', lastVoFile);
        uploadedVoSlug = slug;
      }
      if (lastSrtFile && uploadedSrtSlug !== slug) {
        await uploadAsset(slug, 'srt', lastSrtFile);
        uploadedSrtSlug = slug;
      }

      const scriptBlob = new Blob([scriptText.value], { type: 'text/plain' });
      await uploadAsset(slug, 'script', scriptBlob, 'script.txt');

      const selectedMusic = document.querySelector('input[name="music"]:checked')?.value;
      const generatePayload = {
        slug,
        title: titleInput.value.trim(),
        format: formatSelect.value,
        niche: nicheSelect.value,
        sfxConfig: collectSfxConfig(),
        installWhisper: Boolean(whisperToggle.checked),
        ...(selectedMusic ? { music: selectedMusic } : {}),
      };

      const { hadDone, hadError } = await streamSSE('/api/generate', generatePayload, generateLog);
      if (hadDone && !hadError) {
        activeEpisodeSlug = slug;
        try {
          await loadStoryboard(slug);
        } catch (storyboardErr) {
          storyboardView.innerHTML = `<p class="status error">${escapeHtml(storyboardErr.message)}</p>`;
        }
        resultsSection.hidden = false;
        renderSection.hidden = false;
        await checkWhisperStatus();
        await loadEpisodes();
      }
    } catch (err) {
      generateLog.hidden = false;
      generateLog.textContent += `\nError: ${err.message}\n`;
    } finally {
      isBusy = false;
      updateGenerateButton();
    }
  });

  previewBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/open-studio', { method: 'POST' });
      const data = await res.json();
      if (data.url) window.open(data.url, '_blank');
    } catch {
      window.open('http://localhost:3000', '_blank');
    }
  });

  renderBtn.addEventListener('click', async () => {
    const slug = activeEpisodeSlug || getSlug();
    if (!slug) return;
    if (!storyboardApproved) {
      setStatus(storyboardStatus, 'Approve the storyboard before rendering.', 'error');
      return;
    }
    renderBtn.disabled = true;
    try {
      await streamSSE('/api/render', { slug }, renderLog);
    } catch (err) {
      renderLog.hidden = false;
      renderLog.textContent += `\nError: ${err.message}\n`;
    } finally {
      renderBtn.disabled = false;
    }
  });

  updateScriptStats();
  checkWhisperStatus();
  loadAudioFiles();
  loadKokoroVoices().catch((err) => setStatus(kokoroStatus, err.message, 'error'));
  loadEpisodes();
});
