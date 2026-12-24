// Asks that are kept, and one next step (supabase/migrations/20261224001000_next_step.sql).
//
// The two jobs run by the clock; here a day passes by moving the times of one person's rows back
// and calling the job by hand.
import { randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { NextStep, NextStepKind } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import { callHeld, deletionHeld, during } from './helpers/races.ts';
import { ageRequest, createUser, expectApiError, introduce, meet, signIn, sql, sqlNoTriggers, type TestUser, uuid } from './helpers/world.ts';

const DAY = 86_400_000;
const people = (...names: string[]) => Promise.all(names.map((name) => createUser(name)));
const suspend = (user: TestUser) => sql("select private.suspend_user($1, 'test', null, 'staff')", [user.id]);
const unsuspend = (user: TestUser) => sql('select private.unsuspend_user($1)', [user.id]);
const face = (user: TestUser) => ({ id: user.id, first_name: user.name });
/** Knows a word that nothing else in the database holds, so other tests never match. */
const newTag = () => `zq${randomBytes(6).toString('hex').replace(/\d/g, 'x')}`;

/** A time zone where it is this hour of the day now. */
const zoneAt = (hour: number) => {
  const offset = ((hour - new Date().getUTCHours() + 36) % 24) - 12;
  return offset === 0 ? 'UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
};

// ---------------------------------------------------------------------------
// Time passes for one person
// ---------------------------------------------------------------------------

/** The daily look at everything this person keeps. */
async function look(user: TestUser) {
  await sql(`update public.kept_asks set checked_at = checked_at - interval '25 hours' where user_id = $1`, [user.id]);
  await sql('select private.check_kept_asks()');
}
const waits = (user: TestUser) => sql<{ contact_id: string; hours: number }>(`
  select contact_id, extract(epoch from due_at - now())::float8 / 3600 as hours from public.kept_ask_finds
  where owner_id = $1 and due_at is not null and told_at is null order by due_at`, [user.id]);
/** The delay is over. */
const due = (user: TestUser) => sql(`
  update public.kept_ask_finds set due_at = now() - interval '1 minute'
  where owner_id = $1 and due_at is not null and told_at is null`, [user.id]);
// Two runs at once are one: with its lock in hand, the run of the clock is over before this one.
const tell = () => sql(`
  with alone as materialized (select pg_advisory_xact_lock(hashtextextended('meshfolk:tell-kept-asks', 0)))
  select private.tell_kept_asks() from alone`);
/** A day later, as the "one a day" rule sees it. */
const nextDay = (user: TestUser) => sql(`update public.notifications set created_at = created_at - interval '25 hours' where user_id = $1`, [user.id]);
/** Everything a round does: look, wait out the delay, tell. */
async function round(user: TestUser) {
  await look(user);
  await due(user);
  await tell();
}
const told = async (user: TestUser) =>
  (await user.api.listNotifications({ limit: 100 })).filter((n) => n.kind === 'ask_found').map((n) => n.actor_id);
const found = async (user: TestUser) =>
  (await user.api.getKeptAsks()).map((ask) => ask.found.map((f) => [f.person.first_name, f.direct]));

const setTags = (user: TestUser, tags: string[]) => user.api.updateProfile({ tags });
const ask = (from: TestUser, to: TestUser, message = 'Do you know someone?') =>
  from.api.createIntroRequest({ mutual_id: to.id, message, tags: [] });

/** Ada keeps an ask for a tag; Sam and Dan are her connections, and nobody has it yet. */
async function keeping(...more: string[]) {
  const tag = newTag();
  const [ada, sam, dan, far, ...others] = await people('Ada', 'Sam', 'Dan', 'Far', ...more);
  for (const contact of [sam, dan, ...others]) await meet(contact, ada);
  await ada.api.setTimeZone(zoneAt(12));
  await setTags(far, [tag]);
  const id = await ada.api.keepAsk({ message: `Who knows ${tag}?`, tags: [tag] });
  return { tag, ada, sam, dan, far, others, id };
}

// ---------------------------------------------------------------------------

describe('keeping an ask', () => {
  it('works before I have met anyone, 5 at a time, and dropping one makes room', async () => {
    const ada = await createUser('Ada');
    expect(await ada.api.getKeptAsks()).toEqual([]);
    const first = await ada.api.keepAsk({ message: '  Someone who restores boats  ', tags: ['Boat Building'] });
    const [kept] = await ada.api.getKeptAsks();
    expect(kept).toMatchObject({ id: first, message: 'Someone who restores boats', tags: ['boat-building'], found: [] });
    expect(Date.parse(kept!.closes_at) - Date.parse(kept!.kept_at)).toBe(60 * DAY);
    // A second tap, or an answer that got lost.
    expect(await ada.api.keepAsk({ message: 'Someone who restores boats', tags: ['boat-building'] })).toBe(first);
    for (const message of ['Two', 'Three', 'Four', 'Five']) await ada.api.keepAsk({ message });
    await expectApiError(ada.api.keepAsk({ message: 'Six' }), 'ask_open_limit');
    expect(await ada.api.keepAsk({ message: 'Someone who restores boats', tags: ['boat-building'] })).toBe(first);
    expect((await ada.api.getKeptAsks()).map((k) => k.message)).toEqual(['Five', 'Four', 'Three', 'Two', 'Someone who restores boats']);
    await ada.api.dropAsk(first);
    await ada.api.dropAsk(first);
    await ada.api.keepAsk({ message: 'Six' });
    expect(await ada.api.getKeptAsks()).toHaveLength(5);
  });

  it('of two at the same moment never makes six', async () => {
    const ada = await createUser('Ada');
    for (const message of ['One', 'Two', 'Three', 'Four']) await ada.api.keepAsk({ message });
    const results = await Promise.allSettled(['Five', 'Six', 'Seven', 'Five'].map((message) => ada.api.keepAsk({ message })));
    expect(await ada.api.getKeptAsks()).toHaveLength(5);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
  });

  it('takes 1 to 500 characters and the usual tags, under the word filter', async () => {
    const ada = await createUser('Ada');
    for (const message of ['', '   ', 'x'.repeat(501)]) await expectApiError(ada.api.keepAsk({ message }), 'invalid_input');
    await expectApiError(ada.api.keepAsk({ message: 'Fine', tags: ['x'.repeat(31)] }), 'invalid_input');
    await expectApiError(ada.api.keepAsk({ message: 'I will kill you' }), 'text_not_allowed');
    await expectApiError(ada.api.keepAsk({ message: 'Fine', tags: ['evil.com'] }), 'text_not_allowed');
    expect(await ada.api.getKeptAsks()).toEqual([]);
    await ada.api.keepAsk({ message: 'x'.repeat(500) });
  });

  it('is seen by its writer alone', async () => {
    const { ada, sam, id } = await keeping();
    expect(await sam.api.getKeptAsks()).toEqual([]);
    await sam.api.dropAsk(id);
    await sam.api.dropAsk(uuid());
    expect(await ada.api.getKeptAsks()).toHaveLength(1);
    for (const table of ['kept_asks', 'kept_ask_finds', 'step_dismissals']) {
      const { error } = await (ada.client as unknown as SupabaseClient).from(table).select('*');
      expect(error?.code).toBe('42501');
    }
  });

  it('closes after 60 days: not listed, no place taken, and gone at the next look', async () => {
    const ada = await createUser('Ada');
    for (const message of ['One', 'Two', 'Three', 'Four', 'Five']) await ada.api.keepAsk({ message });
    await sql(`update public.kept_asks set created_at = now() - interval '60 days' where user_id = $1`, [ada.id]);
    expect(await ada.api.getKeptAsks()).toEqual([]);
    expect((await ada.api.exportMyData()).kept_asks).toEqual([]);
    await ada.api.keepAsk({ message: 'One' });
    await sql('select private.check_kept_asks()');
    expect(await sql('select message from public.kept_asks where user_id = $1', [ada.id])).toEqual([{ message: 'One' }]);
  });
});

describe('when the answer changes', () => {
  it('a connector who newly knows someone: told once, one to three days later, and before that nothing shows', async () => {
    const { ada, sam, dan, far, id } = await keeping();
    await look(ada);
    expect(await waits(ada)).toEqual([]);
    await meet(sam, far);
    await look(ada);
    const [wait, ...none] = await waits(ada);
    expect(none).toEqual([]);
    expect(wait!.contact_id).toBe(sam.id);
    // Sam met Far up to a day before the look, so this makes one to three days.
    expect(wait!.hours).toBeGreaterThan(23.9);
    expect(wait!.hours).toBeLessThanOrEqual(48);

    await tell();
    expect([await told(ada), await found(ada), await ada.api.getNextStep()]).toEqual([[], [[]], null]);
    expect((await ada.api.exportMyData()).kept_asks[0]!.found).toEqual([]);

    await due(ada);
    await tell();
    await tell();
    expect(await told(ada)).toEqual([sam.id]);
    expect(await found(ada)).toEqual([[['Sam', false]]]);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'ask_found', person: face(sam), direct: false, ask_id: id });
    expect((await ada.api.exportMyData()).kept_asks[0]!.found).toMatchObject([{ first_name: 'Sam' }]);

    // Down to nobody and up again: the line goes and comes, and nothing is told twice.
    await far.api.removeConnection(sam.id, true);
    expect([await found(ada), await ada.api.getNextStep()]).toEqual([[[]], null]);
    await meet(sam, far);
    expect(await found(ada)).toEqual([[['Sam', false]]]);
    await nextDay(ada);
    await round(ada);
    expect(await told(ada)).toEqual([sam.id]);
    // Somebody else is another line.
    await meet(dan, far);
    await round(ada);
    expect(await told(ada)).toEqual([sam.id, dan.id]);
  });

  it('a contact who can help themselves', async () => {
    const { tag, ada, sam, far } = await keeping();
    await meet(sam, far);
    await setTags(sam, ['design', tag]);
    await round(ada);
    expect(await told(ada)).toEqual([sam.id]);
    expect(await found(ada)).toEqual([[['Sam', true]]]);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'ask_found', person: face(sam), direct: true });
  });

  it('someone I was introduced to can be found too: a chat with them works, an ask does not', async () => {
    const { tag, ada, sam } = await keeping();
    const priya = await createUser('Priya');
    await meet(priya, sam);
    await say(ada, (await introduce(ada, sam, priya)).conversationId);
    await setTags(priya, [tag]);
    await round(ada);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'ask_found', person: face(priya), direct: true });
    await expectApiError(ask(ada, priya), 'not_allowed');
    await say(ada, await ada.api.openDirectChat(priya.id));
    expect(await ada.api.getNextStep()).toBeNull();
  });

  it('nobody who fitted when I kept it, also not after they stopped and started again', async () => {
    const { tag, ada, sam, dan, far } = await keeping();
    await meet(sam, far);
    await setTags(dan, [tag]);
    await ada.api.keepAsk({ message: 'Once more', tags: [tag] });
    await setTags(dan, []);
    await look(ada);
    await setTags(dan, [tag]);
    await round(ada);
    // The first ask hears of both, on two days; the second of nobody.
    await nextDay(ada);
    await tell();
    expect((await told(ada)).sort()).toEqual([sam.id, dan.id].sort());
    const [second, first] = await found(ada);
    expect([second, first!.length]).toEqual([[], 2]);
  });

  it('only ever stores contacts of mine: no reason, no number, nobody I have not met', async () => {
    const { ada, sam, far } = await keeping();
    await meet(sam, far);
    await round(ada);
    const rows = await sql('select * from public.kept_ask_finds where owner_id = $1', [ada.id]);
    expect(rows.map((r) => Object.keys(r).sort())).toEqual([['ask_id', 'contact_id', 'due_at', 'id', 'owner_id', 'told_at']]);
    const seen = JSON.stringify([rows, await ada.api.getKeptAsks(), await ada.api.getNextStep(), await ada.api.listNotifications()]);
    expect(seen).not.toContain(far.id);
    expect(seen).not.toContain('Far');
  });

  it('a find that was over before it was told starts from the beginning', async () => {
    const { ada, sam, far } = await keeping();
    await meet(sam, far);
    await look(ada);
    await far.api.removeConnection(sam.id, true);
    await due(ada);
    await tell();
    expect([await told(ada), await waits(ada)]).toEqual([[], []]);
    await meet(sam, far);
    await look(ada);
    await far.api.removeConnection(sam.id, true);
    await look(ada);
    expect(await waits(ada)).toEqual([]);
    await meet(sam, far);
    await look(ada);
    expect((await waits(ada))[0]!.hours).toBeGreaterThan(23.9);
  });

  it('one line a day at most, one line for everything the same contact fits', async () => {
    const { tag, ada, sam, dan, far } = await keeping();
    await ada.api.keepAsk({ message: 'Another ask', tags: [tag] });
    await meet(sam, far);
    await meet(dan, far);
    await round(ada);
    await tell();
    expect(await told(ada)).toHaveLength(1);
    // Dropping the ask it was about does not bring the next one sooner.
    const step = await ada.api.getNextStep();
    if (step?.kind !== 'ask_found') throw new Error('no find');
    await ada.api.dropAsk(step.ask_id);
    await tell();
    expect(await told(ada)).toHaveLength(1);
    await nextDay(ada);
    await tell();
    await nextDay(ada);
    await round(ada);
    expect((await told(ada)).sort()).toEqual([sam.id, dan.id].sort());
  });

  it('closing the card of one line closes it for every ask the line was about', async () => {
    const { tag, ada, sam, far } = await keeping();
    await ada.api.keepAsk({ message: 'Another ask', tags: [tag] });
    await meet(sam, far);
    await round(ada);
    expect(await found(ada)).toEqual([[['Sam', false]], [['Sam', false]]]);
    const step = await ada.api.getNextStep();
    await ada.api.dismissStep('ask_found', step!.ref);
    expect(await ada.api.getNextStep()).toBeNull();
    // Closing a card forgets nothing: the asks still show whom they found.
    expect(await found(ada)).toEqual([[['Sam', false]], [['Sam', false]]]);
  });

  it('one line is only about the asks they still fit: the rest starts from the beginning', async () => {
    const [ada, sam] = await people('Ada', 'Sam');
    await meet(sam, ada);
    await ada.api.setTimeZone(zoneAt(12));
    const both = [newTag(), newTag()];
    for (const tag of both) await ada.api.keepAsk({ message: `Who knows ${tag}?`, tags: [tag] });
    await setTags(sam, both);
    await look(ada);
    await due(ada);
    await setTags(sam, [both[0]!]);
    await tell();
    expect(await told(ada)).toEqual([sam.id]);
    await setTags(sam, both);
    // Newest first: the second ask is silent until its own time has come.
    expect(await found(ada)).toEqual([[], [['Sam', true]]]);
    await nextDay(ada);
    await round(ada);
    expect(await told(ada)).toEqual([sam.id, sam.id]);
    expect(await found(ada)).toEqual([[['Sam', true]], [['Sam', true]]]);
  });

  it('closing a card about someone closes what I was told about them before; a later line is a new card', async () => {
    const [ada, sam] = await people('Ada', 'Sam');
    await meet(sam, ada);
    await ada.api.setTimeZone(zoneAt(12));
    const tags = [newTag(), newTag(), newTag()];
    for (const tag of tags) await ada.api.keepAsk({ message: `Who knows ${tag}?`, tags: [tag] });
    const hears = async (count: number) => {
      await setTags(sam, tags.slice(0, count));
      await nextDay(ada);
      await round(ada);
      expect(await told(ada)).toHaveLength(count);
    };
    await hears(1);
    await hears(2);
    const step = await ada.api.getNextStep();
    await ada.api.dismissStep('ask_found', step!.ref);
    // The line of the day before would be the same card again.
    expect(await ada.api.getNextStep()).toBeNull();
    await hears(3);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'ask_found', person: face(sam) });
  });

  it('never someone I asked in the last 7 days; after that, yes', async () => {
    const { ada, sam, dan, far } = await keeping();
    const early = await ask(ada, sam);
    await meet(sam, far);
    await meet(dan, far);
    await look(ada);
    expect((await waits(ada)).map((w) => w.contact_id)).toEqual([dan.id]);
    // Asked while the find waited.
    const late = await ask(ada, dan);
    await due(ada);
    await tell();
    expect(await told(ada)).toEqual([]);
    await ageRequest(late, 7.01);
    await tell();
    expect(await told(ada)).toEqual([dan.id]);
    await ageRequest(early, 7.01);
    await nextDay(ada);
    await round(ada);
    expect(await told(ada)).toEqual([dan.id, sam.id]);
  });

  it('by day where I am', async () => {
    const { ada, sam, far } = await keeping();
    await meet(sam, far);
    for (const hour of [8, 20, 23, 3]) {
      await ada.api.setTimeZone(zoneAt(hour));
      await round(ada);
    }
    expect(await told(ada)).toEqual([]);
    await ada.api.setTimeZone(zoneAt(9));
    await tell();
    expect(await told(ada)).toEqual([sam.id]);
  });

  it('nobody suspended, and not while I am suspended myself', async () => {
    const { tag, ada, sam, dan, far } = await keeping();
    await setTags(sam, [tag]);
    await suspend(sam);
    await round(ada);
    expect([await waits(ada), await told(ada)]).toEqual([[], []]);
    await unsuspend(sam);
    await look(ada);
    await due(ada);
    await suspend(sam);
    await tell();
    expect(await told(ada)).toEqual([]);
    await unsuspend(sam);
    await suspend(ada);
    await tell();
    await unsuspend(ada);
    expect(await told(ada)).toEqual([]);
    await tell();
    expect(await told(ada)).toEqual([sam.id]);
    await suspend(sam);
    expect([await found(ada), await ada.api.getNextStep()]).toEqual([[[]], null]);
    // Someone suspended whom only a connector knows.
    await suspend(far);
    await meet(dan, sam).catch(() => undefined);
    await nextDay(ada);
    await round(ada);
    expect(await told(ada)).toEqual([sam.id]);
  });

  it('nobody blocked or removed: the find goes with the connection, before and after it was told', async () => {
    const { tag, ada, sam, dan, others: [eve, flo] } = await keeping('Eve', 'Flo');
    for (const contact of [sam, dan, eve, flo]) await setTags(contact, [tag]);
    await look(ada);
    expect(await waits(ada)).toHaveLength(4);
    await sam.api.blockUser(ada.id);
    await ada.api.removeConnection(dan.id, false);
    expect((await waits(ada)).map((w) => w.contact_id).sort()).toEqual([eve.id, flo.id].sort());
    await due(ada);
    await tell();
    await nextDay(ada);
    await tell();
    expect(await told(ada)).toHaveLength(2);
    expect((await found(ada))[0]).toHaveLength(2);
    await ada.api.blockUser(eve.id);
    await flo.api.removeConnection(ada.id, true);
    expect([await found(ada), await ada.api.getNextStep()]).toEqual([[[]], null]);
    expect((await ada.api.exportMyData()).kept_asks[0]!.found).toEqual([]);
  });

  it('the push: a fixed line, behind the reminders switch and a break; the card is there either way', async () => {
    const [kind] = await sql(`select setting, body, path from private.push_kinds where kind = 'ask_found'`);
    expect(kind).toEqual({ setting: 'reminders', body: 'Someone may now be able to help with an ask you kept', path: '/network' });
    const pushes = async (user: TestUser) => (await sql<{ ok: boolean }>(`
      select private.push_allowed(o.user_id, o.notification_id, null) as ok from private.push_outbox o
      join public.notifications n on n.id = o.notification_id where o.user_id = $1 and n.kind = 'ask_found'`, [user.id])).map((r) => r.ok);
    const heard = async (settings: Parameters<TestUser['api']['setNotificationSettings']>[0]) => {
      const world = await keeping();
      await world.ada.api.registerPushToken(`ExponentPushToken[${randomBytes(16).toString('hex')}]`, 'ios');
      await world.ada.api.setNotificationSettings(settings);
      await meet(world.sam, world.far);
      await round(world.ada);
      expect(await world.ada.api.getNextStep()).toMatchObject({ kind: 'ask_found', person: face(world.sam) });
      return { ...world, pushes: await pushes(world.ada) };
    };
    expect((await heard({ reminders: false })).pushes).toEqual([]);
    expect((await heard({ paused_until: new Date(Date.now() + DAY).toISOString() })).pushes).toEqual([]);
    const { ada, sam, id, pushes: sent } = await heard({ introductions: false, messages: false });
    expect(sent).toEqual([true]);
    // What changed before it left the server.
    const request = await ask(ada, sam);
    expect(await pushes(ada)).toEqual([false]);
    await ageRequest(request, 8);
    expect(await pushes(ada)).toEqual([true]);
    await ada.api.dropAsk(id);
    expect(await pushes(ada)).toEqual([false]);
  });
});

// ---------------------------------------------------------------------------

/** Someone opens my code as a link and asks to connect. */
async function scans(guest: TestUser, owner: TestUser) {
  const { claim } = await guest.api.claimQrToken((await owner.api.createQrToken()).token);
  await guest.api.askToConnect(claim);
  return (await owner.api.getLinkAsks()).find((a) => a.first_name === guest.name)!.id;
}
/** We met yesterday from noon on, a minute apart, where `me` is. */
async function metYesterday(me: TestUser, ...others: TestUser[]) {
  for (const [i, other] of others.entries()) {
    await meet(other, me);
    await sqlNoTriggers(`
      update public.connections c
         set created_at = (((now() at time zone p.time_zone)::date - 1) + time '12:00' + $3::int * interval '1 minute') at time zone p.time_zone
        from public.profiles p where p.id = $1 and c.user_a in ($1, $2) and c.user_b in ($1, $2)`, [me.id, other.id, i]);
  }
}
/** The chat opened this long ago, and so did what was written in it. */
const ageChat = (chat: string, days: number) => sqlNoTriggers(`
  with c as (update public.conversations set created_at = created_at - $2::float8 * interval '1 day' where id = $1)
  update public.messages set created_at = created_at - $2::float8 * interval '1 day' where conversation_id = $1`, [chat, days]);
const say = (from: TestUser, chat: string) => from.api.sendMessage({ conversation_id: chat, body: 'Good to meet you.' });

/** Someone with every step at once. */
async function busy() {
  const { tag, ada, sam, far } = await keeping();
  const [guest, asker, matcher, stranger, introducer, opened, old, week, yes1, yes2] = await people(
    'Guest', 'Asker', 'Matcher', 'Stranger', 'Introducer', 'Opened', 'Old', 'Week', 'Yess', 'Yves');
  const link = await scans(guest, ada);
  for (const contact of [asker, matcher, introducer, old]) await meet(contact, ada);
  const request = await ask(asker, ada, `Words of the ask: ${tag}`);
  await meet(stranger, matcher);
  const offer = await matcher.api.introduceTwo({ a: { person_id: ada.id, note: `A line to ${tag}` }, b: { person_id: stranger.id, note: 'Another line' } });
  await meet(opened, introducer);
  const { conversationId } = await introduce(ada, introducer, opened);
  await meet(sam, far);
  await round(ada);
  await metYesterday(ada, yes1, yes2);
  await meet(week, old);
  const { conversationId: weekOld } = await introduce(ada, old, week);
  await say(ada, weekOld);
  await say(week, weekOld);
  await ageChat(weekOld, 8);
  return { tag, ada, sam, guest, asker, matcher, stranger, introducer, opened, old, week, yes1, yes2, link, request, offer, conversationId, weekOld };
}

describe('one next step', () => {
  it('in a fixed order, each closed for good on every phone, without a number or a word of an ask', async () => {
    const w = await busy();
    const phone = await signIn(w.ada.email, w.ada.password);
    const seen: NextStep[] = [];
    for (let i = 0; i < 9; i += 1) {
      const step = await w.ada.api.getNextStep();
      if (!step) break;
      expect(await phone.api.getNextStep()).toEqual(step);
      seen.push(step);
      await phone.api.dismissStep(step.kind, step.ref);
      await w.ada.api.dismissStep(step.kind, step.ref);
    }
    expect(seen).toMatchObject([
      { kind: 'link_ask', ref: w.link, person: { first_name: 'Guest' } },
      { kind: 'answer_ask', ref: w.request, request_id: w.request, person: face(w.asker) },
      { kind: 'answer_offer', ref: w.offer, request_id: null, person: face(w.matcher) },
      { kind: 'opened', ref: w.conversationId, conversation_id: w.conversationId, person: face(w.opened), other: face(w.introducer) },
      { kind: 'ask_found', person: face(w.sam), direct: false },
      { kind: 'met', people: [face(w.yes1), face(w.yes2)] },
      { kind: 'thanks', ref: w.weekOld, conversation_id: w.weekOld, person: face(w.old), other: face(w.week) },
    ]);
    const all = JSON.stringify(seen);
    expect(all).not.toContain(w.tag);
    expect(all).not.toMatch(/count|total|message|note/);
    // Nobody I have not met, and no id of someone who only scanned my code.
    for (const hidden of [w.stranger.id, w.guest.id, 'Stranger']) expect(all).not.toContain(hidden);

    expect(await phone.api.getNextStep()).toBeNull();
    // Only the card is closed: everything is still where it was.
    expect(await w.ada.api.getLinkAsks()).toHaveLength(1);
    expect((await w.ada.api.getInbox()).find((r) => r.id === w.request)?.status).toBe('needs_answer');
    // And the same person comes back with another reason.
    const again = await ask(w.asker, w.ada, 'Something else');
    expect(await w.ada.api.getNextStep()).toMatchObject({ kind: 'answer_ask', ref: again, person: face(w.asker) });

    const mine = await w.ada.api.exportMyData();
    expect(mine.closed_steps.map((s) => s.kind).sort()).toEqual(seen.map((s) => s.kind).sort());
    expect(JSON.stringify(mine.closed_steps)).not.toMatch(/[0-9a-f]{8}-/);
  });

  it('gone as soon as it is done', async () => {
    const w = await busy();
    const kind = async () => (await w.ada.api.getNextStep())?.kind ?? null;
    await w.ada.api.answerLinkAsk(w.link, false);
    expect(await kind()).toBe('answer_ask');
    await w.ada.api.passOnRequest(w.request);
    expect(await kind()).toBe('answer_offer');
    await w.ada.api.answerIntroduction(w.offer, false);
    expect(await kind()).toBe('opened');
    // The line of the introducer and a line of the other person are not mine.
    await say(w.opened, w.conversationId);
    expect(await kind()).toBe('opened');
    await say(w.ada, w.conversationId);
    expect(await kind()).toBe('ask_found');
    await say(w.ada, await w.ada.api.openDirectChat(w.sam.id));
    // One gets a line of mine, the other a hello.
    expect(await w.ada.api.getNextStep()).toMatchObject({ kind: 'met', people: [face(w.yes1), face(w.yes2)] });
    await w.ada.api.setNote(w.yes1.id, 'Red bicycle');
    expect(await w.ada.api.getNextStep()).toMatchObject({ kind: 'met', people: [face(w.yes2)] });
    await say(w.ada, await w.ada.api.openDirectChat(w.yes2.id));
    expect(await kind()).toBe('thanks');
    await w.ada.api.thankIntroducer(w.weekOld, 'It went well, thank you.');
    expect(await kind()).toBeNull();
  });

  it('an introduction can be closed when whoever made it has deleted their account', async () => {
    const [ada, sam, priya] = await people('Ada', 'Sam', 'Priya');
    for (const contact of [ada, priya]) await meet(contact, sam);
    const { conversationId } = await introduce(ada, sam, priya);
    await sam.api.deleteAccount();
    for (const [me, other] of [[ada, priya], [priya, ada]] as const) {
      expect(await me.api.getNextStep()).toMatchObject({ kind: 'opened', ref: conversationId, person: face(other), other: null });
      await me.api.dismissStep('opened', conversationId);
      expect(await me.api.getNextStep()).toBeNull();
    }
  });

  it('never about someone suspended, whatever the step; back when that is over', async () => {
    const w = await busy();
    // Suspending ends what waits, so those two do not come back.
    await suspend(w.guest);
    await suspend(w.asker);
    expect((await w.ada.api.getNextStep())?.kind).toBe('answer_offer');
    const cases: [TestUser[], NextStepKind | null][] = [
      [[w.matcher], 'opened'], [[w.opened], 'ask_found'], [[w.sam], 'met'], [[w.yes1, w.yes2], 'thanks'], [[w.week], null],
    ];
    for (const [who, next] of cases) {
      for (const user of who) await suspend(user);
      expect((await w.ada.api.getNextStep())?.kind ?? null, who[0]!.name).toBe(next);
    }
    await unsuspend(w.week);
    expect((await w.ada.api.getNextStep())?.kind).toBe('thanks');
    await suspend(w.old);
    expect(await w.ada.api.getNextStep()).toBeNull();
    // One of two people I met.
    await unsuspend(w.yes2);
    expect(await w.ada.api.getNextStep()).toMatchObject({ kind: 'met', people: [face(w.yes2)] });
    await unsuspend(w.opened);
    await suspend(w.introducer);
    expect(await w.ada.api.getNextStep()).toMatchObject({ kind: 'opened', person: face(w.opened), other: null });
  });

  it('never about someone blocked or removed, whoever did it', async () => {
    const w = await busy();
    const kind = async () => (await w.ada.api.getNextStep())?.kind ?? null;
    await w.ada.api.blockUser(w.guest.id);
    expect(await kind()).toBe('answer_ask');
    await w.asker.api.removeConnection(w.ada.id, true);
    expect(await kind()).toBe('answer_offer');
    await w.ada.api.removeConnection(w.matcher.id, false);
    expect(await kind()).toBe('opened');
    await w.opened.api.blockUser(w.ada.id);
    expect(await kind()).toBe('ask_found');
    await w.ada.api.removeConnection(w.sam.id, true);
    expect(await kind()).toBe('met');
    await w.yes1.api.blockUser(w.ada.id);
    await w.ada.api.removeConnection(w.yes2.id, false);
    expect(await kind()).toBe('thanks');
    await w.week.api.removeConnection(w.ada.id, true);
    expect(await kind()).toBeNull();
  });

  it('needs my answer: whatever ends first, and as a target only the one who vouched is named', async () => {
    const [ada, sam, priya, leo] = await people('Ada', 'Sam', 'Priya', 'Leo');
    for (const contact of [ada, priya, leo]) await meet(contact, sam);
    const request = await ask(priya, sam, 'Someone who paints');
    await sam.api.submitVouch({ request_id: request, targets: [{ target_id: ada.id, note: 'Priya paints too.' }] });
    const step = await ada.api.getNextStep();
    expect(step).toMatchObject({ kind: 'answer_offer', ref: request, request_id: request, person: face(sam) });
    expect(JSON.stringify(step)).not.toContain('Priya');
    // An ask has 4 days, an introduction 7.
    await meet(leo, ada);
    const later = await ask(leo, ada);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'answer_ask', ref: later });
    await ageRequest(request, 4);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'answer_offer', ref: request });
    await ageRequest(request, 3.1);
    await ageRequest(later, 4.1);
    expect(await ada.api.getNextStep()).toBeNull();
  });

  it('steps that end by themselves: an introduction after 14 days, a find after 14, asking whom it found', async () => {
    const { ada, sam, far } = await keeping();
    const [ines, noah] = await people('Ines', 'Noah');
    await meet(ines, ada);
    await meet(ines, noah);
    const { conversationId } = await introduce(ada, ines, noah);
    await ageChat(conversationId, 13.9);
    expect((await ada.api.getNextStep())?.kind).toBe('opened');
    await ageChat(conversationId, 0.2);
    expect(await ada.api.getNextStep()).toBeNull();
    // For the introducer it never was a step.
    expect(await ines.api.getNextStep()).toBeNull();
    await meet(sam, far);
    await round(ada);
    expect((await ada.api.getNextStep())?.kind).toBe('ask_found');
    await sql(`update public.kept_ask_finds set told_at = told_at - interval '14 days' where owner_id = $1`, [ada.id]);
    expect(await ada.api.getNextStep()).toBeNull();
    await sql(`update public.kept_ask_finds set told_at = told_at + interval '6 days' where owner_id = $1`, [ada.id]);
    const request = await ask(ada, sam);
    expect(await ada.api.getNextStep()).toBeNull();
    await ageRequest(request, 7.5);
    expect(await ada.api.getNextStep()).toBeNull();
  });

  it('yesterday is mine: it starts and ends at midnight where I am', async () => {
    const [ada, ben] = await people('Ada', 'Ben');
    await meet(ben, ada);
    const met = (hoursAgo: number) => sqlNoTriggers(
      `update public.connections set created_at = now() - $3::float8 * interval '1 hour' where user_a = $1 and user_b = $2`, [ada.id, ben.id, hoursAgo]);
    const minutes = new Date().getUTCMinutes() / 60;
    const card = async () => (await ada.api.getNextStep())?.kind === 'met';
    // It is a little after 3 in the night.
    await ada.api.setTimeZone(zoneAt(3));
    for (const [hours, shown] of [[0, false], [2.9 + minutes, false], [3.1 + minutes, true], [26.9 + minutes, true], [27.1 + minutes, false]] as const) {
      await met(hours);
      expect(await card(), `${hours} hours ago`).toBe(shown);
    }
    await met(3.1 + minutes);
    // Further west the day has not ended yet.
    await ada.api.setTimeZone(zoneAt(23));
    expect(await card()).toBe(false);
    await ada.api.setTimeZone(zoneAt(3));
    const step = await ada.api.getNextStep();
    const [{ day }] = await sql<{ day: string }>(`select to_char((now() at time zone $1) - interval '1 day', 'YYYY-MM-DD') as day`, [zoneAt(3)]);
    expect(step?.ref).toBe(day);
    // Closed for that day only.
    await ada.api.dismissStep('met', step!.ref);
    expect(await card()).toBe(false);
    await sql('update public.step_dismissals set ref = $2 where user_id = $1', [ada.id, '2026-01-01']);
    expect(await card()).toBe(true);
  });

  it('someone I was introduced to and met yesterday counts; an introduction does not', async () => {
    const [ada, sam, priya] = await people('Ada', 'Sam', 'Priya');
    for (const contact of [ada, priya]) await meet(contact, sam);
    const { conversationId } = await introduce(ada, sam, priya);
    await say(ada, conversationId);
    await ageChat(conversationId, 5);
    await sqlNoTriggers(`update public.connections set created_at = now() - interval '24 hours' where user_a = $1`, [ada.id]);
    expect(await ada.api.getNextStep()).toMatchObject({ kind: 'met', people: [face(sam)] });
    await metYesterday(ada, priya);
    const step = await ada.api.getNextStep();
    expect(step?.kind === 'met' && step.people.map((p) => p.first_name).sort()).toEqual(['Priya', 'Sam']);
  });

  it('the thank-you: closed here is closed there, and the other way round', async () => {
    const [ada, sam, priya] = await people('Ada', 'Sam', 'Priya');
    for (const contact of [ada, priya]) await meet(contact, sam);
    const open = async () => {
      const { conversationId } = await introduce(ada, sam, priya);
      await say(ada, conversationId);
      await say(priya, conversationId);
      await ageChat(conversationId, 7.1);
      return conversationId;
    };
    const asks = async () => (await ada.api.getOpenThanks()).filter((t) => t.ask_now).map((t) => t.conversation_id);
    const first = await open();
    expect([await asks(), (await ada.api.getNextStep())?.ref]).toEqual([[first], first]);
    await ada.api.dismissStep('thanks', first);
    expect([await asks(), await ada.api.getNextStep()]).toEqual([[], null]);
    const second = await open();
    expect((await ada.api.getNextStep())?.ref).toBe(second);
    await ada.api.dismissThanks(second);
    expect(await ada.api.getNextStep()).toBeNull();
  });
});

describe('closing a step', () => {
  it('takes a kind it knows and a ref of the right form', async () => {
    const ada = await createUser('Ada');
    const raw = ada.client as unknown as SupabaseClient;
    for (const [kind, ref] of [
      ['nothing', uuid()], ['link_ask', 'x'], ['link_ask', '2026-12-23'], ['met', uuid()], ['met', '2026-02-30'], ['met', '2026-12-23 '], ['met', ''], ['opened', `${uuid()}'`], [null, null], ['met', null], [null, uuid()],
    ]) {
      const { error } = await raw.rpc('dismiss_step', { p_kind: kind, p_ref: ref });
      expect(error?.message, `${kind} ${ref}`).toBe('invalid_input');
    }
  });

  it('says nothing about a ref that is not mine, and stores nothing', async () => {
    const w = await busy();
    const mallory = await createUser('Mallory');
    const find = (await sql<{ id: string }>('select id from public.kept_ask_finds where owner_id = $1 limit 1', [w.ada.id]))[0]!.id;
    const refs: [NextStepKind, string][] = [
      ['link_ask', w.link], ['answer_ask', w.request], ['answer_offer', w.offer], ['opened', w.conversationId],
      ['ask_found', find], ['thanks', w.weekOld], ['met', '2020-01-01'], ['link_ask', uuid()], ['opened', uuid()],
    ];
    for (const [kind, ref] of refs) await mallory.api.dismissStep(kind, ref);
    // The introducer and the asker know the chat and the request; neither is the one who has to act.
    await w.introducer.api.dismissStep('opened', w.conversationId);
    await w.asker.api.dismissStep('answer_ask', w.request);
    expect(await sql('select 1 from public.step_dismissals where user_id = any ($1)', [[mallory.id, w.introducer.id, w.asker.id]])).toEqual([]);
    expect(await w.ada.api.getNextStep()).toMatchObject({ kind: 'link_ask' });
  });

  it('a pick that never reached me and a find not told yet read like nothing at all', async () => {
    const { ada, sam, far } = await keeping();
    await meet(sam, far);
    await look(ada);
    const [{ id }] = await sql<{ id: string }>('select id from public.kept_ask_finds where owner_id = $1', [ada.id]);
    await ada.api.dismissStep('ask_found', id);
    expect(await sql('select 1 from public.step_dismissals where user_id = $1', [ada.id])).toEqual([]);
    await due(ada);
    await tell();
    expect((await ada.api.getNextStep())?.kind).toBe('ask_found');
  });

  it('is forgotten after 90 days, when the reason is long over', async () => {
    const w = await busy();
    await w.ada.api.dismissStep('link_ask', w.link);
    await w.ada.api.dismissStep('answer_ask', w.request);
    await sql(`update public.step_dismissals set dismissed_at = now() - interval '90 days' where user_id = $1 and kind = 'link_ask'`, [w.ada.id]);
    await sql('select private.check_kept_asks()');
    expect(await sql('select kind from public.step_dismissals where user_id = $1', [w.ada.id])).toEqual([{ kind: 'answer_ask' }]);
  });
});

describe('gone', () => {
  it('a deleted account takes its asks, finds and closed cards along; a contact who goes takes the finds about them', async () => {
    const { ada, sam, dan, far } = await keeping();
    await meet(sam, far);
    await meet(dan, far);
    await round(ada);
    await nextDay(ada);
    await tell();
    expect((await found(ada))[0]).toHaveLength(2);
    const step = await ada.api.getNextStep();
    await ada.api.dismissStep(step!.kind, step!.ref);
    await sam.api.deleteAccount();
    expect(await found(ada)).toEqual([[['Dan', false]]]);
    expect(await told(ada)).toEqual([dan.id]);
    await ada.api.deleteAccount();
    const [left] = await sql<{ n: number }>(`
      select (select count(*) from public.kept_asks where user_id = $1)
           + (select count(*) from public.kept_ask_finds where $1 in (owner_id, contact_id))
           + (select count(*) from public.step_dismissals where user_id = $1)::int as n`, [ada.id]);
    expect(Number(left!.n)).toBe(0);
  });

  it('a job never waits for a deletion, and the deletion wins', async () => {
    const { ada, sam, far } = await keeping();
    await meet(sam, far);
    await look(ada);
    await due(ada);
    let ms = Infinity;
    await during(await deletionHeld(sam), async () => {
      const start = performance.now();
      await tell();
      ms = performance.now() - start;
    });
    expect(ms).toBeLessThan(240);
    await tell();
    expect([await told(ada), await waits(ada)]).toEqual([[], []]);
  });

  it('the look, too: an ask that is over waits for its writer or a contact who is going, not the job', async () => {
    const { ada, tag, sam } = await keeping();
    await setTags(sam, [tag]);
    const ben = await createUser('Ben');
    await ben.api.keepAsk({ message: 'Help' });
    await look(ada);
    const over = () => sql<{ user_id: string }>('select user_id from public.kept_asks where user_id = any ($1)', [[ada.id, ben.id]]);
    await sql(`update public.kept_asks set created_at = now() - interval '61 days' where user_id = any ($1)`, [[ada.id, ben.id]]);
    // Sam and Ben have deleted everything of theirs, and it is not written yet.
    const [going, job] = await Promise.all([1, 2].map(async () => {
      const db = new pg.Client({ connectionString: env.dbUrl });
      await db.connect();
      return db;
    })) as [pg.Client, pg.Client];
    try {
      await going.query('begin');
      for (const user of [sam, ben]) await going.query('select private.erase_person($1)', [user.id]);
      // Any wait for a row is an error here.
      await job.query("set lock_timeout = '20ms'");
      await job.query('select private.check_kept_asks()');
      await going.query('commit');
    } finally {
      await Promise.all([going.end(), job.end()]);
    }
    expect(await over()).toEqual([{ user_id: ada.id }]);
    await sql('select private.check_kept_asks()');
    expect(await over()).toEqual([]);
  });

  it('two people who keep an ask that the other fits can both go at once, after a find', async () => {
    const tag = newTag();
    const [ada, ben] = await people('Ada', 'Ben');
    await meet(ada, ben);
    for (const user of [ada, ben]) await user.api.keepAsk({ message: 'Help', tags: [tag] });
    for (const user of [ada, ben]) await setTags(user, [tag]);
    await look(ada);
    await look(ben);
    expect([(await waits(ada)).length, (await waits(ben)).length]).toEqual([1, 1]);
    await ada.api.deleteAccount();
    await ben.api.deleteAccount();
    expect(await sql('select 1 from public.kept_asks where user_id = any ($1)', [[ada.id, ben.id]])).toEqual([]);
  });

  it('a removal that is still being written, and the ask I keep meanwhile', async () => {
    const tag = newTag();
    const [ada, sam] = await people('Ada', 'Sam');
    await meet(sam, ada);
    await setTags(sam, [tag]);
    await during(await callHeld(sam, 'remove_connection', [ada.id, true]), () => ada.api.keepAsk({ message: 'Help', tags: [tag] }));
    expect(await found(ada)).toEqual([[]]);
    expect(await sql('select 1 from public.kept_ask_finds where owner_id = $1', [ada.id])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe('time budgets: 500 connections, each with 500 of their own', () => {
  it('keeping, listing, the next step and the jobs', async () => {
    const db = new pg.Client({ connectionString: env.adminDbUrl });
    await db.connect();
    const best = async (text: string) => {
      let ms = Infinity;
      for (let i = 0; i < 3; i += 1) {
        const start = performance.now();
        await db.query(text);
        ms = Math.min(ms, performance.now() - start);
      }
      return Math.round(ms);
    };
    try {
      await db.query("begin; set local statement_timeout = '100s'; set local session_replication_role = replica");
      await db.query(readFileSync(path.join(import.meta.dirname, 'helpers/scale.sql'), 'utf8'));
      const { rows: [{ me }] } = await db.query('select pg_temp.large_world(500, 500) as me');
      await db.query('set local session_replication_role = origin');
      await db.query(`
        update public.connections set created_at = (private.yesterday('UTC')).starts_at + interval '1 hour'
         where user_a = '${me}' and user_b in (select user_b from public.connections where user_a = '${me}' limit 100);
        update public.profiles set time_zone = '${zoneAt(12)}' where id = '${me}'`);
      const kept: number[] = [];
      for (const [i, words] of ['design', 'law and tax', 'climbing or yoga', 'postgres', 'a marathon runner'].entries()) {
        const start = performance.now();
        await db.query('select public.keep_ask($1, $2)', [`I need help with ${words}`, i % 2 ? ['photography'] : []]);
        kept.push(performance.now() - start);
      }
      expect(Math.min(...kept)).toBeLessThan(800);
      // Everybody was told of, today, for all five.
      await db.query(`update public.kept_ask_finds set due_at = now(), told_at = now() where owner_id = '${me}'`);
      await db.query('analyze public.kept_asks, public.kept_ask_finds');
      const times = {
        kept: await best('select public.get_kept_asks()'),
        step: await best('select public.get_next_step()'),
        // Nothing found: the quiet day that most days are.
        quiet: (await db.query(`update public.kept_ask_finds set due_at = null, told_at = null where owner_id = '${me}'`), await best('select public.get_next_step()')),
      };
      expect(times.kept).toBeLessThan(2000);
      expect(times.step).toBeLessThan(2000);
      expect(times.quiet).toBeLessThan(300);
      await db.query(`update public.kept_asks set checked_at = now() - interval '2 days' where user_id = '${me}'`);
      const start = performance.now();
      await db.query('select private.check_kept_asks()');
      await db.query('select private.tell_kept_asks()');
      const jobs = performance.now() - start;
      expect(jobs, JSON.stringify({ keep: kept.map(Math.round), ...times })).toBeLessThan(5500);
    } finally {
      await db.query('rollback');
      await db.end();
    }
  });
});

describe('what waits for some keeps nobody else waiting', () => {
  it('500 people with 100 finds each, told today already: the others hear theirs in the same run', async () => {
    const db = new pg.Client({ connectionString: env.adminDbUrl });
    await db.connect();
    try {
      await db.query("begin; set local statement_timeout = '100s'; set local session_replication_role = replica");
      await db.query(`
        create temp table w on commit drop as select gen_random_uuid() as id, i, i <= 100 as contact from generate_series(1, 605) as i;
        insert into public.profiles (id, first_name, tags, avatar, time_zone)
          select id, 'Person', case when contact then array['design'] else '{}' end, 1, '${zoneAt(12)}' from w;
        insert into public.connections (user_a, user_b, kind)
          select a.id, b.id, 'met' from w a join w b on a.contact <> b.contact;
        insert into public.kept_asks (user_id, message, tags) select id, 'Someone who draws', '{design}' from w where not contact;
        insert into public.kept_ask_finds (ask_id, owner_id, contact_id, due_at)
          select k.id, k.user_id, c.id, now() - interval '1 day' from public.kept_asks k join w on w.id = k.user_id, w c where c.contact;
        insert into public.notifications (user_id, kind, actor_id)
          select w.id, 'ask_found', (select id from w limit 1) from w where i between 101 and 600;
        analyze public.kept_ask_finds, public.kept_asks, public.connections, public.profiles, public.notifications`);
      await db.query('set local session_replication_role = origin');
      const start = performance.now();
      await db.query('select private.tell_kept_asks()');
      expect(performance.now() - start).toBeLessThan(2500);
      const { rows } = await db.query('select n.user_id from public.notifications n join w on w.id = n.user_id where w.i > 600');
      expect(rows).toHaveLength(5);
    } finally {
      await db.query('rollback');
      await db.end();
    }
  });
});
