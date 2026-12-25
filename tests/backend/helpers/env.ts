// Local stack values, read from `supabase status` at run time. Nothing is hard coded and the
// service role key never leaves the test process.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export const repoRoot = path.resolve(import.meta.dirname, '../../..');

interface Status {
  API_URL: string;
  ANON_KEY: string;
  SERVICE_ROLE_KEY: string;
  DB_URL: string;
  FUNCTIONS_URL: string;
  MAILPIT_URL: string;
}

function readStatus(): Status {
  const out = execFileSync('supabase', ['status', '-o', 'json'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out) as Status;
}

const status = readStatus();

export const env = {
  apiUrl: status.API_URL,
  anonKey: status.ANON_KEY,
  serviceRoleKey: status.SERVICE_ROLE_KEY,
  functionsUrl: status.FUNCTIONS_URL,
  /** Every mail the local Auth sends lands here. */
  mailpitUrl: status.MAILPIT_URL,
  /** postgres: owns the schema. Used to inspect the catalog and rows the API cannot read. */
  dbUrl: status.DB_URL,
  /** supabase_admin: superuser, used only to move timestamps back (triggers off for that session). */
  adminDbUrl: status.DB_URL.replace('postgres:postgres@', 'supabase_admin:postgres@'),
};
