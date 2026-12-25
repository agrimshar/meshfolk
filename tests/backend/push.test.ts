// Push notifications, server side (supabase/migrations/20261224001100_push.sql and the `push`
// Edge Function). The people act through the API; the real function runs in an edge runtime of
// this test's own, against a fake Expo (helpers/pushStub.ts). Vault holds no push_url locally, so
// nothing is sent until a test calls the function itself; the last block turns the wake-up on.
import { randomBytes, randomInt } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { messageFor, readReceipts, sameSecret, sendPushes, type Expo, type QueuedPush } from '../../supabase/functions/push/core.ts';
import { env, repoRoot } from './helpers/env.ts';
import { startFakeExpo, startPushRuntime, type ExpoMessage, type ExpoReply, type FakeExpo, type PushRuntime } from './helpers/pushStub.ts';
import { createUser, introduce, meet, signedOut, signIn, sql, uuid, waitFor, type TestUser } from './helpers/world.ts';

const SECRET = randomBytes(24).toString('hex');
const ACCESS_TOKEN = 'expo-access-token';
/** In every name, sentence, tag, ask, note and message, to look for wherever it must not be. */
const MARK = `zq${randomBytes(4).toString('hex').replace(/\d/g, 'x')}`;

let expo: FakeExpo;
let runtime: PushRuntime;

beforeAll(async () => {
  await sql('delete from private.push_outbox');
  await sql('delete from private.push_tickets');
  expo = await startFakeExpo();
  runtime = await startPushRuntime({
    name: 'meshfolk_push_stub_test',
    fakePort: expo.port,
    functionsDir: `${repoRoot}/supabase/functions`,
    serviceRoleKey: env.serviceRoleKey,
    secret: SECRET,
    accessToken: ACCESS_TOKEN,
  });
});

afterEach(() => {
  expo.onSend = undefined;
});

afterAll(async () => {
  runtime?.stop();
  await expo?.close();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const newToken = () => `ExponentPushToken[${randomBytes(16).toString('base64url')}]`;

async function rpc<T = unknown>(user: Pick<TestUser, 'client'>, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (user.client as unknown as SupabaseClient).rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** The Edge Function's side of the database. */
const service = createClient(env.apiUrl, env.serviceRoleKey, { auth: { persistSession: false } });
const worker = { client: service as unknown as TestUser['client'] };

async function phone(user: TestUser, token = newToken()) {
  await rpc(user, 'register_push_token', { p_token: token, p_platform: 'ios' });
  return token;
}

/** Someone with a phone. */
async function person(name: string) {
  const user = await createUser(`${name}${MARK}`, { bio: `Knows ${MARK}.`, tags: [`tag-${MARK}`] });
  return { ...user, token: await phone(user) };
}

type Person = Awaited<ReturnType<typeof person>>;

/** What waits for this person, oldest first. */
async function waiting(user: TestUser) {
  const rows = await sql<{ kind: string }>(`
    select coalesce(n.kind, 'message') as kind
    from private.push_outbox o left join public.notifications n on n.id = o.notification_id
    where o.user_id = $1 order by o.id`, [user.id]);
  return rows.map((r) => r.kind);
}

const nothingWaits = (user: TestUser) => sql('delete from private.push_outbox where user_id = $1', [user.id]);
const makeDue = (token: string) => sql(`update private.push_outbox set next_at = now() where token = $1`, [token]);

/** Runs `query` after `setup` in one transaction that is never committed. */
async function inRolledBack<T extends pg.QueryResultRow>(setup: string[], query: string): Promise<T[]> {
  const db = new pg.Client({ connectionString: env.dbUrl });
  await db.connect();
  try {
    await db.query('begin');
    for (const statement of setup) await db.query(statement);
    return (await db.query<T>(query)).rows;
  } finally {
    await db.end();
  }
}

/** May this person's phone show the news of this request? */
const allowedSql = (user: string, request: string) =>
  `select private.push_allowed('${user}', (select max(id) from public.notifications where request_id = '${request}' and user_id = '${user}'), null) as ok`;

interface Tally { sent: number; retry: number; drop: number; dead: number; receipts: number; errors: Record<string, number> }

async function send(): Promise<Tally> {
  const res = await fetch(runtime.url, { method: 'POST', headers: { 'x-push-secret': SECRET } });
  expect(res.status).toBe(200);
  return (await res.json()) as Tally;
}

/** Runs the function and returns what reached this phone. */
async function received(token: string): Promise<ExpoMessage[]> {
  const before = expo.accepted.length;
  await send();
  return expo.accepted.slice(before).filter((m) => m.to === token);
}

const say = (from: TestUser, chat: string) => from.api.sendMessage({ conversation_id: chat, body: `Hi ${MARK}` });

async function ask(requester: TestUser, mutual: TestUser) {
  return requester.api.createIntroRequest({ mutual_id: mutual.id, message: `Who knows ${MARK}?`, tags: [`tag-${MARK}`] });
}

/** `guest` opened a code of `owner` as a link and pressed Connect, this long ago. */
async function askByLink(guest: TestUser, owner: TestUser, ago = '0') {
  const { token } = await owner.api.createQrToken();
  const { claim } = await rpc<{ claim: string }>(guest, 'claim_qr_token', { p_token: token });
  await rpc(guest, 'ask_to_connect', { p_claim: claim });
  await sql('update public.link_claims set asked_at = asked_at - $2::interval where asked_by = $1', [guest.id, ago]);
}

/** Two people who have met, with a direct chat, and nothing waiting. */
async function pair() {
  const a = await person('Ana');
  const b = await person('Ben');
  await meet(a, b);
  const chat = await a.api.openDirectChat(b.id);
  return { a, b, chat };
}

/** A group chat after an introduction, with nothing waiting. */
async function group() {
  const [requester, mutual, target] = [await person('Rae'), await person('Mo'), await person('Tam')];
  await meet(mutual, requester);
  await meet(target, mutual);
  const { conversationId, requestId } = await introduce(requester, mutual, target);
  for (const u of [requester, mutual, target]) await nothingWaits(u);
  return { requester, mutual, target, chat: conversationId, requestId };
}

// ---------------------------------------------------------------------------

describe('phones', () => {
  const owners = (token: string) => sql<{ user_id: string; platform: string }>('select user_id, platform from private.push_tokens where token = $1', [token]);

  it('a token belongs to the last account that registered it; what waited for the first one never arrives', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message']);
    const next = await createUser('Next');
    await rpc(next, 'register_push_token', { p_token: b.token, p_platform: 'android' });
    expect(await owners(b.token)).toEqual([{ user_id: next.id, platform: 'android' }]);
    expect(await received(b.token)).toEqual([]);
    expect(await waiting(b)).toEqual([]);
  });

  it('only my own token can be unregistered, and the answer never tells', async () => {
    const mine = await person('Ana');
    const other = await person('Ben');
    expect(await rpc(mine, 'unregister_push_token', { p_token: other.token })).toBeNull();
    expect(await rpc(mine, 'unregister_push_token', { p_token: newToken() })).toBeNull();
    expect(await owners(other.token)).toHaveLength(1);
    expect(await rpc(mine, 'unregister_push_token', { p_token: mine.token })).toBeNull();
    expect(await owners(mine.token)).toEqual([]);
  });

  it('takes Expo tokens for ios and android only', async () => {
    const user = await createUser('Ana');
    const register = (p_token: unknown, p_platform: unknown = 'ios') => rpc(user, 'register_push_token', { p_token, p_platform });
    for (const bad of [null, '', 'ExponentPushToken[]', 'ExponentPushToken[short]', 'abcdefghijklmnopqrstuv', `${newToken()} `, `x${newToken()}`, `ExponentPushToken[${'a'.repeat(129)}]`, 'ExponentPushToken["quotes-inside"]']) {
      await expect(register(bad), String(bad)).rejects.toThrow('invalid_input');
    }
    for (const bad of [null, 'web', 'IOS']) await expect(register(newToken(), bad)).rejects.toThrow('invalid_input');
    await register('ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]', 'android');
    await rpc(user, 'unregister_push_token', { p_token: 'ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]' });
  });

  it('keeps the ten phones registered last', async () => {
    const user = await createUser('Ana');
    const tokens: string[] = [];
    for (let i = 0; i < 12; i += 1) tokens.push(await phone(user));
    const kept = await sql<{ token: string }>('select token from private.push_tokens where user_id = $1 order by registered_at', [user.id]);
    expect(kept.map((r) => r.token)).toEqual(tokens.slice(2));
  });

  it('needs an account; deleting it deletes everything here', async () => {
    const out = signedOut();
    for (const [fn, args] of [
      ['register_push_token', { p_token: newToken(), p_platform: 'ios' }], ['unregister_push_token', { p_token: newToken() }],
      ['get_notification_settings', {}], ['set_notification_settings', { p_settings: {} }],
    ] as const) await expect(rpc(out, fn, args), fn).rejects.toThrow();
    const newcomer = await createUser('New', { onboard: false });
    await expect(rpc(newcomer, 'register_push_token', { p_token: newToken(), p_platform: 'ios' })).rejects.toThrow('needs_profile');

    const { a, b, chat } = await pair();
    await rpc(b, 'set_notification_settings', { p_settings: { reminders: false } });
    await say(a, chat);
    await b.api.deleteAccount();
    const [left] = await sql(`
      select (select count(*) from private.push_tokens where user_id = $1)::int as phones,
             (select count(*) from private.push_outbox where user_id = $1)::int as waiting,
             (select count(*) from private.push_unread where user_id = $1)::int as unread,
             (select count(*) from private.notification_settings where user_id = $1)::int as settings`, [b.id]);
    expect(left).toEqual({ phones: 0, waiting: 0, unread: 0, settings: 0 });
  });

  it('a phone stops with its session, also when it was signed out from another device', async () => {
    const { a, b, chat } = await pair();
    const lost = newToken();
    const elsewhere = await signIn(b.email, b.password);
    await rpc({ client: elsewhere.client }, 'register_push_token', { p_token: lost, p_platform: 'android' });
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message', 'message']);
    const { error } = await b.client.auth.signOut({ scope: 'others' });
    expect(error).toBeNull();

    const before = expo.accepted.length;
    await send();
    expect(expo.accepted.slice(before).map((m) => m.to)).toEqual([b.token]);
    expect(await owners(lost)).toEqual([]);
    // Signing in again brings it back.
    const again = await signIn(b.email, b.password);
    await rpc({ client: again.client }, 'register_push_token', { p_token: lost, p_platform: 'android' });
    await b.api.markRead(chat);
    await say(a, chat);
    expect(await received(lost)).toHaveLength(1);
  });

  it('the worker functions are closed to a signed-in person', async () => {
    const user = await createUser('Ana');
    for (const [fn, args] of [
      ['push_claim', {}], ['push_done', { p_claim: uuid(), p_results: [] }],
      ['push_receipts_claim', {}], ['push_receipts_done', { p_done: [], p_dead: [] }],
    ] as const) await expect(rpc(user, fn, args), fn).rejects.toThrow(/permission denied/);
  });
});

describe('settings', () => {
  const ON = { introductions: true, messages: true, reminders: true, paused_until: null };
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

  it('everything is on until I change it; a change touches only what it names', async () => {
    const user = await createUser('Ana');
    const set = (p_settings: unknown) => rpc<typeof ON>(user, 'set_notification_settings', { p_settings });
    expect(await rpc(user, 'get_notification_settings')).toEqual(ON);
    expect(await set({ messages: false })).toEqual({ ...ON, messages: false });
    const until = inHours(8);
    const paused = await set({ paused_until: until });
    expect(new Date(paused.paused_until!).getTime()).toBe(new Date(until).getTime());
    expect(await set({ messages: true, reminders: false })).toEqual({ ...ON, reminders: false, paused_until: paused.paused_until });
    expect(await set({ paused_until: null })).toEqual({ ...ON, reminders: false });
    expect(await set({ paused_until: inHours(-1) })).toEqual({ ...ON, reminders: false });
    expect(await rpc(user, 'get_notification_settings')).toEqual({ ...ON, reminders: false });
  });

  it('refuses anything else', async () => {
    const user = await createUser('Ana');
    for (const bad of [null, [], ['messages'], 'messages', 1, { messages: 'yes' }, { messages: null }, { sound: true }, { paused_until: true },
      { paused_until: 'tomorrow' }, { paused_until: 'infinity' }, { paused_until: '2027-02-31T10:00:00Z' }, { paused_until: '2027-01-01T10:00:00' }, { paused_until: inHours(24 * 367) }]) {
      await expect(rpc(user, 'set_notification_settings', { p_settings: bad }), JSON.stringify(bad)).rejects.toThrow('invalid_input');
    }
    expect(await rpc(user, 'get_notification_settings')).toEqual(ON);
  });
});

describe('what a phone gets', () => {
  it('an introduction, step by step: fixed words, a place to go, and nothing private anywhere', async () => {
    const [agrim, sam, priya] = [await person('Agrim'), await person('Sam'), await person('Priya')];
    await meet(sam, agrim);
    await meet(priya, sam);
    const first = expo.calls.length;
    const push = (to: string, kind: string, body: string, path: string) => ({
      to, body, data: { kind, path }, sound: 'default', priority: 'high', ttl: expect.any(Number),
    });

    const request = await ask(agrim, sam);
    expect(await received(sam.token)).toEqual([push(sam.token, 'intro_request', 'Someone you met asks for your help', '/inbox')]);

    await sam.api.submitVouch({ request_id: request, targets: [{ target_id: priya.id, note: `A good one, ${MARK}` }] });
    expect(await received(priya.token)).toEqual([push(priya.token, 'intro_vouched', 'Someone you met would like to introduce you', '/inbox')]);

    const { conversation_id: chat } = await priya.api.respondToIntro(request, true);
    const accepted = expo.accepted.length;
    await send();
    const path = `/chat/${chat}`;
    // The chat's system line and the note that starts it are no pushes of their own.
    expect(expo.accepted.slice(accepted).sort((a, b) => a.to.localeCompare(b.to))).toEqual(
      [
        push(agrim.token, 'intro_accepted', 'Your introduction is open', path),
        push(sam.token, 'intro_opened', 'Someone said yes to your introduction', path),
      ].sort((a, b) => a.to.localeCompare(b.to)));

    await say(agrim, chat!);
    expect(await received(priya.token)).toEqual([{ ...push(priya.token, 'message', 'You have a new message', path), collapseId: path, tag: path }]);

    const calls = expo.calls.slice(first);
    const people = [agrim, sam, priya];
    for (const call of calls) {
      expect(call.authorization).toBe(`Bearer ${ACCESS_TOKEN}`);
      expect(call.raw).not.toContain(MARK);
      for (const u of people) expect(call.raw).not.toContain(u.id);
    }
    expect(calls.flatMap((c) => c.messages).every((m) => (m.ttl as number) > 71 * 3600 && (m.ttl as number) <= 72 * 3600)).toBe(true);
    const logs = runtime.logs();
    for (const secret of [MARK, SECRET, 'ExponentPushToken', 'ticket-', 'Someone', chat!, ...people.map((u) => u.id)]) expect(logs).not.toContain(secret);
    expect(logs).toContain('"sent":1');
  });

  it('two people introduced: the introducer and whoever said yes first each read words of their own', async () => {
    const [ines, mia, noah] = [await person('Ines'), await person('Mia'), await person('Noah')];
    for (const other of [mia, noah]) await meet(ines, other);
    const line = `Meet someone, ${MARK.slice(0, 2)}`;
    const id = await ines.api.introduceTwo({ a: { person_id: mia.id, note: line }, b: { person_id: noah.id, note: line } });
    for (const user of [mia, noah]) await nothingWaits(user);
    await noah.api.answerIntroduction(id, true);
    for (const user of [ines, mia, noah]) expect(await waiting(user)).toEqual([]);
    const { conversation_id: chat } = await mia.api.answerIntroduction(id, true);
    expect(await waiting(mia)).toEqual([]);

    const before = expo.accepted.length;
    await send();
    const got = expo.accepted.slice(before);
    const of = (user: Person) => got.filter((m) => m.to === user.token).map((m) => [m.body, m.data]);
    const data = { kind: 'intro_opened', path: `/chat/${chat}` };
    expect(of(ines)).toEqual([['Someone said yes to your introduction', data]]);
    expect(of(noah)).toEqual([['Your introduction is open', data]]);
    expect(of(mia)).toEqual([]);
  });

  it('someone asks to connect through a link of mine; the scan of a code itself is silent', async () => {
    const [owner, guest] = [await person('Ana'), await person('Ben')];
    const { token } = await owner.api.createQrToken();
    const { claim } = await rpc<{ claim: string }>(guest, 'claim_qr_token', { p_token: token });
    expect(await waiting(owner)).toEqual([]);
    await rpc(guest, 'ask_to_connect', { p_claim: claim });
    const [push] = await received(owner.token);
    expect(push).toMatchObject({ body: 'Someone scanned your code and wants to connect', data: { kind: 'link_ask', path: '/inbox' } });
    expect(push!.ttl).toBeLessThanOrEqual(24 * 3600);
  });

  it('the yes to my ask through a link, when it took them more than a minute', async () => {
    const guest = await person('Ben');
    const yes = async (after: string) => {
      const owner = await person('Ana');
      await askByLink(guest, owner, after);
      const [ask] = await rpc<{ id: string }[]>(owner, 'get_link_asks');
      await rpc(owner, 'answer_link_ask', { p_id: ask!.id, p_accept: true });
      return owner;
    };
    // They stand next to each other: the app is open, and shows it itself.
    await yes('30 seconds');
    expect(await waiting(guest)).toEqual([]);
    await yes('90 seconds');
    const [push, ...more] = await received(guest.token);
    expect(more).toEqual([]);
    expect(push).toMatchObject({ body: 'You are connected with someone new', data: { kind: 'link_yes', path: '/network' } });

    // The words must be true when they arrive.
    for (const end of [(o: Person) => o.api.removeConnection(guest.id, true), (o: Person) => o.api.blockUser(guest.id)]) {
      const other = await yes('90 seconds');
      expect(await waiting(guest)).toEqual(['link_yes']);
      await end(other);
      expect(await received(guest.token)).toEqual([]);
    }
  });

  it('every phone of the person', async () => {
    const { a, b, chat } = await pair();
    const second = await phone(b);
    await say(a, chat);
    const before = expo.accepted.length;
    expect(await send()).toMatchObject({ sent: 2 });
    expect(expo.accepted.slice(before).map((m) => m.to).sort()).toEqual([b.token, second].sort());
  });
});

describe('what never becomes a push', () => {
  it('my own scan: connected, already connected and upgraded', async () => {
    const [a, b] = [await person('Ana'), await person('Ben')];
    await meet(a, b);
    await meet(a, b);
    const { requester, target } = await group();
    await meet(requester, target);
    const kinds = await sql<{ kind: string }>(`select distinct kind from public.notifications where user_id = any ($1) order by 1`, [[a.id, b.id, requester.id]]);
    expect(kinds.map((k) => k.kind)).toEqual(expect.arrayContaining(['already_connected', 'connected', 'upgraded']));
    for (const u of [a, b, requester, target]) expect(await waiting(u)).toEqual([]);
  });

  it('a kind with no words of its own (a cancelled ask), and the ask it cancels', async () => {
    const [a, b] = [await person('Ana'), await person('Ben')];
    await meet(b, a);
    const request = await ask(a, b);
    await rpc(a, 'cancel_intro_request', { p_request: request });
    expect(await received(b.token)).toEqual([]);
    await sql(`insert into public.notifications (user_id, kind, request_id) values ($1, 'intro_closed', $2)`, [b.id, request]);
    expect(await waiting(b)).toEqual([]);
  });

  it('a muted chat, until it is unmuted', async () => {
    const { a, b, chat } = await pair();
    await b.api.setMuted(chat, true);
    await say(a, chat);
    expect(await waiting(b)).toEqual([]);
    await b.api.setMuted(chat, false);
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message']);
  });

  it('news about a chat that I muted before it went out', async () => {
    const [ines, mia, noah] = [await person('Ines'), await person('Mia'), await person('Noah')];
    for (const other of [mia, noah]) await meet(ines, other);
    const id = await ines.api.introduceTwo({ a: { person_id: mia.id, note: 'You two' }, b: { person_id: noah.id, note: 'You two' } });
    await noah.api.answerIntroduction(id, true);
    const { conversation_id: chat } = await mia.api.answerIntroduction(id, true);
    await noah.api.setMuted(chat!, true);
    const before = expo.accepted.length;
    await send();
    const to = expo.accepted.slice(before).map((m) => m.to);
    expect(to).toContain(ines.token);
    expect(to).not.toContain(noah.token);
  });

  it('my own message, a system line, and anything after I left', async () => {
    const { requester, mutual, target, chat } = await group();
    await target.api.leaveConversation(chat);
    for (const u of [requester, mutual, target]) expect(await waiting(u)).toEqual([]);
    await say(requester, chat);
    expect(await waiting(requester)).toEqual([]);
    expect(await waiting(mutual)).toEqual(['message']);
    expect(await waiting(target)).toEqual([]);
  });

  it('a message hidden by a block, whoever blocked, and one that does not arrive', async () => {
    const { requester, mutual, target, chat } = await group();
    await target.api.blockUser(requester.id);
    await say(requester, chat);
    expect(await waiting(target)).toEqual([]);
    expect(await waiting(mutual)).toEqual(['message']);
    await say(target, chat);
    expect(await waiting(requester)).toEqual([]);

    // A direct chat between two people who are no longer connected takes no message at all.
    const { a, b, chat: direct } = await pair();
    await b.api.blockUser(a.id);
    await expect(say(a, direct)).rejects.toThrow();
    expect(await waiting(b)).toEqual([]);
  });

  it('what I switched off, and anything during a break', async () => {
    const { a, b, chat } = await pair();
    const set = (p_settings: unknown) => rpc(b, 'set_notification_settings', { p_settings });
    await set({ messages: false });
    await say(a, chat);
    expect(await waiting(b)).toEqual([]);
    await set({ messages: true, introductions: false });
    await ask(a, b);
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message']);
    await nothingWaits(b);
    await set({ introductions: true, paused_until: new Date(Date.now() + 60_000).toISOString() });
    await ask(a, b);
    await say(a, chat);
    expect(await waiting(b)).toEqual([]);
    // The break ends by itself, and nothing of it comes later.
    await sql(`update private.notification_settings set paused_until = now() where user_id = $1`, [b.id]);
    expect(await received(b.token)).toEqual([]);
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message']);
  });

  it('a break shows nowhere: whoever knows me reads the same as before it', async () => {
    const { a, b, chat } = await pair();
    await ask(a, b);
    await say(b, chat);
    const read = async () => Object.fromEntries(await Promise.all(Object.entries({
      get_network: {}, get_profile: { p_contact: b.id }, get_chats: {}, get_chat: { p_conversation: chat }, get_inbox: {},
      get_next_step: {}, get_story: { p_contact: b.id }, search_network: { p_text: MARK, p_tags: [] },
    }).map(async ([name, args]) => [name, await rpc(a, name, args)])));
    const before = await read();
    await rpc(b, 'set_notification_settings', { p_settings: { paused_until: new Date(Date.now() + 7 * 86_400_000).toISOString() } });
    expect(await read()).toEqual(before);
    expect(JSON.stringify(before)).toContain(b.id);
  });

  it('a kind of the reminders group follows the reminders switch', async () => {
    const { a, b } = await pair();
    const request = await ask(a, b);
    await nothingWaits(b);
    // As if a later migration had put this kind there.
    const later = `update private.push_kinds set setting = 'reminders' where kind = 'intro_request'`;
    const [on] = await inRolledBack<{ ok: boolean }>([
      later,
      `insert into private.notification_settings (user_id, introductions) values ('${b.id}', false)`,
    ], allowedSql(b.id, request));
    const [off] = await inRolledBack<{ ok: boolean }>([
      later,
      `insert into private.notification_settings (user_id, reminders) values ('${b.id}', false)`,
    ], allowedSql(b.id, request));
    expect([on!.ok, off!.ok]).toEqual([true, false]);
  });

  it('anything to a suspended person, until the suspension ends', async () => {
    const { a, b } = await pair();
    const request = await ask(a, b);
    const allowed = async (until: string) => (await inRolledBack<{ ok: boolean }>([
      `insert into private.suspensions (user_id, reason, until) values ('${b.id}', 'test', ${until})`,
    ], allowedSql(b.id, request)))[0]!.ok;
    expect(await allowed('null')).toBe(false);
    expect(await allowed(`now() + interval '1 day'`)).toBe(false);
    expect(await allowed(`now() - interval '1 second'`)).toBe(true);
  });

  it('what a person did just before staff suspended them', async () => {
    const suspend = (who: Person) => sql(`select private.suspend_user($1, 'test')`, [who.id]);
    // A message, and an ask for an introduction.
    const { a, b, chat } = await pair();
    await say(a, chat);
    await ask(a, b);
    expect(await waiting(b)).toEqual(['message', 'intro_request']);
    await suspend(a);
    expect(await received(b.token)).toEqual([]);

    // The introducer, after vouching.
    const [requester, mutual, target] = [await person('Rae'), await person('Mo'), await person('Tam')];
    await meet(mutual, requester);
    await meet(target, mutual);
    const request = await ask(requester, mutual);
    await mutual.api.submitVouch({ request_id: request, targets: [{ target_id: target.id, note: `Hi ${MARK}` }] });
    expect(await waiting(target)).toEqual(['intro_vouched']);
    await suspend(mutual);
    expect(await received(target.token)).toEqual([]);
  });

  it('someone with no phone: nothing is stored', async () => {
    const [a, b] = [await createUser('Ana'), await createUser('Ben')];
    await meet(a, b);
    await say(a, await a.api.openDirectChat(b.id));
    expect(await waiting(b)).toEqual([]);
    expect(await sql('select 1 from private.push_unread where user_id = $1', [b.id])).toEqual([]);
  });

  it('what changed between the event and the send', async () => {
    const changes: Record<string, (b: Person, a: Person, chat: string) => Promise<unknown>> = {
      read: (b, _a, chat) => b.api.markRead(chat),
      muted: (b, _a, chat) => b.api.setMuted(chat, true),
      blocked: (b, a) => b.api.blockUser(a.id),
      deleted: (b, _a, chat) => rpc(b, 'delete_conversation', { p_conversation: chat }),
      'switched off': (b) => rpc(b, 'set_notification_settings', { p_settings: { messages: false } }),
      'on a break': (b) => rpc(b, 'set_notification_settings', { p_settings: { paused_until: new Date(Date.now() + 60_000).toISOString() } }),
      'signed out': (b) => rpc(b, 'unregister_push_token', { p_token: b.token }),
    };
    for (const [what, change] of Object.entries(changes)) {
      const { a, b, chat } = await pair();
      await say(a, chat);
      expect(await waiting(b), what).toEqual(['message']);
      await change(b, a, chat);
      expect(await received(b.token), what).toEqual([]);
      expect(await waiting(b), what).toEqual([]);
    }

    // The chat of an introduction is open already.
    const g = [await person('Rae'), await person('Mo'), await person('Tam')] as const;
    await meet(g[1], g[0]);
    await meet(g[2], g[1]);
    const opened = await introduce(g[0], g[1], g[2]);
    expect(await waiting(g[0])).toEqual(['intro_accepted']);
    await g[0].api.markRead(opened.conversationId);
    expect(await received(g[0].token)).toEqual([]);

    // Someone who asked by link is connected by now, with a scan.
    const [owner, guest] = [await person('Ana'), await person('Ben')];
    await askByLink(guest, owner);
    expect(await waiting(owner)).toEqual(['link_ask']);
    await meet(owner, guest);
    expect(await rpc(owner, 'get_link_asks')).toEqual([]);
    expect(await received(owner.token)).toEqual([]);

    // Answered in the app already.
    const [r, m, t] = [await person('Rae'), await person('Mo'), await person('Tam')];
    await meet(m, r);
    await meet(t, m);
    const { conversationId } = await introduce(r, m, t);
    await m.api.leaveConversation(conversationId);
    expect(await received(m.token)).toEqual([]);
    expect(await waiting(t)).toEqual([]);
  });
});

describe('one push per chat until it is read', () => {
  it('waits in the outbox once, is sent once, and starts again after a read', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message']);
    expect(await received(b.token)).toHaveLength(1);
    await say(a, chat);
    expect(await waiting(b)).toEqual([]);
    // Another chat is counted by itself.
    const c = await person('Cam');
    await meet(b, c);
    await say(c, await c.api.openDirectChat(b.id));
    expect(await waiting(b)).toEqual(['message']);
    expect(await received(b.token)).toHaveLength(1);

    await b.api.markRead(chat);
    await say(a, chat);
    expect(await received(b.token)).toHaveLength(1);
  });

  it('two people writing at the same moment', async () => {
    const { requester, mutual, target, chat } = await group();
    await Promise.all([requester, mutual, requester, mutual, requester, mutual].map((u) => say(u, chat)));
    expect(await waiting(target)).toEqual(['message']);
    expect(await waiting(requester)).toEqual(['message']);
  });

  it('starts again after I delete the chat', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    expect(await received(b.token)).toHaveLength(1);
    await rpc(b, 'delete_conversation', { p_conversation: chat });
    await say(a, chat);
    expect(await received(b.token)).toHaveLength(1);
    // Also when the first push was still waiting.
    await b.api.markRead(chat);
    await say(a, chat);
    await rpc(b, 'delete_conversation', { p_conversation: chat });
    await say(a, chat);
    expect(await received(b.token)).toHaveLength(1);
  });

  it('a waiting push speaks for the messages after it, when its own message may no longer show', async () => {
    const { requester, mutual, target, chat } = await group();
    await say(requester, chat);
    await say(mutual, chat);
    expect(await waiting(target)).toEqual(['message']);
    await target.api.blockUser(requester.id);
    expect(await received(target.token)).toHaveLength(1);
    await say(mutual, chat);
    expect(await waiting(target)).toEqual([]);
  });

  it('a late push says nothing about a chat that has had its next push', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    await sql(`update private.push_outbox set next_at = now() + interval '1 hour' where token = $1`, [b.token]);
    await b.api.markRead(chat);
    await say(a, chat);
    expect(await received(b.token)).toHaveLength(1);
    await makeDue(b.token);
    expect(await received(b.token)).toEqual([]);
    expect(await waiting(b)).toEqual([]);
  });

  it('a push that never went out does not silence the chat', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    await sql(`update private.push_outbox set created_at = now() - interval '6 hours' where user_id = $1`, [b.id]);
    await say(a, chat);
    // The old one is over; the new one goes.
    expect(await received(b.token)).toHaveLength(1);
    expect(await waiting(b)).toEqual([]);
  });
});

describe('the worker', () => {
  it('answers only the shared secret', async () => {
    const post = (headers: Record<string, string>) => fetch(runtime.url, { method: 'POST', headers });
    expect((await fetch(runtime.url)).status).toBe(405);
    const attempts: Record<string, string>[] = [
      {}, { 'x-push-secret': '' }, { 'x-push-secret': `${SECRET}x` }, { 'x-push-secret': SECRET.slice(1) },
      { authorization: `Bearer ${env.anonKey}` }, { authorization: `Bearer ${env.serviceRoleKey}` },
    ];
    for (const headers of attempts) {
      const res = await post(headers);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthenticated' });
    }
    expect((await post({ 'x-push-secret': SECRET })).status).toBe(200);
    expect(await sameSecret('', '')).toBe(false);
    expect(await sameSecret('x', undefined)).toBe(false);
  });

  it('sends in requests of at most 100, and four workers at once send nothing twice', async () => {
    const { a, b } = await pair();
    const request = await ask(a, b);
    await nothingWaits(b);
    for (let i = 0; i < 9; i += 1) await phone(b);
    await sql(`insert into public.notifications (user_id, kind, request_id) select $1, 'intro_request', $2 from generate_series(1, 45)`, [b.id, request]);
    expect(await waiting(b)).toHaveLength(450);

    const from = expo.accepted.length;
    const firstCall = expo.calls.length;
    const tallies = await Promise.all([send(), send(), send(), send()]);
    expect(tallies.reduce((n, t) => n + t.sent, 0)).toBe(450);
    expect(tallies.filter((t) => t.sent > 0).length).toBeGreaterThan(1);
    const perPhone = new Map<string, number>();
    for (const m of expo.accepted.slice(from)) perPhone.set(m.to, (perPhone.get(m.to) ?? 0) + 1);
    expect([...perPhone.values()]).toEqual(Array(10).fill(45));
    expect(expo.calls.slice(firstCall).every((c) => c.messages.length <= 100)).toBe(true);
    expect(await waiting(b)).toEqual([]);
  });

  it('a claim is held for two minutes, then another worker may take it; a late report changes nothing', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    type Claim = { claim: string; more: boolean; messages: { id: number; to: string }[] };
    const first = await rpc<Claim>(worker, 'push_claim', { p_limit: 100 });
    expect(first.messages.map((m) => m.to)).toContain(b.token);
    expect((await rpc<Claim>(worker, 'push_claim')).messages.map((m) => m.to)).not.toContain(b.token);

    await makeDue(b.token);
    const second = await rpc<Claim>(worker, 'push_claim');
    const id = second.messages.find((m) => m.to === b.token)!.id;
    await rpc(worker, 'push_done', { p_claim: first.claim, p_results: [{ id, outcome: 'sent', ticket: 'late' }] });
    expect(await waiting(b)).toEqual(['message']);
    await rpc(worker, 'push_done', { p_claim: second.claim, p_results: [{ id, outcome: 'sent', ticket: `ok-${id}` }] });
    expect(await waiting(b)).toEqual([]);
    expect(await sql('select ticket from private.push_tickets where token = $1', [b.token])).toEqual([{ ticket: `ok-${id}` }]);
  });

  it('signing out while the worker reports on my phone works, and so does the report', async () => {
    const [one, two] = [await pair(), await pair()];
    await say(one.a, one.chat);
    await say(two.a, two.chat);
    const { claim, messages } = await rpc<{ claim: string; messages: { id: number; to: string }[] }>(worker, 'push_claim');
    const db = new pg.Client({ connectionString: env.dbUrl });
    await db.connect();
    try {
      // Holds the report at the first push, as a message in that chat would for a moment.
      await db.query('begin');
      await db.query('select 1 from private.push_unread where user_id = $1 for update', [one.b.id]);
      const report = rpc(worker, 'push_done', { p_claim: claim, p_results: messages.map(({ id }) => ({ id, outcome: 'sent', ticket: `t-${id}` })) });
      await new Promise((r) => setTimeout(r, 300));
      const out = two.b.client.auth.signOut({ scope: 'local' });
      await new Promise((r) => setTimeout(r, 300));
      await db.query('commit');
      expect((await out).error).toBeNull();
      await report;
    } finally {
      await db.end();
    }
    expect(await waiting(one.b)).toEqual([]);
    expect(await sql('select 1 from private.push_tokens where token = $1', [two.b.token])).toEqual([]);
  });

  it('four reports at once about the same phones all arrive', async () => {
    const { a, b } = await pair();
    const request = await ask(a, b);
    await nothingWaits(b);
    for (let i = 0; i < 9; i += 1) await phone(b);
    await sql(`insert into public.notifications (user_id, kind, request_id) select $1, 'intro_request', $2 from generate_series(1, 40)`, [b.id, request]);
    const claims: { claim: string; messages: { id: number }[] }[] = [];
    for (let i = 0; i < 4; i += 1) claims.push(await rpc(worker, 'push_claim'));
    expect(claims.map((c) => c.messages.length)).toEqual([100, 100, 100, 100]);
    await Promise.all(claims.map(({ claim, messages }) =>
      rpc(worker, 'push_done', { p_claim: claim, p_results: messages.map(({ id }) => ({ id, outcome: 'dead' })) })));
    expect(await waiting(b)).toEqual([]);
    expect(await sql('select 1 from private.push_tokens where user_id = $1', [b.id])).toEqual([]);
  });

  it('a phone that is gone loses its token, from the ticket or from the receipt', async () => {
    const { a, b, chat } = await pair();
    const receiptPhone = await phone(b);
    const registered = async () => (await sql<{ token: string }>('select token from private.push_tokens where user_id = $1', [b.id])).map((r) => r.token);

    expo.gone.add(b.token);
    await say(a, chat);
    expect(await send()).toMatchObject({ sent: 1, dead: 1, errors: { DeviceNotRegistered: 1 } });
    expect(await registered()).toEqual([receiptPhone]);

    // The receipt is asked for after 15 minutes, not before.
    const [{ ticket }] = (await sql<{ ticket: string }>('select ticket from private.push_tickets where token = $1', [receiptPhone])) as [{ ticket: string }];
    expect(await send()).toMatchObject({ receipts: 0 });
    const due = () => sql('update private.push_tickets set check_at = now() where ticket = $1', [ticket]);
    await due();
    expect(await send()).toMatchObject({ receipts: 0 });
    expect(await registered()).toEqual([receiptPhone]);
    expo.receipts.set(ticket, { status: 'error', message: 'The recipient device is not registered', details: { error: 'DeviceNotRegistered' } });
    await due();
    expect(await send()).toMatchObject({ receipts: 1, errors: { DeviceNotRegistered: 1 } });
    expect(await registered()).toEqual([]);
  });

  it('a phone registered again while its push was on the way stays', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    const { claim, messages } = await rpc<{ claim: string; messages: { id: number; to: string }[] }>(worker, 'push_claim');
    await phone(b, b.token);
    const { id } = messages.find((m) => m.to === b.token)!;
    await rpc(worker, 'push_done', { p_claim: claim, p_results: [{ id, outcome: 'dead' }] });
    expect(await waiting(b)).toEqual([]);
    expect(await sql('select 1 from private.push_tokens where token = $1', [b.token])).toHaveLength(1);
  });

  it('a good receipt is read once; a phone registered again after the push stays', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    await send();
    const ticketOf = async () => (await sql<{ ticket: string }>('update private.push_tickets set check_at = now() where token = $1 returning ticket', [b.token]))[0]?.ticket;
    expo.receipts.set((await ticketOf())!, { status: 'ok' });
    expect(await send()).toMatchObject({ receipts: 1, errors: {} });
    expect(await ticketOf()).toBeUndefined();

    await b.api.markRead(chat);
    await say(a, chat);
    await send();
    expo.receipts.set((await ticketOf())!, { status: 'error', details: { error: 'DeviceNotRegistered' } });
    await phone(b, b.token);
    expect(await send()).toMatchObject({ receipts: 1 });
    expect(await sql('select 1 from private.push_tokens where token = $1', [b.token])).toHaveLength(1);
  });

  it('429 and 5xx: waits longer each time, never less than Expo asks, then goes out once', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    const wait = async () => {
      const [row] = await sql<{ attempts: number; wait: number }>(`select attempts, extract(epoch from next_at - now())::int as wait from private.push_outbox where token = $1`, [b.token]);
      return row!;
    };
    // The answer, and the least and most seconds until the next try.
    const failures: [NonNullable<ExpoReply>, number, number][] = [
      [{ status: 503, body: 'down' }, 20, 40],
      [{ status: 429, body: { errors: [{ code: 'TOO_MANY_REQUESTS' }] }, headers: { 'retry-after': '600' } }, 595, 600],
      [{ status: 500 }, 92, 146],
      [{ status: 401, body: { errors: [{ code: 'UNAUTHORIZED' }] } }, 188, 290],
    ];
    for (const [i, [reply, least, most]] of failures.entries()) {
      expo.onSend = () => reply;
      await makeDue(b.token);
      expect(await send()).toMatchObject({ sent: 0, retry: 1, errors: { [`http_${reply.status}`]: 1 } });
      const row = await wait();
      expect(row.attempts).toBe(i + 1);
      expect(row.wait, `after ${reply.status}`).toBeGreaterThanOrEqual(least);
      expect(row.wait, `after ${reply.status}`).toBeLessThanOrEqual(most);
    }
    expo.onSend = undefined;
    // Not due yet: nothing goes.
    expect(await received(b.token)).toEqual([]);
    await makeDue(b.token);
    expect(await received(b.token)).toHaveLength(1);
    expect(await waiting(b)).toEqual([]);
  });

  it('an absurd Retry-After: what went out is still reported, so it goes out once', async () => {
    const { a, b, chat } = await pair();
    const second = await phone(b);
    await say(a, chat);
    // Refused as a pair, then one goes through and the other is told to wait 3,000 years.
    expo.onSend = (call) => {
      if (call.messages.length > 1) return { status: 400 };
      return call.messages[0]!.to === second ? { status: 429, headers: { 'retry-after': '99999999999' } } : undefined;
    };
    const before = expo.accepted.length;
    expect(await send()).toMatchObject({ sent: 1, retry: 1 });
    const left = await sql<{ token: string; wait: number }>('select token, extract(epoch from next_at - now())::int as wait from private.push_outbox where user_id = $1', [b.id]);
    expect(left).toEqual([{ token: second, wait: expect.any(Number) }]);
    expect(left[0]!.wait).toBeLessThanOrEqual(3600);
    expect(expo.accepted.slice(before).map((m) => m.to)).toEqual([b.token]);
  });

  it('nothing older than 6 hours goes out', async () => {
    const { a, b, chat } = await pair();
    await say(a, chat);
    await sql(`update private.push_outbox set created_at = now() - interval '6 hours' where user_id = $1`, [b.id]);
    expect(await received(b.token)).toEqual([]);
    expect(await waiting(b)).toEqual([]);
  });

  it('one refused message does not stop the others', async () => {
    const { a, b } = await pair();
    const bad = await phone(b);
    for (let i = 0; i < 5; i += 1) await phone(b);
    await ask(a, b);
    // As Expo answers a request that mixes in a token of another project.
    expo.onSend = (call) => (call.messages.some((m) => m.to === bad) ? { status: 400, body: { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS' }] } } : undefined);
    expect(await send()).toMatchObject({ sent: 6, drop: 1, retry: 0, errors: { refused: 1 } });
    expect(await waiting(b)).toEqual([]);
  });
});

describe('talking to Expo (core.ts by itself)', () => {
  const pushes = (n: number): QueuedPush[] => Array.from({ length: n }, (_, id) => ({ id, to: `t${id}`, kind: 'intro_request', body: 'x', path: '/inbox', ttl: 60 }));
  const using = (respond: (url: string, init: RequestInit) => Response | Promise<Response>, accessToken?: string): Expo => ({
    baseUrl: 'https://expo.test/push/', accessToken, timeoutMs: 50, fetch: (async (url: string, init: RequestInit) => respond(url, init)) as typeof fetch,
  });

  it('splits by 100 and keeps the order of the tickets', async () => {
    const sizes: number[] = [];
    const results = await sendPushes(pushes(230), using((url, init) => {
      expect(url).toBe('https://expo.test/push/send');
      expect(new Headers(init.headers).has('authorization')).toBe(false);
      const list = JSON.parse(init.body as string) as { to: string }[];
      sizes.push(list.length);
      return Response.json({ data: list.map((m) => ({ status: 'ok', id: `ticket-${m.to}` })) });
    }));
    expect(sizes).toEqual([100, 100, 30]);
    expect(results).toEqual(pushes(230).map((p) => ({ id: p.id, outcome: 'sent', ticket: `ticket-t${p.id}` })));
  });

  it('a time-out or a lost connection waits; an accepted request with an odd body counts as sent', async () => {
    const errors = {};
    const hang = using((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error))));
    expect(await sendPushes(pushes(2), hang, errors)).toEqual([{ id: 0, outcome: 'retry' }, { id: 1, outcome: 'retry' }]);
    expect(errors).toEqual({ network: 1 });
    expect(await sendPushes(pushes(1), using(() => new Response('<html>')))).toEqual([{ id: 0, outcome: 'sent', ticket: null }]);
    expect(await sendPushes(pushes(1), using(() => Response.json({ data: { status: 'ok', id: 'one' } })))).toEqual([{ id: 0, outcome: 'sent', ticket: 'one' }]);
    // 200 means accepted, also when the connection breaks before the tickets are here.
    const cut = using(() => new Response(new ReadableStream({ start: (stream) => stream.error(new TypeError('terminated')) })));
    expect(await sendPushes(pushes(1), cut)).toEqual([{ id: 0, outcome: 'sent', ticket: null }]);
    // Past the claim's time nothing leaves.
    expect(await sendPushes(pushes(1), using(() => { throw new Error('called'); }), {}, Date.now() - 1)).toEqual([{ id: 0, outcome: 'retry' }]);
  });

  it('other ticket errors: too fast waits, the rest are dropped, and only plain codes are counted', async () => {
    const errors = {};
    const codes = ['MessageRateExceeded', 'MessageTooBig', 'ExponentPushToken[secret]'];
    const results = await sendPushes(pushes(3), using(() => Response.json({ data: codes.map((error) => ({ status: 'error', message: 'ExponentPushToken[secret]', details: { error } })) })), errors);
    expect(results.map((r) => r.outcome)).toEqual(['retry', 'drop', 'drop']);
    expect(errors).toEqual({ MessageRateExceeded: 1, MessageTooBig: 1, other: 1 });
  });

  it('receipts: read, gone, not there yet, and Expo down', async () => {
    const errors = {};
    const reply = { data: { a: { status: 'ok' }, b: { status: 'error', details: { error: 'DeviceNotRegistered' } }, c: { status: 'error', details: { error: 'InvalidCredentials' } } } };
    expect(await readReceipts(['a', 'b', 'c', 'd'], using(() => Response.json(reply)), errors)).toEqual({ done: ['a', 'c'], dead: ['b'] });
    expect(errors).toEqual({ DeviceNotRegistered: 1, InvalidCredentials: 1 });
    expect(await readReceipts(['a'], using(() => new Response('', { status: 502 })))).toEqual({ done: [], dead: [] });
  });

  it('a message carries these fields and no others', () => {
    const push: QueuedPush = { id: randomInt(1000), to: 't', kind: 'message', body: 'b', path: '/chat/1', ttl: 5 };
    expect(Object.keys(messageFor(push)).sort()).toEqual(['body', 'collapseId', 'data', 'priority', 'sound', 'tag', 'to', 'ttl']);
  });
});

describe('the database wakes the function', () => {
  const names = ['push_url', 'push_secret'];
  let before: { name: string; secret: string }[] = [];

  beforeAll(async () => {
    await send();
    before = await sql<{ name: string; secret: string }>('select name, decrypted_secret as secret from vault.decrypted_secrets where name = any ($1)', [names]);
    await sql('delete from vault.secrets where name = any ($1)', [names]);
  });

  afterAll(async () => {
    await sql('delete from vault.secrets where name = any ($1)', [names]);
    for (const { name, secret } of before) await sql('select vault.create_secret($1, $2)', [secret, name]);
  });

  it('right after the message is stored, and every minute for what waited; without the two secrets it does nothing', async () => {
    const { a, b, chat } = await pair();
    const got = () => expo.accepted.filter((m) => m.to === b.token).length;
    const asked = async () => Number((await sql<{ n: string }>('select last_value + is_called::int as n from net.http_request_queue_id_seq'))[0]!.n);

    const start = await asked();
    await say(a, chat);
    expect(await waiting(b)).toEqual(['message']);
    expect(await asked()).toBe(start);

    await sql('select vault.create_secret($1, $2)', [runtime.innerUrl, 'push_url']);
    await sql('select vault.create_secret($1, $2)', [SECRET, 'push_secret']);
    await sql('select private.push_sweep()');
    await waitFor(() => (got() === 1 ? true : undefined), 10_000);

    await b.api.markRead(chat);
    await say(a, chat);
    await waitFor(() => (got() === 2 ? true : undefined), 10_000);
  });

  it('the one-minute job is there', async () => {
    expect(await sql(`select schedule, command, active from cron.job where jobname = 'meshfolk-push'`)).toEqual([
      { schedule: '* * * * *', command: 'select private.push_sweep()', active: true },
    ]);
  });

  it('keeps the last day of what pg_cron writes about our jobs, not more', async () => {
    const run = (hours: number) => `insert into cron.job_run_details (jobid, runid, status, start_time)
      select j.jobid, -100 * ${hours} - j.jobid, 'zz', now() - interval '${hours} hours' from cron.job j where j.jobname like 'meshfolk-%'`;
    const left = await inRolledBack(
      [run(25), run(23), 'select private.push_sweep()'],
      `select min(d.start_time) > now() - interval '24 hours' as nothing_older,
              count(*) = (select count(*) from cron.job j where j.jobname like 'meshfolk-%') as one_of_each_job
       from cron.job_run_details d where d.status = 'zz'`,
    );
    expect(left).toEqual([{ nothing_older: true, one_of_each_job: true }]);
  });
});

describe('a push problem', () => {
  it('never fails the message or the notification', async () => {
    const { a, b, chat } = await pair();
    const request = await ask(a, b);
    const broken = ['alter table private.push_outbox rename to push_outbox_gone'];
    expect(await inRolledBack(broken, `insert into public.messages (conversation_id, sender_id, body) values ('${chat}', '${a.id}', 'still here') returning body`)).toEqual([{ body: 'still here' }]);
    expect(await inRolledBack(broken, `insert into public.notifications (user_id, kind, request_id) values ('${b.id}', 'intro_request', '${request}') returning kind`)).toEqual([{ kind: 'intro_request' }]);
  });

  it('a locked outbox holds up neither a message nor an ask for longer than a moment', async () => {
    const { a, b, chat } = await pair();
    const db = new pg.Client({ connectionString: env.dbUrl });
    await db.connect();
    try {
      await db.query('begin');
      await db.query('lock table private.push_outbox in access exclusive mode');
      const [message, request] = await Promise.all([say(a, chat), ask(a, b)]);
      expect(message).toBeTruthy();
      expect(request).toBeTruthy();
    } finally {
      await db.end();
    }
    expect(await waiting(b)).toEqual([]);
  });
});
