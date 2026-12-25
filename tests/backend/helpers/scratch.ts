// Big worlds that nobody else sees: one transaction with the functions of scale.sql, rolled back at the end.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { env } from './env.ts';

const functions = readFileSync(path.join(import.meta.dirname, 'scale.sql'), 'utf8');

export async function scratch() {
  const db = new pg.Client({ connectionString: env.adminDbUrl });
  await db.connect();
  await db.query("begin; set local statement_timeout = '100s'; set local session_replication_role = replica");
  await db.query(functions);
  return {
    query: db.query.bind(db),
    async close() {
      await db.query('rollback');
      await db.end();
    },
  };
}
export type Scratch = Awaited<ReturnType<typeof scratch>>;

/** Work that is always the same: 40 ms on the computer that the limits were set on. */
const YARDSTICK = 'select sum(hashtext(md5(i::text))) from generate_series(1, 60000) as i';

/**
 * How long this takes, in yardsticks: the same number on a slow computer and on one that does other
 * things too, because the yardstick is measured in between. The best of `tries`.
 */
export async function cost(db: Scratch, text: string, tries = 3): Promise<number> {
  const time = async (query: string) => {
    const start = performance.now();
    await db.query(query);
    return performance.now() - start;
  };
  let [one, yard] = [Infinity, Infinity];
  for (let i = 0; i < tries; i += 1) {
    yard = Math.min(yard, await time(YARDSTICK));
    one = Math.min(one, await time(text));
  }
  yard = Math.min(yard, await time(YARDSTICK));
  if (process.env.SHOW_COSTS) console.log(`${(one / yard).toFixed(2)} (${Math.round(one)} ms) ${text.slice(0, 90)}`);
  return one / yard;
}
