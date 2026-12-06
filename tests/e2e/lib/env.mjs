// Where the run points: the app's base URL, the out folder, and the local Supabase stack.
//
// The Supabase URL and anon key come from the environment or from .env.local, the same
// values the app uses. The database URL (only for moving request timestamps back, see
// ageRequests in done-means.mjs) is read at run time from `supabase status`; nothing secret
// is written to the repo.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** --name=value flags. */
export function parseArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (const a of argv) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    if (m) args[m[1]] = m[2] ?? true;
  }
  return args;
}

function readDotEnv(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

export function readEnv() {
  const file = readDotEnv(path.join(repoRoot, '.env.local'));
  const pick = (k) => process.env[k] || file[k] || '';
  const env = {
    supabaseUrl: pick('EXPO_PUBLIC_SUPABASE_URL').replace(/\/$/, ''),
    anonKey: pick('EXPO_PUBLIC_SUPABASE_ANON_KEY'),
    webUrl: pick('EXPO_PUBLIC_WEB_URL').replace(/\/$/, ''),
  };
  if (!env.supabaseUrl || !env.anonKey) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY must be set (environment or .env.local)');
  }
  return env;
}

/** The local stack's database URL from `supabase status`, or null when the CLI cannot say. */
export function localDbUrl() {
  try {
    const out = execFileSync('supabase', ['status', '-o', 'json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 30000,
    });
    return JSON.parse(out).DB_URL ?? null;
  } catch {
    return null;
  }
}

export function defaultOutDir(stamp) {
  return path.join(tmpdir(), `meshfolk-done-means-${stamp}`);
}
