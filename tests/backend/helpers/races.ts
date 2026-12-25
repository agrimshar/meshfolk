// The same moment, on every run: one call does its work in a transaction that stays open, another
// arrives through the API meanwhile, and then the first one finishes. (races.test.ts has its own
// copy, from before this file.)
import pg from 'pg';
import { env } from './env.ts';
import { sleep, type TestUser } from './world.ts';

export interface Held {
  finish: () => Promise<void>;
}

async function open() {
  const db = new pg.Client({ connectionString: env.dbUrl });
  await db.connect();
  await db.query('begin');
  return { db, finish: async () => { await db.query('commit'); await db.end(); } };
}

/** `who` calls `fn`, which has done its work and not committed yet. */
export async function callHeld(who: TestUser, fn: string, args: unknown[]): Promise<Held> {
  const held = await open();
  const { data } = await who.client.auth.getSession();
  const claims = Buffer.from(data.session!.access_token.split('.')[1]!, 'base64url').toString();
  await held.db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
  await held.db.query('set local role authenticated');
  await held.db.query(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args);
  return { finish: held.finish };
}

/** `who` is deleting their account: their profile is locked, and nothing is gone yet. */
export async function deletionHeld(who: TestUser): Promise<Held> {
  const held = await open();
  await held.db.query('select id from public.profiles where id = $1 for update', [who.id]);
  return {
    finish: async () => {
      await held.db.query('select private.erase_person($1)', [who.id]);
      await held.finish();
    },
  };
}

/** Send `second` while `first` is open, then let `first` finish. */
export async function during<T>(first: Held, second: () => Promise<T>): Promise<T> {
  const sent = second();
  sent.catch(() => undefined);
  await sleep(250);
  await first.finish();
  return sent;
}
