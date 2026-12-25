// delete_account(): a person deletes their own account (App Review 5.1.1(v), Google Play).
// supabase/migrations/20261205000700_delete_account.sql.
//
// One world, built through the API: Priya takes part in requests as requester, mutual and
// target in every status (a request she was only picked for stays, without her: fixes F26), is in four group chats (requester, introducer, target, and one she
// left), has three direct chats, blocks and is blocked, reports and is reported, holds a code,
// tips, notifications and the private rows. Then she deletes her account, and this file
// checks: the rows go as the schema says, what every other person reads (nothing of her, no
// crash shapes), her old token and her second device, signing up again, safety, Realtime.
import type { RealtimeChannel } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AppNotification, Message } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import {
  ageRequest,
  createUser,
  expectApiError,
  meet,
  signedOut,
  signIn,
  sleep,
  sql,
  warmRealtime,
  type TestUser,
} from './helpers/world.ts';

const SILENCE_MS = 2500;
const INTRO_LINE = 'introduced you. Everyone here can see this chat.';

/** Ask, vouch (custom note with no names) and optionally accept or ignore. */
async function request(
  requester: TestUser,
  mutual: TestUser,
  tags: string[],
  then?: { vouch?: TestUser; pass?: boolean; answer?: 'accept' | 'ignore' },
) {
  const id = await requester.api.createIntroRequest({ mutual_id: mutual.id, message: `Looking for help with ${tags[0]}.`, tags });
  let conversation: string | null = null;
  if (then?.pass) await mutual.api.passOnRequest(id);
  if (then?.vouch) {
    await mutual.api.submitVouch({ request_id: id, targets: [{ target_id: then.vouch.id, note: 'Worth your time, I promise.' }] });
    if (then.answer) conversation = (await then.vouch.api.respondToIntro(id, then.answer === 'accept')).conversation_id;
  }
  return { id, conversation };
}

/** Every read the app makes for one person, as one JSON string, to search for Priya. */
async function everyRead(u: TestUser) {
  const [network, inbox, past, chats, blocked] = await Promise.all([
    u.api.getNetwork(),
    u.api.getInbox(),
    u.api.getPastRequests(),
    u.api.getChats(),
    u.api.getBlocked(),
  ]);
  const chatDetails = await Promise.all(chats.map((c) => u.api.getChat(c.id)));
  const messages = await Promise.all(chats.map((c) => u.api.listMessages(c.id, { limit: 100 })));
  return { network, inbox, past, chats, blocked, chatDetails, messages };
}

/** Rows anywhere in public, private or auth whose foreign key points at this account. */
async function rowsReferencing(id: string) {
  const fks = await sql<{ tbl: string; col: string }>(`
    select n.nspname || '.' || r.relname as tbl, a.attname as col
    from pg_constraint c
    join pg_class r on r.oid = c.conrelid
    join pg_namespace n on n.oid = r.relnamespace
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
    order by 1, 2`);
  const out: Record<string, number> = {};
  for (const { tbl, col } of fks) {
    const [row] = await sql<{ n: string }>(`select count(*) as n from ${tbl} where ${col} = $1`, [id]);
    out[`${tbl}.${col}`] = Number(row!.n);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

let priya: TestUser;
let sam: TestUser;
let agrim: TestUser;
let leo: TestUser;
let nia: TestUser;
let kai: TestUser;
let omar: TestUser;
let ravi: TestUser;
let uma: TestUser;
let bo: TestUser;
let cy: TestUser;
let zed: TestUser;
let others: Record<string, TestUser>;
let device2: Awaited<ReturnType<typeof signIn>>;
let device2Token: string;

const req: Record<string, string> = {};
const chat: Record<string, string> = {};
let before: Record<string, Awaited<ReturnType<typeof everyRead>>>;
let rowsBefore: Record<string, number>;
let uniqueBefore: { umaThrough: unknown; leoDirect: string[]; candidates: string[] };

// Realtime, listening through the deletion.
const heard = { samNotifications: [] as AppNotification[], samMessages: [] as Message[], zedRaw: [] as unknown[] };
const stops: (() => Promise<void>)[] = [];

beforeAll(async () => {
  await warmRealtime();
});

beforeAll(async () => {
  priya = await createUser('Priya', { bio: 'Raised two seed rounds.', tags: ['fundraising', 'zither-tuning'] });
  sam = await createUser('Sam', { tags: ['product-design'] });
  agrim = await createUser('Agrim', { tags: ['python'] });
  leo = await createUser('Leo', { tags: ['sales'] });
  nia = await createUser('Nia', { tags: ['legal'] });
  kai = await createUser('Kai', { tags: ['growth'] });
  omar = await createUser('Omar', { tags: ['hiring'] });
  ravi = await createUser('Ravi', { tags: ['writing'] });
  uma = await createUser('Uma', { tags: ['music'] });
  bo = await createUser('Bo');
  cy = await createUser('Cy');
  zed = await createUser('Zed');
  others = { sam, agrim, leo, nia, kai, omar, ravi, uma, bo, cy };

  for (const x of [agrim, omar, ravi, uma]) await meet(sam, x);
  for (const x of [sam, leo, nia, kai, bo]) await meet(priya, x);

  // Priya as requester: open, passed, vouched (waiting for Omar), accepted (group chat g4).
  req.pOpen = (await request(priya, sam, ['p-req-open'])).id;
  req.pPassed = (await request(priya, sam, ['p-req-passed'], { pass: true })).id;
  req.pVouched = (await request(priya, sam, ['p-req-vouched'], { vouch: omar })).id;
  const r4 = await request(priya, sam, ['p-req-accepted'], { vouch: ravi, answer: 'accept' });
  req.pAccepted = r4.id;
  chat.g4 = r4.conversation!;

  // Priya as mutual: open, passed, vouched (waiting for Nia), accepted (group chat g2: she introduced).
  req.mOpen = (await request(leo, priya, ['p-mut-open'])).id;
  req.mPassed = (await request(leo, priya, ['p-mut-passed'], { pass: true })).id;
  req.mVouched = (await request(leo, priya, ['p-mut-vouched'], { vouch: nia })).id;
  const r8 = await request(leo, priya, ['p-mut-accepted'], { vouch: kai, answer: 'accept' });
  req.mAccepted = r8.id;
  chat.g2 = r8.conversation!;

  // Priya as target: waiting for her, ignored, accepted (group chat g1). Vouched before the
  // accept, which connects Agrim and Priya.
  req.tOpen = (await request(agrim, sam, ['p-tgt-open'], { vouch: priya })).id;
  req.tIgnored = (await request(agrim, sam, ['p-tgt-ignored'], { vouch: priya, answer: 'ignore' })).id;
  const r11 = await request(agrim, sam, ['p-tgt-accepted'], { vouch: priya, answer: 'accept' });
  req.tAccepted = r11.id;
  chat.g1 = r11.conversation!;

  // A group chat she leaves (g3: "Priya left").
  const r12 = await request(omar, sam, ['p-left'], { vouch: priya, answer: 'accept' });
  req.left = r12.id;
  chat.g3 = r12.conversation!;

  // Requests without her, which must stay.
  req.unrelated = (await request(agrim, sam, ['unrelated'])).id;
  req.candidates = (await request(uma, sam, ['fundraising'])).id;

  // Past requests: three finished ones, 15 days back.
  for (const id of [req.pPassed, req.mPassed, req.tIgnored]) await ageRequest(id, 15);

  // Messages.
  for (const [who, id] of [[agrim, chat.g1], [sam, chat.g1], [priya, chat.g1], [leo, chat.g2], [kai, chat.g2], [priya, chat.g2],
    [omar, chat.g3], [sam, chat.g3], [priya, chat.g3], [sam, chat.g4], [ravi, chat.g4], [priya, chat.g4]] as const) {
    await who.api.sendMessage({ conversation_id: id, body: `${who.name} in a group chat` });
  }
  await priya.api.leaveConversation(chat.g3);
  chat.samPriya = await sam.api.openDirectChat(priya.id);
  await sam.api.sendMessage({ conversation_id: chat.samPriya, body: 'Sam to her, direct' });
  await priya.api.sendMessage({ conversation_id: chat.samPriya, body: 'Her to Sam, direct' });
  chat.agrimPriya = await agrim.api.openDirectChat(priya.id); // introduced contacts may chat
  await agrim.api.sendMessage({ conversation_id: chat.agrimPriya, body: 'Agrim to her, direct' });
  chat.boPriya = await bo.api.openDirectChat(priya.id);
  await bo.api.sendMessage({ conversation_id: chat.boPriya, body: 'Bo before the block' });

  // Safety rows both ways, and the small records.
  await priya.api.blockUser(bo.id);
  // (Only a stranger counts towards the limit, which is a row of its own.)
  await priya.api.blockUser(crypto.randomUUID());
  // A message Bo sent after the block, as builds before the fixes migration stored it (hidden
  // from her). A block now refuses the send (blocks.test.ts), so the row is written as
  // postgres: such rows exist from before, and deleting her account must still handle them.
  await sql(`insert into public.messages (conversation_id, sender_id, body) values ($1, $2, 'Bo after the block')`, [chat.boPriya, bo.id]);
  await cy.api.blockUser(priya.id);
  await priya.api.reportUser({ user_id: bo.id, reason: 'spam' });
  await agrim.api.reportUser({ user_id: priya.id, reason: 'other', note: 'a note' });
  await priya.api.createQrToken();
  await priya.client.rpc('dismiss_tips', { p_tips: ['network'] });
  await sql('update public.profiles set ai_enabled = true where id = $1', [priya.id]);
  await sql('select public.ai_allow_call($1, $2)', [priya.id, 'tags_from_bio']);

  // Her second device, signed in before the deletion.
  device2 = await signIn(priya.email, priya.password);
  expect((await device2.api.getMyProfile())?.id).toBe(priya.id);
  device2Token = (await device2.client.auth.getSession()).data.session!.access_token;

  before = {};
  for (const [name, u] of Object.entries(others)) before[name] = await everyRead(u);
  rowsBefore = await rowsReferencing(priya.id);
  uniqueBefore = {
    umaThrough: (await uma.api.searchNetwork({ tags: ['zither-tuning'] })).through,
    leoDirect: (await leo.api.searchNetwork({ tags: ['zither-tuning'] })).direct.map((d) => d.id),
    candidates: (await sam.api.getVouchCandidates(req.candidates)).map((c) => c.id),
  };

  // Listening the app's way (Sam), and raw on every event (Zed, a stranger).
  stops.push(await sam.api.realtime.onNotification((n) => heard.samNotifications.push(n)));
  stops.push(await sam.api.realtime.onMessage((m) => heard.samMessages.push(m)));
  for (const table of ['messages', 'notifications']) {
    const channel: RealtimeChannel = zed.client
      .channel(`zed-raw-${table}`)
      .on('postgres_changes' as never, { event: '*', schema: 'public', table } as never, (p: unknown) => heard.zedRaw.push(p));
    await new Promise<void>((resolve, reject) =>
      channel.subscribe((s: string) => (s === 'SUBSCRIBED' ? resolve() : s === 'CHANNEL_ERROR' ? reject(new Error(s)) : undefined)),
    );
    stops.push(async () => {
      await zed.client.removeChannel(channel);
    });
  }
  await sleep(500);

  await priya.api.deleteAccount();
  await sleep(SILENCE_MS);
  await Promise.all(stops.map((stop) => stop()));
}, 240_000);

// ---------------------------------------------------------------------------

describe('what goes', () => {
  it('the world had her in every table the cascade reaches', () => {
    for (const key of [
      'public.profiles.id', 'public.connections.user_a', 'public.connections.user_b', 'public.connections.introduced_by',
      'public.qr_tokens.user_id', 'public.intro_requests.requester_id', 'public.intro_requests.mutual_id',
      'public.intro_requests.closed_by', 'public.intro_targets.target_id', 'public.intro_targets.closed_by',
      'private.ask_limit_exempt.user_id', 'public.conversations.direct_low',
      'public.conversation_members.user_id', 'public.messages.sender_id', 'public.notifications.user_id',
      'public.notifications.actor_id', 'public.blocks.blocker_id', 'public.blocks.blocked_id',
      'public.reports.reporter_id', 'public.reports.reported_id', 'public.tip_dismissals.user_id',
      'private.hidden_messages.user_id', 'private.block_calls.user_id', 'private.ai_calls.user_id',
      'auth.identities.user_id', 'auth.sessions.user_id',
      'private.block_views.viewer_id', 'private.block_views.person_id', 'public.messages.about_id',
    ]) {
      // direct_low or direct_high, whichever her id sorts into.
      const n = key === 'public.conversations.direct_low'
        ? rowsBefore[key]! + rowsBefore['public.conversations.direct_high']!
        : rowsBefore[key];
      expect(n, key).toBeGreaterThan(0);
    }
  });

  it('afterwards no row anywhere points at her account', async () => {
    const after = await rowsReferencing(priya.id);
    expect(Object.entries(after).filter(([, n]) => n > 0)).toEqual([]);
    expect(await sql('select id from auth.users where id = $1', [priya.id])).toEqual([]);
  });

  it('every request she asked or was asked is gone; one she was only picked for stays without her', async () => {
    const askedOrAsker = [req.pOpen, req.pPassed, req.pVouched, req.pAccepted, req.mOpen, req.mPassed, req.mVouched, req.mAccepted];
    expect(await sql('select id from public.intro_requests where id = any($1)', [askedOrAsker])).toEqual([]);
    const picked = [req.tOpen, req.tIgnored, req.tAccepted, req.left];
    const kept = await sql<{ id: string }>('select id from public.intro_requests where id = any($1)', [[...picked, req.unrelated, req.candidates]]);
    expect(kept.length).toBe(6);
    expect(await sql('select request_id from public.intro_targets where target_id = $1', [priya.id])).toEqual([]);
  });

  it('her direct chats are gone with both sides\' messages; the group chats stay without her lines', async () => {
    const direct = [chat.samPriya, chat.agrimPriya, chat.boPriya];
    expect(await sql('select id from public.conversations where id = any($1)', [direct])).toEqual([]);
    expect(await sql('select id from public.messages where conversation_id = any($1)', [direct])).toEqual([]);
    const groups = [chat.g1, chat.g2, chat.g3, chat.g4];
    const rows = await sql<{ id: string; request_id: string | null }>('select id, request_id from public.conversations where id = any($1)', [groups]);
    expect(rows.length).toBe(4);
    const requestOf = Object.fromEntries(rows.map((r) => [r.id, r.request_id]));
    // Set null with the request she asked (g4) or introduced (g2); kept where she was picked.
    expect([requestOf[chat.g2], requestOf[chat.g4]]).toEqual([null, null]);
    expect([requestOf[chat.g1], requestOf[chat.g3]]).toEqual([req.tAccepted, req.left]);
    const named = await sql('select conversation_id, kind, body from public.messages where conversation_id = any($1) and body like $2', [groups, '%Priya%']);
    expect(named).toEqual([]);
  });

  it('system lines: the one naming her as introducer and her "left" line go; no line is posted for the deletion', async () => {
    const lines = async (id: string) =>
      (await sql<{ body: string }>("select body from public.messages where conversation_id = $1 and kind = 'system' order by id", [id])).map((r) => r.body);
    expect(await lines(chat.g1)).toEqual([`Sam ${INTRO_LINE}`]); // Sam introduced; stays
    expect(await lines(chat.g4)).toEqual([`Sam ${INTRO_LINE}`]);
    expect(await lines(chat.g2)).toEqual([]); // she introduced
    expect(await lines(chat.g3)).toEqual([`Sam ${INTRO_LINE}`]); // "Priya left" is gone
  });
});

describe('what everyone else reads afterwards', () => {
  it('before: each of them could see her somewhere (the check below means something)', () => {
    const seenBy = Object.entries(before).filter(([, r]) => JSON.stringify(r).includes(priya.id)).map(([n]) => n);
    expect(seenBy.sort()).toEqual(['agrim', 'cy', 'kai', 'leo', 'nia', 'omar', 'ravi', 'sam', 'bo'].sort());
  });

  it('every read works for every one of them and holds neither her id nor her name', async () => {
    for (const [name, u] of Object.entries(others)) {
      const reads = await everyRead(u);
      const text = JSON.stringify(reads);
      expect(text.includes(priya.id), `${name}: her id`).toBe(false);
      expect(/Priya/.test(text), `${name}: her name`).toBe(false);
      // No person without a name or face anywhere in a list.
      for (const c of reads.chats) for (const m of c.members) expect(m.first_name && m.avatar >= 0, `${name}: chat member`).toBeTruthy();
      for (const c of reads.network) expect(c.first_name, `${name}: network row`).toBeTruthy();
    }
  });

  it('Inbox and Past requests: every request she asked or was asked has gone for each person, in every status', async () => {
    const hers = new Set([req.pOpen, req.pPassed, req.pVouched, req.pAccepted, req.mOpen, req.mPassed, req.mVouched, req.mAccepted]);
    for (const [name, u] of Object.entries(others)) {
      const ids = [...(await u.api.getInbox()), ...(await u.api.getPastRequests())].map((r) => r.id);
      expect(ids.filter((id) => hers.has(id)), name).toEqual([]);
    }
    // Before, each role and status was there for the others to see.
    const inboxIds = (name: string) => [...before[name]!.inbox, ...before[name]!.past].map((r) => r.id);
    expect(inboxIds('sam')).toEqual(expect.arrayContaining([req.pOpen, req.pPassed, req.pVouched, req.pAccepted, req.tOpen, req.tAccepted, req.left]));
    expect(inboxIds('leo')).toEqual(expect.arrayContaining([req.mOpen, req.mPassed, req.mVouched, req.mAccepted]));
    expect(inboxIds('agrim')).toEqual(expect.arrayContaining([req.tOpen, req.tIgnored, req.tAccepted]));
    expect(inboxIds('omar')).toEqual(expect.arrayContaining([req.pVouched, req.left]));
    expect(inboxIds('nia')).toEqual(expect.arrayContaining([req.mVouched]));
    // A request she was picked for stays. To the requester a waiting one reads exactly as
    // before: her deletion does not tell Agrim she had been picked (README "Known limits").
    const agrimNow = [...(await agrim.api.getInbox()), ...(await agrim.api.getPastRequests())];
    const agrimThen = [...before.agrim!.inbox, ...before.agrim!.past];
    expect(agrimNow.find((r) => r.id === req.tOpen)).toEqual(agrimThen.find((r) => r.id === req.tOpen));
    expect(agrimNow.find((r) => r.id === req.tIgnored)).toEqual(agrimThen.find((r) => r.id === req.tIgnored));
    expect(agrimNow.find((r) => r.id === req.tAccepted)).toMatchObject({ status: 'accepted', target: null, vouch_note: null, conversation_id: chat.g1 });
    // To the mutual: still vouched, with nobody left in the list.
    const samNow = [...(await sam.api.getInbox()), ...(await sam.api.getPastRequests())];
    expect(samNow.find((r) => r.id === req.tOpen)).toMatchObject({ status: 'waiting', outcome: 'vouched', target: null, targets: [] });
    // The requests without her are untouched.
    expect((await agrim.api.getInbox()).map((r) => r.id)).toContain(req.unrelated);
    expect((await sam.api.getInbox()).map((r) => r.id)).toEqual(expect.arrayContaining([req.unrelated, req.candidates]));
  });

  it('Network and All people: she is gone; "Introduced by" her becomes null; her page answers not_allowed', async () => {
    for (const u of [sam, agrim, leo, nia, kai, bo]) {
      expect((await u.api.getNetwork()).map((c) => c.id)).not.toContain(priya.id);
      await expectApiError(u.api.getProfile(priya.id), 'not_allowed');
    }
    const leoSeesKai = (await leo.api.getNetwork()).find((c) => c.id === kai.id);
    expect(leoSeesKai).toMatchObject({ kind: 'introduced', introduced_by_name: null });
    const kaiSeesLeo = await kai.api.getProfile(leo.id);
    expect(kaiSeesLeo).toMatchObject({ kind: 'introduced', introduced_by_name: null, intro_conversation_id: chat.g2 });
    // Agrim's introduced contact is gone with her; Sam's introduction of the other pairs stays.
    const raviSeesSam = await ravi.api.getProfile(sam.id);
    expect(raviSeesSam.kind).toBe('met');
  });

  it('search: her tag no longer counts through Sam, nor matches her by name', async () => {
    expect(uniqueBefore.umaThrough).toEqual([{ mutual: { id: sam.id, first_name: 'Sam', avatar: expect.any(Number) }, count: 1 }]);
    expect(uniqueBefore.leoDirect).toEqual([priya.id]);
    expect(await uma.api.searchNetwork({ tags: ['zither-tuning'] })).toEqual({ tags: [], direct: [], through: [] });
    expect(await leo.api.searchNetwork({ tags: ['zither-tuning'] })).toEqual({ tags: [], direct: [], through: [] });
  });

  it('vouch candidates: she is no longer offered; everyone else Sam met still is', async () => {
    expect(uniqueBefore.candidates[0]).toBe(priya.id); // the only one with the tag, so the first
    const after = (await sam.api.getVouchCandidates(req.candidates)).map((c) => c.id);
    expect(after.sort()).toEqual(uniqueBefore.candidates.slice(1).sort());
    expect(after).toEqual(expect.arrayContaining([agrim.id, omar.id, ravi.id]));
  });

  it('Chats: the direct chats with her are gone from the list and answer not_allowed', async () => {
    for (const [u, id] of [[sam, chat.samPriya], [agrim, chat.agrimPriya], [bo, chat.boPriya]] as const) {
      expect((await u.api.getChats()).map((c) => c.id)).not.toContain(id);
      await expectApiError(u.api.getChat(id), 'not_allowed');
      expect(await u.api.listMessages(id)).toEqual([]);
      await expectApiError(u.api.sendMessage({ conversation_id: id, body: 'still there?' }), 'not_allowed');
    }
  });

  it('group chats: two people left, each sees the other only, and can still talk', async () => {
    const pairs: [TestUser, TestUser, string, string][] = [
      [agrim, sam, chat.g1, 'target gone'],
      [leo, kai, chat.g2, 'introducer gone'],
      [omar, sam, chat.g3, 'she had left'],
      [sam, ravi, chat.g4, 'requester gone'],
    ];
    for (const [a, b, id, label] of pairs) {
      for (const [me, other] of [[a, b], [b, a]] as const) {
        const row = (await me.api.getChats()).find((c) => c.id === id);
        expect(row?.members.map((m) => m.id), `${label}: ${me.name}'s row`).toEqual([other.id]);
        const detail = await me.api.getChat(id);
        expect(detail.members.map((m) => m.id), `${label}: ${me.name}'s chat`).toEqual([other.id]);
        const messages = await me.api.listMessages(id);
        expect(messages.some((m) => m.sender_id === priya.id), label).toBe(false);
      }
      const sent = await a.api.sendMessage({ conversation_id: id, body: `after: ${label}` });
      expect((await b.api.listMessages(id)).map((m) => m.id)).toContain(sent.id);
      await b.api.markRead(id);
      await b.api.setMuted(id, false);
    }
    // The introducer's note stays when the introducer stays (g1); it goes with her (g2).
    expect((await agrim.api.listMessages(chat.g1)).some((m) => m.kind === 'intro' && m.sender_id === sam.id)).toBe(true);
    expect((await leo.api.listMessages(chat.g2)).some((m) => m.kind === 'intro')).toBe(false);
  });

  it('blocks: the blocker\'s list drops her and still works; blocking, unblocking or reporting her old id looks like success', async () => {
    expect(before.cy!.blocked.map((b) => b.id)).toEqual([priya.id]);
    expect(await cy.api.getBlocked()).toEqual([]);
    await cy.api.unblockUser(priya.id);
    await cy.api.blockUser(priya.id);
    expect(await cy.api.getBlocked()).toEqual([]);
    await agrim.api.reportUser({ user_id: priya.id, reason: 'spam' });
    // Bo, whom she blocked, has his own world back: no chat with her, nothing hidden left.
    expect(await sql('select message_id from private.hidden_messages where user_id = $1', [bo.id])).toEqual([]);
  });

  it('reports about her and by her are gone (staff keep a copy without names: account-safety.test.ts)', async () => {
    expect(await sql('select id from public.reports where reporter_id = $1 or reported_id = $1', [priya.id])).toEqual([]);
  });

  it('Realtime: nothing reached Sam\'s app listeners, and a stranger listening to every event got nothing', () => {
    expect(heard.samNotifications).toEqual([]);
    expect(heard.samMessages).toEqual([]);
    expect(heard.zedRaw).toEqual([]);
  });

  it('the publication carries inserts only, so no DELETE (which skips row level security) is ever sent', async () => {
    const [pub] = await sql('select pubinsert, pubupdate, pubdelete, pubtruncate from pg_publication where pubname = $1', ['supabase_realtime']);
    expect(pub).toEqual({ pubinsert: true, pubupdate: false, pubdelete: false, pubtruncate: false });
  });
});

describe('her old token and her other devices', () => {
  it('every API function answers unauthenticated to the old token (none walks her into onboarding)', async () => {
    const someone = sam.id;
    const id = chat.g1;
    const args: Record<string, Record<string, unknown>> = {
      answer_introduction: { p_id: id, p_yes: true },
      answer_link_ask: { p_id: id, p_accept: true },
      ask_to_connect: { p_claim: 'f'.repeat(64) },
      block_user: { p_user: someone },
      bump_confirm: { p_pair: id, p_yes: true },
      bump_connect: {},
      bump_status: {},
      cancel_intro_request: { p_request: req.candidates },
      claim_qr_token: { p_token: 'x'.repeat(43) },
      create_intro_request: { p_mutual: someone, p_message: 'hi', p_tags: [] },
      create_qr_token: {},
      delete_account: {},
      delete_conversation: { p_conversation: id },
      dismiss_step: { p_kind: 'opened', p_ref: id },
      dismiss_thanks: { p_conversation: id },
      dismiss_tips: { p_tips: ['meet'] },
      drop_ask: { p_id: id },
      export_my_data: {},
      get_ask_status: {},
      get_ask_topics: { p_mutual: someone },
      get_blocked: {},
      get_chat: { p_conversation: id },
      get_chats: {},
      get_inbox: {},
      get_inbox_introductions: {},
      get_introductions: {},
      get_kept_asks: {},
      get_link_asks: {},
      get_messages: { p_conversation: chat.g1 },
      get_my_profile: {},
      get_network: {},
      get_next_step: {},
      get_open_thanks: {},
      get_past_requests: {},
      get_profile: { p_contact: someone },
      get_story: { p_contact: someone },
      get_tips: {},
      get_versions: {},
      get_vouch_candidates: { p_request: req.candidates },
      help_directly: { p_request: req.candidates, p_note: 'x' },
      introduce_two: { p_a: someone, p_b: req.candidates, p_note_a: 'note', p_note_b: 'note' },
      keep_ask: { p_message: 'x', p_tags: [] },
      leave_conversation: { p_conversation: id },
      mark_read: { p_conversation: id },
      mark_tour_done: {},
      my_link_ask: {},
      open_direct_chat: { p_contact: someone },
      pass_on_request: { p_request: req.candidates },
      redeem_qr_token: { p_token: 'x'.repeat(43) },
      remove_connection: { p_contact: someone, p_both: false },
      report_link_ask: { p_id: id, p_reason: 'spam' },
      report_message: { p_message: 1, p_reason: 'spam' },
      report_user: { p_user: someone, p_reason: 'spam' },
      respond_to_intro: { p_request: req.candidates, p_accept: true },
      search_network: { p_tags: ['fundraising'], p_text: '' },
      set_ai_enabled: { p_on: true },
      set_muted: { p_conversation: id, p_muted: true },
      set_note: { p_contact: someone, p_body: 'note' },
      set_time_zone: { p_zone: 'America/Toronto' },
      set_typing: { p_conversation: id, p_typing: true },
      submit_vouch: { p_request: req.candidates, p_targets: [{ target: someone, note: 'note' }] },
      thank_introducer: { p_conversation: id, p_body: 'thanks' },
      unblock_user: { p_user: someone },
      update_profile: { p_first_name: 'Priya' },
      get_notification_settings: {}, set_notification_settings: { p_settings: {} },
      register_push_token: { p_token: `ExponentPushToken[${'x'.repeat(22)}]`, p_platform: 'ios' }, unregister_push_token: { p_token: 'x' },
    };
    const api = await sql<{ proname: string }>(`
      select distinct p.proname from pg_proc p
      where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
      order by 1`);
    expect(Object.keys(args).sort()).toEqual(api.map((r) => r.proname));
    for (const [fn, a] of Object.entries(args)) {
      const { error } = await priya.client.rpc(fn as never, a as never);
      expect(error?.message, fn).toBe('unauthenticated');
    }
    // Build 1's form of submit_vouch too.
    const old = await priya.client.rpc('submit_vouch' as never, { p_request: req.candidates, p_target: someone, p_note: 'note' } as never);
    expect(old.error?.message).toBe('unauthenticated');
    // She cannot make a profile again with it.
    expect(await sql('select id from public.profiles where id = $1', [priya.id])).toEqual([]);
    await expectApiError(priya.api.getMyProfile(), 'unauthenticated');
    await expectApiError(priya.api.ai.tagsFromBio('fundraising'), 'unauthenticated');
  });

  it('direct reads with the old token return nothing; a message or a private channel is refused', async () => {
    expect(await priya.api.listNotifications()).toEqual([]);
    expect(await priya.api.listMessages(chat.g1)).toEqual([]);
    const { data } = await priya.client.from('profiles').select('id');
    expect(data).toEqual([]);
    await expectApiError(priya.api.sendMessage({ conversation_id: chat.g1, body: 'still here?' }), 'unauthenticated');
    await expectApiError(priya.api.realtime.joinConversation(chat.g1), 'not_allowed');
  });

  it('her second device: its profile read answers unauthenticated (the app signs out to Sign in), never null', async () => {
    await expectApiError(device2.api.getMyProfile(), 'unauthenticated');
    await expectApiError(device2.api.getNetwork(), 'unauthenticated');
    const res = await fetch(`${env.apiUrl}/rest/v1/rpc/get_my_profile`, {
      method: 'POST',
      headers: { apikey: env.anonKey, authorization: `Bearer ${device2Token}`, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { message: string }).message).toBe('unauthenticated');
  });

  it('the session cannot be refreshed, and the old password signs nobody in', async () => {
    const { error } = await device2.client.auth.refreshSession();
    expect(error).not.toBeNull();
    await expect(signIn(priya.email, priya.password)).rejects.toBeTruthy();
  });
});

describe('signing up again with the same email', () => {
  it('works and starts clean: a new id and nothing of the old account', async () => {
    const { client, api } = signedOut();
    const { data, error } = await client.auth.signUp({ email: priya.email, password: priya.password });
    expect(error).toBeNull();
    const id = data.user!.id;
    expect(id).not.toBe(priya.id);
    expect(await api.getMyProfile()).toBeNull(); // a new person: onboarding
    await api.updateProfile({ first_name: 'Priya' });
    expect(await api.getNetwork()).toEqual([]);
    expect(await api.getInbox()).toEqual([]);
    expect(await api.getPastRequests()).toEqual([]);
    expect(await api.getChats()).toEqual([]);
    expect(await api.getBlocked()).toEqual([]);
    expect((await client.rpc('get_tips')).data).toEqual([]);
    expect(await api.listNotifications()).toEqual([]);
    // Nobody is connected to, blocking or blocked by the new account.
    expect(await sql('select 1 from public.connections where user_a = $1 or user_b = $1', [id])).toEqual([]);
    expect(await sql('select 1 from public.blocks where blocker_id = $1 or blocked_id = $1', [id])).toEqual([]);
    expect((await sam.api.getNetwork()).map((c) => c.id)).not.toContain(id);
  });
});

describe('who may delete', () => {
  it('signed out: unauthenticated', async () => {
    await expectApiError(signedOut().api.deleteAccount(), 'unauthenticated');
  });

  it('takes no argument: a caller can never name another account', async () => {
    const [fn] = await sql<{ args: string }>(`select pg_get_function_arguments('public.delete_account()'::regprocedure) as args`);
    expect(fn!.args).toBe('');
    const victim = await createUser('Victim');
    const caller = await createUser('Caller');
    const { error } = await caller.client.rpc('delete_account' as never, { p_user: victim.id } as never);
    expect(error).not.toBeNull(); // no such function
    expect((await victim.api.getMyProfile())?.id).toBe(victim.id);
    expect((await caller.api.getMyProfile())?.id).toBe(caller.id);
  });

  it('a person who stopped during onboarding (no profile row) can delete too', async () => {
    const newcomer = await createUser('Newcomer', { onboard: false });
    expect(await newcomer.api.getMyProfile()).toBeNull();
    await newcomer.api.deleteAccount();
    expect(await sql('select id from auth.users where id = $1', [newcomer.id])).toEqual([]);
  });

  it('answers the same for a person others blocked and one nobody blocked (it tells nothing)', async () => {
    const blocked = await createUser('Blocked');
    const free = await createUser('Free');
    await (await createUser('Blocker')).api.blockUser(blocked.id);
    const call = async (u: TestUser) => {
      const { data, error, status } = await u.client.rpc('delete_account');
      return { data, error, status };
    };
    expect(await call(blocked)).toEqual(await call(free));
  });
});

describe('a group chat with nobody else left', () => {
  it('leaves the last person\'s list, answers not_allowed, and goes once the last person deletes too', async () => {
    const asker = await createUser('Asker');
    const middle = await createUser('Middle');
    const last = await createUser('Last');
    await meet(middle, asker);
    await meet(middle, last);
    const { conversation } = await request(asker, middle, ['lonely'], { vouch: last, answer: 'accept' });
    await last.api.sendMessage({ conversation_id: conversation!, body: 'anyone?' });
    await asker.api.deleteAccount();
    expect((await last.api.getChats()).map((c) => c.id)).toContain(conversation);
    await middle.api.deleteAccount();
    expect((await last.api.getChats()).map((c) => c.id)).not.toContain(conversation);
    await expectApiError(last.api.getChat(conversation!), 'not_allowed');
    await last.api.deleteAccount();
    expect(await sql('select id from public.conversations where id = $1', [conversation])).toEqual([]);
    expect(await sql('select id from public.messages where conversation_id = $1', [conversation])).toEqual([]);
  });
});

describe('people who know each other delete at the same moment', () => {
  /** Ann, Bob and Dee, with everything two people can share, both ways round. */
  async function tied() {
    const [ann, bob, dee] = await Promise.all([createUser('Ann'), createUser('Bob'), createUser('Dee')]);
    await meet(ann, bob);
    await meet(dee, ann);
    await meet(dee, bob);
    // One group chat from an ask, one from an introduction, and one of each still waiting.
    await request(ann, bob, ['opened'], { vouch: dee, answer: 'accept' });
    await request(bob, ann, ['waiting'], { vouch: dee });
    const introduceBoth = () => dee.api.introduceTwo({ a: { person_id: ann.id, note: 'Say hi.' }, b: { person_id: bob.id, note: 'Say hi.' } });
    const id = await introduceBoth();
    for (const one of [ann, bob]) await one.api.answerIntroduction(id, true);
    await introduceBoth();
    const direct = await ann.api.openDirectChat(bob.id);
    for (const [one, other] of [[ann, bob], [bob, ann]] as const) {
      const { id: message } = await one.api.sendMessage({ conversation_id: direct, body: 'Hello' });
      await other.api.reportMessage({ message_id: message, reason: 'spam' });
      await one.api.setNote(other.id, 'Met at the harbour.');
      const ask = await one.api.keepAsk({ message: 'Someone who restores boats' });
      await sql('insert into public.kept_ask_finds (ask_id, owner_id, contact_id, due_at) values ($1, $2, $3, now())', [ask, one.id, other.id]);
    }
    const chats = await sql<{ id: string }>('select conversation_id as id from public.conversation_members where user_id = $1', [ann.id]);
    return { ann, bob, dee, chats: chats.map((c) => c.id) };
  }
  const gone = async (...users: TestUser[]) => {
    for (const user of users) expect(Object.entries(await rowsReferencing(user.id)).filter(([, n]) => n > 0)).toEqual([]);
    expect(await sql('select id from auth.users where id = any($1)', [users.map((u) => u.id)])).toEqual([]);
  };

  it('two of them, many times: both succeed and nothing stays', async () => {
    for (let round = 0; round < 12; round += 1) {
      const { ann, bob, dee, chats } = await tied();
      await Promise.all([ann.api.deleteAccount(), bob.api.deleteAccount()]);
      await gone(ann, bob);
      // Dee has nobody left to talk to, and every read of hers works.
      const reads = await everyRead(dee);
      expect([reads.network, reads.chats, reads.inbox], `round ${round}`).toEqual([[], [], []]);
      expect(await sql('select id from public.conversations where id = any($1) and kind = $2', [chats, 'direct'])).toEqual([]);
    }
  }, 180_000);

  it('all three: the group chats go too', async () => {
    for (let round = 0; round < 6; round += 1) {
      const { ann, bob, dee, chats } = await tied();
      await Promise.all([ann, bob, dee].map((who) => who.api.deleteAccount()));
      await gone(ann, bob, dee);
      expect(await sql('select id from public.conversations where id = any($1)', [chats])).toEqual([]);
      expect(await sql('select id from public.messages where conversation_id = any($1)', [chats])).toEqual([]);
    }
  }, 180_000);

  it('the same person on two phones: one deletes, the other reads that they are signed out', async () => {
    for (let round = 0; round < 6; round += 1) {
      const ann = await createUser('Ann');
      const second = await signIn(ann.email, ann.password);
      const results = await Promise.allSettled([ann.api.deleteAccount(), second.api.deleteAccount()]);
      const errors = results.flatMap((r) => (r.status === 'rejected' ? [(r.reason as { code: string }).code] : []));
      expect(errors.filter((code) => code !== 'unauthenticated')).toEqual([]);
      expect(errors.length).toBeLessThan(2);
      await gone(ann);
    }
  });
});

describe('the deleting person learns nothing and leaves others working', () => {
  it('deleting while a request waits for the deleter as target: the request stays, and the requester sees no change', async () => {
    // Her part goes with her (intro_targets cascades); the request stays for the others
    // (fixes F26). Before, the request left the requester's Inbox while the mutual stayed,
    // which told the requester that the mutual had vouched.
    const a = await createUser('Asks');
    const m = await createUser('Mid');
    const t = await createUser('Tgt');
    await meet(m, a);
    await meet(m, t);
    const kept = (await request(a, m, ['kept'])).id;
    const stays = (await request(a, m, ['stays'], { vouch: t })).id;
    const before = await a.api.getInbox();
    expect(before.map((r) => r.id).sort()).toEqual([kept, stays].sort());
    await t.api.deleteAccount();
    // The requester: the same two requests, each reading exactly as before.
    expect(await a.api.getInbox()).toEqual(before);
    // The mutual still has both, and the one they vouched on names nobody now.
    const mid = await m.api.getInbox();
    expect(mid.map((r) => r.id).sort()).toEqual([kept, stays].sort());
    expect(JSON.stringify(mid)).not.toContain(t.id);
    expect(JSON.stringify(mid)).not.toContain('Tgt');
  });
});
