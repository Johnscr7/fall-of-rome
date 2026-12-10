# Local Historical Documentary Engine

## Operating rules
- Use only local, zero-paid-key workflows. Do not add, require, or prompt for paid or login-gated media, TTS, or research services.
- On Windows use `npm.cmd` and `npx.cmd`; on Linux use `npm` and `npx`. Keep scripts cross-platform.
- Do not read `node_modules/`, `package-lock.json`, `.whisper/`, `out/`, or `build/`.
- Store episode plans and review material as JSON. Each episode has one storyboard review checkpoint; do not generate per-step Markdown checklists.
- Keep media paths in JSON relative to `public/` and use forward slashes.

## Pipeline
- `ui/server.mjs` is the active local UI (`npm.cmd run studio-ui`, port 3001). It accepts a script and optional voiceover, generates local Kokoro audio, and supports local Whisper.cpp transcription.
- `scripts/generate-blueprint.mjs` creates chapter JSON and a storyboard manifest using `scripts/lib/scene-router.mjs`; choose a visual format and a niche (`general`, `military`, `geopolitical`, `biography`, `political`, or `economy`) to guide per-scene routing.
- `scripts/kokoro-tts.mjs` and `scripts/process-voiceover.mjs` provide local TTS and Whisper.cpp transcription.
- `scripts/render-episode.mjs` renders short chapters separately and stitches them with FFmpeg.
- `scripts/fetch-images.mjs` accepts only a verified numeric Wikimedia Commons file-page ID; never search or guess assets from script keywords.
- `assets-license.json` is the authority for renderable media. Only verified Public Domain, CC0, or self-made assets with a source URL and attribution may render.

## Visual direction
- Rotate between historical parchment maps and charts, 2.5D parallax paintings, tactical/empire maps, cinematic scenes, and selective evidence-board/collage layouts.
- Keep historical maps and charts on vellum with sepia ink, crimson, antique gold, and serif typography. Limit Vox collage to 15% of beats.
- Do not create stickman characters unless the episode explicitly selects that format. Avoid placeholder artifact models and modern SaaS styling.
- Prefer code-built visuals and verified licensed archival media; AI-generated media is optional and must be manually synced before rendering.

## Muse/Linux synchronization
- Muse runs on Linux; use `npm`/`npx` there and keep asset paths slash-separated in JSON.
- For manually generated assets, place them under `public/images/<slug>/` or `public/videos/<slug>/`, then run `node scripts/sync-media.mjs --episode <slug>` and `npx tsc --noEmit`.
- Never treat an uploaded/generated asset as licensed automatically; verify its license and record it in `assets-license.json` before rendering.

## Verification
- Run `npm.cmd run lint` and `npx.cmd tsc --noEmit` on Windows.
- For a still-image check, use `npx.cmd remotion still` with the target composition. Render full videos only when explicitly requested.
