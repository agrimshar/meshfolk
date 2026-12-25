// Introduce two people, and thank the one who did (supabase/migrations/20261224000800_introducing.sql).
//
// The two big comparisons come first: until both said yes, nobody can tell one ending from another.
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AppNotification, InboxIntroduction } from '../../src/lib/api.types.ts';
import { callHeld, deletionHeld, during } from './helpers/races.ts';
import { ageRequest, createUser, expectApiError, introduce, meet, type NewUserOptions, signedOut, sql, sqlNoTriggers, type TestUser, uuid, waitFor, warmRealtime } from './helpers/world.ts';

// A few tests here wait for a live event.
beforeAll(() => warmRealtime());

const WEEK = 7 * 86_400;
const TO_MIA = 'You two should compare sketchbooks.';
const TO_NOAH = 'You will like how she thinks.';

const offer = (by: TestUser, a: TestUser, b: TestUser, noteA = TO_MIA, noteB = TO_NOAH) =>
  by.api.introduceTwo({ a: { person_id: a.id, note: noteA }, b: { person_id: b.id, note: noteB } });
const suspend = (user: TestUser) => sql("select private.suspend_user($1, 'test', null, 'staff')", [user.id]);
const liftSuspension = (user: TestUser) => sql('delete from private.suspensions where user_id = $1', [user.id]);
const item = async (user: TestUser, id: string): Promise<InboxIntroduction | undefined> =>
  (await user.api.getInboxIntroductions()).find((i) => i.id === id);
const status = async (user: TestUser, id: string) => (await item(user, id))?.status;
const kinds = async (user: TestUser) => (await user.api.listNotifications({ limit: 100 })).map((n) => n.kind).filter((k) => k !== 'connected');
const made = async (user: TestUser) => (await user.api.getIntroductions()).introductions;
const bodies = async (user: TestUser, chat: string) => (await user.api.listMessages(chat)).map((m) => m.body).reverse();

/** The introduction and everything about it, `days` older. */
async function age(id: string, days: number) {
  const by = `- $2::float8 * interval '1 day'`;
  await sqlNoTriggers(
    `update public.introductions set created_at = created_at ${by}, opened_at = opened_at ${by}, ended_at = ended_at ${by} where id = $1`, [id, days]);
  await sqlNoTriggers(`update public.introduction_sides set created_at = created_at ${by}, answered_at = answered_at ${by} where introduction_id = $1`, [id, days]);
}
/** A group chat, `days` older. */
async function ageChat(chat: string, days: number) {
  await sqlNoTriggers(`update public.conversations set created_at = created_at - $2::float8 * interval '1 day' where id = $1`, [chat, days]);
  await sqlNoTriggers(`update public.messages set created_at = created_at - $2::float8 * interval '1 day' where conversation_id = $1`, [chat, days]);
}

/** Ines has met Mia and Noah. */
async function world(options: NewUserOptions = {}) {
  const [ines, mia, noah] = await Promise.all([createUser('Ines', options), createUser('Mia', { tags: ['ceramics'] }), createUser('Noah', { tags: ['sailing'] })]);
  await meet(ines, mia);
  await meet(ines, noah);
  return { ines, mia, noah };
}
type World = Awaited<ReturnType<typeof world>>;

/** Both say yes: the group chat. */
async function opened(w: World, id?: string) {
  const intro = id ?? (await offer(w.ines, w.mia, w.noah));
  await w.mia.api.answerIntroduction(intro, true);
  const { conversation_id } = await w.noah.api.answerIntroduction(intro, true);
  return { id: intro, chat: conversation_id as string };
}

// ---------------------------------------------------------------------------
// Everything a person can read about it, with ids and times made comparable
// ---------------------------------------------------------------------------

async function everything(user: TestUser, id: string, w: World) {
  const [{ created_at }] = await sql<{ created_at: Date }>('select created_at from public.introductions where id = $1', [id]);
  const names = new Map([[id, '<introduction>'], ...Object.values(w).map((u) => [u.id, `<${u.name}>`] as const)]);
  const data = await user.api.exportMyData();
  await sql('delete from private.export_calls where user_id = $1', [user.id]); // Five a day.
  const seen = {
    inbox: await user.api.getInbox(),
    introductions: await user.api.getInboxIntroductions(),
    made: await user.api.getIntroductions(),
    thanks: await user.api.getOpenThanks(),
    made_export: data.introductions,
    introduced_export: data.introduced.map((i) => ({ ...i, answered_at: null })),
    chats: await user.api.getChats(),
    told: await kinds(user),
  };
  return JSON.stringify(seen, null, 1).replace(/"avatar": \d+/g, '"avatar": 0').replace(
    /"(\d{4}-\d\d-\d\dT[^"]+)"|([0-9a-f]{8}-[0-9a-f-]{27})/g,
    (whole, time?: string, found?: string) => (time ? `"made + ${Math.round((Date.parse(time) - created_at.getTime()) / 1000)} s"` : (names.get(found!) ?? whole)));
}

async function dayByDay(user: TestUser, id: string, w: World) {
  const days: Record<number, string> = {};
  let now = 0;
  for (const day of [0, 3, 6, 7, 8, 15]) {
    if (day > now) await age(id, day - now);
    now = day;
    days[day] = await everything(user, id, w);
  }
  return days;
}
const seenOn = (days: Record<number, string>, day: number) => JSON.parse(days[day]!) as { introductions: InboxIntroduction[]; made: { introductions: { status: string }[] } };

const answer = (who: 'mia' | 'noah', yes: boolean) => (w: World, id: string) => w[who].api.answerIntroduction(id, yes);

describe('the introducer reads waiting until day 7 and then closed, whatever happened', () => {
  const endings: Record<string, { before?: (w: World) => Promise<unknown>; after?: (w: World, id: string) => Promise<unknown> }> = {
    'Mia says yes, Noah nothing': { after: answer('mia', true) },
    'Mia says no': { after: answer('mia', false) },
    'Mia says yes, Noah no': { after: async (w, id) => { await answer('mia', true)(w, id); await answer('noah', false)(w, id); } },
    'Mia blocks Noah, and both say yes': {
      after: async (w, id) => { await w.mia.api.blockUser(w.noah.id); await answer('mia', true)(w, id); await answer('noah', true)(w, id); },
    },
    'Noah had blocked Mia before, and both say yes': {
      before: (w) => w.noah.api.blockUser(w.mia.id),
      after: async (w, id) => { await answer('mia', true)(w, id); await answer('noah', true)(w, id); },
    },
    'they know each other, and Mia says no': { before: (w) => meet(w.mia, w.noah), after: answer('mia', false) },
    'Mia had removed Ines before': { before: (w) => w.mia.api.removeConnection(w.ines.id, false) },
    'Mia removes Ines': { after: (w) => w.mia.api.removeConnection(w.ines.id, false) },
    'Mia blocks Ines': { after: (w) => w.mia.api.blockUser(w.ines.id) },
    'Noah was suspended before': { before: (w) => suspend(w.noah), after: answer('mia', true) },
    'Noah has enough to answer': { before: (w) => fillUp(w.noah), after: answer('mia', true) },
  };

  let silence: Record<number, string>;
  beforeAll(async () => {
    const w = await world();
    silence = await dayByDay(w.ines, await offer(w.ines, w.mia, w.noah), w);
  });

  it('silence itself: no count and no name of who answered', () => {
    for (const day of [0, 3, 6]) {
      const [shown] = seenOn(silence, day).introductions;
      expect(shown).toMatchObject({ role: 'introducer', status: 'waiting', closes_at: `made + ${WEEK} s`, answer: null, opened_at: null, other: null, note: null });
      expect(shown.people).toMatchObject([{ person: { first_name: 'Mia' }, note: TO_MIA }, { person: { first_name: 'Noah' }, note: TO_NOAH }]);
      expect(seenOn(silence, day).made.introductions).toMatchObject([{ status: 'waiting' }]);
    }
    for (const day of [7, 8]) expect(seenOn(silence, day).introductions).toMatchObject([{ status: 'closed' }]);
    expect(seenOn(silence, 15).introductions).toEqual([]);
    expect(seenOn(silence, 15).made.introductions).toMatchObject([{ status: 'closed' }]);
  });

  it.each(Object.entries(endings))('%s', async (_name, { before, after }) => {
    const w = await world();
    await before?.(w);
    const id = await offer(w.ines, w.mia, w.noah);
    await after?.(w, id);
    expect(await dayByDay(w.ines, id, w)).toEqual(silence);
  });
});

it('the introducer never learns that the two knew each other: network, stories, search, chats and messages', async () => {
  const pasts: Record<string, (w: World) => Promise<unknown>> = {
    'new to each other': async () => {},
    'they have met': (w) => meet(w.mia, w.noah),
    'they met, and one removed the other': async (w) => { await meet(w.mia, w.noah); await w.noah.api.removeConnection(w.mia.id, false); },
    'they write to each other': async (w) => {
      await meet(w.mia, w.noah);
      await w.mia.api.sendMessage({ conversation_id: await w.mia.api.openDirectChat(w.noah.id), body: 'Hello' });
    },
  };
  const views: Record<string, { waiting: string; opened: string }> = {};
  for (const [name, before] of Object.entries(pasts)) {
    const w = await world();
    await before(w);
    const id = await offer(w.ines, w.mia, w.noah);
    await answer('mia', true)(w, id);
    const look = async (chat?: string) => {
      const others = [w.mia, w.noah];
      const made = await w.ines.api.getIntroductions(); // A thread's a and b stand in the order of their ids.
      const seen = JSON.stringify([
        await w.ines.api.getNetwork(), await w.ines.api.searchNetwork({ tags: [], text: 'sailing' }),
        await Promise.all(others.map((o) => w.ines.api.getStory(o.id))), await Promise.all(others.map((o) => w.ines.api.getProfile(o.id))),
        await w.ines.api.getInboxIntroductions(), made.introductions, made.threads.map((t) => [w.mia, w.noah].filter((o) => [t.a, t.b].includes(o.id)).length),
        await w.ines.api.getChats(),
        chat ? [await w.ines.api.getChat(chat), await w.ines.api.listMessages(chat)] : null,
      ]);
      // Ids, times and faces are new in every world: only which of them are the same counts.
      const met = new Map(Object.values(w).map((u) => [u.id, u.name]));
      return seen.replace(/"avatar":\d+/g, '').replace(/"\d{4}-\d\d-\d\dT[^"]+"/g, '"time"').replace(/"id":\d+/g, '"id":0')
        .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (found) => met.get(found) ?? 'id');
    };
    const waiting = await look();
    const { conversation_id } = await w.noah.api.answerIntroduction(id, true);
    views[name] = { waiting, opened: await look(conversation_id!) };
  }
  const { 'new to each other': strangers, ...rest } = views;
  for (const [name, view] of Object.entries(rest)) expect(view, name).toEqual(strangers);
  expect(strangers!.opened).not.toBe(strangers!.waiting);
}, 60_000);

/** Six people wait for this person's answer: no seventh is put to them. Returns the two who introduced them. */
async function fillUp(person: TestUser) {
  const hubs: TestUser[] = [];
  for (let i = 0; i < 2; i += 1) {
    const [by, ...others] = await Promise.all(['Hub', 'Ann', 'Bea', 'Cid'].map((name) => createUser(name)));
    await meet(by, person);
    for (const other of others) {
      await meet(by, other);
      await offer(by, person, other);
    }
    hubs.push(by);
  }
  return hubs;
}

describe('each of the two reads only their own answer', () => {
  const endings: Record<string, { before?: (w: World) => Promise<unknown>; after?: (w: World, id: string) => Promise<unknown> }> = {
    'Noah says no': { after: answer('noah', false) },
    'Noah blocks Mia': { after: (w) => w.noah.api.blockUser(w.mia.id) },
    'Noah had blocked Mia before, and says yes': { before: (w) => w.noah.api.blockUser(w.mia.id), after: answer('noah', true) },
    'Noah blocks Ines': { after: (w) => w.noah.api.blockUser(w.ines.id) },
    'Noah had removed Ines before': { before: (w) => w.noah.api.removeConnection(w.ines.id, false) },
    'Noah is suspended': { after: (w) => suspend(w.noah) },
    'Noah deletes his account': { after: (w) => w.noah.api.deleteAccount() },
    'they know each other, and Noah says no': { before: (w) => meet(w.mia, w.noah), after: answer('noah', false) },
    'Ines removes Noah, who says yes': { after: async (w, id) => { await w.ines.api.removeConnection(w.noah.id, true); await answer('noah', true)(w, id); } },
    'Ines is suspended': { after: (w) => suspend(w.ines) },
    'Ines blocks Mia': { after: (w) => w.ines.api.blockUser(w.mia.id) },
  };
  const mine: Record<string, boolean | null> = { yes: true, no: false, nothing: null };
  const silence: Record<string, Record<number, string>> = {};
  beforeAll(async () => {
    for (const [name, yes] of Object.entries(mine)) {
      const w = await world();
      const id = await offer(w.ines, w.mia, w.noah);
      if (yes !== null) await answer('mia', yes)(w, id);
      silence[name] = await dayByDay(w.mia, id, w);
    }
  }, 60_000);

  it('silence itself', () => {
    const shown = (name: string, day: number) => seenOn(silence[name]!, day).introductions.map((i) => i.status);
    expect([0, 6, 7, 15].map((day) => shown('nothing', day))).toEqual([['needs_answer'], ['needs_answer'], ['closed'], []]);
    expect([0, 6, 7, 15].map((day) => shown('yes', day))).toEqual([['waiting'], ['waiting'], ['closed'], []]);
    expect([0, 6, 7, 15].map((day) => shown('no', day))).toEqual([['closed'], ['closed'], [], []]);
  });

  it('nothing about the other: no name, face, tag or id, before it opens', () => {
    for (const days of Object.values(silence)) expect(Object.values(days).join()).not.toMatch(/noah|sailing/i);
    expect(seenOn(silence.yes!, 0).introductions[0]).toMatchObject({
      role: 'introduced', introducer: { first_name: 'Ines' }, note: TO_MIA, people: null, other: null, answer: 'yes', conversation_id: null,
    });
  });

  it.each(Object.entries(endings))('%s', async (_name, { before, after }) => {
    for (const answered of ['yes', 'nothing'] as const) {
      const w = await world();
      await before?.(w);
      const id = await offer(w.ines, w.mia, w.noah);
      // First or last: the answer to a yes is the same.
      const first = answered === 'yes' && !before;
      if (first) await answer('mia', true)(w, id);
      await after?.(w, id);
      if (answered === 'yes' && !first) expect(await answer('mia', true)(w, id)).toEqual({ status: 'waiting', conversation_id: null });
      expect(await dayByDay(w.mia, id, w), answered).toEqual(silence[answered]);
    }
  });
});

describe('both say yes', () => {
  it('the usual group chat opens, with the line and both notes, and each of the two has the other', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    const live: AppNotification[] = [];
    const stop = await w.mia.api.realtime.onNotification((n) => live.push(n));
    expect(await w.mia.api.answerIntroduction(id, true)).toEqual({ status: 'waiting', conversation_id: null });
    const { status: now, conversation_id } = await w.noah.api.answerIntroduction(id, true);
    expect(now).toBe('opened');
    const chat = conversation_id as string;

    expect(await bodies(w.mia, chat)).toEqual(['Ines introduced you. Everyone here can see this chat.', TO_MIA, TO_NOAH]);
    const { members } = await w.mia.api.getChat(chat);
    expect(Object.fromEntries(members.map((m) => [m.first_name, m.role]))).toEqual({ Ines: 'introducer', Noah: 'target' });
    for (const [me, other] of [[w.mia, w.noah], [w.noah, w.mia]] as const) {
      expect(await me.api.getProfile(other.id)).toMatchObject({ kind: 'introduced', introduced_by_name: 'Ines', intro_conversation_id: chat });
      expect((await me.api.getStory(other.id)).map((f) => [f.kind, f.person?.first_name])).toEqual([['introduced_by', 'Ines']]);
      expect((await me.api.getStory(w.ines.id)).map((f) => [f.kind, f.person?.first_name ?? null])).toEqual([['met', null], ['introduced_me', other.name]]);
      expect(await item(me, id)).toMatchObject({ status: 'opened', other: { id: other.id }, conversation_id: chat });
    }
    expect(await item(w.ines, id)).toMatchObject({ role: 'introducer', status: 'opened', conversation_id: chat });
    // Mia waited, Ines too; Noah is looking at it.
    expect([await kinds(w.ines), await kinds(w.mia), await kinds(w.noah)]).toEqual([['intro_opened'], ['intro_offer', 'intro_opened'], ['intro_offer']]);
    const heard = await waitFor(() => live.find((n) => n.kind === 'intro_opened'));
    expect(heard).toMatchObject({ conversation_id: chat, request_id: null, actor_id: null });
    await stop();
  });

  it('an app build before this one: its Inbox has nothing, and the group chat works as ever', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    for (const user of Object.values(w)) expect([await user.api.getInbox(), await user.api.getPastRequests()]).toEqual([[], []]);
    const { chat } = await opened(w, id);
    for (const user of Object.values(w)) {
      expect([await user.api.getInbox(), await user.api.getPastRequests()]).toEqual([[], []]);
      expect(await user.api.getChats()).toMatchObject([{ id: chat, kind: 'intro' }]);
      await user.api.sendMessage({ conversation_id: chat, body: 'Hello both' });
    }
  });

  it('two people who know each other keep how they met, and their line; only the chat is new', async () => {
    const w = await world();
    await meet(w.mia, w.noah);
    await w.mia.api.setNote(w.noah.id, 'The one with the boat');
    const before = await w.mia.api.getProfile(w.noah.id);
    const { chat } = await opened(w);
    expect(await w.mia.api.getProfile(w.noah.id)).toEqual(before);
    expect(before).toMatchObject({ kind: 'met', note: 'The one with the boat' });
    expect(await bodies(w.ines, chat)).toHaveLength(3);
  });

  it('the same words to both show once', async () => {
    const w = await world();
    const { chat } = await opened(w, await offer(w.ines, w.mia, w.noah, 'You both make things.', 'You both make things.'));
    expect(await bodies(w.noah, chat)).toEqual(['Ines introduced you. Everyone here can see this chat.', 'You both make things.']);
  });

  it('a repeated answer says how it stands; another answer, a stranger and a late one are refused', async () => {
    const w = await world();
    const { id, chat } = await opened(w);
    expect(await w.mia.api.answerIntroduction(id, true)).toEqual({ status: 'opened', conversation_id: chat });
    await expectApiError(w.mia.api.answerIntroduction(id, false), 'not_allowed');
    await expectApiError(w.ines.api.answerIntroduction(id, true), 'not_allowed');
    await expectApiError((await createUser('Eve')).api.answerIntroduction(id, true), 'not_allowed');
    await expectApiError(w.mia.api.answerIntroduction(uuid(), true), 'not_allowed');
    await expectApiError(w.mia.api.answerIntroduction(id, null as never), 'invalid_input');

    const other = await world();
    const late = await offer(other.ines, other.mia, other.noah);
    await answer('mia', true)(other, late);
    await age(late, 7);
    await expectApiError(other.noah.api.answerIntroduction(late, true), 'too_late');
    await expectApiError(other.noah.api.answerIntroduction(late, false), 'too_late');
    expect(await other.mia.api.answerIntroduction(late, true)).toEqual({ status: 'closed', conversation_id: null });
  });
});

describe('blocks, removals and suspensions, checked again at the second yes', () => {
  it('a block between any two ends it for good, also after it is lifted', async () => {
    const pairs = [['mia', 'noah'], ['noah', 'mia'], ['mia', 'ines'], ['ines', 'noah']] as const;
    for (const [from, to] of pairs) {
      const w = await world();
      const id = await offer(w.ines, w.mia, w.noah);
      await answer('mia', true)(w, id);
      await w[from].api.blockUser(w[to].id);
      await w[from].api.unblockUser(w[to].id);
      if (to === 'ines' || from === 'ines') await meet(w[from], w[to]);
      expect(await answer('noah', true)(w, id), `${from} and ${to}`).toEqual({ status: 'waiting', conversation_id: null });
      expect(await w.noah.api.getChats()).toEqual([]);
    }
  });

  it('a block between two other people, or of somebody else, ends nothing', async () => {
    const w = await world();
    const eve = await createUser('Eve');
    const id = await offer(w.ines, w.mia, w.noah);
    await w.mia.api.blockUser(eve.id);
    await eve.api.blockUser(w.ines.id);
    await opened(w, id);
  });

  it('a removal or a suspension at that moment: no chat; one that is over by then does not matter', async () => {
    const removed = await world();
    const first = await offer(removed.ines, removed.mia, removed.noah);
    await answer('mia', true)(removed, first);
    await removed.mia.api.removeConnection(removed.ines.id, false);
    expect(await answer('noah', true)(removed, first)).toEqual({ status: 'waiting', conversation_id: null });

    for (const who of ['ines', 'mia'] as const) {
      const w = await world();
      const id = await offer(w.ines, w.mia, w.noah);
      await answer('mia', true)(w, id);
      await suspend(w[who]);
      expect(await answer('noah', true)(w, id), who).toEqual({ status: 'waiting', conversation_id: null });

      const back = await world();
      const again = await offer(back.ines, back.mia, back.noah);
      await answer('mia', true)(back, again);
      await suspend(back[who]);
      await liftSuspension(back[who]);
      await opened(back, again);
    }
  });

  it('I blocked the introducer: the item is gone, and cannot be answered', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    await w.mia.api.reportUser({ user_id: w.ines.id, reason: 'harassment', note: 'From the item.' });
    await w.mia.api.blockUser(w.ines.id);
    expect(await item(w.mia, id)).toBeUndefined();
    await expectApiError(w.mia.api.answerIntroduction(id, true), 'not_allowed');
    expect(await status(w.noah, id)).toBe('needs_answer');
  });
});

describe('who can be introduced, and with which words', () => {
  it('only two people I have met, and every refusal is the same', async () => {
    const w = await world();
    const [far, gone, rude, eve] = await Promise.all(['Far', 'Gone', 'Rude', 'Eve'].map((name) => createUser(name)));
    for (const person of [gone, rude]) await meet(w.ines, person);
    await meet(w.mia, far);
    await introduce(w.ines, w.mia, far); // Introduced to me, not met.
    await w.ines.api.removeConnection(gone.id, false);
    await w.ines.api.blockUser(rude.id);
    for (const id of [far.id, gone.id, rude.id, eve.id, w.ines.id, uuid(), null as never]) {
      for (const [a, b] of [[w.noah.id, id], [id, w.noah.id]]) {
        await expectApiError(w.ines.api.introduceTwo({ a: { person_id: a, note: 'x' }, b: { person_id: b, note: 'x' } }), 'not_allowed');
      }
    }
    await expectApiError(signedOut().api.introduceTwo({ a: { person_id: w.mia.id, note: 'x' }, b: { person_id: w.noah.id, note: 'x' } }), 'unauthenticated');
    await suspend(w.ines);
    await expectApiError(offer(w.ines, w.mia, w.noah), 'account_suspended');
  });

  it('a line of 1 to 500 characters for each, under the word filter', async () => {
    const w = await world();
    await expectApiError(w.ines.api.introduceTwo({ a: { person_id: w.mia.id, note: 'x' }, b: { person_id: w.mia.id, note: 'x' } }), 'invalid_input');
    for (const bad of ['', ' \n ', 'x'.repeat(501)]) {
      await expectApiError(offer(w.ines, w.mia, w.noah, bad), 'invalid_input');
      await expectApiError(offer(w.ines, w.mia, w.noah, TO_MIA, bad), 'invalid_input');
    }
    const [{ word }] = await sql<{ word: string }>("select term as word from private.blocked_terms where severity = 2 order by term limit 1");
    await expectApiError(offer(w.ines, w.mia, w.noah, TO_MIA, `You ${word}`), 'text_not_allowed');
    expect(await w.ines.api.getInboxIntroductions()).toEqual([]);
    await offer(w.ines, w.mia, w.noah, ` ${'x'.repeat(500)} `);
  });

  it("a line may not name the other person; it says so only about people I have met", async () => {
    const w = await world();
    for (const line of ['Meet Noah', "noah's boat is great", 'NOAH!', 'N\u200Boah sails']) await expectApiError(offer(w.ines, w.mia, w.noah, line), 'names_the_other');
    await expectApiError(offer(w.ines, w.mia, w.noah, TO_MIA, 'Mia draws'), 'names_the_other');
    const eve = await createUser('Eve');
    await expectApiError(offer(w.ines, eve, w.noah, 'Hi', 'Meet Eve'), 'not_allowed');
    // Their own name is fine, and so is a word that holds the other's.
    await offer(w.ines, w.mia, w.noah, 'Mia, meet a sailor from Noahville.', 'Noah, she is great');
  });

  it('a name the reader has too gives nothing away: two of one name, or a word both names hold', async () => {
    const { ines } = await world();
    const [sam, other, ann, lou] = await Promise.all(['Sam', 'sam', 'Ann', 'Louise'].map((name) => createUser(name)));
    for (const person of [ann, lou]) await person.api.updateProfile({ first_name: `Mary ${person.name}` });
    for (const person of [sam, other, ann, lou]) await meet(ines, person);
    await offer(ines, sam, other, 'Sam, you two share more than a name', 'Hi Sam, meet a potter');
    await expectApiError(offer(ines, ann, lou, 'Mary, ask Louise about boats', 'Mary, meet a potter'), 'names_the_other');
    await expectApiError(offer(ines, ann, sam, 'Mary, meet Sam', 'Sam, meet a potter'), 'names_the_other');
    await expectApiError(offer(ines, ann, sam, 'Mary, meet a sailor', 'Sam, meet Mary'), 'names_the_other');
    await offer(ines, ann, lou, 'Mary, meet a sailor', 'Hi Mary, meet a potter');
  });

  it.each([
    // Names that are words. Nobody could be introduced to Can, or to A, in a line that says "can" or "a".
    ['Can', 'You can sail with him', false], ['Can', 'Ask Can about boats', true], ['Are', 'You are alike', false],
    ['A', 'A designer, and a sailor', false], ['J', 'Meet J', true], ['J', 'plan j', false],
    ['Will', 'You will like him', false], ['Will', 'Ask Will', true], ['Mary Ann', 'Mary bakes', true], ['Mary Ann', 'ann arbor', false],
    ['Zoë', 'zoe paints', true], ['Jean-Luc', 'Jean cooks', true], ['王芳', '我想介绍王芳给你', true], ['Li', 'I like it', false],
  ])('names: %s in "%s"', async (name, text, expected) => {
    const [row] = await sql<{ yes: boolean }>('select private.names_person($1, $2) as yes', [text, name]);
    expect(row!.yes).toBe(expected);
  });

  it.each([
    ['Sam', 'Sam', 'Hi Sam', false], ['SAM', 'sám', 'Hi Sam', false], ['Sam Miller', 'Sam', 'Hi Sam', false], ['Sam Miller', 'Sam', 'Meet Miller', true],
    ['Sam', 'Sam Miller', 'Hi Sam', false], ['Sam', 'Samuel', 'Meet Sam', true], ['王芳', '王芳', '王芳你好', false], ['王芳', '王伟', '我想介绍王芳给你', true],
  ])('names: %s, in a line that %s reads, "%s"', async (name, reader, text, expected) => {
    const [row] = await sql<{ yes: boolean }>('select private.names_person($1, $2, $3) as yes', [text, name, reader]);
    expect(row!.yes).toBe(expected);
  });
});

describe('limits', () => {
  it('the same two while it waits: a retry answers with the same id, other words are ask_open', async () => {
    const w = await world({ askLimits: true });
    const id = await offer(w.ines, w.mia, w.noah);
    expect(await offer(w.ines, w.mia, w.noah)).toBe(id);
    expect(await offer(w.ines, w.noah, w.mia, TO_NOAH, TO_MIA)).toBe(id);
    await expectApiError(offer(w.ines, w.mia, w.noah, 'Other words'), 'ask_open');
    expect(await kinds(w.mia)).toEqual(['intro_offer']);
    // Mia said no: Ines reads the same until day 7, then may ask again.
    await answer('mia', false)(w, id);
    await expectApiError(offer(w.ines, w.mia, w.noah, 'Other words'), 'ask_open');
    await age(id, 7);
    expect(await offer(w.ines, w.mia, w.noah, 'Other words')).not.toBe(id);
  });

  it('the same words again after both said yes (an answer that got lost) introduce nobody twice', async () => {
    const w = await world({ askLimits: true });
    const { id } = await opened(w);
    expect(await offer(w.ines, w.mia, w.noah)).toBe(id);
    expect(await offer(w.ines, w.noah, w.mia, TO_NOAH, TO_MIA)).toBe(id);
    expect(await kinds(w.noah)).toEqual(['intro_offer']);
    // Other words are another introduction, and so are the same ones a week later.
    const next = await offer(w.ines, w.mia, w.noah, 'Once more');
    expect(next).not.toBe(id);
    expect(await offer(w.ines, w.mia, w.noah)).toBe(id);
    await opened(w, next);
    await age(id, 7);
    expect(await offer(w.ines, w.mia, w.noah)).not.toBe(id);
  });

  it('5 that wait, and 10 in 24 hours', async () => {
    const ines = await createUser('Ines', { askLimits: true });
    const people = await Promise.all('abcdefg'.split('').map((name) => createUser(`P${name}`)));
    for (const person of people) await meet(ines, person);
    // Nobody in more than two of any five in a row.
    const pairs = [1, 2].flatMap((step) => people.map((a, i) => [a, people[(i + step) % people.length]!] as const));
    const open: string[] = [];
    for (const [a, b] of pairs.slice(0, 5)) open.push(await offer(ines, a, b));
    await expectApiError(offer(ines, ...pairs[5]!), 'ask_open_limit');
    // An opened one no longer waits.
    for (const [i, [a, b]] of pairs.slice(0, 5).entries()) await opened({ ines, mia: a, noah: b }, open[i]);
    for (const [a, b] of pairs.slice(5, 10)) open.push(await offer(ines, a, b));
    for (const [i, [a, b]] of pairs.slice(5, 9).entries()) await opened({ ines, mia: a, noah: b }, open[5 + i]);
    await expectApiError(offer(ines, ...pairs[10]!), 'ask_daily_limit');
    await age(open[0]!, 1);
    await offer(ines, ...pairs[10]!);
  });

  it('nobody has more than 6 to answer, 3 from one person; the introducer is never told', async () => {
    const [ines, noah] = [await createUser('Ines'), await createUser('Noah')];
    await meet(ines, noah);
    const others = await Promise.all(['Ann', 'Bea', 'Cid', 'Dov'].map((name) => createUser(name)));
    for (const other of others) {
      await meet(ines, other);
      await offer(ines, noah, other);
    }
    expect(await noah.api.getInboxIntroductions()).toHaveLength(3);
    expect(await others[3]!.api.getInboxIntroductions()).toHaveLength(1);
    expect((await ines.api.getInboxIntroductions()).map((i) => i.status)).toEqual(Array(4).fill('waiting'));

    const busy = await world();
    await fillUp(busy.noah);
    const id = await offer(busy.ines, busy.mia, busy.noah);
    expect(await busy.noah.api.getInboxIntroductions()).toHaveLength(6);
    // Six were put to him; of the seventh he hears nothing.
    expect(await kinds(busy.noah)).toEqual(Array(6).fill('intro_offer'));
    await expectApiError(busy.noah.api.answerIntroduction(id, true), 'not_allowed');
    expect(await status(busy.mia, id)).toBe('needs_answer');
    expect((await busy.noah.api.exportMyData()).introduced).toHaveLength(6);
  }, 60_000);

  it('introductions by someone I blocked take no place: I can neither see nor answer them', async () => {
    const w = await world();
    const hubs = await fillUp(w.noah);
    for (const hub of hubs) await w.noah.api.blockUser(hub.id);
    expect(await w.noah.api.getInboxIntroductions()).toEqual([]);
    await opened(w);
  }, 60_000);
});

describe('at the same moment', () => {
  it('two yeses open one chat', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    const both = await Promise.all([answer('mia', true)(w, id), answer('noah', true)(w, id)]);
    expect(both.map((r) => r.status).sort()).toEqual(['opened', 'waiting']);
    expect(await w.ines.api.getChats()).toHaveLength(1);
  });

  it('the same introduction sent twice is one', async () => {
    const w = await world({ askLimits: true });
    const [a, b] = await Promise.all([offer(w.ines, w.mia, w.noah), offer(w.ines, w.mia, w.noah)]);
    expect(a).toBe(b);
    expect(await kinds(w.mia)).toEqual(['intro_offer']);
  });

  it('a block or a deletion that is still being written, and the second yes', async () => {
    const blocked = await world();
    const first = await offer(blocked.ines, blocked.mia, blocked.noah);
    await answer('mia', true)(blocked, first);
    const block = await callHeld(blocked.mia, 'block_user', [blocked.noah.id]);
    expect(await during(block, () => answer('noah', true)(blocked, first))).toEqual({ status: 'waiting', conversation_id: null });

    const left = await world();
    const second = await offer(left.ines, left.mia, left.noah);
    await answer('mia', true)(left, second);
    expect(await during(await deletionHeld(left.mia), () => answer('noah', true)(left, second))).toEqual({ status: 'waiting', conversation_id: null });

    const alone = await world();
    const third = await offer(alone.ines, alone.mia, alone.noah);
    await answer('mia', true)(alone, third);
    await expectApiError(during(await deletionHeld(alone.ines), () => answer('noah', true)(alone, third)), 'not_allowed');
  });

  it('the yes that opens it is still being written, and the introducer deletes their account: no line keeps the name', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    await answer('mia', true)(w, id);
    await during(await callHeld(w.noah, 'answer_introduction', [id, true]), () => w.ines.api.deleteAccount());
    // After an ask too.
    const asked = await world();
    const request = await asked.mia.api.createIntroRequest({ mutual_id: asked.ines.id, message: 'Anyone?', tags: [] });
    await asked.ines.api.submitVouch({ request_id: request, targets: [{ target_id: asked.noah.id, note: 'Kind.' }] });
    await during(await callHeld(asked.noah, 'respond_to_intro', [request, true]), () => asked.ines.api.deleteAccount());
    for (const mia of [w.mia, asked.mia]) {
      const [chat] = await mia.api.getChats();
      expect(chat).toMatchObject({ kind: 'intro', members: [{ first_name: 'Noah' }], last_message: null });
      expect(await bodies(mia, chat!.id)).toEqual([]);
    }
  });

  it('the second yes that is still being written, and a block: the chat exists, and the block holds', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    await answer('mia', true)(w, id);
    await during(await callHeld(w.noah, 'answer_introduction', [id, true]), () => w.mia.api.blockUser(w.noah.id));
    expect(await status(w.ines, id)).toBe('opened');
    expect((await w.mia.api.getNetwork()).map((c) => c.first_name)).toEqual(['Ines']);
  });
});

describe('introductions I made', () => {
  it('both paths, newest first; it never changes with what the two do later', async () => {
    const w = await world();
    const sol = await createUser('Sol');
    await meet(w.ines, sol);
    const { requestId } = await introduce(sol, w.ines, w.noah);
    await ageRequest(requestId, 2);
    const { id, chat } = await opened(w);
    const before = await w.ines.api.getIntroductions();
    expect(before.introductions).toMatchObject([
      { id, people: [{ first_name: 'Mia' }, { first_name: 'Noah' }], status: 'opened', conversation_id: chat, thanks: [] },
      { people: [{ first_name: 'Sol' }, { first_name: 'Noah' }], status: 'opened' },
    ]);
    expect(before.threads).toHaveLength(2);
    expect(new Set(Object.values(before.threads[0]!))).toEqual(new Set([w.mia.id, w.noah.id]));

    await w.mia.api.leaveConversation(chat);
    await w.noah.api.removeConnection(w.mia.id, true);
    await w.mia.api.blockUser(w.noah.id);
    await sol.api.blockUser(w.noah.id);
    expect(await w.ines.api.getIntroductions()).toEqual(before);
    // For Ines alone.
    for (const user of [w.mia, w.noah]) expect(await user.api.getIntroductions()).toEqual({ introductions: [], threads: [] });
  });

  it('an ask I introduced someone for: a no, a silence and a block read the same', async () => {
    const [sam, agrim, ann, bea, cid] = await Promise.all(['Sam', 'Agrim', 'Ann', 'Bea', 'Cid'].map((name) => createUser(name)));
    for (const person of [agrim, ann, bea, cid]) await meet(sam, person);
    const request = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone?', tags: [] });
    await cid.api.blockUser(agrim.id);
    await sam.api.submitVouch({ request_id: request, targets: [ann, bea, cid].map((t) => ({ target_id: t.id, note: 'Kind.' })) });
    await ann.api.respondToIntro(request, false);
    const same = (rows: Awaited<ReturnType<typeof made>>) => new Set(rows.map(({ id: _, people: __, ...rest }) => JSON.stringify(rest))).size;
    expect((await made(sam)).map((i) => i.status)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(same(await made(sam))).toBe(1);
    await ageRequest(request, 7);
    expect((await made(sam)).map((i) => i.status)).toEqual(['closed', 'closed', 'closed']);
    expect(same(await made(sam))).toBe(1);
  });

  it('threads: the 6 newest pairs, once each, only between faces in my own network', async () => {
    const ines = await createUser('Ines');
    const people = await Promise.all('abcde'.split('').map((name) => createUser(`P${name}`)));
    for (const person of people) await meet(ines, person);
    const pairs = people.flatMap((a, i) => people.slice(i + 1).map((b) => [a, b] as const)).slice(0, 7);
    for (const [a, b] of pairs) await opened({ ines, mia: a, noah: b });
    const names = async () => (await ines.api.getIntroductions()).threads.map((t) => [t.a, t.b].map((id) => people.find((p) => p.id === id)!.name).sort().join(' '));
    const newest = pairs.map((pair) => pair.map((p) => p.name).join(' ')).reverse();
    expect(await names()).toEqual(newest.slice(0, 6));
    await opened({ ines, mia: pairs[6]![1], noah: pairs[6]![0] });
    expect(await names()).toEqual(newest.slice(0, 6));
    await ines.api.removeConnection(people[1]!.id, false);
    expect(await names()).toEqual(newest.filter((pair) => !pair.includes('Pb')));
    expect((await made(ines)).length).toBe(8);
  }, 60_000);

  it('someone who deleted their account or whom I blocked leaves no name behind', async () => {
    const w = await world();
    const { id } = await opened(w);
    await w.mia.api.deleteAccount();
    expect(await made(w.ines)).toMatchObject([{ people: [null, { first_name: 'Noah' }], status: 'opened' }]);
    expect((await item(w.ines, id))?.people).toEqual([{ person: null, note: null }, { person: expect.objectContaining({ first_name: 'Noah' }), note: TO_NOAH }]);
    expect(await item(w.noah, id)).toMatchObject({ status: 'opened', other: null });
    expect((await w.ines.api.getIntroductions()).threads).toEqual([]);
    await w.ines.api.blockUser(w.noah.id);
    expect(await made(w.ines)).toEqual([]);
    expect(await item(w.ines, id)).toBeUndefined();
  });
});

describe('the thank-you', () => {
  it('an ordinary message in our own chat, once, which the introducer finds beside the introduction', async () => {
    const w = await world();
    const { chat } = await opened(w);
    await expectApiError(w.mia.api.thankIntroducer(chat, ' '), 'invalid_input');
    await expectApiError(w.mia.api.thankIntroducer(chat, 'x'.repeat(2001)), 'invalid_input');
    const { conversation_id } = await w.mia.api.thankIntroducer(chat, ' Thank you, Ines. We are making a book. ');
    expect(conversation_id).toBe(await w.mia.api.openDirectChat(w.ines.id));
    const [message] = await w.ines.api.listMessages(conversation_id);
    expect(message).toMatchObject({ kind: 'text', sender_id: w.mia.id, body: 'Thank you, Ines. We are making a book.' });
    expect(await w.mia.api.thankIntroducer(chat, 'Thank you, Ines. We are making a book.')).toEqual({ conversation_id });
    await expectApiError(w.mia.api.thankIntroducer(chat, 'And again'), 'not_allowed');
    expect(await w.ines.api.listMessages(conversation_id)).toHaveLength(1);
    await w.noah.api.thankIntroducer(chat, 'Thanks!');
    expect((await made(w.ines))[0]!.thanks.map((t) => [t.person?.first_name, t.body])).toEqual([['Mia', message!.body], ['Noah', 'Thanks!']]);
    // The two do not read each other's.
    expect(JSON.stringify(await w.noah.api.getOpenThanks())).toBe('[]');
    expect(await w.mia.api.getOpenThanks()).toEqual([]);
  });

  it('after an ask too; never by the introducer, a stranger or in another chat; under the word filter', async () => {
    const [sam, agrim, priya, eve] = await Promise.all(['Sam', 'Agrim', 'Priya', 'Eve'].map((name) => createUser(name)));
    for (const person of [agrim, priya]) await meet(sam, person);
    const { conversationId } = await introduce(agrim, sam, priya);
    const direct = await agrim.api.openDirectChat(sam.id);
    for (const [who, chat] of [[sam, conversationId], [eve, conversationId], [agrim, direct], [agrim, uuid()]] as const) {
      await expectApiError(who.api.thankIntroducer(chat, 'Thanks'), 'not_allowed');
      await expectApiError(who.api.dismissThanks(chat), 'not_allowed');
    }
    const [{ word }] = await sql<{ word: string }>("select term as word from private.blocked_terms where severity = 2 order by term limit 1");
    await expectApiError(agrim.api.thankIntroducer(conversationId, `You ${word}`), 'text_not_allowed');
    await agrim.api.thankIntroducer(conversationId, 'Thanks');
    expect((await made(sam))[0]!.thanks).toMatchObject([{ person: { first_name: 'Agrim' }, body: 'Thanks' }]);
  });

  it('not to an introducer I removed or who blocked me: the usual code', async () => {
    const removed = await world();
    const first = await opened(removed);
    await removed.mia.api.removeConnection(removed.ines.id, false);
    await expectApiError(removed.mia.api.thankIntroducer(first.chat, 'Thanks'), 'not_allowed');
    expect(await removed.mia.api.getOpenThanks()).toEqual([]);
    await removed.ines.api.blockUser(removed.noah.id);
    await expectApiError(removed.noah.api.thankIntroducer(first.chat, 'Thanks'), 'not_allowed');
    const gone = await world();
    const second = await opened(gone);
    await gone.ines.api.deleteAccount();
    await expectApiError(gone.mia.api.thankIntroducer(second.chat, 'Thanks'), 'not_allowed');
  });

  it('asked from day 7 to day 30, once both wrote, and never after "Not now"', async () => {
    const w = await world();
    const { chat } = await opened(w);
    const askNow = async (user: TestUser) => (await user.api.getOpenThanks()).map((t) => t.ask_now);
    await w.mia.api.sendMessage({ conversation_id: chat, body: 'Hello' });
    await ageChat(chat, 6.9);
    // In their own chat counts too.
    const own = await w.noah.api.openDirectChat(w.mia.id);
    await w.noah.api.sendMessage({ conversation_id: own, body: 'Hi Mia' });
    expect([await askNow(w.mia), await askNow(w.noah)]).toEqual([[false], [false]]);
    await sql('delete from public.messages where conversation_id = $1', [own]);
    await ageChat(chat, 0.1);
    expect(await askNow(w.mia)).toEqual([false]);
    await w.noah.api.sendMessage({ conversation_id: own, body: 'Hi Mia' });
    expect([await askNow(w.mia), await askNow(w.noah)]).toEqual([[true], [true]]);
    await w.mia.api.dismissThanks(chat);
    await w.mia.api.dismissThanks(chat);
    expect([await askNow(w.mia), await askNow(w.noah)]).toEqual([[false], [true]]);
    expect((await made(w.ines))[0]!.thanks).toEqual([]);
    expect(await kinds(w.ines)).toEqual(['intro_opened']);
    // Later, when I choose to.
    await w.mia.api.thankIntroducer(chat, 'Thank you after all');
    await w.noah.api.blockUser(w.mia.id);
    expect(await w.noah.api.getOpenThanks()).toMatchObject([{ conversation_id: chat, other: null, ask_now: false }]);
  });

  it('not asked any more after day 30; it can still be said', async () => {
    const w = await world();
    const { chat } = await opened(w);
    for (const user of [w.mia, w.noah]) await user.api.sendMessage({ conversation_id: chat, body: 'Hello' });
    await ageChat(chat, 29);
    await sql("update public.messages set created_at = now() where conversation_id = $1 and kind = 'text'", [chat]);
    expect(await w.mia.api.getOpenThanks()).toMatchObject([{ other: { first_name: 'Noah' }, ask_now: true }]);
    await sqlNoTriggers("update public.conversations set created_at = created_at - interval '2 days' where id = $1", [chat]);
    expect(await w.mia.api.getOpenThanks()).toMatchObject([{ ask_now: false }]);
    await w.mia.api.thankIntroducer(chat, 'Late, and meant');
  });

  it('two people who never stop writing cost no more than two who said hello', async () => {
    const [w, few] = [await world(), await world()];
    const { chat } = await opened(w);
    const { chat: short } = await opened(few);
    for (const user of [few.mia, few.noah]) await user.api.sendMessage({ conversation_id: short, body: 'Hello' });
    await sqlNoTriggers(`
      insert into public.messages (conversation_id, sender_id, kind, body)
      select $1, (array[$2, $3]::uuid[])[1 + n % 2], 'text', 'And another thing' from generate_series(1, 20000) n`, [chat, w.mia.id, w.noah.id]);
    await sql('analyze public.messages');
    await sqlNoTriggers("update public.conversations set created_at = created_at - interval '8 days' where id = any ($1)", [[chat, short]]);
    // Turn by turn, so that both meet the same computer.
    const best = { many: Infinity, two: Infinity };
    for (let i = 0; i < 8; i += 1) {
      for (const [name, user] of [['many', w.mia], ['two', few.mia]] as const) {
        const start = performance.now();
        expect(await user.api.getOpenThanks()).toMatchObject([{ ask_now: true }]);
        best[name] = Math.min(best[name], performance.now() - start);
      }
    }
    await sqlNoTriggers('delete from public.messages where conversation_id = $1', [chat]);
    // Reading all 20,000 takes 25 ms and more.
    expect(best.many, JSON.stringify(best)).toBeLessThan(best.two * 2 + 10);
  });

  it('after an ask only the one who asked is asked', async () => {
    const [sam, agrim, priya] = await Promise.all(['Sam', 'Agrim', 'Priya'].map((name) => createUser(name)));
    for (const person of [agrim, priya]) await meet(sam, person);
    const { conversationId } = await introduce(agrim, sam, priya);
    for (const user of [agrim, priya]) await user.api.sendMessage({ conversation_id: conversationId, body: 'Hello' });
    await ageChat(conversationId, 8);
    await sql("update public.messages set created_at = now() where conversation_id = $1 and kind = 'text'", [conversationId]);
    expect(await agrim.api.getOpenThanks()).toMatchObject([{ conversation_id: conversationId, introducer: { first_name: 'Sam' }, other: { first_name: 'Priya' }, ask_now: true }]);
    expect(await priya.api.getOpenThanks()).toMatchObject([{ ask_now: false }]);
  });
});

describe('telling phones, and what is kept', () => {
  const allowed = async (user: TestUser, kind: string) =>
    (await sql<{ ok: boolean }>('select private.push_allowed(user_id, id, null) as ok from public.notifications where user_id = $1 and kind = $2', [user.id, kind])).map((r) => r.ok);

  it('the offer is pushed like an introduction, without a name, while it waits for me', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    expect(await sql("select setting, body, path from private.push_kinds where kind = 'intro_offer'")).toEqual([
      { setting: 'introductions', body: 'Someone you met would like to introduce you', path: '/inbox' }]);
    expect([await allowed(w.mia, 'intro_offer'), await allowed(w.noah, 'intro_offer')]).toEqual([[true], [true]]);
    await answer('mia', true)(w, id);
    await w.noah.api.setNotificationSettings({ introductions: false });
    expect([await allowed(w.mia, 'intro_offer'), await allowed(w.noah, 'intro_offer')]).toEqual([[false], [false]]);
    await answer('noah', true)(w, id);
    expect([await allowed(w.ines, 'intro_opened'), await allowed(w.mia, 'intro_opened')]).toEqual([[true], [true]]);
  });

  it('one reminder in the last day, to whoever has not answered', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    await answer('mia', true)(w, id);
    // A place where it is day now.
    const zone = `Etc/GMT${new Date().getUTCHours() < 12 ? '-' : '+'}${Math.abs(12 - new Date().getUTCHours())}`.replace('+0', '').replace('-0', '');
    await sql('update public.profiles set time_zone = $2 where id = any($1)', [Object.values(w).map((u) => u.id), zone]);
    const remind = () => sql('select private.send_answer_reminders()');
    await age(id, 5.9);
    await remind();
    expect(await kinds(w.noah)).toEqual(['intro_offer']);
    await age(id, 0.5);
    await remind();
    await remind();
    expect([await kinds(w.ines), await kinds(w.mia), await kinds(w.noah)]).toEqual([[], ['intro_offer'], ['intro_offer', 'answer_reminder']]);
    expect(await allowed(w.noah, 'answer_reminder')).toEqual([true]);
    await answer('noah', false)(w, id);
    expect(await allowed(w.noah, 'answer_reminder')).toEqual([false]);
  });

  it('the Inbox version moves with an offer and with a yes from both, and not with the first yes for the introducer', async () => {
    const w = await world();
    const version = async (user: TestUser) => (await user.api.getVersions()).inbox;
    const empty = await version(w.mia);
    const id = await offer(w.ines, w.mia, w.noah);
    expect(await version(w.mia)).not.toBe(empty);
    const waits = await version(w.ines);
    await answer('mia', true)(w, id);
    expect(await version(w.ines)).toBe(waits);
    await answer('noah', true)(w, id);
    expect(await version(w.ines)).not.toBe(waits);
  });

  it('my data: my words to both and my answers, never the introducer’s words to me', async () => {
    const w = await world();
    const id = await offer(w.ines, w.mia, w.noah);
    await answer('mia', true)(w, id);
    expect((await w.ines.api.exportMyData()).introductions).toMatchObject([
      { people: [{ first_name: 'Mia', note: TO_MIA }, { first_name: 'Noah', note: TO_NOAH }], status: 'waiting' }]);
    const waiting = await w.mia.api.exportMyData();
    expect(waiting.introduced).toMatchObject([{ by: 'Ines', answer: 'yes', introduced_to: null }]);
    expect(JSON.stringify(waiting)).not.toContain(TO_MIA);
    await answer('noah', true)(w, id);
    expect((await w.mia.api.exportMyData()).introduced).toMatchObject([{ introduced_to: 'Noah' }]);
  });

  it('a deleted account takes its side, its words and its name along', async () => {
    const w = await world();
    const { id, chat } = await opened(w);
    await w.mia.api.thankIntroducer(chat, 'Thank you');
    await w.noah.api.dismissThanks(chat);
    await w.mia.api.deleteAccount();
    expect(await sql('select person_id from public.introduction_sides where introduction_id = $1', [id])).toEqual([{ person_id: w.noah.id }]);
    expect((await made(w.ines))[0]!.thanks).toEqual([]);

    await w.ines.api.deleteAccount();
    expect(await w.noah.api.getInboxIntroductions()).toEqual([]);
    expect(await bodies(w.noah, chat)).toEqual([]);
    for (const table of ['introductions where id = $1', 'introduction_sides where introduction_id = $1', 'notifications where introduction_id = $1']) {
      expect(await sql(`select 1 from public.${table}`, [id]), table).toEqual([]);
    }
  });
});

describe('older callers', () => {
  it('the raw functions answer nobody without a session, and unknown ids like any other', async () => {
    const anon = signedOut().client as unknown as SupabaseClient;
    for (const [fn, args] of [
      ['get_inbox_introductions', {}], ['get_introductions', {}], ['get_open_thanks', {}],
      ['answer_introduction', { p_id: uuid(), p_yes: true }], ['dismiss_thanks', { p_conversation: uuid() }],
    ] as const) {
      expect((await anon.rpc(fn, args)).error?.code, fn).toBe('42501');
    }
  });
});
