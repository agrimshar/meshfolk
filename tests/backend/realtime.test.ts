// Realtime: new messages and notifications reach each person on a private topic of their own
// (supabase/migrations/20261224000300_private_realtime.sql); each member's private channel in a
// conversation (typing and read broadcasts, sent by the server) admits only that member, while
// current. Nothing travels on a public channel.
import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AppNotification, Message } from '../../src/lib/api.types.ts';
import { conversationTopic, liveTopic, type MeshfolkClient } from '../../src/lib/api.ts';
import { env } from './helpers/env.ts';
import {
  createUser,
  expectApiError,
  introduce,
  meet,
  signedOut,
  signIn,
  sleep,
  sql,
  waitFor,
  warmRealtime,
  type TestUser,
} from './helpers/world.ts';

// How long to keep listening before deciding that something did not arrive. Steady-state
// delivery measured on this stack is under 600 ms.
const SILENCE_MS = 2500;

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let direct: string;

const tokenOf = async (client: MeshfolkClient) => (await client.auth.getSession()).data.session!.access_token;

/** Joins a topic with no help from the api. The first status, and every broadcast it hears. */
async function listenRaw(client: MeshfolkClient, topic: string, options = { private: true }) {
  const heard: { event: string; payload: Record<string, unknown> }[] = [];
  const channel = client
    .channel(topic, { config: options })
    .on('broadcast', { event: '*' }, ({ event, payload }) => heard.push({ event, payload }));
  const status = await new Promise<string>((resolve) => channel.subscribe((s) => resolve(s)));
  return { status, heard, channel, stop: () => client.removeChannel(channel) };
}

beforeAll(async () => {
  await warmRealtime();
  agrim = await createUser('Agrim');
  sam = await createUser('Sam');
  priya = await createUser('Priya');
  await meet(agrim, sam);
  await meet(priya, sam);
  await meet(priya, agrim);
  direct = await agrim.api.openDirectChat(sam.id); // Priya knows both but is not in this chat
});

describe('messages', () => {
  it('a message reaches the members and nobody else', async () => {
    const got: Record<string, Message[]> = { agrim: [], sam: [], priya: [], priyaFiltered: [] };
    const stops = await Promise.all([
      agrim.api.realtime.onMessage((m) => got.agrim.push(m)),
      sam.api.realtime.onMessage((m) => got.sam.push(m), { conversation_id: direct }),
      priya.api.realtime.onMessage((m) => got.priya.push(m)),
      priya.api.realtime.onMessage((m) => got.priyaFiltered.push(m), { conversation_id: direct }),
    ]);
    await sleep(500);

    const sent = await agrim.api.sendMessage({ conversation_id: direct, body: 'for Sam only' });
    await waitFor(() => (got.agrim.length && got.sam.length ? true : undefined));
    expect(got.agrim[0]).toMatchObject({ id: sent.id, body: 'for Sam only', sender_id: agrim.id });
    expect(got.sam[0]).toMatchObject({ id: sent.id, body: 'for Sam only' });
    await sleep(SILENCE_MS);
    expect(got.priya).toEqual([]);
    expect(got.priyaFiltered).toEqual([]);
    await Promise.all(stops.map((stop) => stop()));
  });

  it('a blocked person\'s message in a shared group chat never reaches the blocker over Realtime', async () => {
    // Kai asks Lea for an introduction to Noa; then Noa blocks Kai.
    const kai = await createUser('Kai');
    const lea = await createUser('Lea');
    const noa = await createUser('Noa');
    await meet(kai, lea);
    await meet(noa, lea);
    const { conversationId: group } = await introduce(kai, lea, noa);
    await noa.api.blockUser(kai.id);

    const noaGot: Message[] = [];
    const kaiGot: Message[] = [];
    const stops = await Promise.all([
      noa.api.realtime.onMessage((m) => noaGot.push(m)),
      kai.api.realtime.onMessage((m) => kaiGot.push(m), { conversation_id: group }),
    ]);
    await sleep(500);
    await kai.api.sendMessage({ conversation_id: group, body: 'hello?' });
    await waitFor(() => (kaiGot.some((m) => m.body === 'hello?') ? true : undefined)); // Kai sees his own: no sign
    await sleep(SILENCE_MS);
    expect(noaGot.filter((m) => m.body === 'hello?')).toEqual([]);
    await Promise.all(stops.map((stop) => stop()));
  });

  it('a blocked person cannot send in the old direct chat (fixes F20), and nothing reaches the blocker', async () => {
    const dev = await createUser('Dev');
    await meet(dev, agrim);
    const chat = await dev.api.openDirectChat(agrim.id);
    await agrim.api.blockUser(dev.id);

    const agrimGot: Message[] = [];
    const stop = await agrim.api.realtime.onMessage((m) => agrimGot.push(m));
    await sleep(500);
    await expectApiError(dev.api.sendMessage({ conversation_id: chat, body: 'hello?' }), 'not_allowed');
    await sleep(SILENCE_MS);
    expect(agrimGot).toEqual([]);
    await stop();
  });
});

describe('notifications', () => {
  it('a notification reaches its owner only: ids and a kind', async () => {
    const kai = await createUser('Kai');
    const got: Record<string, AppNotification[]> = { agrim: [], priya: [] };
    const stops = await Promise.all([
      agrim.api.realtime.onNotification((n) => got.agrim.push(n)),
      priya.api.realtime.onNotification((n) => got.priya.push(n)),
    ]);
    await meet(agrim, kai); // notifies Agrim and Kai
    await waitFor(() => (got.agrim.length ? true : undefined));
    expect(got.agrim[0]).toEqual({
      id: expect.any(Number), user_id: agrim.id, kind: 'connected', actor_id: kai.id,
      request_id: null, conversation_id: null, created_at: expect.any(String),
    });
    await sleep(SILENCE_MS);
    expect(got.priya).toEqual([]);
    await Promise.all(stops.map((stop) => stop()));
  });
});

describe('my live topic', () => {
  it('only its own session can join it: not a stranger, not my other phone, not a signed-out caller', async () => {
    const mine = liveTopic(await tokenOf(agrim.client));
    const [second, third] = await Promise.all([1, 2].map(() => signIn(agrim.email, agrim.password)));
    const own = await listenRaw(agrim.client, mine);
    expect(own.status).toBe('SUBSCRIBED');
    // One each: Realtime answers a refused join after 5 s, and a socket's joins one by one.
    const refused = await Promise.all([
      listenRaw(priya.client, mine),
      listenRaw(second!.client, mine),
      listenRaw(signedOut().client, mine),
      listenRaw(agrim.client, mine.replace(agrim.id, priya.id)),
      listenRaw(third!.client, `user:${agrim.id}`),
    ]);
    expect(refused.map((raw) => raw.status)).toEqual(refused.map(() => 'CHANNEL_ERROR'));
    await Promise.all(refused.map((raw) => raw.stop()));
    await own.stop();
  });

  it('every phone I am signed in on gets the message', async () => {
    const second = await signIn(sam.email, sam.password);
    const heard: string[] = [];
    const stops = await Promise.all([
      sam.api.realtime.onMessage((m) => heard.push(`first ${m.body}`)),
      second.api.realtime.onMessage((m) => heard.push(`second ${m.body}`)),
    ]);
    await agrim.api.sendMessage({ conversation_id: direct, body: 'to both' });
    await waitFor(() => (heard.length === 2 ? true : undefined));
    expect(heard.sort()).toEqual(['first to both', 'second to both']);
    await Promise.all(stops.map((stop) => stop()));
  });

  it('with the public key alone nobody learns that something happened: no table changes, no public topic', async () => {
    const heard: unknown[] = [];
    const topic = liveTopic(await tokenOf(sam.client));
    const watchers = [signedOut().client, priya.client];
    const spies = await Promise.all(watchers.map((client) => listenRaw(client, topic, { private: false })));
    for (const client of watchers) {
      for (const table of ['messages', 'notifications']) {
        const channel = client.channel(`watch-${table}`).on(
          'postgres_changes', { event: '*', schema: 'public', table }, (change) => heard.push(change));
        await new Promise<void>((resolve) => channel.subscribe(() => resolve()));
      }
    }
    await sleep(1000);
    const got: Message[] = [];
    const stop = await sam.api.realtime.onMessage((m) => got.push(m));
    await agrim.api.sendMessage({ conversation_id: direct, body: 'quiet' });
    await meet(agrim, await createUser('Kai'));
    await waitFor(() => (got.length ? true : undefined));
    await sleep(SILENCE_MS);
    expect(heard).toEqual([]);
    expect(spies.map((spy) => spy.heard)).toEqual([[], []]);
    await stop();
    await Promise.all(watchers.map((client) => client.removeAllChannels()));
  });

  it('only the server speaks there: what a client sends on its own topic reaches nobody', async () => {
    const { data } = await sam.client.auth.getSession();
    const twin = signedOut();
    await twin.client.auth.setSession(data.session!); // the same session, a second socket
    const got: Message[] = [];
    const stop = await sam.api.realtime.onMessage((m) => got.push(m));
    const raw = await listenRaw(twin.client, liveTopic(data.session!.access_token));
    expect(raw.status).toBe('SUBSCRIBED');
    await raw.channel.send({ type: 'broadcast', event: 'message', payload: { id: 1, body: 'made up' } });
    await sleep(SILENCE_MS);
    expect(got).toEqual([]);
    await raw.stop();
    await stop();
  });

  it('a block, hidden messages and leaving: not one frame, and no sign for the sender', async () => {
    const kai = await createUser('Kai');
    const lea = await createUser('Lea');
    const noa = await createUser('Noa');
    await meet(kai, lea);
    await meet(noa, lea);
    const { conversationId: group } = await introduce(kai, lea, noa);
    await noa.api.blockUser(kai.id);
    const raw = async (user: TestUser) => listenRaw(user.client, liveTopic(await tokenOf(user.client)));
    const [kaiRaw, leaRaw, noaRaw] = await Promise.all([raw(kai), raw(lea), raw(noa)]);
    const bodies = (of: typeof kaiRaw) => of.heard.map((m) => m.payload.body);

    await kai.api.sendMessage({ conversation_id: group, body: 'from Kai' });
    await noa.api.sendMessage({ conversation_id: group, body: 'from Noa' });
    await waitFor(() => (leaRaw.heard.length === 2 ? true : undefined));
    await sleep(SILENCE_MS);
    expect(bodies(leaRaw)).toEqual(['from Kai', 'from Noa']);
    expect(bodies(kaiRaw)).toEqual(['from Kai']);
    expect(bodies(noaRaw)).toEqual(['from Noa']);

    // Lea leaves but stays joined to her topic: not even her own "Lea left" comes.
    for (const { heard } of [kaiRaw, leaRaw, noaRaw]) heard.length = 0;
    await lea.api.leaveConversation(group);
    await kai.api.sendMessage({ conversation_id: group, body: 'after' });
    await waitFor(() => (kaiRaw.heard.length === 2 ? true : undefined));
    await sleep(SILENCE_MS);
    expect(bodies(kaiRaw)).toEqual(['Lea left', 'after']);
    expect(bodies(noaRaw)).toEqual(['Lea left']);
    expect(leaRaw.heard).toEqual([]);
    await Promise.all([kaiRaw.stop(), leaRaw.stop(), noaRaw.stop()]);
  });

  it('a suspended person who is still joined hears nothing until it ends', async () => {
    const sid = await createUser('Sid');
    await meet(sid, agrim);
    const chat = await sid.api.openDirectChat(agrim.id);
    const raw = await listenRaw(sid.client, liveTopic(await tokenOf(sid.client)));
    await sql("select private.suspend_user($1, 'test')", [sid.id]);
    await agrim.api.sendMessage({ conversation_id: chat, body: 'during' });
    await sleep(SILENCE_MS);
    expect(raw.heard).toEqual([]);
    await sql('select private.unsuspend_user($1)', [sid.id]);
    await agrim.api.sendMessage({ conversation_id: chat, body: 'after' });
    await waitFor(() => (raw.heard.length ? true : undefined));
    expect(raw.heard.map((m) => m.payload.body)).toEqual(['after']);
    await raw.stop();
  });

  it('Realtime keeps no copy of what was sent', async () => {
    const got: Message[] = [];
    const stop = await sam.api.realtime.onMessage((m) => got.push(m));
    await agrim.api.sendMessage({ conversation_id: direct, body: 'kept once' });
    await waitFor(() => (got.length ? true : undefined));
    await stop();
    const [copies] = await sql<{ count: number }>(`
      select count(*)::int as count from realtime.messages m
      where m.topic like 'user:%' or m.payload ->> 'body' = 'kept once'`);
    expect(copies!.count).toBe(0);
  });

  it('when sending live fails, the message and the notification are stored all the same', async () => {
    const admin = new pg.Client(env.adminDbUrl); // may change realtime.send(); rolled back
    await admin.connect();
    try {
      for (const broken of ['realtime.send(jsonb, text, text, boolean)', 'private.send_live(uuid, text, jsonb)']) {
        await admin.query('begin');
        await admin.query(`alter function ${broken} rename to gone`);
        const message = await admin.query(
          `insert into public.messages (conversation_id, sender_id, body) values ($1, $2, 'still stored') returning id`,
          [direct, agrim.id]);
        const notification = await admin.query(
          `insert into public.notifications (user_id, kind, actor_id) values ($1, 'connected', $2) returning id`,
          [sam.id, agrim.id]);
        const { rows } = await admin.query(
          `select (select count(*) from public.messages where id = $1)::int
                + (select count(*) from public.notifications where id = $2)::int as stored`,
          [message.rows[0].id, notification.rows[0].id]);
        expect(rows[0].stored, broken).toBe(2);
        await admin.query('rollback');
      }
    } finally {
      await admin.end();
    }
  });
});

describe('the private conversation channel', () => {
  it('members join and see typing; a non-member cannot join', async () => {
    const typing: string[][] = [];
    const agrimChannel = await agrim.api.realtime.joinConversation(direct, { onTyping: (ids) => typing.push(ids) });
    const samChannel = await sam.api.realtime.joinConversation(direct);
    await samChannel.setTyping(true);
    await waitFor(() => (typing.some((ids) => ids.includes(sam.id)) ? true : undefined));
    await samChannel.setTyping(false);
    await waitFor(() => (typing.at(-1)?.length === 0 ? true : undefined));

    await expectApiError(priya.api.realtime.joinConversation(direct), 'not_allowed');
    await agrimChannel.leave();
    await samChannel.leave();
  });

  it('a non-member on the public channel of the same name hears nothing from the private one', async () => {
    const reads: number[] = [];
    const agrimChannel = await agrim.api.realtime.joinConversation(direct, { onRead: () => reads.push(1) });
    const samChannel = await sam.api.realtime.joinConversation(direct);
    await samChannel.setTyping(true);

    const heard: unknown[] = [];
    const spy = priya.client
      .channel(conversationTopic(direct, agrim.id), { config: { private: false } })
      .on('presence', { event: 'sync' }, () => {
        const state = spy.presenceState();
        if (Object.keys(state).length > 0) heard.push(state);
      })
      .on('broadcast', { event: 'read' }, (p) => heard.push(p));
    await new Promise<void>((resolve) => spy.subscribe((s) => s === 'SUBSCRIBED' && resolve()));

    await sam.api.markRead(direct);
    await waitFor(() => (reads.length ? true : undefined)); // members hear the read broadcast
    await sleep(SILENCE_MS);
    expect(heard).toEqual([]);

    // And what the spy sends on its public channel never reaches the members.
    await spy.send({ type: 'broadcast', event: 'read', payload: {} });
    await sleep(1000);
    expect(reads.length).toBe(1);

    await priya.client.removeChannel(spy);
    await agrimChannel.leave();
    await samChannel.leave();
  });

  it('a member who left an intro chat cannot join its channel again', async () => {
    const dev = await createUser('Dev');
    await meet(dev, sam);
    const { conversationId } = await introduce(agrim, sam, dev);
    const before = await dev.api.realtime.joinConversation(conversationId);
    await before.leave();
    await dev.api.leaveConversation(conversationId);
    await expectApiError(dev.api.realtime.joinConversation(conversationId), 'not_allowed');
    const agrimChannel = await agrim.api.realtime.joinConversation(conversationId);
    await agrimChannel.leave();
  });

  // Security review p4: the presence key was chosen by the client, so a member could show
  // typing dots under anyone's id, and a blocked member still saw the blocker typing.
  it('nobody can type as someone else: typing comes only from set_typing, as the caller', async () => {
    const typing: string[][] = [];
    const samChannel = await sam.api.realtime.joinConversation(direct, { onTyping: (ids) => typing.push(ids) });

    // Agrim cannot join Sam's channel, even as a member of the chat.
    const { data } = await agrim.client.auth.getSession();
    await agrim.client.realtime.setAuth(data.session!.access_token);
    const intoSams = await new Promise<string>((resolve) => {
      agrim.client
        .channel(conversationTopic(direct, sam.id), { config: { private: true } })
        .subscribe((s) => resolve(s)); // the first status: SUBSCRIBED, CHANNEL_ERROR, TIMED_OUT or CLOSED
    });
    expect(intoSams).not.toBe('SUBSCRIBED');
    // On his own channel he may listen, but nothing a client sends there is delivered, not
    // even to his own second session: only the server speaks on these channels.
    const second = await signIn(agrim.email, agrim.password);
    const secondHeard: unknown[] = [];
    const secondChannel = await second.api.realtime.joinConversation(direct, {
      onTyping: (ids) => secondHeard.push(ids),
      onRead: () => secondHeard.push('read'),
    });
    const own = agrim.client.channel(conversationTopic(direct, agrim.id), { config: { private: true } });
    await new Promise<void>((resolve) => own.subscribe((s) => s === 'SUBSCRIBED' && resolve()));
    await own.send({ type: 'broadcast', event: 'typing', payload: { user_id: priya.id, typing: true } });
    await own.send({ type: 'broadcast', event: 'read', payload: {} });
    await sleep(SILENCE_MS);
    expect(secondHeard).toEqual([]);
    expect(typing.flat()).toEqual([]);
    await secondChannel.leave();
    await agrim.client.removeAllChannels();

    // The real path: the server sets the sender.
    const agrimChannel = await agrim.api.realtime.joinConversation(direct);
    await agrimChannel.setTyping(true);
    await waitFor(() => (typing.at(-1)?.includes(agrim.id) ? true : undefined));
    expect(typing.flat().every((id) => id === agrim.id)).toBe(true);
    await agrimChannel.setTyping(false);
    await waitFor(() => (typing.at(-1)?.length === 0 ? true : undefined));

    await agrimChannel.leave();
    await samChannel.leave();
  });

  it('a block either way stops typing and read receipts between the two; others still get them', async () => {
    const kai = await createUser('Kai');
    const lea = await createUser('Lea');
    const mia = await createUser('Mia');
    await meet(lea, kai);
    await meet(mia, lea);
    const { conversationId } = await introduce(kai, lea, mia);
    await mia.api.blockUser(kai.id); // Mia blocks Kai; Lea is the third member

    const heard: Record<string, { typing: string[]; reads: number }> = {};
    const channels = await Promise.all([kai, lea, mia].map(async (u) => {
      heard[u.name] = { typing: [], reads: 0 };
      return u.api.realtime.joinConversation(conversationId, {
        onTyping: (ids) => heard[u.name].typing.push(...ids),
        onRead: () => { heard[u.name].reads += 1; },
      });
    }));
    const [kaiChannel, , miaChannel] = channels;
    await miaChannel.setTyping(true);
    await mia.api.markRead(conversationId);
    await kaiChannel.setTyping(true);
    await kai.api.markRead(conversationId);
    await waitFor(() => (heard.Lea.typing.includes(mia.id) && heard.Lea.typing.includes(kai.id) && heard.Lea.reads === 2 ? true : undefined));
    await sleep(SILENCE_MS);
    expect(heard.Kai).toEqual({ typing: [], reads: 0 });
    expect(heard.Mia).toEqual({ typing: [], reads: 0 });
    // And the blocked person's calls succeed exactly like anyone's: no sign.
    await expect(kaiChannel.setTyping(false)).resolves.toBeUndefined();
    await Promise.all(channels.map((c) => c.leave()));
  });

  // Security review p10: Realtime checks a channel when it is joined, so a member who left but
  // stayed subscribed kept hearing typing and read broadcasts.
  it('a member who left but stays subscribed hears no typing and no read broadcasts', async () => {
    const kai = await createUser('Kai');
    const lea = await createUser('Lea');
    const mia = await createUser('Mia');
    await meet(lea, kai);
    await meet(mia, lea);
    const { conversationId } = await introduce(kai, lea, mia);
    const leaHeard = { typing: [] as string[], reads: 0 };
    const kaiHeard = { typing: [] as string[], reads: 0 };
    const leaChannel = await lea.api.realtime.joinConversation(conversationId, {
      onTyping: (ids) => leaHeard.typing.push(...ids),
      onRead: () => { leaHeard.reads += 1; },
    });
    const kaiChannel = await kai.api.realtime.joinConversation(conversationId, {
      onTyping: (ids) => kaiHeard.typing.push(...ids),
      onRead: () => { kaiHeard.reads += 1; },
    });
    await lea.api.leaveConversation(conversationId); // still subscribed
    const miaChannel = await mia.api.realtime.joinConversation(conversationId);
    await miaChannel.setTyping(true);
    await mia.api.markRead(conversationId);
    await waitFor(() => (kaiHeard.typing.includes(mia.id) && kaiHeard.reads === 1 ? true : undefined));
    await sleep(SILENCE_MS);
    expect(leaHeard).toEqual({ typing: [], reads: 0 });
    await Promise.all([leaChannel.leave(), kaiChannel.leave(), miaChannel.leave()]);
  });

  it('a signed-out client cannot join', async () => {
    const { createClient } = await import('@supabase/supabase-js');
    const { env } = await import('./helpers/env.ts');
    const anon = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const status = await new Promise<string>((resolve) => {
      anon
        .channel(conversationTopic(direct, agrim.id), { config: { private: true } })
        .subscribe((s) => resolve(s)); // the first status: SUBSCRIBED, CHANNEL_ERROR, TIMED_OUT or CLOSED
    });
    expect(status).not.toBe('SUBSCRIBED');
    await anon.removeAllChannels();
    anon.realtime.disconnect();
  });
});
