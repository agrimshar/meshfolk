// Remember people: my private line (set_note), the days two people met (redeem_qr_token,
// connect_in_person) and their story (get_story). supabase/migrations/20261224*: network, meeting, introducing.
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BumpProposal, StoryFact } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import {
  ageRequest, createUser, expectApiError, introduce, meet, signedOut, sleep, sql, sqlNoTriggers, type TestUser, uuid,
} from './helpers/world.ts';

const DAY = 86_400_000;
const SECRET = 'Met at the marathon, talked about her sister.';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;

beforeEach(async () => {
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['python'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['figma'] });
  priya = await createUser('Priya', { tags: ['fundraising'] });
});

const noteOf = async (me: TestUser, them: TestUser) => (await me.api.getProfile(them.id)).note;
const kinds = (facts: StoryFact[]) => facts.map((f) => f.kind);
const time = (iso: string | Date | null | undefined) => (iso ? new Date(iso).getTime() : null);

const notesAbout = (them: TestUser) =>
  sql('select owner_id, body from public.connection_notes where contact_id = $1', [them.id]);
const meetings = (a: TestUser, b: TestUser) =>
  sql<{ met_at: Date; how: string | null }>(
    `select met_at, how from public.meetings
      where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid) order by met_at`,
    [a.id, b.id],
  );
const notifications = (who: TestUser) =>
  sql<{ id: string; kind: string; actor_id: string | null }>(
    'select id, kind, actor_id from public.notifications where user_id = $1 order by id', [who.id]);

/** Everything the two did together so far happened `days` earlier. */
async function age(a: TestUser, b: TestUser, days: number) {
  await sqlNoTriggers(
    `update public.connections set created_at = created_at - $3::float8 * interval '1 day'
      where (user_a = $1 and user_b = $2) or (user_a = $2 and user_b = $1)`, [a.id, b.id, days]);
  await sqlNoTriggers(
    `update public.meetings set met_at = met_at - $3::float8 * interval '1 day'
      where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`, [a.id, b.id, days]);
}

/** Two phones bumped, and both people say yes. What each phone then reads. */
async function bump(first: TestUser, second: TestUser) {
  await sql('delete from public.bumps');
  await sql('delete from public.bump_pairs');
  await first.api.bumpConnect();
  const { pair_id } = (await second.api.bumpConnect()) as BumpProposal;
  await first.api.bumpConfirm(pair_id, true);
  return [await second.api.bumpConfirm(pair_id, true), await first.api.bumpStatus()];
}

/** `asker` opens a link of `owner` and asks. Returns the ask's id. */
async function askThroughLink(asker: TestUser, owner: TestUser) {
  const { token } = await owner.api.createQrToken();
  await asker.api.askToConnect((await signedOut().api.claimQrToken(token)).claim);
  return (await owner.api.getLinkAsks())[0]!.id;
}

/** Calls of `who` in one transaction that has begun now, and ends only with finish(). */
async function held(who: TestUser) {
  const db = new pg.Client({ connectionString: env.dbUrl });
  await db.connect();
  await db.query('begin');
  const { data } = await who.client.auth.getSession();
  const claims = Buffer.from(data.session!.access_token.split('.')[1]!, 'base64url').toString();
  await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
  await db.query('set local role authenticated');
  return {
    call: async (fn: string, args: unknown[]) => {
      const { rows } = await db.query<{ r: Record<string, unknown> }>(
        `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args);
      return rows[0]!.r;
    },
    finish: async () => {
      await db.query('commit');
      await db.end();
    },
  };
}

/** Send `second` while `first` has done its work and has not ended; then `first` ends. */
async function during<T>(first: { finish: () => Promise<void> }, second: () => Promise<T>): Promise<T> {
  const sent = second();
  sent.catch(() => undefined);
  await sleep(250);
  await first.finish();
  return sent;
}

describe('my private line', () => {
  it('is kept trimmed on one line, replaced, and deleted when empty', async () => {
    await meet(agrim, sam);
    expect(await noteOf(agrim, sam)).toBeNull();
    expect(await agrim.api.setNote(sam.id, '  Met at the\n climbing  gym. ')).toBe('Met at the climbing gym.');
    expect(await noteOf(agrim, sam)).toBe('Met at the climbing gym.');
    expect((await agrim.api.getNetwork()).map((c) => c.note)).toEqual(['Met at the climbing gym.']);
    await agrim.api.setNote(sam.id, 'Has a dog, Milo.');
    expect(await noteOf(agrim, sam)).toBe('Has a dog, Milo.');
    expect(await notesAbout(sam)).toHaveLength(1);
    expect(await agrim.api.setNote(sam.id, ' \n ')).toBeNull();
    expect(await notesAbout(sam)).toEqual([]);
    expect(await agrim.api.setNote(sam.id, '')).toBeNull();
  });

  it('holds 280 characters and refuses more; null deletes', async () => {
    await meet(agrim, sam);
    const long = '\u{1F9D7}'.repeat(280);
    expect(await agrim.api.setNote(sam.id, long)).toBe(long);
    await expectApiError(agrim.api.setNote(sam.id, `${long}a`), 'invalid_input');
    expect(await noteOf(agrim, sam)).toBe(long);
    const { error } = await agrim.client.rpc('set_note', { p_contact: sam.id, p_body: null as unknown as string });
    expect(error).toBeNull();
    expect(await notesAbout(sam)).toEqual([]);
  });

  it('has no word filter: only its writer reads it', async () => {
    await meet(agrim, sam);
    const threat = 'I will kill you';
    await expectApiError(agrim.api.updateProfile({ bio: threat }), 'text_not_allowed');
    expect(await agrim.api.setNote(sam.id, threat)).toBe(threat);
  });

  it('someone who is not in my network: not_allowed, whoever they are', async () => {
    await meet(agrim, sam);
    await meet(sam, priya);
    for (const id of [priya.id, agrim.id, uuid()]) {
      await expectApiError(agrim.api.setNote(id, SECRET), 'not_allowed');
      await expectApiError(agrim.api.setNote(id, ''), 'not_allowed');
    }
    await expectApiError(agrim.api.setNote(null as unknown as string, SECRET), 'not_allowed');
    await expectApiError(signedOut().api.setNote(sam.id, SECRET), 'unauthenticated');
    const newcomer = await createUser('New', { onboard: false });
    await expectApiError(newcomer.api.setNote(sam.id, SECRET), 'needs_profile');
    await expectApiError(newcomer.api.getStory(sam.id), 'needs_profile');
    expect(await sql('select 1 from public.connection_notes where body = $1 and owner_id = any($2)',
      [SECRET, [agrim.id, newcomer.id]])).toEqual([]);
  });

  it('a suspended person can not write one, and theirs is still there after', async () => {
    await meet(agrim, sam);
    await agrim.api.setNote(sam.id, SECRET);
    await sql("select private.suspend_user($1, 'test', now() + interval '1 day', 'test')", [agrim.id]);
    await expectApiError(agrim.api.setNote(sam.id, 'x'), 'account_suspended');
    await expectApiError(agrim.api.getStory(sam.id), 'account_suspended');
    await sql('select private.unsuspend_user($1)', [agrim.id]);
    expect(await noteOf(agrim, sam)).toBe(SECRET);
  });

  it('nobody else can learn that it exists', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    const requestId = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Who knows investors?', tags: ['fundraising'] });
    const chat = await agrim.api.openDirectChat(sam.id);
    const theirs = async (who: TestUser) => JSON.stringify([
      await who.api.getNetwork(), await who.api.getProfile(sam === who ? agrim.id : sam.id), await who.api.getInbox(),
      await who.api.getChats(), await who.api.getMyProfile(), await who.api.getStory(sam === who ? agrim.id : sam.id),
      await who.api.searchNetwork({ text: 'marathon sister python' }), await who.api.listNotifications(),
      { ...(await who.api.exportMyData()), exported_at: null },
    ]);
    const before = [await theirs(sam), await theirs(priya)];
    const versions = await sam.api.getVersions();
    const [{ queued }] = await sql<{ queued: number }>('select count(*)::int as queued from private.push_outbox where user_id = any($1)', [[sam.id, priya.id]]);

    await agrim.api.setNote(sam.id, SECRET);

    expect([await theirs(sam), await theirs(priya)]).toEqual(before);
    expect(await sam.api.getVersions()).toEqual(versions);
    expect(await sql('select count(*)::int as queued from private.push_outbox where user_id = any($1)', [[sam.id, priya.id]])).toEqual([{ queued }]);
    // Sam's own list of whom to introduce holds Sam's lines only.
    await sam.api.setNote(priya.id, 'Runs on Tuesdays.');
    expect((await sam.api.getVouchCandidates(requestId)).map((c) => [c.id, c.note])).toEqual([[priya.id, 'Runs on Tuesdays.']]);
    // A report hands staff a copy of what was said, not of what was noted.
    await agrim.api.sendMessage({ conversation_id: chat, body: 'Hello', client_id: uuid() });
    await agrim.api.reportUser({ user_id: sam.id, reason: 'spam' });
    const reports = await sql('select * from public.reports where reporter_id = $1', [agrim.id]);
    expect(reports).toHaveLength(1);
    expect(JSON.stringify(reports)).not.toContain(SECRET);
    // The planner keeps no sample of it.
    await sql('analyze public.connection_notes');
    expect(await sql("select 1 from pg_stats where tablename = 'connection_notes' and attname = 'body'")).toEqual([]);
  });

  it('no table access, for any key', async () => {
    await meet(agrim, sam);
    await agrim.api.setNote(sam.id, SECRET);
    for (const table of ['connection_notes', 'meetings'] as const) {
      expect((await agrim.client.from(table).select('*')).error?.code).toBe('42501');
      expect(await sql(`select grantee from information_schema.role_table_grants
                         where table_name = $1 and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')`, [table])).toEqual([]);
      expect(await sql('select pubname from pg_publication_tables where tablename = $1', [table])).toEqual([]);
    }
  });

  it('is in my own export, not in theirs', async () => {
    await meet(agrim, sam);
    await agrim.api.setNote(sam.id, SECRET);
    const [mine] = (await agrim.api.exportMyData()).connections;
    expect(mine).toMatchObject({ first_name: 'Sam', note: { text: SECRET }, meetings: [{ how: 'scan' }] });
    const [theirs] = (await sam.api.exportMyData()).connections;
    expect(theirs).toMatchObject({ first_name: 'Agrim', note: null, meetings: [{ how: 'scan' }] });
  });

  it('goes when I remove them; stays when they remove only me', async () => {
    await meet(agrim, sam);
    await agrim.api.setNote(sam.id, 'About Sam');
    await sam.api.setNote(agrim.id, 'About Agrim');
    await sam.api.removeConnection(agrim.id, false);
    expect(await notesAbout(agrim)).toEqual([]);
    expect(await noteOf(agrim, sam)).toBe('About Sam');
    expect(await agrim.api.setNote(sam.id, 'Still mine')).toBe('Still mine');
    await expectApiError(sam.api.setNote(agrim.id, 'x'), 'not_allowed');
    // Connected again: mine is still there, Sam starts empty.
    await meet(agrim, sam);
    expect([await noteOf(agrim, sam), await noteOf(sam, agrim)]).toEqual(['Still mine', null]);
  });

  it('goes for both with "both ways", a block either way, and either account', async () => {
    const leave: ((from: TestUser, to: TestUser) => Promise<void>)[] = [
      (from, to) => from.api.removeConnection(to.id, true),
      (from, to) => from.api.blockUser(to.id),
      (from) => from.api.deleteAccount(),
    ];
    for (const act of leave) {
      const [ann, ben] = [await createUser('Ann'), await createUser('Ben')];
      await meet(ann, ben);
      await ann.api.setNote(ben.id, 'About Ben');
      await ben.api.setNote(ann.id, 'About Ann');
      await act(ann, ben);
      expect([await notesAbout(ann), await notesAbout(ben)]).toEqual([[], []]);
      expect(await meetings(ann, ben)).toEqual([]);
      await expectApiError(ben.api.setNote(ann.id, 'x'), 'not_allowed');
      await expectApiError(ben.api.getStory(ann.id), 'not_allowed');
    }
  });

  it('survives an introduced contact becoming met', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    await introduce(agrim, sam, priya);
    await agrim.api.setNote(priya.id, SECRET);
    expect(await agrim.api.getProfile(priya.id)).toMatchObject({ kind: 'introduced', note: SECRET });
    await meet(priya, agrim);
    expect(await agrim.api.getProfile(priya.id)).toMatchObject({ kind: 'met', note: SECRET });
    expect(await noteOf(priya, agrim)).toBeNull();
  });

  it('written while the contact blocks me: gone with the connection, no error that tells', async () => {
    for (let i = 0; i < 5; i += 1) {
      const [ann, ben] = [await createUser('Ann'), await createUser('Ben')];
      await meet(ann, ben);
      const [note] = await Promise.allSettled([ann.api.setNote(ben.id, SECRET), ben.api.blockUser(ann.id)]);
      if (note.status === 'rejected') await expectApiError(Promise.reject(note.reason as Error), 'not_allowed');
      expect(await notesAbout(ben)).toEqual([]);
    }
  });
});

describe('met again', () => {
  it('a scan 12 hours later is a new meeting: both dates, and only the other is told', async () => {
    const first = await meet(agrim, sam);
    expect(first).toMatchObject({ outcome: 'connected', met_again: false, last_met_at: null });
    await age(agrim, sam, 30);
    const [before] = await meetings(agrim, sam);
    const told = (await notifications(sam)).length;

    const again = await meet(agrim, sam);
    expect(again).toMatchObject({ outcome: 'already', met_again: true, contact: { id: agrim.id } });
    expect(time(again.last_met_at)).toBe(time(before!.met_at));
    // The connection keeps its date.
    expect(time(again.contact.connected_at)).toBe(time(before!.met_at));
    expect((await meetings(agrim, sam)).map((m) => m.how)).toEqual(['scan', 'scan']);
    const last = (await notifications(agrim)).at(-1)!;
    expect(last).toMatchObject({ kind: 'met_again', actor_id: sam.id });
    expect(await notifications(sam)).toHaveLength(told);
    // Never pushed: it is not a kind that leaves the app.
    expect(await sql("select 1 from private.push_kinds where kind = 'met_again'")).toEqual([]);
    expect((await agrim.api.listNotifications()).at(-1)).toMatchObject({ kind: 'met_again' });

    // The other phone scans too, minutes later: no second meeting, the same date before.
    const back = await meet(sam, agrim);
    expect(back).toMatchObject({ outcome: 'already', met_again: false, last_met_at: again.last_met_at });
    expect(await meetings(agrim, sam)).toHaveLength(2);
    expect((await notifications(sam)).at(-1)).toMatchObject({ kind: 'already_connected', actor_id: agrim.id });
  });

  it('counts once in 12 hours', async () => {
    await meet(agrim, sam);
    await age(agrim, sam, 11.9 / 24);
    expect(await meet(agrim, sam)).toMatchObject({ met_again: false, last_met_at: null });
    await age(agrim, sam, 0.2 / 24);
    expect(await meet(agrim, sam)).toMatchObject({ met_again: true });
    expect(await meet(sam, agrim)).toMatchObject({ met_again: false });
    expect(await meetings(agrim, sam)).toHaveLength(2);
  });

  it('two phones that scan each other at the same moment record one meeting', async () => {
    await meet(agrim, sam);
    await age(agrim, sam, 3);
    const [a, b] = [await agrim.api.createQrToken(), await sam.api.createQrToken()];
    const results = await Promise.all([sam.api.redeemQrToken(a.token), agrim.api.redeemQrToken(b.token)]);
    expect(results.map((r) => r.outcome)).toEqual(['already', 'already']);
    // Only the call that recorded it says so.
    expect(results.filter((r) => r.met_again)).toHaveLength(1);
    expect(new Set(results.map((r) => r.last_met_at)).size).toBe(1);
    expect(await meetings(agrim, sam)).toHaveLength(2);
  });

  it('a scan that began first and ends second recorded nothing, and says so', async () => {
    await meet(agrim, sam);
    await age(agrim, sam, 3);
    const [a, b] = [await agrim.api.createQrToken(), await sam.api.createQrToken()];
    const slow = await held(sam);
    const quick = await agrim.api.redeemQrToken(b.token);
    const late = await slow.call('redeem_qr_token', [a.token]);
    await slow.finish();
    expect(quick).toMatchObject({ outcome: 'already', met_again: true });
    expect(late).toMatchObject({ outcome: 'already', met_again: false });
    expect(time(late.last_met_at as string)).toBe(time(quick.last_met_at));
    expect((await notifications(agrim)).at(-1)).toMatchObject({ kind: 'already_connected', actor_id: sam.id });
    expect(await meetings(agrim, sam)).toHaveLength(2);
  });

  it('a bump says the same to both phones', async () => {
    const [second, first] = await bump(agrim, sam);
    expect(second).toMatchObject({ outcome: 'connected', met_again: false, last_met_at: null });
    expect(first).toMatchObject({ outcome: 'connected', met_again: false, last_met_at: null });
    await age(agrim, sam, 7);
    const [{ met_at }] = await meetings(agrim, sam);
    const results = await bump(agrim, sam);
    for (const result of results) {
      expect(result).toMatchObject({ outcome: 'already', met_again: true });
      expect(time((result as { last_met_at: string }).last_met_at)).toBe(time(met_at));
    }
    expect((await meetings(agrim, sam)).map((m) => m.how)).toEqual(['bump', 'bump']);
    // Sam said the second yes: Agrim is told, as with a scan.
    expect((await notifications(agrim)).at(-1)).toMatchObject({ kind: 'met_again', actor_id: sam.id });
    expect((await notifications(sam)).map((n) => n.kind)).toEqual(['connected']);
  });

  it('a link records the first meeting, and never a second one', async () => {
    await agrim.api.answerLinkAsk(await askThroughLink(sam, agrim), true);
    expect((await meetings(agrim, sam)).map((m) => m.how)).toEqual(['link']);
    // Priya opened a link, then the two met by scan. The late yes is no new meeting.
    const ask = await askThroughLink(priya, agrim);
    await meet(agrim, priya);
    await age(agrim, priya, 0.6);
    expect(await agrim.api.answerLinkAsk(ask, true)).toMatchObject({ outcome: 'already', contact: { id: priya.id } });
    expect((await meetings(agrim, priya)).map((m) => m.how)).toEqual(['scan']);
  });

  it('an introduced pair that meets: that day is the first', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    await introduce(agrim, sam, priya);
    expect(await meetings(agrim, priya)).toEqual([]);
    expect(await meet(agrim, priya)).toMatchObject({ outcome: 'upgraded', met_again: false, last_met_at: null });
    expect(await meetings(agrim, priya)).toHaveLength(1);
  });

  it('kept while one of the two still has the other; gone, and not back, once neither does', async () => {
    await meet(agrim, sam);
    await age(agrim, sam, 20);
    await sam.api.removeConnection(agrim.id, false);
    expect(await meetings(agrim, sam)).toHaveLength(1);
    expect(await meet(agrim, sam)).toMatchObject({ outcome: 'reconnected', met_again: false, last_met_at: null });
    expect(await meetings(agrim, sam)).toHaveLength(2);

    await sam.api.removeConnection(agrim.id, false);
    await agrim.api.removeConnection(sam.id, false);
    expect(await meetings(agrim, sam)).toEqual([]);
    // Should a row ever stay behind, the next first meeting starts without it.
    await sql("insert into public.meetings values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), now() - interval '90 days', 'scan')",
      [agrim.id, sam.id]);
    expect(await meet(agrim, sam)).toMatchObject({ outcome: 'connected' });
    expect(kinds(await agrim.api.getStory(sam.id))).toEqual(['met']);
  });

  it('two people who remove each other at the same moment leave no meeting behind', async () => {
    await meet(agrim, sam);
    await age(agrim, sam, 20);
    const mine = await held(agrim);
    await mine.call('remove_connection', [sam.id, false]);
    await during(mine, () => sam.api.removeConnection(agrim.id, false));
    expect(await meetings(agrim, sam)).toEqual([]);
    // Priya introduces them later: nothing of before is in the story.
    await meet(priya, agrim);
    await meet(priya, sam);
    await introduce(agrim, priya, sam);
    expect(kinds(await agrim.api.getStory(sam.id))).toEqual(['introduced_by']);
  });

  it('a scan and a removal at the same moment come one after the other', async () => {
    // The removal first: the scan never says `already` about a connection that is going.
    await meet(agrim, sam);
    await age(agrim, sam, 20);
    const code = await agrim.api.createQrToken();
    const removal = await held(agrim);
    await removal.call('remove_connection', [sam.id, true]);
    expect(await during(removal, () => sam.api.redeemQrToken(code.token))).toMatchObject({ outcome: 'connected', met_again: false });
    expect(await meetings(agrim, sam)).toHaveLength(1);
    // The scan first: the meeting it records goes with the connection.
    await age(agrim, sam, 20);
    const next = await agrim.api.createQrToken();
    const scan = await held(sam);
    expect(await scan.call('redeem_qr_token', [next.token])).toMatchObject({ outcome: 'already', met_again: true });
    await during(scan, () => agrim.api.removeConnection(sam.id, true));
    expect(await meetings(agrim, sam)).toEqual([]);
    await expectApiError(sam.api.getStory(agrim.id), 'not_allowed');
  });

  it('a contact who deletes their account or blocks me during my scan and my note: not_allowed, nothing left', async () => {
    for (const fn of ['delete_account', 'block_user']) {
      const ben = await createUser('Ben');
      await meet(agrim, ben);
      await age(agrim, ben, 20);
      await agrim.api.setNote(ben.id, SECRET);
      const { token } = await ben.api.createQrToken();
      const leaving = await held(ben);
      await leaving.call(fn, fn === 'block_user' ? [agrim.id] : []);
      const calls = await during(leaving, () =>
        Promise.allSettled([agrim.api.redeemQrToken(token), agrim.api.setNote(ben.id, 'x')]));
      for (const sent of calls) {
        if (sent.status === 'fulfilled') throw new Error(`${fn}: the call went through`);
        await expectApiError(Promise.reject(sent.reason as Error), 'not_allowed');
      }
      expect(await notesAbout(ben)).toEqual([]);
      expect(await meetings(agrim, ben)).toEqual([]);
    }
  });

  it('a code scanned while its owner blocks the scanner never leaves a connection behind', async () => {
    for (let i = 0; i < 5; i += 1) {
      const [ann, ben] = [await createUser('Ann'), await createUser('Ben')];
      const { token } = await ann.api.createQrToken();
      await Promise.allSettled([ben.api.redeemQrToken(token), ann.api.blockUser(ben.id)]);
      expect(await sql('select 1 from public.connections where user_a = any($1) and user_b = any($1)', [[ann.id, ben.id]])).toEqual([]);
      expect(await meetings(ann, ben)).toEqual([]);
    }
  });
});

describe('our story', () => {
  it('tells how we met, and when we met again', async () => {
    await meet(agrim, sam);
    const [{ met_at }] = await meetings(agrim, sam);
    const story = await agrim.api.getStory(sam.id);
    expect(story).toMatchObject([{ kind: 'met', person: null }]);
    expect(time(story[0]!.at)).toBe(time(met_at));
    await age(agrim, sam, 40);
    await meet(agrim, sam);
    await age(agrim, sam, 10);
    await meet(sam, agrim);
    const mine = await agrim.api.getStory(sam.id);
    expect(kinds(mine)).toEqual(['met', 'met_again', 'met_again']);
    expect(mine.map((f) => Math.round((Date.now() - time(f.at)!) / DAY))).toEqual([50, 10, 0]);
    expect(await sam.api.getStory(agrim.id)).toEqual(mine);
  });

  it('tells who introduced us, also after we met, and whom they introduced me to', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    await age(sam, agrim, 60);
    await age(sam, priya, 50);
    const { requestId } = await introduce(agrim, sam, priya);
    await ageRequest(requestId, 5);
    const by = { kind: 'introduced_by', person: { id: sam.id, first_name: 'Sam', avatar: expect.any(Number) as number } };
    expect(await agrim.api.getStory(priya.id)).toMatchObject([by]);
    expect(await priya.api.getStory(agrim.id)).toMatchObject([by]);
    await meet(agrim, priya);
    expect(await agrim.api.getStory(priya.id)).toMatchObject([by, { kind: 'met', person: null }]);
    expect(await priya.api.getStory(agrim.id)).toMatchObject([by, { kind: 'met', person: null }]);
    // With Sam: the introduction he made for me. His own page about me says nothing of it.
    expect(await agrim.api.getStory(sam.id)).toMatchObject([{ kind: 'met' }, { kind: 'introduced_me', person: { id: priya.id } }]);
    expect(await priya.api.getStory(sam.id)).toMatchObject([{ kind: 'met' }, { kind: 'introduced_me', person: { id: agrim.id } }]);
    expect(kinds(await sam.api.getStory(agrim.id))).toEqual(['met']);
  });

  it('an ask that is open, passed on or ignored is in nobody’s story', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    const open = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Who knows investors?', tags: [] });
    await sam.api.submitVouch({ request_id: open, targets: [{ target_id: priya.id, note: 'Good people.' }] });
    const stories = async () => [kinds(await agrim.api.getStory(sam.id)), kinds(await priya.api.getStory(sam.id))];
    expect(await stories()).toEqual([['met'], ['met']]);
    await priya.api.respondToIntro(open, false);
    expect(await stories()).toEqual([['met'], ['met']]);
  });

  it('leaves out the name of someone I removed or who blocked me', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    await introduce(agrim, sam, priya);
    // Sam leaves my network: Priya and I still know that we were introduced, not by whom.
    await agrim.api.removeConnection(sam.id, false);
    expect(await agrim.api.getStory(priya.id)).toMatchObject([{ kind: 'introduced_by', person: null }]);
    expect(await priya.api.getStory(agrim.id)).toMatchObject([{ kind: 'introduced_by', person: { id: sam.id } }]);
    // Agrim blocks Priya: nothing about him is left in what Sam did for her.
    await agrim.api.blockUser(priya.id);
    expect(kinds(await priya.api.getStory(sam.id))).toEqual(['met']);
    expect(JSON.stringify(await priya.api.getStory(sam.id))).not.toContain(agrim.id);
    await expectApiError(priya.api.getStory(agrim.id), 'not_allowed');
  });

  it('copes with deleted accounts', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    await introduce(agrim, sam, priya);
    const [{ created_at: since }] = await sql<{ created_at: Date }>(
      'select created_at from public.connections where user_a = $1 and user_b = $2', [agrim.id, priya.id]);
    await sam.api.deleteAccount();
    const story = await agrim.api.getStory(priya.id);
    expect(story).toMatchObject([{ kind: 'introduced_by', person: null }]);
    expect(time(story[0]!.at)).toBe(time(since));

    const [ann, ben, cat] = [await createUser('Ann'), await createUser('Ben'), await createUser('Cat')];
    await meet(ann, ben);
    await meet(ann, cat);
    await introduce(ben, ann, cat);
    expect(kinds(await ben.api.getStory(ann.id))).toEqual(['met', 'introduced_me']);
    await cat.api.deleteAccount();
    expect(kinds(await ben.api.getStory(ann.id))).toEqual(['met']);
  });

  it('does not show that somebody in it was suspended, or removed only me', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    await introduce(agrim, sam, priya);
    await agrim.api.setNote(priya.id, SECRET);
    const view = async () => JSON.stringify([
      await agrim.api.getNetwork(), await agrim.api.getStory(sam.id), await agrim.api.getStory(priya.id),
      (await agrim.api.exportMyData()).connections, await agrim.api.getVersions(),
    ]);
    const before = await view();
    await sam.api.removeConnection(agrim.id, false);
    await priya.api.removeConnection(agrim.id, false);
    expect(await view()).toBe(before);
    for (const { id } of [sam, priya]) await sql("select private.suspend_user($1, 'test', null, 'test')", [id]);
    expect(await view()).toBe(before);
  });

  it('someone who is not in my network: not_allowed', async () => {
    await meet(sam, agrim);
    await meet(sam, priya);
    for (const id of [priya.id, agrim.id, uuid()]) await expectApiError(agrim.api.getStory(id), 'not_allowed');
    await expectApiError(signedOut().api.getStory(sam.id), 'unauthenticated');
    await sam.api.removeConnection(agrim.id, false);
    await expectApiError(sam.api.getStory(agrim.id), 'not_allowed');
    // One way: it is still my story, and it does not tell that he left.
    expect(kinds(await agrim.api.getStory(sam.id))).toEqual(['met']);
  });
});
