// Asking, attacked (supabase/migrations/20261224000800_asking.sql): what a curious person can try
// over the public API, and two calls at the same moment. The day by day comparisons are in
// asking.test.ts.
import { randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { callHeld, deletionHeld, during } from './helpers/races.ts';
import { ageRequest, createUser, meet, sleep, sql, type TestUser, uuid } from './helpers/world.ts';

const NOTE = 'Agrim is easy to work with.';
const NOT_ALLOWED = { status: 400, code: 'P0001', message: 'not_allowed', details: null, hint: null };
const TOO_LATE = { ...NOT_ALLOWED, hint: 'too_late' };

/** What the API answers, an error as it goes over the wire. */
async function call(who: TestUser, fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const { data, error, status } = await (who.client as unknown as SupabaseClient).rpc(fn, args);
  return error ? { status, code: error.code, message: error.message, details: error.details, hint: error.hint } : { ok: data };
}
const ask = (from: TestUser, to: TestUser, message = 'Do you know a designer?', tags = ['design']) =>
  from.api.createIntroRequest({ mutual_id: to.id, message, tags });
const askArgs = (to: TestUser, message = 'Do you know a designer?', tags = ['design']) =>
  ({ p_mutual: to.id, p_message: message, p_tags: tags });
const vouch = (by: TestUser, request: string, ...targets: TestUser[]) =>
  by.api.submitVouch({ request_id: request, targets: targets.map((t) => ({ target_id: t.id, note: NOTE })) });
const vouchArgs = (request: string, target: string) => ({ p_request: request, p_targets: [{ target, note: NOTE }] });
const suspend = (user: TestUser) => sql("select private.suspend_user($1, 'test', null, 'staff')", [user.id]);
const asksIn = (from: TestUser) => sql('select status from public.intro_requests where requester_id = $1', [from.id]);

/** Sam has met Agrim and Priya. Agrim has the limits everyone has. */
async function world() {
  const [agrim, sam, priya] = await Promise.all([
    createUser('Agrim', { askLimits: true }), createUser('Sam'), createUser('Priya', { tags: ['design'] })]);
  await meet(sam, agrim);
  await meet(sam, priya);
  return { agrim, sam, priya };
}

describe('asking again says nothing about how the ask ended', () => {
  type World = Awaited<ReturnType<typeof world>>;
  const endings: Record<string, (w: World, id: string) => Promise<unknown>> = {
    'Sam passes': (w, id) => w.sam.api.passOnRequest(id),
    'Sam removes Agrim': (w) => w.sam.api.removeConnection(w.agrim.id, false),
    'Sam blocks Agrim': (w) => w.sam.api.blockUser(w.agrim.id),
    'Sam is suspended': (w) => suspend(w.sam),
  };

  it.each(Object.keys(endings))('%s', async (ending) => {
    const w = await world();
    const id = await ask(w.agrim, w.sam);
    await endings[ending](w, id);
    // While it reads waiting: the same words are that ask, other words wait their turn.
    expect(await call(w.agrim, 'create_intro_request', askArgs(w.sam))).toEqual({ ok: id });
    expect(await call(w.agrim, 'create_intro_request', askArgs(w.sam, 'A lawyer?'))).toMatchObject({ message: 'ask_open' });
    // Then the 12 hours that getAskStatus() names.
    await w.agrim.api.cancelIntroRequest(id);
    expect(await call(w.agrim, 'create_intro_request', askArgs(w.sam))).toMatchObject({ message: 'ask_cooldown' });
  });
});

describe('one ask, just before it ends and just after: the same bytes', () => {
  type World = Awaited<ReturnType<typeof world>>;
  const reads = ['get_inbox', 'get_past_requests', 'get_ask_status', 'get_chats', 'get_versions', 'get_link_asks'];
  async function bytes(me: TestUser, id: string) {
    const answers = [];
    for (const fn of reads) answers.push(await call(me, fn));
    const { data: told } = await me.client.from('notifications').select('*').order('id');
    // What only someone with a part in it may do, tried by everyone.
    for (const fn of ['get_vouch_candidates', 'pass_on_request', 'help_directly']) answers.push(await call(me, fn, { p_request: id }));
    return JSON.stringify([answers, told]);
  }
  const vouched = async (w: World, id: string) => vouch(w.sam, id, w.priya);
  const nothing = async () => undefined;
  const endings: [name: string, reader: 'agrim' | 'sam', before: (w: World, id: string) => Promise<unknown>, end: (w: World, id: string) => Promise<unknown>][] = [
    ['a pass', 'agrim', nothing, (w, id) => w.sam.api.passOnRequest(id)],
    ['a vouch', 'agrim', nothing, vouched],
    ['an ignore', 'agrim', vouched, (w, id) => w.priya.api.respondToIntro(id, false)],
    ['a block by the person picked', 'agrim', vouched, (w) => w.priya.api.blockUser(w.agrim.id)],
    ['the person picked leaves Meshfolk', 'agrim', vouched, (w) => w.priya.api.deleteAccount()],
    ['the connector removes the person picked', 'agrim', vouched, (w) => w.sam.api.removeConnection(w.priya.id, true)],
    ['a removal by the connector', 'agrim', vouched, (w) => w.sam.api.removeConnection(w.agrim.id, false)],
    ['the connector is suspended', 'agrim', nothing, (w) => suspend(w.sam)],
    ['an ignore', 'sam', vouched, (w, id) => w.priya.api.respondToIntro(id, false)],
    ['a block between the two', 'sam', vouched, (w) => w.priya.api.blockUser(w.agrim.id)],
    ['"Stop waiting"', 'sam', vouched, (w, id) => w.agrim.api.cancelIntroRequest(id)],
    ['the person picked is suspended', 'sam', vouched, (w) => suspend(w.priya)],
  ];
  it.each(endings)('%s, read by %s', async (_name, reader, before, end) => {
    const w = await world();
    const id = await ask(w.agrim, w.sam);
    await before(w, id);
    const first = await bytes(w[reader], id);
    await end(w, id);
    expect(await bytes(w[reader], id)).toBe(first);
  });
});

describe('the answers say nothing about an account', () => {
  it('a late vouch reads the same for someone who left Meshfolk and someone who blocked me', async () => {
    const { agrim, sam, priya } = await world();
    const leo = await createUser('Leo');
    await meet(sam, leo);
    const id = await ask(agrim, sam);
    await ageRequest(id, 4.1);
    await priya.api.blockUser(sam.id);
    await leo.api.deleteAccount();
    for (const who of [priya.id, leo.id, uuid()]) expect(await call(sam, 'submit_vouch', vouchArgs(id, who))).toEqual(NOT_ALLOWED);
  });
});

describe('a block or a removal at the same moment', () => {
  it.each(['block_user', 'remove_connection'])('%s, then the ask: refused, and nobody is told', async (fn) => {
    const { agrim, sam } = await world();
    const first = await callHeld(sam, fn, fn === 'block_user' ? [agrim.id] : [agrim.id, false]);
    expect(await during(first, () => call(agrim, 'create_intro_request', askArgs(sam)))).toEqual(NOT_ALLOWED);
    expect(await asksIn(agrim)).toEqual([]);
    expect((await sam.api.listNotifications({ limit: 100 })).map((n) => n.kind)).not.toContain('intro_request');
  });

  it('the ask, then the block: it ends', async () => {
    const { agrim, sam } = await world();
    const first = await callHeld(agrim, 'create_intro_request', [sam.id, 'Do you know a designer?', ['design']]);
    await during(first, () => sam.api.blockUser(agrim.id));
    expect(await asksIn(agrim)).toEqual([{ status: 'closed' }]);
  });

  it.each(['block_user', 'remove_connection'])('%s of the asker, then "I can help": too late, no chat', async (fn) => {
    const { agrim, sam } = await world();
    const id = await ask(agrim, sam);
    const first = await callHeld(agrim, fn, fn === 'block_user' ? [sam.id] : [sam.id, false]);
    expect(await during(first, () => call(sam, 'help_directly', { p_request: id, p_note: 'Sure.' }))).toEqual(TOO_LATE);
    expect(await sam.api.getChats()).toEqual([]);
  });
});

// The deletion always goes through, and nobody reads a database message: it carries the id of the
// person who left.
describe('an account deleted in the middle', () => {
  it('"Stop waiting" while the person asked leaves', async () => {
    const { agrim, sam } = await world();
    const id = await ask(agrim, sam);
    expect(await during(await deletionHeld(sam), () => call(agrim, 'cancel_intro_request', { p_request: id }))).toEqual(NOT_ALLOWED);
    expect(await agrim.api.getInbox()).toEqual([]);
  });

  it('"Stop waiting" while someone they picked leaves: it stops, and never names them', async () => {
    const { agrim, sam, priya } = await world();
    const id = await ask(agrim, sam);
    await vouch(sam, id, priya);
    expect(await during(await deletionHeld(priya), () => call(agrim, 'cancel_intro_request', { p_request: id }))).toEqual({ ok: null });
    expect(await agrim.api.getInbox()).toMatchObject([{ status: 'closed' }]);
  });

  it('a block of the connector while someone they picked leaves', async () => {
    const { agrim, sam, priya } = await world();
    await vouch(sam, await ask(agrim, sam), priya);
    expect(await during(await deletionHeld(priya), () => call(agrim, 'block_user', { p_user: sam.id }))).toEqual({ ok: null });
    expect(await asksIn(agrim)).toEqual([{ status: 'closed' }]);
  });

  it('a removal while the person asked leaves', async () => {
    const { agrim, sam } = await world();
    await ask(agrim, sam);
    expect(await during(await deletionHeld(sam), () => call(agrim, 'remove_connection', { p_contact: sam.id, p_both: false }))).toEqual(NOT_ALLOWED);
  });

  it.each(['submit_vouch', 'help_directly', 'pass_on_request'])('%s while the asker leaves', async (fn) => {
    const { agrim, sam, priya } = await world();
    const id = await ask(agrim, sam);
    const args = fn === 'submit_vouch' ? vouchArgs(id, priya.id) : { p_request: id };
    const answer = await during(await deletionHeld(agrim), () => call(sam, fn, args));
    // A pass needs nobody else: it may be first.
    expect(fn === 'pass_on_request' ? [{ ok: null }, NOT_ALLOWED] : [NOT_ALLOWED]).toContainEqual(answer);
    expect(await sam.api.getInbox()).toEqual([]);
  });

  it('a yes while the asker or the connector leaves', async () => {
    for (const gone of ['agrim', 'sam'] as const) {
      const w = await world();
      const id = await ask(w.agrim, w.sam);
      await vouch(w.sam, id, w.priya);
      expect(await during(await deletionHeld(w[gone]), () => call(w.priya, 'respond_to_intro', { p_request: id, p_accept: true }))).toEqual(NOT_ALLOWED);
      expect(await w.priya.api.getInbox()).toEqual([]);
      expect(await w.priya.api.getChats()).toEqual([]);
    }
  });
});

describe('a yes between two people of whom one had removed the other', () => {
  it.each([['Priya', 0], ['Agrim', 1]] as const)('%s had: both have each other again', async (_name, side) => {
    const { agrim, sam, priya } = await world();
    await meet(agrim, priya);
    const [remover, removed] = side ? [agrim, priya] : [priya, agrim];
    await remover.api.removeConnection(removed.id, false);
    const id = await ask(agrim, sam);
    await vouch(sam, id, priya);
    const { conversation_id } = await priya.api.respondToIntro(id, true);
    for (const [me, other] of [[agrim, priya], [priya, agrim]]) {
      expect((await me.api.getProfile(other.id)).first_name).toBe(other.name);
      expect((await me.api.getChat(conversation_id!)).members.map((m) => m.kind)).not.toContain(null);
    }
  });
});

describe('the lists', () => {
  it('an ask I stopped moves to Past requests 7 days after I stopped it, however it had ended', async () => {
    for (const passed of [false, true]) {
      const { agrim, sam } = await world();
      const id = await ask(agrim, sam);
      if (passed) await sam.api.passOnRequest(id);
      await ageRequest(id, 1);
      await agrim.api.cancelIntroRequest(id);
      await ageRequest(id, 6.9);
      expect((await agrim.api.getInbox()).map((r) => r.id)).toEqual([id]);
      await ageRequest(id, 0.2);
      expect(await agrim.api.getInbox()).toEqual([]);
      expect(await agrim.api.getPastRequests()).toMatchObject([{ id, status: 'closed' }]);
    }
  });

  it('someone who said yes and then left Meshfolk: the item stays, without a name', async () => {
    const { agrim, sam, priya } = await world();
    const id = await ask(agrim, sam);
    await vouch(sam, id, priya);
    await priya.api.respondToIntro(id, true);
    await priya.api.deleteAccount();
    expect(await agrim.api.getInbox()).toMatchObject([{ id, status: 'accepted', helped: false, target: null, vouch_note: null }]);
    expect(await sam.api.getInbox()).toMatchObject([{ id, status: 'accepted', target: null, targets: [], can_add: true }]);
  });

  it('a pick who left Meshfolk: the connector still waits, with nobody named', async () => {
    const { agrim, sam, priya } = await world();
    const id = await ask(agrim, sam);
    await vouch(sam, id, priya);
    await priya.api.deleteAccount();
    expect(await sam.api.getInbox()).toMatchObject([{ id, status: 'waiting', target: null, targets: [], can_add: true }]);
  });
});

describe('live', () => {
  it('nothing reaches the asker, or a connector who vouched, for an ending that is not a yes', async () => {
    const seen: Record<string, string[]> = {};
    const run = async (name: string, end: (w: Awaited<ReturnType<typeof world>>, id: string) => Promise<unknown>) => {
      const w = await world();
      const id = await ask(w.agrim, w.sam);
      await vouch(w.sam, id, w.priya);
      const got: string[] = [];
      const stops = await Promise.all([w.agrim, w.sam].flatMap((u) => [
        u.api.realtime.onNotification((n) => got.push(`${u.name} ${n.kind}`)), u.api.realtime.onMessage((m) => got.push(`${u.name} ${m.kind}`))]));
      await end(w, id);
      // Something that does arrive, to know that the line is open.
      const mark = await createUser(`Mark${randomBytes(2).toString('hex').replace(/\d/g, 'x')}`);
      await meet(mark, w.agrim);
      await meet(mark, w.sam);
      for (let i = 0; i < 100 && got.length < 2; i += 1) await sleep(50);
      await sleep(300);
      await Promise.all(stops.map((stop) => stop()));
      seen[name] = got.sort();
    };
    await run('silence', async () => undefined);
    await run('ignore', (w, id) => w.priya.api.respondToIntro(id, false));
    await run('block', (w) => w.priya.api.blockUser(w.agrim.id));
    await run('delete', (w) => w.priya.api.deleteAccount());
    for (const name of ['ignore', 'block', 'delete']) expect(seen[name], name).toEqual(seen.silence);
    expect(seen.silence).toEqual(['Agrim connected', 'Sam connected']);
  });
});
