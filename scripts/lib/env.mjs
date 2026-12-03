import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

export function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return {};
  const raw = fs.readFileSync(envPath, 'utf8');
  const parsed = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
  return parsed;
}

export function slugify(input) {
  return String(input || 'documentary')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'documentary';
}

export async function runCmd(command, args, opts = {}) {
  const { cwd = ROOT_DIR, maxBuffer = 20 * 1024 * 1024 } = opts;
  try {
    const res = await execFileAsync(command, args, { cwd, maxBuffer, windowsHide: true });
    return { stdout: res.stdout?.toString() ?? '', stderr: res.stderr?.toString() ?? '' };
  } catch (err) {
    const stderr = err.stderr?.toString() ?? '';
    const stdout = err.stdout?.toString() ?? '';
    const wrapped = new Error(`Command failed: ${command} ${args.join(' ')}\n${stderr || err.message}`);
    wrapped.stdout = stdout;
    wrapped.stderr = stderr;
    throw wrapped;
  }
}

export async function probeDurationSec(filePath) {
  const { stdout } = await runCmd('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const val = parseFloat(stdout.trim());
  return Number.isFinite(val) ? val : 0;
}

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}
