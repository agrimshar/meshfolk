// Chats: forged lines, leaving, muting, read receipts, the Chats list, idempotent sends.
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from './helpers/env.ts';
import { createUser, expectApiError, introduce, meet, sleep, uuid, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let group: string;
let direct: string;

beforeAll(async () => {
  agrim = await createUser('Agrim');
  sam = await createUser('Sam');
  priya = await createUser('Priya');
  await meet(sam, agrim);
  await meet(priya, sam);
  ({ conversationId: group } = await introduce(agrim, sam, priya));
  direct = await agrim.api.openDirectChat(sam.id);
});

/** A raw PostgREST insert with the user's token, bypassing createApi. */
async function rawInsert(user: TestUser, row: Record<string, unknown>) {
  const { data } = await user.client.auth.getSession();
  return fetch(`${env.apiUrl}/rest/v1/messages`, {
    method: 'POST',
    headers: {
      apikey: env.anonKey,
      authorization: `Bearer ${data.session!.access_token}`,
      'content-type': 'application/json',
      prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  });
}

describe('system and intro lines cannot be forged', () => {
  it('a client cannot set kind, sender or time', async () => {
    for (const row of [
      { conversation_id: group, body: 'Sam introduced you.', kind: 'system' },
      { conversation_id: group, body: 'I vouch', kind: 'intro' },
      { conversation_id: group, body: 'from Sam', sender_id: sam.id },
      { conversation_id: group, body: 'system line', sender_id: null },
      { conversation_id: group, body: 'from the past', created_at: '2020-01-01T00:00:00Z' },
      { conversation_id: group, body: 'pick my id', id: 1 },
    ]) {
      const res = await rawInsert(agrim, row);
      expect(res.status, JSON.stringify(row)).toBeGreaterThanOrEqual(400);
    }
    const kinds = (await sam.api.listMessages(group)).map((m) => [m.kind, m.sender_id]);
    expect(kinds.filter(([k]) => k !== 'text')).toEqual([['intro', sam.id], ['system', null]]);
    const forged = (await sam.api.listMessages(group)).filter((m) => m.body === 'from Sam' || m.body === 'I vouch');
    expect(forged).toEqual([]);
  });

  it('the server sets the time, whatever the client clock says', async () => {
    const before = Date.now();
    const sent = await agrim.api.sendMessage({ conversation_id: group, body: 'now' });
    expect(Math.abs(new Date(sent.created_at).getTime() - before)).toBeLessThan(5000);
    expect(sent).toMatchObject({ kind: 'text', sender_id: agrim.id });
  });

  it('nobody posts to a chat they are not in', async () => {
    const outsider = await createUser('Dev');
    await expectApiError(outsider.api.sendMessage({ conversation_id: group, body: 'hi' }), 'not_allowed');
    await expectApiError(outsider.api.sendMessage({ conversation_id: uuid(), body: 'hi' }), 'not_allowed');
    await expectApiError(outsider.api.getChat(group), 'not_allowed');
    await expectApiError(outsider.api.markRead(group), 'not_allowed');
    await expectApiError(outsider.api.setMuted(group, true), 'not_allowed');
    await expectApiError(outsider.api.leaveConversation(group), 'not_allowed');
  });
});

describe('leaving', () => {
  it('a left member cannot post, mark read or mute; reads only up to leaving; the chat leaves their list', async () => {
    const dev = await createUser('Dev');
    await meet(dev, sam);
    const { conversationId } = await introduce(agrim, sam, dev);
    await dev.api.sendMessage({ conversation_id: conversationId, body: 'hello all' });
    await dev.api.leaveConversation(conversationId);
    await agrim.api.sendMessage({ conversation_id: conversationId, body: 'after Dev left' });

    await expectApiError(dev.api.sendMessage({ conversation_id: conversationId, body: 'back' }), 'not_allowed');
    await expectApiError(dev.api.markRead(conversationId), 'not_allowed');
    await expectApiError(dev.api.setMuted(conversationId, true), 'not_allowed');
    expect((await dev.api.getChats()).map((c) => c.id)).not.toContain(conversationId);
    const devSees = (await dev.api.listMessages(conversationId)).map((m) => m.body);
    expect(devSees).toContain('Dev left');
    expect(devSees).not.toContain('after Dev left');

    const chat = await agrim.api.getChat(conversationId);
    expect(chat.members.find((m) => m.id === dev.id)?.left_at).toBeTruthy();
    const row = (await agrim.api.getChats()).find((c) => c.id === conversationId)!;
    expect(row.members.find((m) => m.id === dev.id)?.left).toBe(true);
    // Leaving keeps the introduction: Agrim and Dev are still introduced contacts.
    expect((await agrim.api.getProfile(dev.id)).kind).toBe('introduced');
  });

  // Security review p7: after leaving, Sam could watch each member's read time move, and see
  // later leavers and later activity. Nothing that happens after leaving may reach him.
  it('a member who left learns nothing that happens later: read times, who left after, last activity', async () => {
    const kai = await createUser('Kai');
    const lea = await createUser('Lea');
    const mia = await createUser('Mia');
    await meet(lea, kai);
    await meet(mia, lea);
    const { conversationId } = await introduce(kai, lea, mia);
    await mia.api.markRead(conversationId);
    await lea.api.sendMessage({ conversation_id: conversationId, body: 'Over to you two.' });

    // Before Lea leaves she sees read times as usual.
    expect((await lea.api.getChat(conversationId)).members.find((m) => m.id === mia.id)?.read_at).toBeTruthy();
    await lea.api.leaveConversation(conversationId);
    const leftAt = (await lea.api.getChat(conversationId)).me.left_at!;
    const networkBefore = (await lea.api.getNetwork()).find((c) => c.id === mia.id)!.last_active_at;

    await sleep(50);
    await mia.api.sendMessage({ conversation_id: conversationId, body: 'Hi Kai, after Lea left.' });
    await mia.api.markRead(conversationId);
    await kai.api.markRead(conversationId);
    await kai.api.leaveConversation(conversationId);

    const view = await lea.api.getChat(conversationId);
    // No read time at all once I have left: a cap at my leaving would still jump when someone
    // opens the chat later.
    expect(view.members.map((m) => m.read_at)).toEqual([null, null]);
    // Kai left after Lea: not shown to her.
    expect(view.members.map((m) => m.left_at)).toEqual([null, null]);
    expect(view.me.left_at).toBe(leftAt);
    // Mia's message after Lea left does not move Mia in Lea's network.
    const networkAfter = (await lea.api.getNetwork()).find((c) => c.id === mia.id)!.last_active_at;
    expect(networkAfter).toBe(networkBefore);
    expect(new Date(networkAfter) <= new Date(leftAt)).toBe(true);
    // The others still see everything as usual.
    const miaView = await mia.api.getChat(conversationId);
    expect(miaView.members.find((m) => m.id === lea.id)?.left_at).toBe(leftAt);
    expect(miaView.members.find((m) => m.id === kai.id)?.left_at).toBeTruthy();
  });

  it('a direct chat cannot be left', async () => {
    await expectApiError(agrim.api.leaveConversation(direct), 'not_allowed');
  });
});

describe('the Chats list and the chat screen', () => {
  it('lists my chats with other members, last message, unread and muted', async () => {
    await sam.api.sendMessage({ conversation_id: direct, body: 'Sure. Send it over.' });
    const chats = await agrim.api.getChats();
    expect(chats[0]).toMatchObject({
      id: direct,
      kind: 'direct',
      members: [{ id: sam.id, first_name: 'Sam', role: 'member', left: false, avatar: expect.any(Number) }],
      last_message: { sender_id: sam.id, sender_first_name: 'Sam', kind: 'text', preview: 'Sure. Send it over.' },
      unread: true,
      muted: false,
    });
    const groupRow = chats.find((c) => c.id === group)!;
    expect(groupRow.members.map((m) => [m.first_name, m.role]).sort()).toEqual([['Priya', 'target'], ['Sam', 'introducer']]);

    await agrim.api.markRead(direct);
    await agrim.api.setMuted(direct, true);
    const after = (await agrim.api.getChats()).find((c) => c.id === direct)!;
    expect(after).toMatchObject({ unread: false, muted: true });
    // Mute is mine alone.
    expect((await sam.api.getChats()).find((c) => c.id === direct)?.muted).toBe(false);
    await agrim.api.setMuted(direct, false);
  });

  it('an empty direct chat is not listed until it has a message', async () => {
    const kai = await createUser('Kai');
    await meet(kai, agrim);
    const chat = await agrim.api.openDirectChat(kai.id);
    expect((await kai.api.getChats()).map((c) => c.id)).not.toContain(chat);
    await agrim.api.sendMessage({ conversation_id: chat, body: 'Say hello' });
    expect((await kai.api.getChats()).map((c) => c.id)).toContain(chat);
  });

  it('read receipts: each other member\'s read_at tells whether my newest message was read', async () => {
    const mine = await agrim.api.sendMessage({ conversation_id: group, body: 'Thursday?' });
    let chat = await agrim.api.getChat(group);
    const readBy = (id: string) => chat.members.find((m) => m.id === id)!.read_at;
    const isRead = (at: string | null) => at !== null && new Date(at) >= new Date(mine.created_at);
    expect(isRead(readBy(priya.id))).toBe(false);
    await sleep(10);
    await priya.api.markRead(group);
    chat = await agrim.api.getChat(group);
    expect(isRead(readBy(priya.id))).toBe(true);
    expect(isRead(readBy(sam.id))).toBe(false);
    expect(chat.me).toMatchObject({ role: 'requester', muted: false, left_at: null });
  });

  it('a retried send with the same client_id is stored once', async () => {
    const clientId = uuid();
    const first = await agrim.api.sendMessage({ conversation_id: direct, body: 'queued offline', client_id: clientId });
    const retry = await agrim.api.sendMessage({ conversation_id: direct, body: 'queued offline', client_id: clientId });
    expect(retry.id).toBe(first.id);
    const copies = (await sam.api.listMessages(direct)).filter((m) => m.body === 'queued offline');
    expect(copies.length).toBe(1);
  });

  it('messages page newest first', async () => {
    for (let i = 0; i < 5; i += 1) await sam.api.sendMessage({ conversation_id: direct, body: `page ${i}` });
    const top = await agrim.api.listMessages(direct, { limit: 2 });
    expect(top.map((m) => m.body)).toEqual(['page 4', 'page 3']);
    const next = await agrim.api.listMessages(direct, { limit: 2, before_id: top[1].id });
    expect(next.map((m) => m.body)).toEqual(['page 2', 'page 1']);
  });
});
