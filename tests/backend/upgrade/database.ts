// A version 1 database with people in it (old-rows.sql), for upgrade.test.ts: what the hosted project
// is when the migrations of version 2 arrive.
//
//   const old = await startOldDatabase({ name });   the ten migrations of version 1 and the rows
//   await old.migrate();                            every later file in supabase/migrations, in order
//   await old.as(3, 'select public.get_network() as a');   as person 3 of old-rows.sql, signed in
//   await old.stop();
//
// It is a Postgres of its own, in a container of its own (pg_cron runs in one database of a server
// only, so a second database beside the stack's would not do). The image and Supabase's own schemas,
// auth and realtime, come from the running stack, which is only read.
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { repoRoot } from '../helpers/env.ts';

const STACK_DB = 'supabase_db_meshfolk';
const migrations = path.join(repoRoot, 'supabase/migrations');
/** The last migration of version 1, which the hosted project has. */
const LAST_OLD = '20261206000200';

// Roles that a service of the stack creates when it first starts.
const ROLES = `
  create role supabase_realtime_admin nologin noinherit;
  grant anon, authenticated, service_role to supabase_realtime_admin with inherit false;
  create role supabase_functions_admin login noinherit createrole;
  grant supabase_functions_admin to postgres;`;

export interface OldDatabase {
  /** As postgres, who runs the migrations and owns the tables. */
  rows: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  /** One value, as a signed-in person: `sql` names it `a`. */
  as: <T>(person: number, sql: string, params?: unknown[]) => Promise<T>;
  /** Applies what came after version 1. An error names the file. */
  migrate: () => Promise<void>;
  stop: () => Promise<void>;
}

/** Person n of old-rows.sql, and everything else that is numbered there. */
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function docker(args: string[], input?: string): string {
  return execFileSync('docker', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
}

/** The schemas auth and realtime of the stack, without what our own migrations add to them. */
function supabaseSchemas(): string {
  const dump = docker(['exec', STACK_DB, 'pg_dump', '-U', 'supabase_admin', '-d', 'postgres', '--schema-only', '-n', 'auth', '-n', 'realtime']);
  const parts = dump.split(/^(?=--\n-- Name: )/m).filter((part) => !/^--\n-- Name: \S+ meshfolk_/.test(part));
  return `drop schema if exists auth cascade; drop schema if exists realtime cascade;\n${parts.join('')}`;
}

export async function startOldDatabase(o: { name: string }): Promise<OldDatabase> {
  const remove = () => spawnSync('docker', ['rm', '-f', '-v', o.name], { stdio: 'ignore' });
  remove();
  try {
    const image = docker(['inspect', '-f', '{{.Config.Image}}', STACK_DB]).trim();
    docker([
      'run', '-d', '--name', o.name, '-p', '127.0.0.1::5432',
      '-e', 'POSTGRES_PASSWORD=postgres', '-e', 'POSTGRES_USER=supabase_admin', '-e', 'POSTGRES_DB=postgres',
      '-e', 'JWT_SECRET=super-secret-jwt-token-with-at-least-32-characters-long', '-e', 'JWT_EXP=3600',
      image,
    ]);
    // While the image sets itself up, its server listens on a socket only.
    const until = Date.now() + 90_000;
    while (spawnSync('docker', ['exec', o.name, 'pg_isready', '-U', 'supabase_admin', '-h', '127.0.0.1']).status !== 0) {
      if (Date.now() > until) throw new Error(`${o.name} did not start:\n${docker(['logs', '--tail', '40', o.name])}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    docker(
      ['exec', '-i', o.name, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'],
      `${ROLES}\n${supabaseSchemas()}`,
    );
    const port = Number(docker(['port', o.name, '5432/tcp']).split('\n')[0]!.split(':').at(-1));
    const db = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password: 'postgres', database: 'postgres' });
    await db.connect();

    const files = readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort();
    const apply = async (list: string[]) => {
      for (const file of list) {
        // One query of many statements is one transaction, as the CLI does it.
        await db.query(readFileSync(path.join(migrations, file), 'utf8')).catch((error: Error) => {
          throw new Error(`${file}: ${error.message}`, { cause: error });
        });
      }
    };
    await apply(files.filter((file) => file.slice(0, 14) <= LAST_OLD));
    await db.query(readFileSync(path.join(import.meta.dirname, 'old-rows.sql'), 'utf8'));

    return {
      rows: async <T>(sql: string, params?: unknown[]) => (await db.query(sql, params)).rows as T[],
      as: async <T>(person: number, sql: string, params?: unknown[]) => {
        await db.query('begin');
        try {
          await db.query("select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)", [
            JSON.stringify({ sub: id(person), session_id: id(2000 + person), role: 'authenticated' }),
          ]);
          const { rows } = await db.query(sql, params);
          await db.query('commit');
          return (rows[0] as { a: T }).a;
        } catch (error) {
          await db.query('rollback');
          throw error;
        }
      },
      migrate: () => apply(files.filter((file) => file.slice(0, 14) > LAST_OLD)),
      stop: async () => {
        await db.end();
        remove();
      },
    };
  } catch (error) {
    remove();
    throw error;
  }
}
