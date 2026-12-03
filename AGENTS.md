# Vox-Style History Documentary Engine (Credit-Saving Agent Guide)

## Rules & Environment
- OS: Windows PowerShell. ALWAYS run `npm.cmd` and `npx.cmd` (never `npm` or `npx`).
- Zero paid API keys: never add OpenAI/ElevenLabs/Gemini requirements.
- Save tokens: NEVER read `node_modules/`, `package-lock.json`, `.whisper/`, or `out/`.
- Verify edits with `npx.cmd tsc --noEmit` and `npx.cmd remotion still` before full MP4 renders.

## Pipeline Map
- `ui/server.mjs` (`npm.cmd run studio-ui` on `http://localhost:3001`): User uploads script + voiceover (local Whisper.cpp 1.5.5).
- `scripts/generate-blueprint.mjs` + `scripts/lib/story-director.mjs`: Splits 8-10 min episodes into ~2-min chapters, syncs keyframes/SFX, outputs `src/data/<slug>/chapter-*.json` + `IMAGE_TODO.md`.
- `scripts/fetch-images.mjs`: Fetches Wikimedia/Wikipedia images (`--todo <slug>`), converts to `<=1400px` `.jpg`.
- `scripts/render-episode.mjs`: Bundles once, renders 2-min chapters (`DocumentaryChapter`), stitches `out/<slug>-final.mp4` via FFmpeg.
- `scripts/batch-render.mjs`: Sequential overnight batch renderer (`batch-tasks.json`).
- Core visual components: `src/DocumentaryEngine.tsx`, `src/components/EvidenceKit.tsx`, `src/components/ThreeDScenes.tsx`, `src/components/RealGeoMap.tsx`, `src/components/GeoMap.tsx`, `src/components/DocCinemaOverlay.tsx`, `src/components/CaptionsOverlay.tsx`.
- Skills installed in `.agents/skills/`: `history-script-writer`, `remotion-*`, `threejs-*`, `motion-design`, `map-animation`, `chart-animation`, `kinetic-typography`, `hyperframes`, `ffmpeg-skill`.

## Visual Style Bible
- Vox / Dark Evidence-Board hybrid: `#1e1a16` dark archive canvas, `#eae2cf` aged paper, `#c62828` crimson accents (pushpins, marker circles, red yarn, slammed stamps), `#f7d002` Vox highlights.
- Snappy 14-16 frame `easeInOutQuint` whip-pans with 6-frame J-cut SFX lead, zero static holds >2.5s.

## Cloud Agent (Muse AI Linux VM) Sync Contract
- You may be running inside a Linux cloud VM clone of this repo, NOT the user's Windows PC.
- Platform commands: Use `npm` / `npx` on Linux; the user's Windows PC uses `npm.cmd` / `npx.cmd`.
- ALWAYS use forward slashes (`/`) in JSON asset paths (e.g. `images/slug/pic.jpg`, `videos/slug/clip.mp4`), never backslashes.
- After generating images (`public/images/<slug>/`) or AI videos (`public/videos/<slug>/`), run `node scripts/sync-media.mjs --episode <slug>` and `npx tsc --noEmit`, then commit and push your changes back to GitHub so the user can pull and render locally.

## Updated Visual Rules (No Modern Tech UI / No Wikimedia Guesswork)
- Do NOT run Wikimedia search (`fetch-images.mjs`) when Muse AI is generating episode assets.
- Do NOT spawn stickman NPCs unless requested.
- Prefer `parallaxPainting` (2.5D depth parallax with `badgeText` crimson+gold callouts), `aiVideo`, `mapHud`, `paintingChart`, `empireCollage`, `tacticalBattle`, and sparse `voxPaper` (`<=15%`).

## Updated Visual Rules (No Modern Tech UI / No Wikimedia Guesswork)
- Do NOT run Wikimedia search (`fetch-images.mjs`) when Muse AI is generating episode assets.
- Do NOT spawn stickman NPCs unless requested.
- Prefer `parallaxPainting` (2.5D depth parallax with `badgeText` crimson+gold callouts), `aiVideo`, `mapHud`, `paintingChart`, `empireCollage`, `tacticalBattle`, and sparse `voxPaper` (`<=15%`).

## Updated Visual Rules (No Modern Tech UI / No Wikimedia Guesswork)
- Do NOT run Wikimedia search (`fetch-images.mjs`) when Muse AI is generating episode assets.
- Do NOT spawn stickman NPCs unless requested.
- Prefer `parallaxPainting` (2.5D depth parallax with `badgeText` crimson+gold callouts), `aiVideo`, `mapHud`, `paintingChart`, `empireCollage`, `tacticalBattle`, and sparse `voxPaper` (`<=15%`).
