// The introduction request state machine (security requirement 2): wrong role, wrong status,
// backward moves, replays, expiry, relationship checks, masking and notifications.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ageRequest,
  createUser,
  expectApiError,
  meet,
  sql,
  uuid,
  type TestUser,
} from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let dev: TestUser;

// A fresh cast per test: Agrim - Sam - Priya, and Dev, Sam's other contact.
beforeEach(async () => {
  agrim = await createUser('Agrim');
  sam = await createUser('Sam', { tags: ['product-design'] });
  priya = await createUser('Priya', { tags: ['fundraising', 'startups'] });
  dev = await createUser('Dev', { tags: ['backend', 'postgres'] });
  await meet(sam, agrim);
  await meet(priya, sam);
  await meet(dev, sam);
});

function ask(tags: string[] = ['fundraising'], message = 'Who knows fundraising?') {
  return agrim.api.createIntroRequest({ mutual_id: sam.id, message, tags });
}

async function inboxItem(user: TestUser, id: string) {
  return (await user.api.getInbox()).find((r) => r.id === id);
}

async function status(id: string) {
  const [row] = await sql<{ status: string }>('select status from public.intro_requests where id = $1', [id]);
  return row.status;
}

describe('roles', () => {
  it('only the mutual can vouch, pass or list candidates', async () => {
    const id = await ask();
    for (const user of [agrim, priya, dev]) {
      await expectApiError(user.api.getVouchCandidates(id), 'not_allowed');
      await expectApiError(user.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'x' }] }), 'not_allowed');
      await expectApiError(user.api.passOnRequest(id), 'not_allowed');
    }
    expect(await status(id)).toBe('pending_vouch');
  });

  it('only the target can accept or ignore', async () => {
    const id = await ask();
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    for (const user of [agrim, sam, dev]) {
      await expectApiError(user.api.respondToIntro(id, true), 'not_allowed');
      await expectApiError(user.api.respondToIntro(id, false), 'not_allowed');
    }
    expect(await status(id)).toBe('vouched');
  });

  it('the requester must have met the mutual; strangers and introduced contacts cannot be asked', async () => {
    const stranger = await createUser('Kai');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: stranger.id, message: 'hi' }), 'not_allowed');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: uuid(), message: 'hi' }), 'not_allowed');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: agrim.id, message: 'hi' }), 'not_allowed');
  });
});

describe('status and order', () => {
  it('the target cannot answer before the vouch', async () => {
    const id = await ask();
    await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
  });

  it('no step can be taken twice (replays)', async () => {
    const id = await ask();
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Other.' }] }), 'not_allowed');
    await expectApiError(sam.api.passOnRequest(id), 'not_allowed');

    const first = await priya.api.respondToIntro(id, true);
    await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
    await expectApiError(priya.api.respondToIntro(id, false), 'not_allowed');
    const [{ chats }] = await sql<{ chats: string }>(
      'select count(*) as chats from public.conversations where request_id = $1', [id]);
    expect(chats).toBe('1');
    const pair = await sql('select kind from public.connections where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid))', [agrim.id, priya.id]);
    expect(pair).toEqual([{ kind: 'introduced' }, { kind: 'introduced' }]);
    expect(first.conversation_id).toBeTruthy();
  });

  it('a passed request cannot be vouched, answered or passed again', async () => {
    const id = await ask();
    await sam.api.passOnRequest(id);
    await expectApiError(sam.api.passOnRequest(id), 'not_allowed');
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'x' }] }), 'not_allowed');
    await expectApiError(sam.api.getVouchCandidates(id), 'not_allowed');
    expect(await status(id)).toBe('closed');
  });

  it('an ignored request cannot be accepted afterwards', async () => {
    const id = await ask();
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await priya.api.respondToIntro(id, false);
    await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
    // Nobody else learns of it: the request goes on.
    expect(await status(id)).toBe('vouched');
    expect(await sql('select 1 from public.connections where user_a = $1 and user_b = $2', [agrim.id, priya.id])).toEqual([]);
  });

  it('the database refuses backward and skipping moves even from a privileged writer', async () => {
    const id = await ask();
    await expect(sql(`update public.intro_requests set status = 'accepted' where id = $1`, [id])).rejects.toThrow();
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await expect(sql(`update public.intro_requests set status = 'pending_vouch', vouched_at = null where id = $1`, [id])).rejects.toThrow(/cannot move|immutable/);
    await expect(sql(`update public.intro_targets set vouch_note = 'changed' where request_id = $1`, [id])).rejects.toThrow(/immutable/);
    await priya.api.respondToIntro(id, true);
    await expect(sql(`update public.intro_requests set status = 'closed', close_reason = 'cancelled', closed_at = now() where id = $1`, [id])).rejects.toThrow(/cannot move|cannot change/);
    await expect(sql(`update public.intro_targets set status = 'pending', answered_at = null, conversation_id = null where request_id = $1`, [id])).rejects.toThrow(/cannot move|cannot change/);
    await expect(sql(`update public.intro_requests set message = 'changed' where id = $1`, [id])).rejects.toThrow(/immutable/);
  });
});

describe('the same ask twice', () => {
  const myRequests = async () =>
    (await sql<{ n: string }>('select count(*) as n from public.intro_requests where requester_id = $1', [agrim.id]))[0].n;
  const samNotified = async (id: string) =>
    (await sam.api.listNotifications()).filter((n) => n.kind === 'intro_request' && n.request_id === id).length;

  it('an identical open ask returns the first request: one row, one notification', async () => {
    const first = await ask(['fundraising', 'startups'], 'Who knows fundraising?');
    // Same mutual, same words, same set of tags (other order, other case, a repeat).
    const again = await ask(['Startups', 'fundraising', 'startups'], ' Who knows fundraising? ');
    expect(again).toBe(first);
    expect(await myRequests()).toBe('1');
    const [row] = await sql<{ message: string }>('select message from public.intro_requests where id = $1', [first]);
    expect(row.message).toBe('Who knows fundraising?');
    expect(await samNotified(first)).toBe(1);
    // Nothing changes for either side: one card for Sam, one row for Agrim.
    expect((await sam.api.getInbox()).map((r) => r.id)).toEqual([first]);
    expect((await agrim.api.getInbox()).map((r) => r.id)).toEqual([first]);
    // Two empty tag sets are the same set.
    const fromProfile = await ask([], 'Hi Sam, any ideas?');
    expect(await ask([], 'Hi Sam, any ideas?')).toBe(fromProfile);
    expect(await myRequests()).toBe('2');
  });

  it('the same mutual with other tags or other words is a new ask', async () => {
    const ids = [
      await ask(['fundraising']), await ask(['fundraising', 'startups']), await ask([]), await ask(['fundraising'], 'A lawyer?'),
    ];
    expect(new Set(ids).size).toBe(4);
    expect(await myRequests()).toBe('4');
    expect((await sam.api.getInbox()).length).toBe(4);
    for (const id of ids) expect(await samNotified(id)).toBe(1);
  });

  it('after a cancel, an expiry or an accept, the same ask is a new request', async () => {
    // One tag set per case, so the cases never meet.
    const cancelled = await ask(['fundraising']);
    await agrim.api.cancelIntroRequest(cancelled);
    expect(await ask(['fundraising'])).not.toBe(cancelled);

    const expired = await ask(['postgres']);
    await ageRequest(expired, 7.01);
    expect(await ask(['postgres'])).not.toBe(expired);

    const accepted = await ask(['angel-investing']);
    await sam.api.submitVouch({ request_id: accepted, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await priya.api.respondToIntro(accepted, true);
    expect(await ask(['angel-investing'])).not.toBe(accepted);

    expect(await myRequests()).toBe('6');
  });

  // Security review p1: the answer to a re-ask must change only when what Agrim reads changes.
  // The Inbox reads waiting until day 7 after a vouch, an ignore and a pass, and so does this.
  it('the same ask answers the same whatever Sam or Priya did', async () => {
    const statusOf = async (id: string) => (await inboxItem(agrim, id))?.status;

    // Sam vouches, then Priya ignores.
    const vouched = await ask(['startups']);
    expect(await ask(['startups'])).toBe(vouched);
    await sam.api.submitVouch({ request_id: vouched, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    expect(await statusOf(vouched)).toBe('waiting');
    expect(await ask(['startups'])).toBe(vouched); // after the vouch: still the same request
    expect(await myRequests()).toBe('1');
    await priya.api.respondToIntro(vouched, false);
    expect(await statusOf(vouched)).toBe('waiting');

    // Sam passes.
    const passed = await ask(['fundraising']);
    expect(await ask(['fundraising'])).toBe(passed);
    await sam.api.passOnRequest(passed);
    expect(await statusOf(passed)).toBe('waiting');

    // Nothing tells "the target ignored" from "Sam passed" from silence.
    expect(await ask(['startups'])).toBe(vouched);
    expect(await ask(['fundraising'])).toBe(passed);
    // Sam sees one card per ask, never a duplicate after his vouch.
    const samCards = (await sam.api.getInbox()).map((r) => r.id);
    expect(samCards.filter((id) => id === vouched)).toEqual([vouched]);
  });

  it('after a block by the person asked, the same ask answers as before, until the ask is over', async () => {
    // It still reads waiting, so a refusal here would tell Agrim of the block.
    const id = await ask();
    await sam.api.blockUser(agrim.id);
    expect(await ask()).toBe(id);
    expect(await myRequests()).toBe('1');
    // Anything new to Sam is refused, and so is the same ask once the old one is over.
    await expectApiError(ask(['startups']), 'not_allowed');
    await ageRequest(id, 7.01);
    await expectApiError(ask(), 'not_allowed');
  });

  it('after my own block, the same ask is refused: the old id never comes back', async () => {
    await ask();
    await agrim.api.blockUser(sam.id);
    await expectApiError(ask(), 'not_allowed');
  });
});

describe('expiry (day 4 for the mutual, day 7 for everyone else)', () => {
  it('an expired request accepts no step and reads closed to everyone', async () => {
    const waitingForVouch = await ask();
    const waitingForAnswer = await ask(['startups']); // other tags: not the same ask
    await sam.api.submitVouch({ request_id: waitingForAnswer, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await ageRequest(waitingForVouch, 7.01);
    await ageRequest(waitingForAnswer, 7.01);

    await expectApiError(sam.api.getVouchCandidates(waitingForVouch), 'too_late');
    await expectApiError(sam.api.submitVouch({ request_id: waitingForVouch, targets: [{ target_id: priya.id, note: 'x' }] }), 'too_late');
    await expectApiError(sam.api.passOnRequest(waitingForVouch), 'too_late');
    await expectApiError(priya.api.respondToIntro(waitingForAnswer, true), 'too_late');

    expect((await inboxItem(agrim, waitingForVouch))?.status).toBe('closed');
    expect((await inboxItem(sam, waitingForVouch))?.status).toBe('closed');
    expect((await inboxItem(sam, waitingForAnswer))?.status).toBe('closed');
    expect((await inboxItem(priya, waitingForAnswer))?.status).toBe('closed');
    // Not rewritten: the table still says pending; every read computes the expiry.
    expect(await status(waitingForVouch)).toBe('pending_vouch');
  });

  it('just under 4 days it is still open to the mutual, just under 7 to the target', async () => {
    const id = await ask();
    await ageRequest(id, 3.99);
    expect((await inboxItem(sam, id))?.status).toBe('needs_answer');
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await ageRequest(id, 3);
    expect((await inboxItem(priya, id))?.status).toBe('needs_answer');
    await priya.api.respondToIntro(id, true);
  });

  it('finished requests stay in Inbox for 7 days after they finish for me, then move to Past requests', async () => {
    const accepted = await ask();
    await sam.api.submitVouch({ request_id: accepted, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await priya.api.respondToIntro(accepted, true);
    const passed = await ask(['startups']);
    await sam.api.passOnRequest(passed);
    const cancelled = await ask(['backend']);
    await agrim.api.cancelIntroRequest(cancelled);
    const expiring = await ask(['postgres']);
    const all = [accepted, passed, cancelled, expiring];

    for (const id of all) await ageRequest(id, 6);
    // Waiting (Agrim is not told of the pass), then Accepted, then Closed (fixes F27).
    expect((await agrim.api.getInbox()).map((r) => r.id)).toEqual([expiring, passed, accepted, cancelled]);
    expect(await agrim.api.getPastRequests()).toEqual([]);

    // Stopped by Agrim himself, or accepted, 8 days ago: past. The others ended at day 7, one day
    // ago: still Inbox.
    for (const id of all) await ageRequest(id, 2);
    expect((await agrim.api.getInbox()).map((r) => [r.id, r.status])).toEqual([[expiring, 'closed'], [passed, 'closed']]);
    expect((await agrim.api.getPastRequests()).map((r) => [r.id, r.status])).toEqual([[cancelled, 'closed'], [accepted, 'accepted']]);
    // Sam passed 8 days ago himself.
    expect((await sam.api.getPastRequests()).map((r) => r.id)).toEqual([cancelled, passed, accepted]);
    for (const id of all) await ageRequest(id, 7);
    expect(await agrim.api.getInbox()).toEqual([]);
    expect((await agrim.api.getPastRequests()).map((r) => r.id)).toEqual([expiring, cancelled, passed, accepted]);
    // Sam's Past requests, marked with his own action.
    const samPast = await sam.api.getPastRequests();
    expect(samPast.find((r) => r.id === passed)).toMatchObject({ status: 'closed', outcome: 'passed' });
    expect(samPast.find((r) => r.id === accepted)).toMatchObject({
      status: 'accepted', outcome: 'vouched', target: expect.objectContaining({ first_name: 'Priya' }),
    });
  });
});

describe('who can be introduced', () => {
  it('the target must be the mutual\'s met contact and not the requester; one who knows the requester is as good as any', async () => {
    const id = await ask();
    const stranger = await createUser('Kai', { tags: ['fundraising'] });
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: stranger.id, note: 'x' }] }), 'not_allowed');
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: agrim.id, note: 'x' }] }), 'not_allowed');
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: sam.id, note: 'x' }] }), 'not_allowed');
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: uuid(), note: 'x' }] }), 'not_allowed');

    // Sam cannot tell that Agrim knows Priya himself by now.
    const before = await sam.api.getVouchCandidates(id);
    await meet(priya, agrim);
    expect(await sam.api.getVouchCandidates(id)).toEqual(before);
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'x' }, { target_id: dev.id, note: 'Dev is great.' }] });
    expect((await inboxItem(priya, id))?.status).toBe('needs_answer');
  });

  it('a contact blocked either way with the requester stays in the list; the vouch is taken and never delivered', async () => {
    const id = await ask(['fundraising', 'backend']);
    const before = await sam.api.getVouchCandidates(id);
    expect(before.map((c) => c.first_name).sort()).toEqual(['Dev', 'Priya']);
    await priya.api.blockUser(agrim.id);
    await agrim.api.blockUser(dev.id);
    expect(await sam.api.getVouchCandidates(id)).toEqual(before);
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'x' }, { target_id: dev.id, note: 'x' }] });
    expect((await inboxItem(sam, id))?.targets?.map((t) => t.status)).toEqual(['waiting', 'waiting']);
    for (const user of [priya, dev]) {
      expect(await inboxItem(user, id)).toBeUndefined();
      expect((await user.api.listNotifications()).map((n) => n.request_id)).not.toContain(id);
      await expectApiError(user.api.respondToIntro(id, true), 'not_allowed');
    }
  });

  it('candidates: tag matches first, then everyone else; an ask always matches its words too', async () => {
    const tagged = await ask(['fundraising']);
    expect((await sam.api.getVouchCandidates(tagged)).map((c) => [c.first_name, c.matched_tags, c.match])).toEqual([
      ['Priya', ['fundraising'], true],
      ['Dev', [], false],
    ]);

    const fromProfile = await ask([], 'Hi Sam, do you know anyone who works with Postgres?');
    expect((await sam.api.getVouchCandidates(fromProfile)).map((c) => [c.first_name, c.matched_tags, c.match])).toEqual([
      ['Dev', ['postgres'], true],
      ['Priya', [], false],
    ]);

    const nothingMatches = await ask([], 'Hi Sam, can you help me?');
    expect(nothingMatches).not.toBe(fromProfile);
    const all = await sam.api.getVouchCandidates(nothingMatches);
    expect(all.map((c) => c.first_name).sort()).toEqual(['Dev', 'Priya']);
    expect(all.every((c) => c.matched_tags.length === 0)).toBe(true);

    // A tag that one unmet person holds is never named to Agrim, so his ask cannot carry it. Its words do.
    const byWords = await ask(['fundraising'], 'Someone who knows Postgres, or fundraising?');
    expect((await sam.api.getVouchCandidates(byWords)).map((c) => [c.first_name, c.matched_tags, c.match])).toEqual([
      ['Priya', ['fundraising'], true],
      ['Dev', ['postgres'], true],
    ]);
    // Who holds the ask's tag comes before whoever only shares more words with it.
    const wordy = await ask(['startups'], 'A startup that needs a backend on Postgres');
    expect((await sam.api.getVouchCandidates(wordy)).map((c) => [c.first_name, c.matched_tags.length])).toEqual([['Priya', 1], ['Dev', 2]]);

    // Priya drops the tag after the ask: the request still works, Sam still chooses.
    await priya.api.updateProfile({ tags: ['startups'] });
    const after = await sam.api.getVouchCandidates(tagged);
    expect(after.map((c) => c.first_name).sort()).toEqual(['Dev', 'Priya']);
    await sam.api.submitVouch({ request_id: tagged, targets: [{ target_id: priya.id, note: 'Still the right person.' }] });
  });
});

describe('what each person sees', () => {
  it('masks by role and status, and shows each person only their own action', async () => {
    const id = await ask();
    expect(await inboxItem(agrim, id)).toMatchObject({ role: 'requester', status: 'waiting', outcome: null, target: null });
    expect(await inboxItem(priya, id)).toBeUndefined(); // not her request until the vouch

    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    expect(await inboxItem(agrim, id)).toMatchObject({ status: 'waiting', target: null, vouch_note: null, vouched_at: null });
    expect(await inboxItem(sam, id)).toMatchObject({ status: 'waiting', outcome: 'vouched', target: { id: priya.id }, vouch_note: 'Good egg.' });
    const priyaCard = await inboxItem(priya, id);
    expect(priyaCard).toMatchObject({
      role: 'target', status: 'needs_answer', asked_at: null,
      requester: { id: agrim.id, first_name: 'Agrim' }, mutual: { id: sam.id }, vouch_note: 'Good egg.',
    });
    expect(priyaCard?.vouched_at).toBeTruthy();

    await priya.api.respondToIntro(id, false);
    expect(await inboxItem(priya, id)).toMatchObject({ status: 'closed', outcome: 'ignored' });
    // Sam and Agrim still read waiting: nothing says that Priya ignored it.
    expect(await inboxItem(sam, id)).toMatchObject({ status: 'waiting', outcome: 'vouched' });
    expect(await inboxItem(agrim, id)).toMatchObject({ status: 'waiting', outcome: null, target: null, vouch_note: null });
    // No finish time in any item, for anyone.
    for (const user of [agrim, sam, priya]) {
      for (const item of await user.api.getInbox()) {
        expect(Object.keys(item).sort()).toEqual([
          'answer_by', 'asked_at', 'can_add', 'closes_at', 'conversation_id', 'helped', 'id', 'message', 'mutual', 'outcome',
          'requester', 'role', 'status', 'tags', 'target', 'targets', 'vouch_note', 'vouched_at',
        ]);
      }
    }
  });

  it('Inbox order: needs-answer first, then newest by the one time I may see', async () => {
    // Three different tag sets, so these are three asks, not one.
    const first = await ask(['fundraising']);
    const second = await ask(['startups']);
    const third = await ask(['fundraising', 'startups']);
    await sam.api.submitVouch({ request_id: third, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    await sam.api.submitVouch({ request_id: first, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    const ids = async (user: TestUser) => (await user.api.getInbox()).map((r) => r.id);
    expect(await ids(agrim)).toEqual([third, second, first]); // by asked_at
    expect(await ids(sam)).toEqual([second, third, first]); // needs-answer, then by asked_at
    expect(await ids(priya)).toEqual([first, third]); // by vouched_at: first was vouched last
    await priya.api.respondToIntro(first, false);
    expect(await ids(priya)).toEqual([third, first]); // needs-answer first
  });

  it('accepted: everyone gets the chat; the requester now sees the target and the note', async () => {
    const id = await ask();
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    const { conversation_id } = await priya.api.respondToIntro(id, true);
    for (const user of [agrim, sam, priya]) {
      expect(await inboxItem(user, id)).toMatchObject({ status: 'accepted', conversation_id });
    }
    expect(await inboxItem(agrim, id)).toMatchObject({ target: { id: priya.id, first_name: 'Priya' }, vouch_note: 'Good egg.' });
  });
});

describe('notifications along the way', () => {
  it('mutual on ask, target on vouch, requester and mutual on accept; nothing on pass or ignore', async () => {
    const kinds = async (user: TestUser) =>
      (await user.api.listNotifications()).filter((n) => n.kind !== 'connected').map((n) => [n.kind, n.request_id, n.conversation_id]);

    const id = await ask();
    expect(await kinds(sam)).toEqual([['intro_request', id, null]]);
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Good egg.' }] });
    expect(await kinds(priya)).toEqual([['intro_vouched', id, null]]);
    expect(await kinds(agrim)).toEqual([]);
    const { conversation_id } = await priya.api.respondToIntro(id, true);
    expect(await kinds(agrim)).toEqual([['intro_accepted', id, conversation_id]]);
    expect((await kinds(sam)).at(-1)).toEqual(['intro_opened', id, conversation_id]);

    const passed = await ask(['startups']);
    await sam.api.passOnRequest(passed);
    const ignored = await ask(['backend']);
    await sam.api.submitVouch({ request_id: ignored, targets: [{ target_id: dev.id, note: 'Dev.' }] });
    await dev.api.respondToIntro(ignored, false);
    expect(await kinds(agrim)).toEqual([['intro_accepted', id, conversation_id]]);
  });
});
