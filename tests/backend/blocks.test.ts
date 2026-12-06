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
    const [{ last }] = await sql<{ last: string }>('select coalesce(max(id), 0) as last from public.notifications');
    await agrim.api.blockUser(sam.id);
    expect(await sql('select 1 from public.connections where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid))', [agrim.id, sam.id])).toEqual([]);
    expect((await agrim.api.getNetwork()).map((c) => c.id)).not.toContain(sam.id);
    expect((await sam.api.getNetwork()).map((c) => c.id)).not.toContain(agrim.id);
    expect(await agrim.api.getBlocked()).toEqual([
      { id: sam.id, first_name: 'Sam', avatar: expect.any(Number), blocked_at: expect.any(String) },
    ]);
    expect(await sam.api.getBlocked()).toEqual([]);
    await sleep(100);
    const created = await sql('select user_id, kind from public.notifications where id > $1 and user_id in ($2, $3)', [last, agrim.id, sam.id]);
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

  it('not counted as a second hop, both ways and whoever blocked', async () => {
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
    expect(await through(kai, 'data engineering')).toEqual([]);
    expect(await through(lea, 'data engineering')).toEqual([]);
    expect(await through(agrim, 'mobile')).toEqual([]);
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

  it('in the old direct chat: the chat leaves the blocker\'s list; the blocked person\'s messages never reach the blocker, and they see no sign', async () => {
    await agrim.api.blockUser(sam.id);
    expect((await agrim.api.getChats()).map((c) => c.id)).not.toContain(directChat);

    const samBefore = await sam.api.listMessages(directChat);
    const ghost = await sam.api.sendMessage({ conversation_id: directChat, body: 'after the block, from Sam' });
    expect(ghost.id).toBeGreaterThan(0);
    // Sam's side: his chat and history look exactly as before, plus his own message.
    expect((await sam.api.listMessages(directChat)).slice(1)).toEqual(samBefore);
    expect((await sam.api.getChats()).find((c) => c.id === directChat)?.last_message?.preview).toBe('after the block, from Sam');
    // Agrim's side: none of Sam's messages, old or new.
    expect((await agrim.api.listMessages(directChat)).map((m) => m.body)).toEqual(['before the block, from Agrim']);
  });

  it('read receipts stop at the block: Agrim opening the chat never shows Sam "Read"', async () => {
    await agrim.api.blockUser(sam.id);
    const ghost = await sam.api.sendMessage({ conversation_id: directChat, body: 'did you read this?' });
    await sleep(20);
    await agrim.api.markRead(directChat);
    const samView = await sam.api.getChat(directChat);
    const agrimRead = samView.members[0].read_at;
    expect(agrimRead === null || new Date(agrimRead) < new Date(ghost.created_at)).toBe(true);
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

  it('in the old direct chat they stay hidden for good; after the unblock nothing reaches either side until a new scan', async () => {
    await agrim.api.markRead(directChat);
    await sam.api.markRead(directChat);
    await agrim.api.blockUser(sam.id);
    await sam.api.sendMessage({ conversation_id: directChat, body: 'why did you go quiet?' });
    await sam.api.sendMessage({ conversation_id: directChat, body: 'answer me' });
    await agrim.api.unblockUser(sam.id);

    // Agrim: none of what Sam wrote during the block.
    expect(await bodies(agrim)).toEqual(before);
    // Not connected any more: each side's new messages are kept for the sender only.
    await sam.api.sendMessage({ conversation_id: directChat, body: 'still here' });
    await agrim.api.sendMessage({ conversation_id: directChat, body: 'ok' });
    expect(await bodies(agrim)).toEqual([...before, 'ok']);
    expect(await bodies(sam)).toEqual([...before, 'why did you go quiet?', 'answer me', 'still here']);
    // Agrim's list: the chat does not come back, with or without unread messages.
    expect((await agrim.api.getChats()).map((c) => c.id)).not.toContain(directChat);
    // Sam's list: unchanged, his own message last, nothing unread. No sign.
    expect((await sam.api.getChats()).find((c) => c.id === directChat)).toMatchObject({
      unread: false,
      last_message: { preview: 'still here', sender_id: sam.id },
    });

    // A new scan connects them again: the chat is back in Agrim's list as it was before the
    // block, plus his own message; nothing from the gap ever arrives, and new messages do.
    await meet(sam, agrim);
    expect((await agrim.api.getChats()).find((c) => c.id === directChat)).toMatchObject({
      unread: false,
      last_message: { preview: 'ok', sender_id: agrim.id },
    });
    await sam.api.sendMessage({ conversation_id: directChat, body: 'hello again' });
    expect(await bodies(agrim)).toEqual([...before, 'ok', 'hello again']);
    expect(await bodies(sam)).toEqual([...before, 'why did you go quiet?', 'answer me', 'still here', 'hello again']);
    expect((await agrim.api.getChats()).find((c) => c.id === directChat)).toMatchObject({
      unread: true,
      last_message: { preview: 'hello again' },
    });
  });

  it('"Read" never shows under a message that did not reach the reader, also after the unblock and a new scan', async () => {
    await agrim.api.markRead(directChat);
    await agrim.api.blockUser(sam.id);
    const ghost = await sam.api.sendMessage({ conversation_id: directChat, body: 'did you read this?' });
    await agrim.api.unblockUser(sam.id);
    await meet(sam, agrim);
    await sleep(20);
    await agrim.api.markRead(directChat); // Agrim opens the chat again, after the gap
    const read = (await sam.api.getChat(directChat)).members[0].read_at;
    expect(read !== null && new Date(read) < new Date(ghost.created_at)).toBe(true);
    // A message that does arrive gets its "Read" as usual.
    const arrived = await sam.api.sendMessage({ conversation_id: directChat, body: 'and this one?' });
    await sleep(20);
    await agrim.api.markRead(directChat);
    const later = (await sam.api.getChat(directChat)).members[0].read_at;
    expect(new Date(later!) >= new Date(arrived.created_at)).toBe(true);
  });

  it('the blocked sender gets no sign: the same response, in the same time, as a message that arrives', async () => {
    const samPriya = await sam.api.openDirectChat(priya.id);
    await agrim.api.blockUser(sam.id);
    const time = async (conversation: string, i: number) => {
      const started = performance.now();
      const message = await sam.api.sendMessage({ conversation_id: conversation, body: `timing ${i}` });
      return { ms: performance.now() - started, message };
    };
    const hidden: number[] = [];
    const shown: number[] = [];
    for (let i = 0; i < 15; i += 1) {
      const h = await time(directChat, i);
      const s = await time(samPriya, i);
      hidden.push(h.ms);
      shown.push(s.ms);
      expect(Object.keys(h.message).sort()).toEqual(Object.keys(s.message).sort());
      expect(h.message).toMatchObject({ sender_id: sam.id, kind: 'text', body: `timing ${i}` });
    }
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    expect(Math.abs(median(hidden) - median(shown))).toBeLessThan(25);
  });
});

describe('cannot ask through each other', () => {
  it('a new request is refused both ways, like for a stranger', async () => {
    await agrim.api.blockUser(sam.id);
    await expectApiError(sam.api.createIntroRequest({ mutual_id: agrim.id, message: 'hi' }), 'not_allowed');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'hi' }), 'not_allowed');
    await expectApiError(sam.api.createIntroRequest({ mutual_id: stranger.id, message: 'hi' }), 'not_allowed');
  });

  it('open requests between them close; the blocked requester reads Closed, exactly like after a pass', async () => {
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
      const { id: _i, asked_at: _a, mutual: _mu, ...rest } = samInbox.find((r) => r.id === id)!;
      return rest;
    };
    expect(strip(samAsks)).toMatchObject({ status: 'closed', outcome: null, target: null });
    expect(strip(samAsks)).toEqual(strip(passed)); // nothing says it was a block
    await expectApiError(agrim.api.getVouchCandidates(samAsks), 'not_allowed');
    // The blocker no longer sees requests with the person they blocked.
    expect((await agrim.api.getInbox()).map((r) => r.id)).not.toContain(samAsks);
  });

  it('a request in which they are requester and target closes too; requester and mutual see only Closed', async () => {
    // Agrim asks Priya; Priya vouches for Agrim to the stranger, who then blocks Agrim.
    await meet(stranger, priya);
    const id = await agrim.api.createIntroRequest({ mutual_id: priya.id, message: 'Anyone at all?' });
    await priya.api.submitVouch({ request_id: id, target_id: stranger.id, note: 'Trustworthy.' });
    await stranger.api.blockUser(agrim.id);
    await expectApiError(stranger.api.respondToIntro(id, true), 'not_allowed');
    expect((await stranger.api.getInbox()).map((r) => r.id)).not.toContain(id); // blocker's lists drop it
    expect((await agrim.api.getInbox()).find((r) => r.id === id)).toMatchObject({ status: 'closed', outcome: null, target: null });
    expect((await priya.api.getInbox()).find((r) => r.id === id)).toMatchObject({ status: 'closed', outcome: 'vouched' });
  });

  it('the mutual never picks a target who blocked the requester, and cannot be told why', async () => {
    const id = await agrim.api.createIntroRequest({ mutual_id: priya.id, message: 'Anyone at all?' });
    await meet(stranger, priya);
    expect((await priya.api.getVouchCandidates(id)).map((c) => c.id)).toContain(stranger.id);
    await stranger.api.blockUser(agrim.id);
    expect((await priya.api.getVouchCandidates(id)).map((c) => c.id)).not.toContain(stranger.id);
    await expectApiError(priya.api.submitVouch({ request_id: id, target_id: stranger.id, note: 'x' }), 'not_allowed');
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
    const { id: _id, asked_at: _a, tags: _t, requester: _r, ...rest } = r;
    return rest;
  };

  it("the requester's own block of the target changes nothing they can read, until the request's normal end", async () => {
    const kai = await createUser('Kai');
    const id = await askLea(kai);
    await lea.api.submitVouch({ request_id: id, target_id: mia.id, note: 'Kai is sharp.' });
    const seen = async () => JSON.stringify([await kai.api.getInbox(), await kai.api.getPastRequests()]);
    const start = await seen();

    // The probe: block and unblock candidate ids, one by one, and watch the request.
    for (const x of [uuid(), noa.id, mia.id]) {
      await kai.api.blockUser(x);
      expect(await seen()).toBe(start);
      expect(await kai.api.createIntroRequest({ mutual_id: lea.id, message: 'again?', tags: ['fundraising'] })).toBe(id);
      await kai.api.unblockUser(x);
      expect(await seen()).toBe(start);
    }
    // The mutual and the target see what any block shows them: closed at once.
    expect(await item(lea, id)).toMatchObject({ status: 'closed', outcome: 'vouched' });
    expect(await item(mia, id)).toMatchObject({ status: 'closed', outcome: null });
    await expectApiError(mia.api.respondToIntro(id, true), 'not_allowed');

    // At the end of its 7 days it reads to Kai exactly like a vouched request nobody
    // answered, and it moves to Past at the same time.
    const control = await kai.api.createIntroRequest({ mutual_id: lea.id, message: 'Who knows fundraising?', tags: ['startups'] });
    await lea.api.submitVouch({ request_id: control, target_id: noa.id, note: 'Kai is sharp.' });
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
    await lea.api.submitVouch({ request_id: kaiAsk, target_id: mia.id, note: 'Kai is sharp.' });
    await lea.api.submitVouch({ request_id: olaAsk, target_id: noa.id, note: 'Ola is sharp.' });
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
    expect(views[0].map((v) => (v as { status?: string } | undefined)?.status)).toEqual(['waiting', undefined, 'closed', 'closed']);
  });
});

describe('cannot scan each other', () => {
  it('a code is refused both ways like an expired code, and is not used up', async () => {
    await agrim.api.blockUser(sam.id);
    const agrimCode = await agrim.api.createQrToken();
    await expectApiError(sam.api.redeemQrToken(agrimCode.token), 'not_allowed');
    const samCode = await sam.api.createQrToken();
    await expectApiError(agrim.api.redeemQrToken(samCode.token), 'not_allowed');
    await expect(stranger.api.redeemQrToken(agrimCode.token)).resolves.toMatchObject({ id: agrim.id });
    await expect(stranger.api.redeemQrToken(samCode.token)).resolves.toMatchObject({ id: sam.id });
    // No notification for the refused scans.
    const kinds = (await agrim.api.listNotifications()).filter((n) => n.actor_id === sam.id).map((n) => n.kind);
    expect(kinds).toEqual(['connected']); // only the original meeting
  });
});
