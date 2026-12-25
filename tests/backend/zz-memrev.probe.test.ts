// Leftover of a review, skipped and safe to delete: its cases are kept as real tests in memory.test.ts.
import pg from 'pg';
import { beforeEach, expect, it } from 'vitest';
import { env } from './helpers/env.ts';
import { createUser, introduce, meet, sleep, sql, type TestUser } from './helpers/world.ts';

const log = (...values: unknown[]) => void values;

async function callHeld(who: TestUser, fn: string, args: unknown[]) {
  const db = new pg.Client({ connectionString: env.dbUrl });
  await db.connect();
  await db.query('begin');
  const { data } = await who.client.auth.getSession();
  const claims = Buffer.from(data.session!.access_token.split('.')[1]!, 'base64url').toString();
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
  await db.query('set local role authenticated');
  const { rows } = await db.query(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args);
  return { result: rows[0]!.r, finish: async () => { await db.query('commit'); await db.end(); } };
}
const settle = async (p: Promise<unknown>) => p.then((ok) => ({ ok }), (e: { code: string }) => ({ code: e.code }));
const meetings = (a: TestUser, b: TestUser) =>
  sql('select met_at, how from public.meetings where user_low = least($1::uuid,$2::uuid) and user_high = greatest($1::uuid,$2::uuid)', [a.id, b.id]);
const rows = (a: TestUser, b: TestUser) =>
  sql('select kind from public.connections where user_a = any($1) and user_b = any($1)', [[a.id, b.id]]);
const old = (a: TestUser, b: TestUser) => sql(`update public.meetings set met_at = met_at - interval '30 days' where user_low = least($1::uuid,$2::uuid) and user_high = greatest($1::uuid,$2::uuid)`, [a.id, b.id]);

let agrim: TestUser; let sam: TestUser; let priya: TestUser;
beforeEach(async () => { agrim = await createUser('Agrim'); sam = await createUser('Sam'); priya = await createUser('Priya'); });


async function openAs(who: TestUser) {
  const db = new pg.Client({ connectionString: env.dbUrl });
  await db.connect(); await db.query('begin');
  const { data } = await who.client.auth.getSession();
  const claims = Buffer.from(data.session!.access_token.split('.')[1]!, 'base64url').toString();
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
  await db.query('set local role authenticated');
  return db;
}
it.skip('a scan that began first and ends second', async () => {
  await meet(agrim, sam); await old(agrim, sam);
  const a = await agrim.api.createQrToken(); const b = await sam.api.createQrToken();
  const slow = await openAs(sam);
  await sleep(50);
  const quick = await agrim.api.redeemQrToken(b.token);
  const { rows: [r] } = await slow.query('select public.redeem_qr_token($1) as r', [a.token]);
  await slow.query('commit'); await slow.end();
  log('G', quick, r.r, await meetings(agrim, sam), await sql('select user_id, kind from public.notifications where user_id = any($1)', [[agrim.id, sam.id]]), agrim.id);
});
it.skip('odd text', async () => {
  await meet(agrim, sam);
  log('H', await settle(agrim.api.setNote(sam.id, 'a\0b\ud83d c')), await settle(agrim.api.setNote(sam.id, '\ud83d')), await settle(agrim.api.setNote('x', 'c')), await settle(agrim.api.setNote(sam.id, 'x'.repeat(3_000_000))));
  const fresh = await createUser('N', { onboard: false });
  log('I', await settle(fresh.api.setNote(sam.id, 'x')), await settle(fresh.api.getStory(sam.id)), await settle(agrim.api.getStory(null as never)));
});
it.skip('what I see does not move when they remove only me', async () => {
  await meet(priya, agrim); await meet(priya, sam); await introduce(agrim, priya, sam);
  await meet(agrim, sam); await old(agrim, sam); await meet(sam, agrim); await agrim.api.setNote(sam.id, 'x');
  const view = async () => JSON.stringify([await agrim.api.getNetwork(), await agrim.api.getStory(sam.id), await agrim.api.getStory(priya.id), await agrim.api.getVersions(), (await agrim.api.exportMyData()).connections, await agrim.api.getProfile(sam.id), await agrim.api.listNotifications()]);
  const before = await view(); await sam.api.removeConnection(agrim.id, false); const after = await view();
  log('J', before === after, before.length, after.length); if (before !== after) log(before, '\n', after);
});
it.skip('suspended contact and introducer', async () => {
  await meet(priya, agrim); await meet(priya, sam); await introduce(agrim, priya, sam); await agrim.api.setNote(sam.id, 'x');
  const view = async () => JSON.stringify([await agrim.api.getNetwork(), await agrim.api.getStory(sam.id), await agrim.api.getStory(priya.id), await agrim.api.setNote(sam.id, 'x')]);
  const before = await view();
  await sql("select private.suspend_user($1, 't', null, 't')", [sam.id]); await sql("select private.suspend_user($1, 't', null, 't')", [priya.id]);
  log('K', before === await view());
});
it.skip('a block while I read and write', async () => {
  await meet(agrim, sam); await old(agrim, sam); await agrim.api.setNote(sam.id, 'x');
  const { token } = await sam.api.createQrToken();
  const block = await callHeld(sam, 'block_user', [agrim.id]);
  const all = [settle(agrim.api.redeemQrToken(token)), settle(agrim.api.setNote(sam.id, 'y')), settle(agrim.api.getStory(sam.id))];
  await sleep(300); await block.finish();
  log('L', await Promise.all(all), await rows(agrim, sam), await meetings(agrim, sam), await sql('select 1 from public.connection_notes where owner_id = $1', [agrim.id]), await sql('select kind, actor_id from public.notifications where user_id = $1', [sam.id]));
});
it.skip('an account deleted while I write and scan', async () => {
  await meet(agrim, sam); await old(agrim, sam); await agrim.api.setNote(sam.id, 'x');
  const { token } = await sam.api.createQrToken();
  const gone = await callHeld(sam, 'delete_account', []);
  const all = [settle(agrim.api.redeemQrToken(token)), settle(agrim.api.setNote(sam.id, 'y'))];
  await sleep(300); await gone.finish();
  log('M', await Promise.all(all), await sql('select 1 from public.connection_notes where owner_id = $1', [agrim.id]), await sql('select 1 from public.meetings where $1 in (user_low, user_high)', [agrim.id]));
});
it.skip('delete while a scan is under way', async () => {
  await meet(agrim, sam); await old(agrim, sam); await agrim.api.setNote(sam.id, 'x');
  const { token } = await sam.api.createQrToken();
  const scan = await callHeld(agrim, 'redeem_qr_token', [token]);
  const gone = settle(sam.api.deleteAccount());
  await sleep(300); await scan.finish();
  log('N', await gone, await sql('select 1 from public.connection_notes where owner_id = $1', [agrim.id]), await sql('select 1 from public.meetings where $1 in (user_low, user_high)', [agrim.id]));
});
