// Vouching for up to three people (fixes F26), cancelling a request (F25) and the server-side
// Inbox order (F27). The security cases: the requester learns nothing about who was picked,
// how many, or their notes, before an accept; targets never learn about each other; every
// ending reads the same (rule 8); intro_closed never names a reason and never reaches the
// requester.
// Requester: Agrim. Mutual: Sam. Sam's contacts, none known to Agrim: Priya, Dev, Kai.
import { beforeEach, describe, expect, it } from 'vitest';
import type { InboxRequest } from '../../src/lib/api.types.ts';
import { createUser, expectApiError, meet, sql, uuid, type TestUser } from './helpers/world.ts';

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

async function lastNotification(): Promise<number> {
  const [{ last }] = await sql<{ last: string }>('select coalesce(max(id), 0) as last from public.notifications');
  return Number(last);
}

async function notificationsSince(last: number) {
  return sql<{ user_id: string; kind: string; request_id: string | null; actor_id: string | null; conversation_id: string | null }>(
    'select user_id, kind, request_id, actor_id, conversation_id from public.notifications where id > $1 order by id',
    [last],
  );
}

/** An Inbox item without what always differs between two requests. */
function shape({ id: _id, message: _m, tags: _t, asked_at: _a, vouched_at: _v, ...rest }: InboxRequest) {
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
    // A replay, or a second vouch, is refused.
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
      [dev.id, 'closed', null],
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

  it('the request waits while anyone is still waiting, and closes when nobody is left', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    await priya.api.respondToIntro(id, false);
    expect((await item(agrim, id))?.status).toBe('waiting');
    expect((await item(sam, id))?.status).toBe('waiting');
    await dev.api.respondToIntro(id, false);
    expect((await item(agrim, id))?.status).toBe('closed');
    expect((await item(sam, id))?.status).toBe('closed');

    // Rule 8: closed by two ignores reads exactly like closed by a pass.
    const passed = await ask(agrim, sam, ['startups']);
    await sam.api.passOnRequest(passed);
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
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'n' }] }), 'not_allowed');
  });

  it('after the vouch: every waiting target is told the same way and can no longer answer', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(id);
    expect((await notificationsSince(last)).map((n) => [n.user_id, n.kind, n.request_id]).sort()).toEqual(
      [
        [sam.id, 'intro_closed', id],
        [priya.id, 'intro_closed', id],
        [dev.id, 'intro_closed', id],
      ].sort(),
    );
    expect(await item(priya, id)).toMatchObject({ status: 'closed', outcome: null });
    await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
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

    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(byCancel);
    await leo.api.blockUser(sam.id);
    await noa.api.removeConnection(sam.id, true);

    const sent = await notificationsSince(last);
    const to = (user: TestUser) => sent.filter((n) => n.user_id === user.id);
    expect(to(agrim)).toEqual([]);
    expect(to(leo)).toEqual([]);
    expect(to(noa)).toEqual([]);
    for (const user of [sam, priya]) {
      expect(to(user)).toEqual(
        [byCancel, byBlock, byRemoval].map((id) => ({ user_id: user.id, kind: 'intro_closed', request_id: id, actor_id: null, conversation_id: null })),
      );
    }
    // And Priya's three items read alike: Closed, no outcome, no reason.
    for (const id of [byCancel, byBlock, byRemoval]) {
      expect(await item(priya, id)).toMatchObject({ status: 'closed', outcome: null, conversation_id: null });
    }
  });
});

describe("the requester's own block of a picked person (security review p2), per person", () => {
  it('that introduction closes for the mutual and the target; the requester still reads Waiting, then the accept', async () => {
    const id = await ask();
    await vouch(id, [priya, dev]);
    const before = shape((await item(agrim, id))!);
    const last = await lastNotification();
    await agrim.api.blockUser(priya.id);

    expect(shape((await item(agrim, id))!)).toEqual(before);
    expect((await item(sam, id))!.targets!.map((t) => [t.person.id, t.status])).toEqual([
      [priya.id, 'closed'],
      [dev.id, 'waiting'],
    ]);
    // Priya reads it like a cancel: Closed, and the same id-only intro_closed.
    expect(await item(priya, id)).toMatchObject({ status: 'closed', outcome: null });
    expect(await notificationsSince(last)).toEqual([
      { user_id: priya.id, kind: 'intro_closed', request_id: id, actor_id: null, conversation_id: null },
    ]);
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
    expect((await item(sam, id))?.status).toBe('closed');
    expect((await item(agrim, id))?.status).toBe('waiting');
    // A cancel ends the mask for Agrim only: nobody else is told anything.
    const last = await lastNotification();
    await agrim.api.cancelIntroRequest(id);
    expect(await notificationsSince(last)).toEqual([]);
    expect((await item(agrim, id))?.status).toBe('closed');
  });
});
