// The contract: every method of the api, called by real people in a seeded world, with each
// answer checked against its schema (src/lib/contract). helpers/setup.ts makes the check
// strict for every backend test: a wrong shape fails, and so does a field no schema names.
//
// A new method needs a case here: the last test fails without one.
import { beforeAll, describe, expect, it } from 'vitest';
import { createApi, type MeshfolkApi, type MeshfolkClient } from '../../src/lib/api.ts';
import type { AppNotification, BumpProposal, Message, ReportReason } from '../../src/lib/api.types.ts';
import { aiBio, aiTags, aiText } from '../../src/lib/contract/ai.ts';
import { parseCached } from '../../src/lib/contract/cached.ts';
import { checkAnswer } from '../../src/lib/contract/check.ts';
import { queryKeys } from '../../src/lib/queryKeys.ts';
import { handle, type AiRequest } from '../../supabase/functions/ai/core.ts';
import { ageRequest, createUser, expectApiError, introduce, meet, signedOut, sql, type TestUser, uuid, waitFor, warmRealtime } from './helpers/world.ts';

// A few tests here wait for a live event.
beforeAll(() => warmRealtime());

// Sam met everyone. Agrim asked Sam three times: Priya accepted, one closed long ago, one waits.
let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let leo: TestUser;
let group: string;
let direct: string;
let waiting: string;

const ask = (from: TestUser, to: TestUser, message = 'Could you introduce me to an angel investor?') =>
  from.api.createIntroRequest({ mutual_id: to.id, message, tags: ['angel-investing'] });

beforeAll(async () => {
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering', 'python'] });
  sam = await createUser('Sam', { bio: 'Product designer.', tags: ['product-design', 'figma'] });
  priya = await createUser('Priya', { bio: 'Raised two seed rounds.', tags: ['fundraising', 'angel-investing'] });
  leo = await createUser('Leo', { tags: ['angel-investing', 'python'] });
  const nora = await createUser('Nora', { tags: ['angel-investing', 'law'] });
  for (const person of [agrim, priya, leo, nora]) await meet(sam, person);

  const old = await ask(agrim, sam, 'An old ask.');
  await sam.api.passOnRequest(old);
  await ageRequest(old, 15); // closed on day 7, past a week later
  ({ conversationId: group } = await introduce(agrim, sam, priya, ['fundraising']));
  waiting = await ask(agrim, sam);
  direct = await agrim.api.openDirectChat(sam.id);
  await agrim.api.sendMessage({ conversation_id: direct, body: 'Hello Sam', client_id: uuid() });
});

/** The answer also fits its line in the saved query cache (src/lib/contract/cached.ts). */
function cached<T>(key: readonly unknown[], answer: T): T {
  const saved: unknown = JSON.parse(JSON.stringify(answer));
  expect(parseCached(key, saved), `cached.ts drops ${JSON.stringify(key)}`).toBe(saved);
  return answer;
}

function some<T>(rows: T[]): T[] {
  expect(rows.length, 'an empty list proves nothing about its rows').toBeGreaterThan(0);
  return rows;
}

const PHONE = 'ExponentPushToken[contracttest0000000000]';
const ALL_ON = { introductions: true, messages: true, reminders: true, paused_until: null };

/** `owner` shows a code and a signed-out phone opens it as a link: the claim. */
async function linkTo(owner: TestUser): Promise<string> {
  const { token } = await owner.api.createQrToken();
  return (await signedOut().api.claimQrToken(token)).claim;
}

/** The answer of the real `ai` function's code with this model output, checked like the api does. */
async function fromModel(request: AiRequest, output: unknown) {
  const body = JSON.stringify({ choices: [{ message: { content: JSON.stringify(output) }, finish_reason: 'stop' }] });
  return handle(request, {
    model: { apiKey: 'key', model: 'model', baseUrl: 'http://model.test', timeoutMs: 1000, fetch: async () => new Response(body) },
    allowCall: async () => true,
    networkTags: async () => ['figma', 'fundraising'],
  });
}

/** Someone introduces Mia and Noah to each other, and both say yes. Returns their group chat too. */
async function introducedByHand() {
  const [ines, mia, noah] = [await createUser('Ines'), await createUser('Mia'), await createUser('Noah')];
  for (const person of [mia, noah]) await meet(ines, person);
  const id = await ines.api.introduceTwo({
    a: { person_id: mia.id, note: 'Someone who paints like you.' },
    b: { person_id: noah.id, note: 'Someone who sails like you.' },
  });
  expect(await mia.api.answerIntroduction(id, true)).toEqual({ status: 'waiting', conversation_id: null });
  const { status, conversation_id } = await noah.api.answerIntroduction(id, true);
  expect(status).toBe('opened');
  return { ines, mia, noah, id, chat: conversation_id as string };
}

/** Ada keeps an ask, and Sven, whom she has met, now knows about it: the line has gone out. */
async function foundAnAsk() {
  const [ada, sven] = [await createUser('Ada'), await createUser('Sven')];
  await meet(sven, ada);
  const id = await ada.api.keepAsk({ message: 'Someone who mends clocks', tags: ['clockmaking'] });
  await sven.api.updateProfile({ tags: ['clockmaking'] });
  await sql("update public.kept_asks set checked_at = now() - interval '2 days' where id = $1", [id]);
  await sql('select private.check_kept_asks()');
  await sql('update public.kept_ask_finds set due_at = now(), told_at = now() where ask_id = $1', [id]);
  return { ada, sven, id };
}

type Names<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends (...args: never[]) => unknown ? `${Prefix}${K}` : Names<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

const cases: Record<Names<MeshfolkApi>, () => Promise<unknown>> = {
  // Profile
  getMyProfile: async () => {
    expect(cached(queryKeys.myProfile(agrim.id), await agrim.api.getMyProfile())).toMatchObject({ id: agrim.id });
    const newcomer = await createUser('New', { onboard: false });
    expect(cached(queryKeys.myProfile(newcomer.id), await newcomer.api.getMyProfile())).toBeNull();
  },
  updateProfile: async () => {
    expect(await leo.api.updateProfile({ bio: 'Angel investor.' })).toMatchObject({ bio: 'Angel investor.', ai_enabled: null });
    // The end of onboarding: the two answers travel with the new profile.
    const newcomer = await createUser('New', { onboard: false });
    const made = await newcomer.api.updateProfile({ first_name: 'New', ai_enabled: true, adult: true });
    expect(made).toMatchObject({ first_name: 'New', ai_enabled: true });
    expect(made.adult_confirmed_at).not.toBeNull();
  },
  setAiEnabled: async () => {
    const mia = await createUser('Mia');
    expect(await mia.api.setAiEnabled(true)).toMatchObject({ id: mia.id, ai_enabled: true });
    expect(await mia.api.setAiEnabled(false)).toMatchObject({ ai_enabled: false });
  },
  exportMyData: async () => {
    // Agrim asked and wrote, Sam vouched, Dana blocked someone: between them every list has a row.
    const rude = await createUser('Rude');
    const dana = await createUser('Dana');
    await meet(dana, rude);
    await dana.api.setMuted(await dana.api.openDirectChat(rude.id), true);
    await dana.api.blockUser(rude.id);
    const { ines, mia } = await introducedByHand();
    const { ada } = await foundAnAsk();
    await ada.api.dismissStep('ask_found', (await ada.api.getNextStep())!.ref);
    const keeps = await ada.api.exportMyData();
    some(some(keeps.kept_asks)[0].found);
    const [mine, sams, danas] = [await agrim.api.exportMyData(), await sam.api.exportMyData(), await dana.api.exportMyData()];
    const [made, offered] = [await ines.api.exportMyData(), await mia.api.exportMyData()];
    expect(mine.profile).toMatchObject({ email: agrim.email, first_name: 'Agrim', sentence: 'Data pipelines.' });
    for (const rows of [mine.connections, mine.asks, mine.messages, sams.vouches, danas.blocked, danas.settings.muted_chats, made.introductions, offered.introduced, keeps.closed_steps]) some<unknown>(rows);
    expect(JSON.stringify([mine, sams, danas, made, offered, keeps]), 'no ids').not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  },
  markTourDone: () => leo.api.markTourDone(),
  getTips: () => leo.api.getTips(),
  dismissTips: async () => expect(await leo.api.dismissTips(['network', 'meet'])).toHaveLength(2),
  deleteAccount: async () => (await createUser('Gone')).api.deleteAccount(),

  // Meeting in person
  createQrToken: () => leo.api.createQrToken(),
  redeemQrToken: async () => expect(await meet(sam, leo)).toMatchObject({ outcome: 'already', contact: { id: sam.id } }),
  bumpConnect: async () => {
    const [mia, noah] = [await createUser('Mia'), await createUser('Noah')];
    const [first, second] = await Promise.all([mia.api.bumpConnect(), noah.api.bumpConnect()]);
    expect([first.outcome, second.outcome].sort()).toEqual(['confirm', 'waiting']);
  },
  bumpConfirm: async () => {
    const [mia, noah] = [await createUser('Mia'), await createUser('Noah')];
    const both = await Promise.all([mia.api.bumpConnect(), noah.api.bumpConnect()]);
    const { pair_id } = both.find((r) => r.outcome === 'confirm') as BumpProposal;
    expect(await mia.api.bumpConfirm(pair_id, true)).toMatchObject({ outcome: 'confirm', pair_id });
    expect(await noah.api.bumpConfirm(pair_id, true)).toMatchObject({ outcome: 'connected', contact: { id: mia.id } });
    expect(await mia.api.bumpStatus()).toMatchObject({ outcome: 'connected', contact: { id: noah.id } });
    expect(await mia.api.bumpConfirm(uuid(), false)).toMatchObject({ outcome: 'waiting' });
  },
  bumpStatus: async () => {
    expect(await leo.api.bumpStatus()).toEqual({ outcome: 'waiting' });
    const three = [await createUser('Mia'), await createUser('Noah'), await createUser('Olu')];
    await Promise.all(three.map((p) => p.api.bumpConnect()));
    const after = await Promise.all(three.map((p) => p.api.bumpStatus()));
    expect(after).toContainEqual({ outcome: 'waiting', unclear: true });
  },
  claimQrToken: async () => {
    // Signed out: someone opened the link before they have the app.
    const { token } = await leo.api.createQrToken();
    expect((await signedOut().api.claimQrToken(token)).claim).toMatch(/^[0-9a-f]{64}$/);
    await expectApiError(signedOut().api.claimQrToken(token), 'not_allowed');
  },
  askToConnect: async () => {
    const mia = await createUser('Mia');
    expect(await mia.api.askToConnect(await linkTo(leo))).toEqual({ status: 'asked' });
    expect(await agrim.api.askToConnect(await linkTo(sam))).toMatchObject({ status: 'already', contact: { id: sam.id } });
  },
  getLinkAsks: async () => {
    const [mia, nora] = [await createUser('Mia'), await createUser('Nora')];
    expect(await mia.api.getLinkAsks()).toEqual([]);
    await nora.api.askToConnect(await linkTo(mia));
    expect(await mia.api.getLinkAsks()).toMatchObject([{ first_name: 'Nora' }]);
  },
  answerLinkAsk: async () => {
    const [mia, nora, omar] = [await createUser('Mia'), await createUser('Nora'), await createUser('Omar')];
    for (const person of [nora, omar]) await person.api.askToConnect(await linkTo(mia));
    const [omars, noras] = await mia.api.getLinkAsks();
    expect(await mia.api.answerLinkAsk(omars.id, false)).toEqual({ outcome: 'closed' });
    expect(await mia.api.answerLinkAsk(noras.id, true)).toMatchObject({ outcome: 'connected', contact: { id: nora.id } });
  },
  myLinkAsk: async () => {
    const [mia, nora] = [await createUser('Mia'), await createUser('Nora')];
    expect(await nora.api.myLinkAsk()).toBeNull();
    await nora.api.askToConnect(await linkTo(mia));
    expect(await nora.api.myLinkAsk()).toMatchObject({ status: 'asked' });
    // A no reads like silence until the 24 hours are over.
    await mia.api.answerLinkAsk((await mia.api.getLinkAsks())[0].id, false);
    expect(await nora.api.myLinkAsk()).toMatchObject({ status: 'asked' });
    await sql("update public.link_claims set asked_at = asked_at - interval '25 hours' where asked_by = $1", [nora.id]);
    expect(await nora.api.myLinkAsk()).toMatchObject({ status: 'closed' });
    await nora.api.askToConnect(await linkTo(mia));
    await mia.api.answerLinkAsk((await mia.api.getLinkAsks())[0].id, true);
    expect(await nora.api.myLinkAsk()).toMatchObject({ status: 'connected', contact: { id: mia.id } });
  },

  // Network and search
  getNetwork: async () => {
    const kinds = some(cached(queryKeys.network, await agrim.api.getNetwork())).map((c) => c.kind);
    expect(kinds.sort()).toEqual(['introduced', 'met']);
  },
  getProfile: async () => {
    expect(cached(queryKeys.profile(sam.id), await agrim.api.getProfile(sam.id)).kind).toBe('met');
    expect(cached(queryKeys.profile(priya.id), await agrim.api.getProfile(priya.id)).kind).toBe('introduced');
  },
  setNote: async () => {
    expect(await sam.api.setNote(leo.id, ' Climbs on Sundays.\n')).toBe('Climbs on Sundays.');
    const saved = (await sam.api.getNetwork()).find((c) => c.id === leo.id);
    expect(saved?.note).toBe('Climbs on Sundays.');
    // Half an emoji, cut by a length limit, is dropped.
    expect(await sam.api.setNote(leo.id, `Climbs ${'\u{1F9D7}'.slice(0, 1)}`)).toBe('Climbs');
    expect(await sam.api.setNote(leo.id, '')).toBeNull();
  },
  getStory: async () => {
    const kinds = async (id: string) => some(cached(queryKeys.story(id), await agrim.api.getStory(id))).map((f) => f.kind);
    expect(await kinds(sam.id)).toEqual(['met', 'introduced_me']);
    expect(await kinds(priya.id)).toEqual(['introduced_by']);
  },
  removeConnection: async () => {
    const mia = await createUser('Mia');
    await meet(mia, leo);
    await mia.api.removeConnection(leo.id, true);
  },
  searchNetwork: async () => {
    const found = await agrim.api.searchNetwork({ text: 'angel investing' });
    some(found.direct);
    some(found.through);
  },

  // Introduction requests
  createIntroRequest: () => ask(leo, sam),
  getAskStatus: async () => some(cached(queryKeys.askStatus, await agrim.api.getAskStatus()).mutuals),
  getAskTopics: async () => expect(cached(queryKeys.askTopics(sam.id), await agrim.api.getAskTopics(sam.id))).toEqual([]),
  cancelIntroRequest: async () => priya.api.cancelIntroRequest(await ask(priya, sam)),
  helpDirectly: async () => {
    const id = await ask(priya, sam, 'Could you look at my deck?');
    const { conversation_id } = await sam.api.helpDirectly({ request_id: id, note: 'Send it over.' });
    expect((await priya.api.getInbox()).find((r) => r.id === id)).toMatchObject({ helped: true, conversation_id });
  },
  setTimeZone: () => leo.api.setTimeZone('Europe/Berlin'),
  getVouchCandidates: async () => some(cached(queryKeys.vouchCandidates(waiting), await sam.api.getVouchCandidates(waiting))),
  submitVouch: async () => {
    const id = await ask(agrim, sam, 'Someone who knows Python?');
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: leo.id, note: 'Agrim is sharp.' }] });
    expect(some(await sam.api.getInbox()).find((r) => r.id === id)?.targets).toHaveLength(1);
  },
  passOnRequest: async () => sam.api.passOnRequest(await ask(priya, sam, 'A designer?')),
  respondToIntro: async () => {
    const id = await ask(priya, sam, 'Someone for Python?');
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: leo.id, note: 'Priya is kind.' }] });
    expect(await leo.api.respondToIntro(id, false)).toEqual({ conversation_id: null });
  },
  getInbox: async () => {
    const statuses = new Set<string>();
    for (const person of [agrim, sam, priya]) {
      for (const r of some(cached(queryKeys.inbox, await person.api.getInbox()))) statuses.add(`${r.role} ${r.status}`);
    }
    expect([...statuses]).toEqual(expect.arrayContaining(['requester waiting', 'requester accepted', 'mutual needs_answer', 'mutual accepted', 'target accepted']));
  },
  getPastRequests: async () => some(cached(queryKeys.pastRequests, await agrim.api.getPastRequests())),

  // Introducing two people, and the thank-you
  introduceTwo: introducedByHand,
  answerIntroduction: async () => {
    const { mia, id, chat } = await introducedByHand();
    expect(await mia.api.answerIntroduction(id, true)).toEqual({ status: 'opened', conversation_id: chat });
  },
  getInboxIntroductions: async () => {
    const { ines, mia, id } = await introducedByHand();
    for (const person of [ines, mia]) {
      expect(some(cached(queryKeys.inboxIntroductions, await person.api.getInboxIntroductions()))[0]).toMatchObject({ id, status: 'opened' });
    }
  },
  getIntroductions: async () => {
    const { ines, mia, chat } = await introducedByHand();
    await mia.api.thankIntroducer(chat, 'Thank you!');
    const answer = cached(queryKeys.introductions, await ines.api.getIntroductions());
    some(some(answer.introductions)[0].thanks);
    some(answer.threads);
    some(cached(queryKeys.introductions, await sam.api.getIntroductions()).introductions);
  },
  thankIntroducer: async () => {
    const { ines, mia, chat } = await introducedByHand();
    const { conversation_id } = await mia.api.thankIntroducer(chat, 'Thank you!');
    expect((await ines.api.listMessages(conversation_id))[0]).toMatchObject({ kind: 'text', body: 'Thank you!' });
  },
  dismissThanks: async () => {
    const { mia, noah, chat } = await introducedByHand();
    await mia.api.dismissThanks(chat);
    await noah.api.dismissThanks(chat);
    await expectApiError(mia.api.dismissThanks(group), 'not_allowed');
  },
  getOpenThanks: async () => {
    const { mia, chat } = await introducedByHand();
    await mia.api.dismissThanks(chat);
    expect(some(cached(queryKeys.openThanks, await mia.api.getOpenThanks()))[0]).toMatchObject({ conversation_id: chat, ask_now: false });
  },

  // Asks that are kept, and the one next step
  keepAsk: async () => {
    const mia = await createUser('Mia');
    const id = await mia.api.keepAsk({ message: 'Someone who mends clocks' });
    expect(await mia.api.keepAsk({ message: 'Someone who mends clocks', tags: [] })).toBe(id);
  },
  getKeptAsks: async () => {
    const { ada, sven, id } = await foundAnAsk();
    const [kept] = some(cached(queryKeys.keptAsks, await ada.api.getKeptAsks()));
    expect(kept).toMatchObject({ id, found: [{ person: { id: sven.id, first_name: 'Sven' }, direct: true }] });
  },
  dropAsk: async () => {
    const { ada, id } = await foundAnAsk();
    await ada.api.dropAsk(id);
    expect(await ada.api.getKeptAsks()).toEqual([]);
  },
  // Every kind of step: next-step.test.ts, under the same strict check.
  getNextStep: async () => {
    const { ada, sven, id } = await foundAnAsk();
    const step = await ada.api.getNextStep();
    expect(step).toMatchObject({ kind: 'ask_found', ask_id: id, direct: true, person: { id: sven.id } });
    // Only true at this moment, so a phone never keeps it.
    expect(parseCached(queryKeys.nextStep, JSON.parse(JSON.stringify(step)))).toBeUndefined();
    const mia = await createUser('Mia');
    await meet(sven, mia);
    const closed = await ask(mia, sven, 'Who has a boat?');
    await ageRequest(closed, 8);
    expect(await mia.api.getNextStep()).toMatchObject({ kind: 'ask_closed', ref: closed, message: 'Who has a boat?' });
  },
  dismissStep: async () => {
    const { ada } = await foundAnAsk();
    await ada.api.dismissStep('ask_found', (await ada.api.getNextStep())!.ref);
    expect(await ada.api.getNextStep()).toBeNull();
  },

  // Chats
  openDirectChat: () => sam.api.openDirectChat(priya.id),
  getChats: async () => {
    const chats = some(cached(queryKeys.chats, await agrim.api.getChats()));
    expect(chats.map((c) => c.kind).sort()).toEqual(['direct', 'intro']);
    some(await agrim.api.getChats({ limit: 1 }));
  },
  getChat: async () => {
    for (const id of [group, direct]) some(cached(queryKeys.conversation(id), await agrim.api.getChat(id)).members);
  },
  listMessages: async () => {
    const page = some(await priya.api.listMessages(group));
    expect(page.map((m) => m.kind)).toEqual(['intro', 'system']);
    cached(queryKeys.messages(group), { list: page, older: false, upTo: page[0].id });
  },
  getMessages: async () => {
    expect(some(await priya.api.getMessages(group))).toEqual(await priya.api.listMessages(group));
    await expectApiError(leo.api.getMessages(group), 'not_allowed');
  },
  sendMessage: async () => {
    const message = { conversation_id: direct, body: 'Once', client_id: uuid() };
    expect(await sam.api.sendMessage(message)).toEqual(await sam.api.sendMessage(message));
  },
  markRead: () => sam.api.markRead(direct),
  setMuted: () => sam.api.setMuted(direct, true),
  deleteConversation: async () => leo.api.deleteConversation(await leo.api.openDirectChat(sam.id)),
  leaveConversation: async () => {
    const mia = await createUser('Mia');
    await meet(sam, mia);
    const { conversationId } = await introduce(leo, sam, mia);
    await mia.api.leaveConversation(conversationId);
    expect((await mia.api.getChat(conversationId)).me.left_at).not.toBeNull();
    expect((await leo.api.listMessages(conversationId))[0]).toMatchObject({ kind: 'system', sender_id: null });
  },

  // Notifications
  getVersions: async () => expect(await agrim.api.getVersions()).toEqual(await agrim.api.getVersions()),
  listNotifications: async () => {
    const all = some(await agrim.api.listNotifications());
    expect(await agrim.api.listNotifications({ after_id: all[0].id })).toEqual(all.slice(1));
  },

  registerPushToken: () => leo.api.registerPushToken(PHONE, 'ios'),
  unregisterPushToken: async () => {
    await leo.api.unregisterPushToken(PHONE);
    await expectApiError(leo.api.registerPushToken('not a token', 'android'), 'invalid_input');
  },
  getNotificationSettings: async () => expect(await priya.api.getNotificationSettings()).toEqual(ALL_ON),
  setNotificationSettings: async () => {
    const mia = await createUser('Mia');
    expect(await mia.api.setNotificationSettings({ messages: false })).toEqual({ ...ALL_ON, messages: false });
    const until = new Date(Date.now() + 86_400_000).toISOString();
    const onBreak = await mia.api.setNotificationSettings({ paused_until: until });
    expect(onBreak).toMatchObject({ messages: false });
    expect(Date.parse(onBreak.paused_until!)).toBe(Date.parse(until));
    expect(await mia.api.setNotificationSettings({ paused_until: null })).toEqual({ ...ALL_ON, messages: false });
  },

  // Safety
  blockUser: async () => leo.api.blockUser((await createUser('Rude')).id),
  unblockUser: async () => leo.api.unblockUser((await createUser('Fine')).id),
  getBlocked: async () => {
    await priya.api.blockUser((await createUser('Rude')).id);
    some(cached(queryKeys.blocked, await priya.api.getBlocked()));
  },
  reportUser: async () => {
    const reasons: ReportReason[] = ['spam', 'harassment', 'impersonation', 'child_safety', 'sexual_content', 'threats', 'other'];
    for (const reason of reasons) await leo.api.reportUser({ user_id: sam.id, reason, note: 'A test.' });
  },
  reportMessage: async () => {
    const theirs = await agrim.api.sendMessage({ conversation_id: direct, body: 'Rude words' });
    await sam.api.reportMessage({ message_id: theirs.id, reason: 'threats' });
    await expectApiError(agrim.api.reportMessage({ message_id: theirs.id, reason: 'spam' }), 'not_allowed');
  },
  reportLinkAsk: async () => {
    const [vera, stan] = [await createUser('Vera'), await createUser('Stan')];
    const { claim } = await stan.api.claimQrToken((await vera.api.createQrToken()).token);
    await stan.api.askToConnect(claim);
    await vera.api.reportLinkAsk({ id: some(await vera.api.getLinkAsks())[0]!.id, reason: 'spam', note: 'A test.', block: true });
  },

  // AI. The local stack has no model key, so the api answers 'unavailable'; a good answer comes
  // from the function's own code (and from the whole function in ai.test.ts).
  'ai.tagsFromBio': async () => {
    await agrim.api.ai.tagsFromBio('I help with data pipelines.');
    const answer = await fromModel({ action: 'tags_from_bio', sentence: 'x' }, { tags: ['python', 'sql', 'data'] });
    expect(checkAnswer('ai.tags_from_bio', aiTags, answer).value.status).toBe('ok');
  },
  'ai.bioFromSpeech': async () => {
    await agrim.api.ai.bioFromSpeech('um I help with data pipelines');
    const answer = await fromModel({ action: 'bio_from_speech', transcript: 'x' }, { bio: 'I help with data.', tags: ['python'] });
    expect(checkAnswer('ai.bio_from_speech', aiBio, answer).value.status).toBe('ok');
  },
  'ai.tagsFromAsk': async () => {
    await agrim.api.ai.tagsFromAsk('I need a designer');
    const answer = await fromModel({ action: 'tags_from_ask', ask: 'x' }, { tags: ['figma'] });
    expect(checkAnswer('ai.tags_from_ask', aiTags, answer).value).toEqual({ status: 'ok', tags: ['figma'] });
  },
  'ai.draftIntro': async () => {
    await agrim.api.ai.draftIntro({ ask: 'I need a designer', mutual_first_name: 'Sam' });
    const answer = await fromModel({ action: 'draft_intro', ask: 'x', mutual_first_name: 'Sam' }, { text: 'Hi Sam. Could you help?' });
    expect(checkAnswer('ai.draft_intro', aiText, answer).value.status).toBe('ok');
  },
  'ai.draftVouch': async () => {
    await agrim.api.ai.draftVouch({ ask: 'I need a designer', requester_first_name: 'Agrim', target_first_name: 'Priya' });
    const answer = await fromModel(
      { action: 'draft_vouch', ask: 'x', requester_first_name: 'Agrim', target_first_name: 'Priya' },
      { text: 'Agrim is easy to work with.' },
    );
    expect(checkAnswer('ai.draft_vouch', aiText, answer).value.status).toBe('ok');
  },
  // Version 1 shows nothing for it, whatever it asks.
  'ai.suggestAsks': async () =>
    expect(await agrim.api.ai.suggestAsks({ mutual_first_name: 'Sam', tags: ['figma'] })).toEqual({ status: 'unavailable' }),

  // Realtime: a live row has the same shape as a read one
  'realtime.onNotification': async () => {
    const [mia, heard] = [await createUser('Mia'), [] as AppNotification[]];
    const stop = await mia.api.realtime.onNotification((n) => heard.push(n));
    await meet(mia, leo);
    const live = await waitFor(() => heard[0], 15_000);
    await stop();
    expect(await mia.api.listNotifications()).toEqual([live]);
  },
  'realtime.onMessage': async () => {
    const heard: Message[] = [];
    const stop = await sam.api.realtime.onMessage((m) => heard.push(m), { conversation_id: direct });
    const sent = await agrim.api.sendMessage({ conversation_id: direct, body: 'Live' });
    const live = await waitFor(() => heard.find((m) => m.id === sent.id), 15_000);
    await stop();
    expect(live).toEqual(sent);
  },
  'realtime.status': async () => {
    expect(agrim.api.realtime.status()).toBe('closed');
    const stop = await agrim.api.realtime.onMessage(() => undefined);
    expect(agrim.api.realtime.status()).toBe('live');
    await stop();
    expect(agrim.api.realtime.status()).toBe('closed');
  },
  'realtime.joinConversation': async () => {
    const chat = await agrim.api.realtime.joinConversation(direct);
    await chat.setTyping(true);
    await chat.leave();
  },
};

function methodNames(part: object, prefix = ''): string[] {
  return Object.entries(part).flatMap(([name, value]) =>
    typeof value === 'function' ? [`${prefix}${name}`] : methodNames(value as object, `${prefix}${name}.`));
}

describe('every answer of the real server fits its schema', () => {
  it.each(Object.entries(cases))('%s', async (_name, run) => {
    await run();
  });
});

it('every method of the api has a case above', () => {
  expect(methodNames(createApi(signedOut().client)).filter((name) => !(name in cases))).toEqual([]);
});

it('the backend tests refuse a field no schema names (helpers/setup.ts)', async () => {
  const data = { token: 'x', expires_at: '2026-12-24T10:00:00Z', owner: 'Sam' };
  const leaky = createApi({ rpc: async () => ({ data, error: null, status: 200 }) } as unknown as MeshfolkClient);
  await expectApiError(leaky.createQrToken(), 'unknown');
});
