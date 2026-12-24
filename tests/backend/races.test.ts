// Two calls at the same moment, and an account deleted in the middle: links and bumps
// (private.lock_pair in supabase/migrations/20261224000200_connect_safety.sql). One of the two
// calls runs in a transaction that stays open while the other arrives through the API, so every
// test meets the same moment on every run.
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { env } from './helpers/env.ts';
import { createUser, meet, signedOut, sleep, sql, type TestUser } from './helpers/world.ts';

type Caller = Pick<TestUser, 'client'>;
type Sent = { ok: Record<string, unknown> } | { status: number; code: string; message: string; details: string | null };

/** What the API answers, an error as it goes over the wire. */
async function call(who: Caller, fn: string, args: Record<string, unknown> = {}): Promise<Sent> {
  const { data, error, status } = await who.client.rpc(fn as never, args as never);
  return error ? { status, code: error.code, message: error.message, details: error.details } : { ok: data as Record<string, unknown> };
}
async function ok<T = Record<string, unknown>>(who: Caller, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const sent = await call(who, fn, args);
  if (!('ok' in sent)) throw new Error(sent.message);
  return sent.ok as T;
}
const NOT_ALLOWED: Sent = { status: 400, code: 'P0001', message: 'not_allowed', details: null };

/** A transaction left open. finish() commits it. */
async function open() {
  const db = new pg.Client({ connectionString: env.dbUrl });
  await db.connect();
  await db.query('begin');
  return { db, finish: async () => { await db.query('commit'); await db.end(); } };
}

/** `who` calls `fn`, which has done its work and not committed yet. */
async function callHeld(who: TestUser, fn: string, args: unknown[]) {
  const held = await open();
  const { data } = await who.client.auth.getSession();
  const claims = Buffer.from(data.session!.access_token.split('.')[1]!, 'base64url').toString();
  await held.db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
  await held.db.query('set local role authenticated');
  const { rows } = await held.db.query<{ r: Record<string, unknown> }>(
    `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args);
  return { result: rows[0]!.r, finish: held.finish };
}

/** `who` is deleting their account: their profile is locked, and nothing is gone yet. */
async function deletionHeld(who: TestUser) {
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
async function during<T>(first: { finish: () => Promise<void> }, second: () => Promise<T>): Promise<T> {
  const sent = second();
  sent.catch(() => undefined);
  await sleep(250);
  await first.finish();
  return sent;
}

let ana: TestUser;
let ben: TestUser;

beforeEach(async () => {
  await sql('delete from public.bumps');
  await sql('delete from public.bump_pairs');
  ana = await createUser('Ana');
  ben = await createUser('Ben');
});

async function claimOf(owner: TestUser): Promise<string> {
  const { token } = await owner.api.createQrToken();
  return (await ok<{ claim: string }>(signedOut(), 'claim_qr_token', { p_token: token })).claim;
}

/** `asker` asks through a link of `owner`. Returns the ask's id. */
async function askThroughLink(asker: TestUser, owner: TestUser): Promise<string> {
  await ok(asker, 'ask_to_connect', { p_claim: await claimOf(owner) });
  return (await ok<{ id: string }[]>(owner, 'get_link_asks'))[0]!.id;
}

/** Ana and Ben bumped, and Ana said yes. Returns the proposal's id. */
async function bumped(): Promise<string> {
  await ok(ana, 'bump_connect');
  const { pair_id } = await ok<{ pair_id: string }>(ben, 'bump_connect');
  await ok(ana, 'bump_confirm', { p_pair: pair_id, p_yes: true });
  return pair_id;
}

async function connections() {
  return sql('select user_a from public.connections where user_a = any($1) and user_b = any($1)', [[ana.id, ben.id]]);
}

describe('a yes and a block at the same moment', () => {
  /** Whichever comes first: Ana's block stands, and unblocking shows no connection. */
  async function blockWins() {
    expect(await connections()).toEqual([]);
    await ana.api.unblockUser(ben.id);
    expect(await ana.api.getNetwork()).toEqual([]);
    expect(await ben.api.getNetwork()).toEqual([]);
  }

  it('bump', async () => {
    const yes = await callHeld(ben, 'bump_confirm', [await bumped(), true]);
    expect(yes.result).toMatchObject({ outcome: 'connected' });
    await during(yes, () => ana.api.blockUser(ben.id));
    expect(await ok(ben, 'bump_status')).toEqual({ outcome: 'waiting' });
    await blockWins();
  });

  it('bump, the block first', async () => {
    const pair = await bumped();
    const block = await callHeld(ana, 'block_user', [ben.id]);
    expect(await during(block, () => ok(ben, 'bump_confirm', { p_pair: pair, p_yes: true }))).toEqual({ outcome: 'waiting' });
    await blockWins();
  });

  it('link', async () => {
    const yes = await callHeld(ben, 'answer_link_ask', [await askThroughLink(ana, ben), true]);
    await during(yes, () => ana.api.blockUser(ben.id));
    await blockWins();
  });

  it('link, the block first', async () => {
    const id = await askThroughLink(ana, ben);
    const block = await callHeld(ana, 'block_user', [ben.id]);
    expect(await during(block, () => call(ben, 'answer_link_ask', { p_id: id, p_accept: true }))).toEqual(NOT_ALLOWED);
    await blockWins();
  });

  it('scan', async () => {
    const { token } = await ana.api.createQrToken();
    await during(await callHeld(ben, 'redeem_qr_token', [token]), () => ana.api.blockUser(ben.id));
    await blockWins();
  });

  it('an ask and a block: unblocking does not bring the ask back', async () => {
    const ask = await callHeld(ben, 'ask_to_connect', [await claimOf(ana)]);
    await during(ask, () => ana.api.blockUser(ben.id));
    await ana.api.unblockUser(ben.id);
    expect(await ok(ana, 'get_link_asks')).toEqual([]);
  });
});

describe('two ways to connect at the same moment', () => {
  it('each says yes to the other\'s ask: connected once, told once', async () => {
    const [toBen, toAna] = [await askThroughLink(ana, ben), await askThroughLink(ben, ana)];
    const first = await callHeld(ben, 'answer_link_ask', [toBen, true]);
    expect(first.result).toMatchObject({ outcome: 'connected' });
    expect(await during(first, () => ok(ana, 'answer_link_ask', { p_id: toAna, p_accept: true })))
      .toMatchObject({ outcome: 'already', contact: { id: ben.id } });
    expect(await sql(`select user_id from public.notifications where kind = 'connected' and user_id = any($1)`, [[ana.id, ben.id]]))
      .toHaveLength(2);
  });

  it('one code, scanned and opened as a link: one of them gets it', async () => {
    for (let round = 0; round < 4; round += 1) {
      const cy = await createUser('Cy');
      const { token } = await ana.api.createQrToken();
      const [link, scan] = await Promise.all([
        call(signedOut(), 'claim_qr_token', { p_token: token }), call(cy, 'redeem_qr_token', { p_token: token }),
      ]);
      expect([link, scan].filter((r) => 'ok' in r), `round ${round}`).toHaveLength(1);
      expect([link, scan]).toContainEqual(NOT_ALLOWED);
      expect(await sql('select user_a from public.connections where user_a = $1', [cy.id])).toHaveLength('ok' in scan ? 1 : 0);
    }
  });
});

// The deletion always goes through, and the other call reads that it is over: no server error,
// and no database message, which would carry the id of the person who left.
describe('an account deleted in the middle', () => {
  it('claim: not_allowed', async () => {
    const { token } = await ana.api.createQrToken();
    expect(await during(await deletionHeld(ana), () => call(signedOut(), 'claim_qr_token', { p_token: token }))).toEqual(NOT_ALLOWED);
  });

  it('ask: not_allowed', async () => {
    const claim = await claimOf(ana);
    expect(await during(await deletionHeld(ana), () => call(ben, 'ask_to_connect', { p_claim: claim }))).toEqual(NOT_ALLOWED);
  });

  it('yes to an ask: not_allowed', async () => {
    const id = await askThroughLink(ana, ben);
    expect(await during(await deletionHeld(ana), () => call(ben, 'answer_link_ask', { p_id: id, p_accept: true }))).toEqual(NOT_ALLOWED);
  });

  it('bump: just waiting', async () => {
    await ok(ana, 'bump_connect');
    expect(await during(await deletionHeld(ana), () => call(ben, 'bump_connect'))).toEqual({ ok: { outcome: 'waiting' } });
  });

  it('second yes: just waiting', async () => {
    const pair = await bumped();
    expect(await during(await deletionHeld(ana), () => call(ben, 'bump_confirm', { p_pair: pair, p_yes: true }))).toEqual({ ok: { outcome: 'waiting' } });
    expect(await ben.api.getNetwork()).toEqual([]);
  });

  // As for somebody who left long ago: an error would say that they were there until just now.
  it('block and report: success, and nothing is left of them', async () => {
    await meet(ana, ben);
    expect(await during(await deletionHeld(ana), () => call(ben, 'block_user', { p_user: ana.id }))).toEqual({ ok: null });
    expect(await ben.api.getBlocked()).toEqual([]);
    const cy = await createUser('Cy');
    expect(await during(await deletionHeld(cy), () => call(ben, 'report_user', { p_user: cy.id, p_reason: 'spam' }))).toEqual({ ok: null });
  });
});
