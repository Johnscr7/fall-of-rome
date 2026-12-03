# Muse-First Historical Documentary Workflow (Zero Wikimedia Guesswork)

## Architecture Rules
1. **No Wikimedia Auto-Fetch Guesswork:** Never rely on random Wikipedia search results. Muse AI inspects `TIMECODED_SCRIPT.txt` (`(0:00) ... (0:05) ...`) and decides scene-by-scene whether each beat needs:
   - **Muse AI Video** (`public/videos/<slug>/chapter-N-scM.mp4`) -> `"type": "aiVideo"`
   - **Muse AI Historical Painting / Scene** (`public/images/<slug>/chN-bM.jpg`, optionally `-char.png` / `-fg.png` layers) -> `"type": "parallaxPainting"` (2.5D depth camera, `DEC 1799`-style crimson+gold badge, canvas/halftone grain) or `"type": "polaroid"`
   - **Historical Parchment Map / Ledger Chart** -> `"type": "mapHud"`, `"type": "empireCollage"`, `"type": "paintingChart"`, `"type": "tacticalBattle"`
   - **Vox Collage (Use Wisely <= 15% of beats, ONLY for stats/money/systems):** `"type": "voxPaper"` (`heroCircle` / `tornPaper` / `processFlow` / `voxMap`)
   - **No forced Stickman NPCs** unless the episode explicitly targets a stickman format.
2. **All Maps & Charts Must Be Historical:** Parchment/vellum (`#e6d7b8`), dark sepia ink (`#1f1812`), deep crimson (`#8b1e1e`), antique gold (`#c89b3c`), and serif headlines.

## Muse AI Cloud Prompt (Use for Any New Topic `<slug>`)
1. Pull `main` on the Linux VM (`git@github.com:Johnscr7/fall-of-rome.git`).
2. Read `src/data/<slug>/TIMECODED_SCRIPT.txt` and `chapter-*.json`.
3. Lock **ONE cohesive visual style** (rich dark historical oil-painting + parchment archive + subtle halftone grain, 16:9).
4. For every timecoded beat, decide whether to generate a Muse Image (`<=1400px` `.jpg` in `public/images/<slug>/`) or Muse Video (`.mp4` in `public/videos/<slug>/`), or use `parallaxPainting`, `mapHud`, `paintingChart`, `empireCollage`, `tacticalBattle`, `newspaper`, or sparse `voxPaper` (`<=15%`).
5. Run `node scripts/sync-media.mjs --episode <slug>` and `npx tsc --noEmit`, then commit and push to `main`.
