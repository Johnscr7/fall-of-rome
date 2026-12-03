import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './lib/env.mjs';
import { renderEpisode } from './render-episode.mjs';

const args = process.argv.slice(2);
const epIdx = args.indexOf('--episodes');
const fileIdx = args.indexOf('--file');
const concIdx = args.indexOf('--concurrency');
const concurrency = concIdx !== -1 ? Number(args[concIdx + 1]) : undefined;

let episodes = [];
if (epIdx !== -1 && args[epIdx + 1]) {
  episodes = args[epIdx + 1].split(',').map((s) => s.trim()).filter(Boolean);
} else {
  const queuePath = path.resolve(ROOT_DIR, fileIdx !== -1 && args[fileIdx + 1] ? args[fileIdx + 1] : 'batch-tasks.json');
  if (!fs.existsSync(queuePath)) {
    fs.writeFileSync(queuePath, JSON.stringify(['fall-of-rome'], null, 2) + '\n', 'utf8');
    console.log(`Created sample ${path.basename(queuePath)}. Add your episode slugs and run again.`);
    process.exit(0);
  }
  episodes = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
}

const results = [];
for (const ep of episodes) {
  const slug = typeof ep === 'string' ? ep : ep.slug || ep.episode;
  if (!slug) continue;
  console.log(`\n=== BATCH RENDER: ${slug} ===`);
  try {
    const res = await renderEpisode({ episode: slug, concurrency });
    results.push({ slug, status: 'OK', output: res.finalMp4 });
  } catch (err) {
    console.error(`FAILED ${slug}: ${err.message}`);
    results.push({ slug, status: 'FAILED', error: err.message });
  }
}

console.log('\n=== BATCH SUMMARY ===');
for (const r of results) {
  console.log(`${r.status.padEnd(6)} | ${r.slug} -> ${r.output || r.error}`);
}
