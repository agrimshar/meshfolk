// Vouching for up to three people (fixes F26), cancelling a request (F25) and the server-side
// Inbox order (F27). The security cases: the requester learns nothing about who was picked,
// how many, or their notes, before an accept; targets never learn about each other; every
// ending reads the same (rule 8); intro_closed never names a reason and never reaches the
// requester, nor a mutual who vouched. F27's closed_at and updated_at are read from the tables: the API never returns them.
// Requester: Agrim. Mutual: Sam. Sam's contacts, none known to Agrim: Priya, Dev, Kai.
import { beforeEach, describe, expect, it } from 'vitest';
import type { InboxRequest } from '../../src/lib/api.types.ts';
import { ageRequest, createUser, expectApiError, meet, sql, uuid, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let dev: TestUser;
let kai: TestUser;
let stranger: TestUser;

beforeEach(async () => {
  agrim = await createUser('Agrim', { tags: ['data-engineering'] });
  sam = await createUser('Sam', { tags: ['product-design'] });
  priya = await createUser('Priya', { tags: ['fundraising', 'startups'] });
  dev = await createUser('Dev', { tags: ['fundraising', 'backend'] });
  kai = await createUser('Kai', { tags: ['fundraising', 'mobile'] });
  stranger = await createUser('Stranger', { tags: ['fundraising'] });
  await meet(sam, agrim);
  await meet(priya, sam);
  await meet(dev, sam);
  await meet(kai, sam);
});

/**
 * A new request. Different tags make a different request: the same tags to the same mutual
 * while one is open return that open one (a retry).
 */
function ask(requester: TestUser = agrim, mutual: TestUser = sam, tags = ['fundraising']) {
  return requester.api.createIntroRequest({ mutual_id: mutual.id, message: 'Who would you introduce me to?', tags });
}

const note = (person: TestUser) => `${person.name}, meet Agrim: sharp and easy to work with.`;

function vouch(requestId: string, people: TestUser[], mutual: TestUser = sam) {
  return mutual.api.submitVouch({
    request_id: requestId,
    targets: people.map((p) => ({ target_id: p.id, note: note(p) })),
  });
}

async function item(user: TestUser, id: string): Promise<InboxRequest | undefined> {
  return (await user.api.getInbox()).find((r) => r.id === id);
}

/** Now, for the database. The ids of two people cannot be compared, the times can. */
async function lastNotification(): Promise<string> {
  const [{ last }] = await sql<{ last: string }>('select clock_timestamp()::text as last');
  return last;
}

async function notificationsSince(last: string) {
  return sql<{ user_id: string; kind: string; request_id: string | null; actor_id: string | null; conversation_id: string | null }>(
    'select user_id, kind, request_id, actor_id, conversation_id from public.notifications where created_at > $1 order by created_at, id',
    [last],
  );
}

/** An Inbox item without what always differs between two requests. */
function shape({ id: _id, message: _m, tags: _t, asked_at: _a, vouched_at: _v, answer_by: _b, closes_at: _c, ...rest }: InboxRequest) {
  return rest;
}

describe('vouching for 1 to 3 people', () => {
  it('all or nothing: one person the mutual may not pick refuses the whole vouch', async () => {
    const id = await ask();
    await expectApiError(vouch(id, [priya, stranger]), 'not_allowed');
    await expectApiError(vouch(id, [priya, agrim]), 'not_allowed');
    const rows = await sql('select 1 from public.intro_targets where request_id = $1', [id]);
    expect(rows).toEqual([]);
    expect((await item(sam, id))?.status).toBe('needs_answer');

    await expectApiError(vouch(id, []), 'invalid_input');
    await expectApiError(vouch(id, [priya, dev, kai, stranger]), 'invalid_input');
    await expectApiError(vouch(id, [priya, priya]), 'invalid_input');

    await vouch(id, [priya, dev, kai]);
    // A replay is refused.
    await expectApiError(vouch(id, [priya]), 'not_allowed');
  });

  it('the mutual sees each person, in the order picked, with their own note and status', async () => {
    const id = await ask();
    await vouch(id, [kai, priya, dev]);
    const mine = (await item(sam, id))!;
    expect(mine).toMatchObject({ role: 'mutual', status: 'waiting', outcome: 'vouched' });
    expect(mine.targets!.map((t) => [t.person.id, t.status, t.note, t.conversation_id])).toEqual([
      [kai.id, 'waiting', note(kai), null],
      [priya.id, 'waiting', note(priya), null],
      [dev.id, 'waiting', note(dev), null],
    ]);
    // `target` and `vouch_note`: the first person picked.
    expect(mine.target?.id).toBe(kai.id);
    expect(mine.vouch_note).toBe(note(kai));
  });

  it('the requester learns nothing before an accept: not who, not how many, not the notes', async () => {
    const three = await ask();
    const one = await ask(agrim, sam, ['fundraising', 'startups']);
    await vouch(three, [priya, dev, kai]);
    await vouch(one, [priya]);

    const a = (await item(agrim, three))!;
    const b = (await item(agrim, one))!;
    expect(a).toMatchObject({ status: 'waiting', target: null, vouch_note: null, conversation_id: null, targets: null });
    expect(shape(a)).toEqual(shape(b));
    const seen = JSON.stringify(await agrim.api.getInbox());
    for (const p of [priya, dev, kai]) {
      expect(seen).not.toContain(p.id);
      expect(seen).not.toContain(note(p));
    }
  });

  it('each target sees only their own introduction, never the others picked with them', async () => {
    const id = await ask();
    const last = await lastNotification();
    await vouch(id, [priya, dev, kai]);
    // intro_vouched to each target, ids only; nothing to the requester.
    expect((await notificationsSince(last)).map((n) => [n.user_id, n.kind, n.request_id])).toEqual(
      expect.arrayContaining([
        [priya.id, 'intro_vouched', id],
        [dev.id, 'intro_vouched', id],
        [kai.id, 'intro_vouched', id],
      ]),
    );
    expect((await notificationsSince(last)).filter((n) => n.user_id === agrim.id)).toEqual([]);

    for (const me of [priya, dev, kai]) {
      const mine = (await item(me, id))!;
      expect(mine).toMatchObject({ role: 'target', status: 'needs_answer', vouch_note: note(me), targets: null });
      expect(mine.target?.id).toBe(me.id);
      const seen = JSON.stringify(await me.api.getInbox());
      for (const other of [priya, dev, kai].filter((p) => p !== me)) {
        expect(seen).not.toContain(other.id);
        expect(seen).not.toContain(note(other));
      }
    }
  });
});

describe('answers per person', () => {
  it('two accepts make two chats; the requester sees the latest; the mutual sees each', async () => {
    const id = await ask();
    await vouch(id, [priya, dev, kai]);
    const { conversation_id: withPriya } = await priya.api.respondToIntro(id, true);
    await dev.api.respondToIntro(id, false);
    const { conversation_id: withKai } = await kai.api.respondToIntro(id, true);
    expect(withPriya).not.toBeNull();
    expect(withKai).not.toBeNull();
    expect(withPriya).not.toBe(withKai);

    // Each chat holds the requester, the mutual and that one target, with that target's note.
    const members = async (conversation: string) =>
      (await agrim.api.getChat(conversation)).members.map((m) => m.id).sort();
    expect(await members(withPriya!)).toEqual([priya.id, sam.id].sort());
    expect(await members(withKai!)).toEqual([kai.id, sam.id].sort());
    expect((await priya.api.listMessages(withPriya!)).map((m) => m.body)).toContain(note(priya));
    expect(JSON.stringify(await priya.api.listMessages(withPriya!))).not.toContain(note(kai));

    expect(await item(agrim, id)).toMatchObject({
      status: 'accepted',
      target: { id: kai.id },
      vouch_note: note(kai),
      conversation_id: withKai,
      targets: null,
    });
    expect((await item(sam, id))!.targets!.map((t) => [t.person.id, t.status, t.conversation_id])).toEqual([
      [priya.id, 'accepted', withPriya],
      [dev.id, 'waiting', null],
      [kai.id, 'accepted', withKai],
    ]);
    expect(await item(dev, id)).toMatchObject({ status: 'closed', outcome: 'ignored', conversation_id: null });
    expect(await item(priya, id)).toMatchObject({ status: 'accepted', conversation_id: withPriya });
    // Priya never learns that Kai was picked or accepted.
    expect(JSON.stringify(await priya.api.getInbox())).not.toContain(kai.id);

    // Agrim is introduced to the two who accepted only.
    const network = await agrim.api.getNetwork();
    expect(network.filter((c) => c.kind === 'introduced').map((c) => c.id).sort()).toEqual([priya.id, kai.id].sort());

    // Each answers once.
    await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
    await expectApiError(dev.api.respondToIntro(id, true), 'not_allowed');
    await expectApiError(stranger.api.respondToIntro(id, true), 'not_allowed');
  });

  it('the request waits until day 7, also when everybody has ignored it', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    await priya.api.respondToIntro(id, false);
    expect((await item(agrim, id))?.status).toBe('waiting');
    expect((await item(sam, id))?.status).toBe('waiting');
    await dev.api.respondToIntro(id, false);
    expect((await item(agrim, id))?.status).toBe('waiting');
    expect((await item(sam, id))?.status).toBe('waiting');

    // Rule 8: two ignores read exactly like a pass, now and at the end.
    const passed = await ask(agrim, sam, ['startups']);
    await sam.api.passOnRequest(passed);
    expect(shape((await item(agrim, id))!)).toEqual(shape((await item(agrim, passed))!));
    for (const r of [id, passed]) await ageRequest(r, 7.01);
    expect((await item(agrim, id))?.status).toBe('closed');
    expect((await item(sam, id))?.status).toBe('closed');
    expect(shape((await item(agrim, id))!)).toEqual(shape((await item(agrim, passed))!));
  });
});

describe('cancel (fixes F25)', () => {
  it('before the vouch: the mutual gets an id-only intro_closed; the requester gets nothing', async () => {
    const id = await ask();
    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(id);
    expect(await notificationsSince(last)).toEqual([
      { user_id: sam.id, kind: 'intro_closed', request_id: id, actor_id: null, conversation_id: null },
    ]);
    expect(await item(agrim, id)).toMatchObject({ status: 'closed', outcome: null });
    expect(await item(sam, id)).toMatchObject({ status: 'closed', outcome: null });
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'n' }] }), 'too_late');
  });

  it('after the vouch: every waiting target is told the same way and can no longer answer; the mutual is not', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(id);
    expect((await notificationsSince(last)).map((n) => [n.user_id, n.kind, n.request_id]).sort()).toEqual(
      [
        [priya.id, 'intro_closed', id],
        [dev.id, 'intro_closed', id],
      ].sort(),
    );
    expect((await item(sam, id))?.status).toBe('waiting');
    expect(await item(priya, id)).toMatchObject({ status: 'closed', outcome: null });
    await expectApiError(priya.api.respondToIntro(id, true), 'too_late');
  });

  it('only the requester, only while it reads Waiting to them', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    await expectApiError(sam.api.cancelIntroRequest(id), 'not_allowed');
    await expectApiError(priya.api.cancelIntroRequest(id), 'not_allowed');
    await expectApiError(stranger.api.cancelIntroRequest(id), 'not_allowed');
    await expectApiError(agrim.api.cancelIntroRequest(uuid()), 'not_allowed');

    // After one accept the request is accepted for good: no cancel.
    await priya.api.respondToIntro(id, true);
    await expectApiError(agrim.api.cancelIntroRequest(id), 'not_allowed');
    expect((await item(dev, id))?.status).toBe('needs_answer');

    const other = await ask(agrim, sam, ['startups']);
    await agrim.api.cancelIntroRequest(other);
    await expectApiError(agrim.api.cancelIntroRequest(other), 'not_allowed');
  });

  it('intro_closed is the same for a cancel, a block and a removal; never to a requester', async () => {
    const leo = await createUser('Leo');
    const noa = await createUser('Noa');
    await meet(sam, leo);
    await meet(sam, noa);
    const byCancel = await ask(agrim);
    const byBlock = await ask(leo);
    const byRemoval = await ask(noa);
    for (const id of [byCancel, byBlock, byRemoval]) await vouch(id, [priya]);
    // And the same three again, before Sam answers.
    const early = [await ask(agrim, sam, []), await ask(leo, sam, []), await ask(noa, sam, [])];

    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(early[0]);
    await agrim.api.cancelIntroRequest(byCancel);
    await leo.api.blockUser(sam.id);
    await noa.api.removeConnection(sam.id, true);

    const sent = await notificationsSince(last);
    const to = (user: TestUser) => sent.filter((n) => n.user_id === user.id);
    expect(to(agrim)).toEqual([]);
    expect(to(leo)).toEqual([]);
    expect(to(noa)).toEqual([]);
    for (const [user, ids] of [[sam, early], [priya, [byCancel, byBlock, byRemoval]]] as const) {
      expect(to(user)).toEqual(
        ids.map((id) => ({ user_id: user.id, kind: 'intro_closed', request_id: id, actor_id: null, conversation_id: null })),
      );
    }
    // And Priya's three items read alike: Closed, no outcome, no reason.
    for (const id of [byCancel, byBlock, byRemoval]) {
      expect(await item(priya, id)).toMatchObject({ status: 'closed', outcome: null, conversation_id: null });
    }
  });
});

describe("the requester's own block of a picked person (security review p2), per person", () => {
  it('shows nowhere: the requester and the mutual read Waiting, then the accept; the target can still answer', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    const before = shape((await item(agrim, id))!);
    const last = await lastNotification();
    await agrim.api.blockUser(priya.id);

    expect(shape((await item(agrim, id))!)).toEqual(before);
    expect((await item(sam, id))!.targets!.map((t) => [t.person.id, t.status])).toEqual([
      [priya.id, 'waiting'],
      [dev.id, 'waiting'],
    ]);
    // Nor to Priya: a card that closes by itself would say it. (Her yes: people-safety.test.ts.)
    expect(await item(priya, id)).toMatchObject({ status: 'needs_answer', outcome: null });
    expect(await notificationsSince(last)).toEqual([]);
    // Asking limits and cancel see it as open too (they use the same rule).
    expect((await agrim.api.getAskStatus()).mutuals.find((m) => m.mutual_id === sam.id)?.open_request_id).toBe(id);

    const { conversation_id } = await dev.api.respondToIntro(id, true);
    expect(await item(agrim, id)).toMatchObject({ status: 'accepted', target: { id: dev.id }, conversation_id });
    expect(JSON.stringify(await agrim.api.getInbox())).not.toContain(priya.id);
  });

  it('with every other person answered, it still reads Waiting until the request runs out', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    await agrim.api.blockUser(priya.id);
    await dev.api.respondToIntro(id, false);
    expect((await item(sam, id))?.status).toBe('waiting');
    expect((await item(agrim, id))?.status).toBe('waiting');
    // A cancel ends it, and for Priya it ends then, as for anybody who has not answered.
    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(id);
    expect(await notificationsSince(last)).toEqual([
      { user_id: priya.id, kind: 'intro_closed', request_id: id, actor_id: null, conversation_id: null },
    ]);
    expect((await item(agrim, id))?.status).toBe('closed');
  });
});

/** A request's times as stored, as exact text (microseconds; two times from one transaction are equal). */
async function requestTimes(id: string) {
  const [row] = await sql<{ status: string; created_at: string; vouched_at: string | null; closed_at: string | null; updated_at: string }>(
    `select status, created_at::text, vouched_at::text, closed_at::text, updated_at::text
       from public.intro_requests where id = $1`,
    [id],
  );
  return row;
}

/** One introduction's times as stored, as exact text. */
async function targetTimes(id: string, person: TestUser) {
  const [row] = await sql<{ status: string; created_at: string; answered_at: string | null; closed_at: string | null; updated_at: string }>(
    `select status, created_at::text, answered_at::text, closed_at::text, updated_at::text
       from public.intro_targets where request_id = $1 and target_id = $2`,
    [id, person.id],
  );
  return row;
}

// F27: "Add closed_at timestamptz to intro_requests, set when a request reaches accepted or
// closed", "The move to Past requests after 7 days is counted from closed_at", and "a trigger
// that sets updated_at = now() on every update to intro_requests and intro_targets".
describe('closed_at and updated_at (fixes F27)', () => {
  it('closed_at: empty while waiting; set at the first accept and kept by later answers; Past requests count from it', async () => {
    const id = await ask();
    expect(await requestTimes(id)).toMatchObject({ status: 'pending_vouch', closed_at: null });
    await vouch(id, [priya, dev, kai]);
    expect(await requestTimes(id)).toMatchObject({ status: 'vouched', closed_at: null });

    await ageRequest(id, 6); // asked and vouched 6 days ago
    await priya.api.respondToIntro(id, true);
    const firstAccept = (await targetTimes(id, priya)).answered_at;
    expect(firstAccept).not.toBeNull();
    expect(await requestTimes(id)).toMatchObject({ status: 'accepted', closed_at: firstAccept });
    await dev.api.respondToIntro(id, false);
    await kai.api.respondToIntro(id, true);
    expect((await requestTimes(id)).closed_at).toBe(firstAccept);

    // Asked 8 days ago, accepted 2 days ago: still in Inbox, for the requester and the mutual.
    await ageRequest(id, 2);
    expect((await item(agrim, id))?.status).toBe('accepted');
    expect((await item(sam, id))?.status).toBe('accepted');
    expect((await agrim.api.getPastRequests()).map((r) => r.id)).not.toContain(id);
    // Accepted just over 7 days ago: Past requests.
    await ageRequest(id, 5.01);
    expect(await item(agrim, id)).toBeUndefined();
    expect((await agrim.api.getPastRequests()).map((r) => r.id)).toContain(id);
  });

  it('closed_at: the time the request ends, by a pass or a cancel; an ignore ends only that introduction', async () => {
    const passed = await ask(agrim, sam, ['fundraising']);
    await sam.api.passOnRequest(passed);
    const p = await requestTimes(passed);
    expect(p.status).toBe('closed');
    expect(p.closed_at).toBe(p.updated_at); // the pass's own time, not the asking time
    expect(p.closed_at).not.toBe(p.created_at);

    const cancelled = await ask(agrim, sam, ['startups']);
    await vouch(cancelled, [priya]);
    await agrim.api.cancelIntroRequest(cancelled);
    const c = await requestTimes(cancelled);
    expect(c.status).toBe('closed');
    expect(c.closed_at).toBe(c.updated_at);
    expect(c.closed_at).not.toBe(c.vouched_at);
    expect(await targetTimes(cancelled, priya)).toMatchObject({ status: 'closed', closed_at: c.closed_at, updated_at: c.closed_at });

    const ignored = await ask(agrim, sam, ['backend']);
    await vouch(ignored, [priya, dev]);
    await priya.api.respondToIntro(ignored, false);
    expect(await requestTimes(ignored)).toMatchObject({ status: 'vouched', closed_at: null });
    await dev.api.respondToIntro(ignored, false);
    expect(await requestTimes(ignored)).toMatchObject({ status: 'vouched', closed_at: null });
    const [first, last] = [await targetTimes(ignored, priya), await targetTimes(ignored, dev)];
    for (const t of [first, last]) expect(t).toMatchObject({ status: 'closed', closed_at: t.answered_at });
    expect(first.answered_at).not.toBe(last.answered_at);
  });

  it('updated_at: every change to a waiting request or introduction stamps the time of that change, whatever the writer sends', async () => {
    const id = await ask();
    const asked = await requestTimes(id);
    expect(asked.updated_at).toBe(asked.created_at);
    await vouch(id, [priya, dev]);
    const vouched = await requestTimes(id);
    expect(vouched.updated_at).toBe(vouched.vouched_at);
    expect(vouched.updated_at).not.toBe(asked.updated_at);
    const waiting = await targetTimes(id, priya);
    expect(waiting.updated_at).toBe(waiting.created_at);

    // Even a privileged writer cannot set it: the trigger writes the time of the update itself.
    const [r] = await sql<{ stamped: boolean }>(
      `update public.intro_requests set updated_at = '2001-01-01' where id = $1 returning updated_at = now() as stamped`,
      [id],
    );
    expect(r.stamped).toBe(true);
    const [t] = await sql<{ stamped: boolean }>(
      `update public.intro_targets set updated_at = '2001-01-01' where request_id = $1 and target_id = $2
       returning updated_at = now() as stamped`,
      [id, priya.id],
    );
    expect(t.stamped).toBe(true);

    await priya.api.respondToIntro(id, true);
    const accepted = await targetTimes(id, priya);
    expect(accepted.updated_at).toBe(accepted.answered_at);
    const done = await requestTimes(id);
    expect(done.updated_at).toBe(done.closed_at);
    await dev.api.respondToIntro(id, false);
    const ignored = await targetTimes(id, dev);
    expect(ignored.updated_at).toBe(ignored.answered_at);

    // A finished request keeps the time it finished: a direct write is refused.
    await expect(sql(`update public.intro_requests set updated_at = now() where id = $1`, [id])).rejects.toThrow(/cannot change/);
    expect((await requestTimes(id)).updated_at).toBe(done.updated_at);
  });
});
