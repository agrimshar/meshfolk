// Blocks (product rule 12, security requirements 3 and 12, design decision 23, build package
// "Block"): every bullet, from the blocker's side and from the blocked person's side.
// Blocker: Agrim. Blocked: Sam.
import { beforeEach, describe, expect, it } from 'vitest';
import type { InboxRequest } from '../../src/lib/api.types.ts';
import {
  ageRequest,
  createUser,
  expectApiError,
  introduce,
  meet,
  signedOut,
  sleep,
  sql,
  uuid,
  type TestUser,
} from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let dev: TestUser;
let stranger: TestUser;
let directChat: string;

beforeEach(async () => {
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['product-design'] });
  priya = await createUser('Priya', { tags: ['fundraising'] });
  dev = await createUser('Dev', { tags: ['backend'] });
  stranger = await createUser('Stranger');
  await meet(agrim, sam);
  await meet(priya, sam);
  await meet(priya, agrim);
  await meet(dev, agrim);
  directChat = await agrim.api.openDirectChat(sam.id);
  await agrim.api.sendMessage({ conversation_id: directChat, body: 'before the block, from Agrim' });
  await sam.api.sendMessage({ conversation_id: directChat, body: 'before the block, from Sam' });
});

describe('the block itself', () => {
  it('deletes both connection rows and lists the person under Your profile; nobody is notified', async () => {
    const [{ last }] = await sql<{ last: string }>('select clock_timestamp()::text as last');
    await agrim.api.blockUser(sam.id);
    expect(await sql('select 1 from public.connections where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid))', [agrim.id, sam.id])).toEqual([]);
    expect((await agrim.api.getNetwork()).map((c) => c.id)).not.toContain(sam.id);
    expect((await sam.api.getNetwork()).map((c) => c.id)).not.toContain(agrim.id);
    expect(await agrim.api.getBlocked()).toEqual([
      { id: sam.id, first_name: 'Sam', avatar: expect.any(Number), blocked_at: expect.any(String) },
    ]);
    expect(await sam.api.getBlocked()).toEqual([]);
    await sleep(100);
    const created = await sql('select user_id, kind from public.notifications where created_at > $1 and user_id in ($2, $3)', [last, agrim.id, sam.id]);
    expect(created).toEqual([]);
  });

  it('blocking someone who does not exist, or twice, looks like success; blocking myself does not', async () => {
    await agrim.api.blockUser(uuid());
    await agrim.api.blockUser(sam.id);
    await agrim.api.blockUser(sam.id);
    await expectApiError(agrim.api.blockUser(agrim.id), 'not_allowed');
    expect((await agrim.api.getBlocked()).length).toBe(1);
  });

  it('unblock removes the block but not the connection; a new scan reconnects', async () => {
    await agrim.api.blockUser(sam.id);
    await agrim.api.unblockUser(sam.id);
    expect(await agrim.api.getBlocked()).toEqual([]);
    await expectApiError(agrim.api.getProfile(sam.id), 'not_allowed');
    await meet(sam, agrim);
    expect((await agrim.api.getProfile(sam.id)).kind).toBe('met');
  });
});

describe('cannot find each other', () => {
  it('not in network, profile or direct search, both ways', async () => {
    await agrim.api.blockUser(sam.id);
    for (const [me, them] of [[agrim, sam], [sam, agrim]] as const) {
      await expectApiError(me.api.getProfile(them.id), 'not_allowed');
      const search = await me.api.searchNetwork({ text: 'design data engineering' });
      expect(JSON.stringify(search)).not.toContain(them.id);
    }
  });

  it('a second hop: whom I blocked is not counted; whoever blocked me is, as if they had only removed me', async () => {
    // Kai and Lea each met only Priya, who has met Agrim. Each is a second hop for Agrim and
    // Agrim is a second hop for each, through Priya.
    const kai = await createUser('Kai', { tags: ['mobile'] });
    const lea = await createUser('Lea', { tags: ['mobile'] });
    await meet(kai, priya);
    await meet(lea, priya);
    const through = async (u: TestUser, text: string) => (await u.api.searchNetwork({ text })).through;
    expect(await through(kai, 'data engineering')).toEqual([{ mutual: expect.objectContaining({ id: priya.id }), count: 1 }]);
    expect(await through(agrim, 'mobile')).toEqual([{ mutual: expect.objectContaining({ id: priya.id }), count: 2 }]);

    await agrim.api.blockUser(kai.id); // Agrim blocks Kai
    await lea.api.blockUser(agrim.id); // Lea blocks Agrim
    // Kai was blocked: nothing changes, so a count never tells it. Lea did the blocking.
    expect(await through(kai, 'data engineering')).toEqual([{ mutual: expect.objectContaining({ id: priya.id }), count: 1 }]);
    expect(await through(lea, 'data engineering')).toEqual([]);
    // Of the two, Agrim misses only the one he blocked himself.
    expect(await through(agrim, 'mobile')).toEqual([{ mutual: expect.objectContaining({ id: priya.id }), count: 1 }]);
    // Priya, who blocked nobody, still sees everyone.
    expect((await priya.api.searchNetwork({ text: 'mobile' })).direct.map((d) => d.first_name).sort()).toEqual(['Kai', 'Lea']);
  });
});

describe('cannot message each other', () => {
  it('a new direct chat is refused both ways, like for a stranger', async () => {
    await agrim.api.blockUser(sam.id);
    await expectApiError(sam.api.openDirectChat(agrim.id), 'not_allowed');
    await expectApiError(agrim.api.openDirectChat(sam.id), 'not_allowed');
    await expectApiError(sam.api.openDirectChat(stranger.id), 'not_allowed');
  });

  it('in the old direct chat: the chat leaves the blocker\'s list; neither can send, exactly as after a both-ways removal (fixes F20)', async () => {
    await agrim.api.blockUser(sam.id);
    expect((await agrim.api.getChats()).map((c) => c.id)).not.toContain(directChat);

    const samBefore = await sam.api.listMessages(directChat);
    await expectApiError(sam.api.sendMessage({ conversation_id: directChat, body: 'after the block, from Sam' }), 'not_allowed');
    await expectApiError(agrim.api.sendMessage({ conversation_id: directChat, body: 'after the block, from Agrim' }), 'not_allowed');
    // Sam's side: his chat and history as before; the composer gives way.
    expect(await sam.api.listMessages(directChat)).toEqual(samBefore);
    expect((await sam.api.getChats()).find((c) => c.id === directChat)?.last_message?.preview).toBe('before the block, from Sam');
    expect((await sam.api.getChat(directChat)).can_send).toBe(false);
    // Agrim's side: none of Sam's messages.
    expect((await agrim.api.listMessages(directChat)).map((m) => m.body)).toEqual(['before the block, from Agrim']);
  });

  it('read receipts stop at the block: Agrim opening the chat never moves Sam\'s "Read" past it', async () => {
    await agrim.api.blockUser(sam.id);
    const [{ at }] = await sql<{ at: Date }>(
      'select created_at as at from public.blocks where blocker_id = $1 and blocked_id = $2', [agrim.id, sam.id]);
    await sleep(20);
    await agrim.api.markRead(directChat);
    const agrimRead = (await sam.api.getChat(directChat)).members[0].read_at;
    expect(agrimRead === null || new Date(agrimRead) <= at).toBe(true);
  });

  it('in a shared group chat: each stops seeing what the other sends after the block; others see both', async () => {
    // Dev asks Agrim to introduce him to Sam: the group is Dev, Agrim (introducer) and Sam.
    const { conversationId: group } = await introduce(dev, agrim, sam);
    await sam.api.sendMessage({ conversation_id: group, body: 'Sam before' });
    await agrim.api.sendMessage({ conversation_id: group, body: 'Agrim before' });

    await agrim.api.blockUser(sam.id);
    await sam.api.sendMessage({ conversation_id: group, body: 'Sam after' });
    await agrim.api.sendMessage({ conversation_id: group, body: 'Agrim after' });
    await dev.api.sendMessage({ conversation_id: group, body: 'Dev after' });

    const bodies = async (u: TestUser) =>
      (await u.api.listMessages(group)).filter((m) => m.kind === 'text').map((m) => m.body).reverse();
    expect(await bodies(dev)).toEqual(['Sam before', 'Agrim before', 'Sam after', 'Agrim after', 'Dev after']);
    // Agrim (blocker): nothing from Sam, before or after.
    expect(await bodies(agrim)).toEqual(['Agrim before', 'Agrim after', 'Dev after']);
    // Sam (blocked): his history unchanged, Agrim's new message never arrives.
    expect(await bodies(sam)).toEqual(['Sam before', 'Agrim before', 'Sam after', 'Dev after']);
    // The chat stays in both lists with every member shown: no sign.
    for (const u of [agrim, sam]) {
      const chat = (await u.api.getChats()).find((c) => c.id === group)!;
      expect(chat.members.map((m) => m.left)).toEqual([false, false]);
    }

    // Security review p3: after the unblock, what each wrote during the block stays hidden
    // from the other for good. Agrim sees Sam's older messages again; new ones reach both.
    await agrim.api.unblockUser(sam.id);
    expect(await bodies(agrim)).toEqual(['Sam before', 'Agrim before', 'Agrim after', 'Dev after']);
    expect(await bodies(sam)).toEqual(['Sam before', 'Agrim before', 'Sam after', 'Dev after']);
    await sam.api.sendMessage({ conversation_id: group, body: 'Sam later' });
    await agrim.api.sendMessage({ conversation_id: group, body: 'Agrim later' });
    expect((await bodies(agrim)).slice(-2)).toEqual(['Sam later', 'Agrim later']);
    expect((await bodies(sam)).slice(-2)).toEqual(['Sam later', 'Agrim later']);
    expect((await bodies(dev)).slice(-2)).toEqual(['Sam later', 'Agrim later']);
  });
});

describe('messages written while blocked (security review p3)', () => {
  const bodies = async (u: TestUser) => (await u.api.listMessages(directChat)).map((m) => m.body).reverse();
  const before = ['before the block, from Agrim', 'before the block, from Sam'];

  it('in the old direct chat nothing can be sent during the block or after the unblock, until a new scan', async () => {
    await agrim.api.markRead(directChat);
    await sam.api.markRead(directChat);
    await agrim.api.blockUser(sam.id);
    await expectApiError(sam.api.sendMessage({ conversation_id: directChat, body: 'why did you go quiet?' }), 'not_allowed');
    await agrim.api.unblockUser(sam.id);

    // Not connected any more: the same as after a both-ways removal.
    await expectApiError(sam.api.sendMessage({ conversation_id: directChat, body: 'still here' }), 'not_allowed');
    await expectApiError(agrim.api.sendMessage({ conversation_id: directChat, body: 'ok' }), 'not_allowed');
    for (const u of [agrim, sam]) expect((await u.api.getChat(directChat)).can_send).toBe(false);
    expect(await bodies(agrim)).toEqual(before);
    expect(await bodies(sam)).toEqual(before);
    // Agrim's list: the chat does not come back. Sam's list: unchanged, nothing unread.
    expect((await agrim.api.getChats()).map((c) => c.id)).not.toContain(directChat);
    expect((await sam.api.getChats()).find((c) => c.id === directChat)).toMatchObject({
      unread: false,
      last_message: { preview: 'before the block, from Sam', sender_id: sam.id },
    });

    // A new scan connects them again: the chat is back in Agrim's list, and new messages reach both.
    await meet(sam, agrim);
    expect((await agrim.api.getChat(directChat)).can_send).toBe(true);
    expect((await agrim.api.getChats()).find((c) => c.id === directChat)).toMatchObject({
      unread: false,
      last_message: { preview: 'before the block, from Sam' },
    });
    const arrived = await sam.api.sendMessage({ conversation_id: directChat, body: 'hello again' });
    expect(await bodies(agrim)).toEqual([...before, 'hello again']);
    expect(await bodies(sam)).toEqual([...before, 'hello again']);
    expect((await agrim.api.getChats()).find((c) => c.id === directChat)).toMatchObject({
      unread: true,
      last_message: { preview: 'hello again' },
    });
    // "Read" works again for a message that arrives.
    await sleep(20);
    await agrim.api.markRead(directChat);
    const read = (await sam.api.getChat(directChat)).members[0].read_at;
    expect(new Date(read!) >= new Date(arrived.created_at)).toBe(true);
  });

  it('the blocked person is told only what a both-ways removal tells: the same error and the same chat', async () => {
    // Priya blocks Sam. Agrim removes Dev for both of them.
    const samPriya = await sam.api.openDirectChat(priya.id);
    const devAgrim = await dev.api.openDirectChat(agrim.id);
    await sam.api.sendMessage({ conversation_id: samPriya, body: 'hi Priya' });
    await dev.api.sendMessage({ conversation_id: devAgrim, body: 'hi Agrim' });
    await priya.api.blockUser(sam.id);
    await agrim.api.removeConnection(dev.id, true);

    const tries = (u: TestUser, conversation: string) =>
      u.api.sendMessage({ conversation_id: conversation, body: 'still there?' })
        .then(() => 'sent', (e: { code?: string }) => e.code);
    expect(await tries(sam, samPriya)).toBe('not_allowed');
    expect(await tries(dev, devAgrim)).toBe('not_allowed');
    // The chat screen, without the ids, names, faces and times that differ between the two.
    const view = async (u: TestUser, conversation: string) => {
      const { id: _i, created_at: _c, me, members, ...rest } = await u.api.getChat(conversation);
      return {
        ...rest,
        me: { ...me, read_at: null },
        members: members.map(({ id: _id, first_name: _f, avatar: _a, joined_at: _j, read_at: _r, ...m }) => m),
      };
    };
    expect(await view(sam, samPriya)).toEqual(await view(dev, devAgrim));
    expect(await view(sam, samPriya)).toMatchObject({ can_send: false, members: [{ kind: null, introduced_by_name: null }] });
    // Each keeps the chat in their list.
    expect((await sam.api.getChats()).map((c) => c.id)).toContain(samPriya);
    expect((await dev.api.getChats()).map((c) => c.id)).toContain(devAgrim);
  });
});

describe('cannot ask through each other', () => {
  it('a new request is refused both ways, like for a stranger', async () => {
    await agrim.api.blockUser(sam.id);
    await expectApiError(sam.api.createIntroRequest({ mutual_id: agrim.id, message: 'hi' }), 'not_allowed');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'hi' }), 'not_allowed');
    await expectApiError(sam.api.createIntroRequest({ mutual_id: stranger.id, message: 'hi' }), 'not_allowed');
  });

  it('open requests between them close; the blocked requester reads Waiting, exactly like after a pass', async () => {
    const samAsks = await sam.api.createIntroRequest({ mutual_id: agrim.id, message: 'Anyone for backend?', tags: ['backend'] });
    const agrimAsks = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone for fundraising?' });
    const passed = await sam.api.createIntroRequest({ mutual_id: priya.id, message: 'Anyone for backend?', tags: ['backend'] });
    await priya.api.passOnRequest(passed);

    await agrim.api.blockUser(sam.id);
    const rows = await sql<{ id: string; status: string; close_reason: string }>(
      'select id, status, close_reason from public.intro_requests where id = any($1)', [[samAsks, agrimAsks]]);
    expect(rows.every((r) => r.status === 'closed' && r.close_reason === 'blocked')).toBe(true);

    const samInbox = await sam.api.getInbox();
    const strip = (id: string) => {
      const { id: _i, asked_at: _a, closes_at: _c, mutual: _mu, ...rest } = samInbox.find((r) => r.id === id)!;
      return rest;
    };
    expect(strip(samAsks)).toMatchObject({ status: 'waiting', outcome: null, target: null });
    expect(strip(samAsks)).toEqual(strip(passed)); // nothing says it was a block
    await expectApiError(agrim.api.getVouchCandidates(samAsks), 'not_allowed');
    // The blocker no longer sees requests with the person they blocked.
    expect((await agrim.api.getInbox()).map((r) => r.id)).not.toContain(samAsks);
  });

  it('a request in which they are requester and target closes too; requester and mutual see nothing of it', async () => {
    // Agrim asks Priya; Priya vouches for Agrim to the stranger, who then blocks Agrim.
    await meet(stranger, priya);
    const id = await agrim.api.createIntroRequest({ mutual_id: priya.id, message: 'Anyone at all?' });
    await priya.api.submitVouch({ request_id: id, targets: [{ target_id: stranger.id, note: 'Trustworthy.' }] });
    await stranger.api.blockUser(agrim.id);
    await expectApiError(stranger.api.respondToIntro(id, true), 'not_allowed');
    expect((await stranger.api.getInbox()).map((r) => r.id)).not.toContain(id); // blocker's lists drop it
    expect((await agrim.api.getInbox()).find((r) => r.id === id)).toMatchObject({ status: 'waiting', outcome: null, target: null });
    expect((await priya.api.getInbox()).find((r) => r.id === id)).toMatchObject({ status: 'waiting', outcome: 'vouched' });
  });

  it('the mutual cannot tell that someone blocked the requester: they can be picked, and never hear of it', async () => {
    const id = await agrim.api.createIntroRequest({ mutual_id: priya.id, message: 'Anyone at all?' });
    await meet(stranger, priya);
    const before = await priya.api.getVouchCandidates(id);
    expect(before.map((c) => c.id)).toContain(stranger.id);
    await stranger.api.blockUser(agrim.id);
    expect(await priya.api.getVouchCandidates(id)).toEqual(before);
    await priya.api.submitVouch({ request_id: id, targets: [{ target_id: stranger.id, note: 'x' }] });
    expect((await priya.api.getInbox()).find((r) => r.id === id)?.targets).toMatchObject([{ status: 'waiting' }]);
    await stranger.api.unblockUser(agrim.id);
    expect(await stranger.api.getInbox()).toEqual([]);
    expect((await stranger.api.listNotifications()).map((n) => n.request_id)).not.toContain(id);
  });
});

describe('a block cannot test who the target is (security review p2)', () => {
  // Lea is the mutual. Mia and Noa are Lea's met contacts; the requesters never met them.
  let lea: TestUser;
  let mia: TestUser;
  let noa: TestUser;
  beforeEach(async () => {
    lea = await createUser('Lea');
    mia = await createUser('Mia', { tags: ['fundraising'] });
    noa = await createUser('Noa', { tags: ['fundraising'] });
    await meet(mia, lea);
    await meet(noa, lea);
  });
  const askLea = async (u: TestUser, tags = ['fundraising']) => {
    await meet(lea, u);
    return u.api.createIntroRequest({ mutual_id: lea.id, message: 'Who knows fundraising?', tags });
  };
  const item = async (u: TestUser, id: string) => (await u.api.getInbox()).find((r) => r.id === id);
  const strip = (r: InboxRequest | undefined) => {
    if (!r) return r;
    const { id: _id, asked_at: _a, closes_at: _c, tags: _t, requester: _r, ...rest } = r;
    return rest;
  };

  it("the requester's own block of the target changes nothing they can read, until the request's normal end", async () => {
    const kai = await createUser('Kai');
    const id = await askLea(kai);
    await lea.api.submitVouch({ request_id: id, targets: [{ target_id: mia.id, note: 'Kai is sharp.' }] });
    const seen = async () => JSON.stringify([await kai.api.getInbox(), await kai.api.getPastRequests()]);
    const start = await seen();

    // The probe: block and unblock candidate ids, one by one, and watch the request.
    for (const x of [uuid(), noa.id, mia.id]) {
      await kai.api.blockUser(x);
      expect(await seen()).toBe(start);
      expect(await kai.api.createIntroRequest({ mutual_id: lea.id, message: 'Who knows fundraising?', tags: ['fundraising'] })).toBe(id);
      await kai.api.unblockUser(x);
      expect(await seen()).toBe(start);
    }
    // The mutual reads waiting, as for silence. So does the target (a yes: people-safety.test.ts).
    expect(await item(lea, id)).toMatchObject({ status: 'waiting', outcome: 'vouched' });
    expect(await item(mia, id)).toMatchObject({ status: 'needs_answer', outcome: null });

    // At the end of its 7 days it reads to Kai exactly like a vouched request nobody
    // answered, and it moves to Past at the same time.
    const control = await kai.api.createIntroRequest({ mutual_id: lea.id, message: 'Who knows fundraising?', tags: ['startups'] });
    await lea.api.submitVouch({ request_id: control, targets: [{ target_id: noa.id, note: 'Kai is sharp.' }] });
    for (const r of [id, control]) await ageRequest(r, 6.99);
    expect(strip(await item(kai, id))).toEqual(strip(await item(kai, control)));
    expect((await item(kai, id))?.status).toBe('waiting');
    for (const r of [id, control]) await ageRequest(r, 0.02);
    expect((await item(kai, id))?.status).toBe('closed');
    expect(strip(await item(kai, id))).toEqual(strip(await item(kai, control)));
    for (const r of [id, control]) await ageRequest(r, 7);
    const past = await kai.api.getPastRequests();
    expect(past.map((r) => r.id).sort()).toEqual([id, control].sort());
    expect(strip(past.find((r) => r.id === id))).toEqual(strip(past.find((r) => r.id === control)));
    expect((await kai.api.getInbox()).map((r) => r.id)).toEqual([]);
  });

  it('block the target, block the mutual, unblock both: the same as those steps with someone who is not the target', async () => {
    // Kai's target is Mia; Ola's target is Noa. Each blocks Mia, then Lea, then unblocks both.
    const kai = await createUser('Kai');
    const ola = await createUser('Ola');
    const kaiAsk = await askLea(kai);
    const olaAsk = await askLea(ola);
    await lea.api.submitVouch({ request_id: kaiAsk, targets: [{ target_id: mia.id, note: 'Kai is sharp.' }] });
    await lea.api.submitVouch({ request_id: olaAsk, targets: [{ target_id: noa.id, note: 'Ola is sharp.' }] });
    const steps: [TestUser, string][] = [[kai, kaiAsk], [ola, olaAsk]];
    const views: unknown[][] = [[], []];
    for (const [n, [u, id]] of steps.entries()) {
      await u.api.blockUser(mia.id);
      views[n].push(strip(await item(u, id)));
      await u.api.blockUser(lea.id);
      views[n].push(strip(await item(u, id))); // gone from my lists while Lea is blocked
      await u.api.unblockUser(lea.id);
      views[n].push(strip(await item(u, id)));
      await u.api.unblockUser(mia.id);
      views[n].push(strip(await item(u, id)));
    }
    expect(views[0]).toEqual(views[1]);
    expect(views[0].map((v) => (v as { status?: string } | undefined)?.status)).toEqual(['waiting', undefined, 'waiting', 'waiting']);
  });
});

describe('cannot scan each other', () => {
  it('a code is refused both ways like one that is used up, and it is: no other phone and no link shows a difference', async () => {
    await agrim.api.blockUser(sam.id);
    for (const [owner, scanner] of [[agrim, sam], [sam, agrim]]) {
      const { token } = await owner.api.createQrToken();
      await expectApiError(scanner.api.redeemQrToken(token), 'not_allowed');
      await expectApiError(scanner.api.redeemQrToken(token), 'not_allowed');
      await expectApiError(stranger.api.redeemQrToken(token), 'not_allowed');
      await expectApiError(signedOut().api.claimQrToken(token), 'not_allowed');
    }
    // The owner's screen moves on to the next code, and does not hear who it was.
    const kinds = (await agrim.api.listNotifications()).map((n) => [n.kind, n.actor_id]);
    expect(kinds.filter(([kind]) => kind !== 'connected')).toEqual([['code_held', null]]);
  });
});
