// A fair ask: three answers and one honest clock (supabase/migrations/20261224000800_asking.sql).
//
// The two big comparisons come first: whatever happens to an ask, its asker reads the same on
// every day, and the connector reads the same for every pick that is not a yes.
import { randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AppNotification, InboxRequest } from '../../src/lib/api.types.ts';
import { ageRequest, createUser, expectApiError, meet, sql, type TestUser, uuid, waitFor, warmRealtime } from './helpers/world.ts';

// A few tests here wait for a live event.
beforeAll(() => warmRealtime());

const DAY = 86_400_000;
const NOTE = 'Agrim is easy to work with.';

const ask = (from: TestUser, to: TestUser, message = 'Do you know a designer?', tags = ['design']) =>
  from.api.createIntroRequest({ mutual_id: to.id, message, tags });
const vouch = (by: TestUser, request: string, ...targets: TestUser[]) =>
  by.api.submitVouch({ request_id: request, targets: targets.map((t) => ({ target_id: t.id, note: NOTE })) });
const suspend = (user: TestUser) => sql("select private.suspend_user($1, 'test', null, 'staff')", [user.id]);

async function item(user: TestUser, request: string): Promise<InboxRequest | undefined> {
  const [now, past] = [await user.api.getInbox(), await user.api.getPastRequests()];
  return [...now, ...past].find((r) => r.id === request);
}
const status = async (user: TestUser, request: string) => (await item(user, request))?.status;
const kinds = async (user: TestUser, request: string) =>
  (await user.api.listNotifications({ limit: 100 })).filter((n) => n.request_id === request).map((n) => n.kind);

/** The error as an app build before this one reads it, and what only a newer one reads. */
async function refusal(user: TestUser, fn: string, args: Record<string, unknown>) {
  const { error } = await (user.client as unknown as SupabaseClient).rpc(fn, args);
  return error && { message: error.message, hint: error.hint };
}

/** Sam has met everyone; Agrim has met Sam. */
async function world(extra: string[] = []) {
  const [agrim, sam, priya, ...others] = await Promise.all(
    ['Agrim', 'Sam', 'Priya', ...extra].map((name) => createUser(name, { tags: name === 'Priya' ? ['design'] : [] })));
  for (const person of [agrim, priya, ...others]) await meet(sam, person);
  return { agrim, sam, priya, others };
}
type World = Awaited<ReturnType<typeof world>>;

/** Two people who have met each other too. */
async function knowEachOther(a: TestUser, b: TestUser) {
  await meet(a, b);
}

// ---------------------------------------------------------------------------
// Everything a person can read about it, with ids and times made comparable
// ---------------------------------------------------------------------------

async function everything(user: TestUser, request: string, w: World) {
  const [{ created_at }] = await sql<{ created_at: Date }>('select created_at from public.intro_requests where id = $1', [request]);
  const asked = created_at.getTime();
  const names = new Map([[request, '<ask>'], ...[w.agrim, w.sam, w.priya, ...w.others].map((u) => [u.id, `<${u.name}>`] as const)]);
  const data = await user.api.exportMyData();
  // The export allows five a day.
  await sql('delete from private.export_calls where user_id = $1', [user.id]);
  const seen = {
    inbox: await user.api.getInbox(),
    past: await user.api.getPastRequests(),
    limits: await user.api.getAskStatus(),
    asks: data.asks,
    vouches: data.vouches.map((v) => ({ ...v, vouched_at: null })),
    chats: await user.api.getChats(),
    told: (await user.api.listNotifications({ limit: 100 })).filter((n) => n.request_id).map((n) => n.kind),
  };
  for (const r of [...seen.inbox, ...seen.past]) if (r.vouched_at) r.vouched_at = 'some time';
  // A new account gets a face at random.
  return JSON.stringify(seen, null, 1).replace(/"avatar": \d+/g, '"avatar": 0').replace(
    /"(\d{4}-\d\d-\d\dT[^"]+)"|([0-9a-f]{8}-[0-9a-f-]{27})/g,
    (whole, time?: string, id?: string) => (time ? `"asked + ${Math.round((Date.parse(time) - asked) / 1000)} s"` : (names.get(id!) ?? whole)));
}

/** The answer of everything() on each day from 0 to 8, a little after the full day, and on day 15. */
async function dayByDay(user: TestUser, request: string, w: World) {
  const days: Record<number, string> = {};
  let age = 0;
  for (const day of [0, 1, 2, 3, 4, 5, 6, 7, 8, 15]) {
    if (day > age) await ageRequest(request, day - age);
    age = day;
    days[day] = await everything(user, request, w);
  }
  return days;
}

describe('the asker reads one thing until day 7, whatever happened', () => {
  /** What can happen to an ask that never gets a yes. */
  const endings: Record<string, (w: World, request: string) => Promise<unknown>> = {
    'nobody answers': async () => undefined,
    'Sam passes': (w, id) => w.sam.api.passOnRequest(id),
    'Sam blocks Agrim': (w) => w.sam.api.blockUser(w.agrim.id),
    'Sam removes Agrim': (w) => w.sam.api.removeConnection(w.agrim.id, false),
    'Sam is suspended': (w) => suspend(w.sam),
    'Priya stays silent': (w, id) => vouch(w.sam, id, w.priya),
    'Priya ignores': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await w.priya.api.respondToIntro(id, false);
    },
    'Priya blocks Agrim': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await w.priya.api.blockUser(w.agrim.id);
    },
    'Priya blocks Sam': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await w.priya.api.blockUser(w.sam.id);
    },
    'Priya had blocked Agrim before': async (w, id) => {
      await w.priya.api.blockUser(w.agrim.id);
      await vouch(w.sam, id, w.priya);
    },
    'Sam removes Priya': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await w.sam.api.removeConnection(w.priya.id, true);
    },
    'Sam blocks Agrim after the vouch': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await w.sam.api.blockUser(w.agrim.id);
    },
    'Priya deletes her account': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await w.priya.api.deleteAccount();
    },
    'Priya is suspended': async (w, id) => {
      await vouch(w.sam, id, w.priya);
      await suspend(w.priya);
    },
  };

  let silence: Record<number, string>;
  beforeAll(async () => {
    const w = await world();
    silence = await dayByDay(w.agrim, await ask(w.agrim, w.sam), w);
  });

  it('silence itself: waiting until day 7, then closed; past requests a week later', () => {
    const shown = (day: number) => JSON.parse(silence[day]) as { inbox: InboxRequest[]; past: InboxRequest[]; limits: { open_count: number } };
    for (const day of [0, 1, 2, 3, 4, 5, 6]) {
      expect(shown(day).inbox).toMatchObject([{ status: 'waiting', closes_at: `asked + ${7 * 86_400} s`, answer_by: null, target: null }]);
      expect(shown(day).limits.open_count).toBe(1);
    }
    for (const day of [7, 8]) {
      expect(shown(day).inbox).toMatchObject([{ status: 'closed', closes_at: `asked + ${7 * 86_400} s` }]);
      expect(shown(day).limits.open_count).toBe(0);
    }
    expect(shown(15)).toMatchObject({ inbox: [], past: [{ status: 'closed' }] });
  });

  it.each(Object.keys(endings).slice(1))('%s', async (ending) => {
    const w = await world();
    const request = await ask(w.agrim, w.sam);
    await endings[ending](w, request);
    expect(await dayByDay(w.agrim, request, w)).toEqual(silence);
  });

  it.each(Object.keys(endings))('"Stop waiting" works and reads the same: %s', async (ending) => {
    const w = await world();
    const request = await ask(w.agrim, w.sam);
    await endings[ending](w, request);
    await w.agrim.api.cancelIntroRequest(request);
    expect(await item(w.agrim, request)).toMatchObject({ status: 'closed', target: null, conversation_id: null });
    expect((await w.agrim.api.getAskStatus()).open_count).toBe(0);
    expect(await kinds(w.agrim, request)).toEqual([]);
    await expectApiError(w.agrim.api.cancelIntroRequest(request), 'not_allowed');
  });

  it('my own block hides the ask, and says nothing about how it stood', async () => {
    const seen: string[] = [];
    for (const passed of [false, true]) {
      const w = await world();
      const request = await ask(w.agrim, w.sam);
      if (passed) await w.sam.api.passOnRequest(request);
      await w.agrim.api.blockUser(w.sam.id);
      const blocked = await everything(w.agrim, request, w);
      await w.agrim.api.unblockUser(w.sam.id);
      seen.push(`${blocked}${await everything(w.agrim, request, w)}`);
    }
    expect(seen[1]).toBe(seen[0]);
    expect(seen[0]).toContain('"open_count": 0');
  });
});

describe('the connector reads one thing for every pick that is not a yes', () => {
  const endings: Record<string, (w: World, request: string) => Promise<unknown>> = {
    'Priya stays silent': async () => undefined,
    'Priya ignores': (w, id) => w.priya.api.respondToIntro(id, false),
    'Priya blocks Agrim': (w) => w.priya.api.blockUser(w.agrim.id),
    'Agrim blocks Priya': (w) => w.agrim.api.blockUser(w.priya.id),
    'Agrim stops waiting': (w, id) => w.agrim.api.cancelIntroRequest(id),
    'Agrim blocks Sam': (w) => w.agrim.api.blockUser(w.sam.id),
    'Agrim removes Sam': (w) => w.agrim.api.removeConnection(w.sam.id, false),
    'Agrim is suspended': (w) => suspend(w.agrim),
    'Priya blocks Sam': (w) => w.priya.api.blockUser(w.sam.id),
    'Priya removes Sam': (w) => w.priya.api.removeConnection(w.sam.id, false),
    'Priya is suspended': (w) => suspend(w.priya),
  };
  /** What must be so before the vouch, for a pick that never arrives. */
  const before: Record<string, (w: World) => Promise<unknown>> = {
    'Priya had blocked Agrim': (w) => w.priya.api.blockUser(w.agrim.id),
    'Agrim had blocked Priya': (w) => w.agrim.api.blockUser(w.priya.id),
    'Priya had removed Sam': (w) => w.priya.api.removeConnection(w.sam.id, false),
    'Priya and Agrim know each other': (w) => knowEachOther(w.priya, w.agrim),
    'Priya was suspended': (w) => suspend(w.priya),
  };

  async function run(first?: (w: World) => Promise<unknown>, then?: (w: World, id: string) => Promise<unknown>) {
    const w = await world(['Leo']);
    await first?.(w);
    const request = await ask(w.agrim, w.sam);
    const list = JSON.stringify((await w.sam.api.getVouchCandidates(request)).map((c) => ({ ...c, id: c.first_name, avatar: 0 })));
    await vouch(w.sam, request, w.priya);
    await then?.(w, request);
    const rest = (await w.sam.api.getVouchCandidates(request)).map((c) => c.first_name);
    return { list, rest, days: await dayByDay(w.sam, request, w) };
  }

  let silence: Awaited<ReturnType<typeof run>>;
  beforeAll(async () => {
    silence = await run();
  });

  it('silence itself: waiting until day 7, and room for more until day 4', () => {
    expect(silence.rest).toEqual(['Leo']);
    for (const day of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const [shown] = (JSON.parse(silence.days[day]) as { inbox: InboxRequest[] }).inbox;
      const open = day < 7 ? 'waiting' : 'closed';
      expect(shown, `day ${day}`).toMatchObject({
        status: open, outcome: 'vouched', can_add: day < 4, helped: false,
        answer_by: `asked + ${4 * 86_400} s`, closes_at: `asked + ${7 * 86_400} s`,
        targets: [{ status: open, conversation_id: null }],
      });
    }
  });

  it.each(Object.keys(endings).slice(1))('%s', async (ending) => {
    expect(await run(undefined, endings[ending])).toEqual(silence);
  });

  it.each(Object.keys(before))('%s', async (first) => {
    expect(await run(before[first])).toEqual(silence);
  });

  it('someone added after the ask ended unseen reads as waiting too, and never hears of it', async () => {
    const { agrim, sam, priya, others: [leo] } = await world(['Leo']);
    const request = await ask(agrim, sam);
    await vouch(sam, request, priya);
    await agrim.api.cancelIntroRequest(request);
    expect(await status(priya, request)).toBe('closed');
    await vouch(sam, request, leo);
    expect((await item(sam, request))?.targets?.map((t) => t.status)).toEqual(['waiting', 'waiting']);
    expect(await item(leo, request)).toBeUndefined();
    expect(await kinds(leo, request)).toEqual([]);
    expect(await refusal(leo, 'respond_to_intro', { p_request: request, p_accept: true })).toEqual({ message: 'not_allowed', hint: null });
    expect(await kinds(sam, request)).toEqual(['intro_request']);
  });

  it('before a vouch every ending by the asker looks the same: the card closes', async () => {
    const seen = new Set<string>();
    for (const end of ['Agrim stops waiting', 'Agrim blocks Sam', 'Agrim removes Sam', 'Agrim is suspended']) {
      const w = await world();
      const request = await ask(w.agrim, w.sam);
      await endings[end](w, request);
      seen.add(await everything(w.sam, request, w));
      expect(await refusal(w.sam, 'pass_on_request', { p_request: request })).toEqual({ message: 'not_allowed', hint: 'too_late' });
      await expectApiError(vouch(w.sam, request, w.priya), 'too_late');
      await expectApiError(w.sam.api.getVouchCandidates(request), 'too_late');
    }
    expect([...seen]).toHaveLength(1);
    expect([...seen][0]).toContain('"status": "closed"');
  });
});

describe('the clock', () => {
  it('the connector answers until day 4, a target until day 7', async () => {
    const { agrim, sam, priya, others: [leo] } = await world(['Leo']);
    const [late, picked] = [await ask(agrim, sam, 'One'), await ask(agrim, sam, 'Two')];
    await ageRequest(late, 3.99);
    expect(await item(sam, late)).toMatchObject({ status: 'needs_answer', can_add: false, targets: [] });
    await ageRequest(late, 0.02);
    expect(await item(sam, late)).toMatchObject({ status: 'closed', outcome: null });
    expect(await status(agrim, late)).toBe('waiting');
    await expectApiError(sam.api.getVouchCandidates(late), 'too_late');
    await expectApiError(vouch(sam, late, priya), 'too_late');
    await expectApiError(sam.api.passOnRequest(late), 'too_late');
    await expectApiError(sam.api.helpDirectly({ request_id: late }), 'too_late');

    await ageRequest(picked, 3.9);
    await vouch(sam, picked, priya, leo);
    await ageRequest(picked, 3);
    expect(await item(priya, picked)).toMatchObject({ status: 'needs_answer', helped: false, can_add: false });
    const mine = (await item(priya, picked))!;
    expect(mine.answer_by).toBe(mine.closes_at);
    expect(Date.parse(mine.closes_at) - Date.now()).toBeGreaterThan(0.09 * DAY);
    expect((await priya.api.respondToIntro(picked, true)).conversation_id).not.toBeNull();
    expect(await status(agrim, picked)).toBe('accepted');
    await ageRequest(picked, 0.2);
    expect(await status(leo, picked)).toBe('closed');
    for (const yes of [true, false]) await expectApiError(leo.api.respondToIntro(picked, yes), 'too_late');
  });

  it('until day 4 the connector can add someone, three in all, also after a yes', async () => {
    const { agrim, sam, priya, others: [leo, mia, noah] } = await world(['Leo', 'Mia', 'Noah']);
    const request = await ask(agrim, sam);
    await vouch(sam, request, priya);
    await expectApiError(vouch(sam, request, priya), 'not_allowed');
    await priya.api.respondToIntro(request, true);
    expect(await item(sam, request)).toMatchObject({ status: 'accepted', can_add: true });
    await ageRequest(request, 3.9);
    await expectApiError(vouch(sam, request, leo, mia, noah), 'not_allowed');
    await vouch(sam, request, leo);
    await vouch(sam, request, mia);
    const shown = (await item(sam, request))!;
    expect(shown.can_add).toBe(false);
    expect(shown.targets?.map((t) => [t.person.first_name, t.status])).toEqual([['Priya', 'accepted'], ['Leo', 'waiting'], ['Mia', 'waiting']]);
    expect(shown.target?.id).toBe(priya.id);
    await expectApiError(vouch(sam, request, noah), 'not_allowed');
    await expectApiError(sam.api.getVouchCandidates(request), 'not_allowed');
    expect((await mia.api.respondToIntro(request, true)).conversation_id).not.toBeNull();
    expect((await item(agrim, request))?.target?.id).toBe(mia.id);
  });

  it('after day 4 nobody can be added; the same vouch sent again is not "late"', async () => {
    const { agrim, sam, priya, others: [leo] } = await world(['Leo']);
    const request = await ask(agrim, sam);
    await vouch(sam, request, priya);
    await ageRequest(request, 4.01);
    expect((await item(sam, request))?.can_add).toBe(false);
    await expectApiError(vouch(sam, request, leo), 'too_late');
    await expectApiError(sam.api.getVouchCandidates(request), 'too_late');
    await expectApiError(vouch(sam, request, priya), 'not_allowed');
  });

  it('an answer given already is never called late', async () => {
    const { agrim, sam, priya } = await world();
    const [passed, answered] = [await ask(agrim, sam, 'One'), await ask(agrim, sam, 'Two')];
    await sam.api.passOnRequest(passed);
    await expectApiError(sam.api.passOnRequest(passed), 'not_allowed');
    await expectApiError(vouch(sam, passed, priya), 'not_allowed');
    await vouch(sam, answered, priya);
    await expectApiError(sam.api.passOnRequest(answered), 'not_allowed');
    await expectApiError(sam.api.helpDirectly({ request_id: answered }), 'not_allowed');
    await priya.api.respondToIntro(answered, false);
    await expectApiError(priya.api.respondToIntro(answered, true), 'not_allowed');
    // Nor someone else's ask, nor one that never was.
    await expectApiError(priya.api.passOnRequest(passed), 'not_allowed');
    await expectApiError(priya.api.passOnRequest(uuid()), 'not_allowed');
  });

  // Except a block by the asker: nothing shows it before a yes (people-safety.test.ts).
  it('a target learns at once when it ended, never why', async () => {
    const seen = new Set<string>();
    const ends: ((w: World, id: string) => Promise<unknown>)[] = [
      (w, id) => w.agrim.api.cancelIntroRequest(id),
      (w) => w.agrim.api.blockUser(w.sam.id),
      (w) => w.sam.api.blockUser(w.agrim.id),
      (w) => w.sam.api.removeConnection(w.priya.id, false),
    ];
    for (const end of ends) {
      const w = await world();
      const request = await ask(w.agrim, w.sam);
      await vouch(w.sam, request, w.priya);
      await end(w, request);
      const { id: _id, ...shown } = (await item(w.priya, request))!;
      seen.add(JSON.stringify({ ...shown, requester: 0, mutual: 0, target: 0, vouched_at: 0, answer_by: 0, closes_at: 0 }));
      expect(await refusal(w.priya, 'respond_to_intro', { p_request: request, p_accept: true })).toEqual({ message: 'not_allowed', hint: 'too_late' });
    }
    expect([...seen]).toHaveLength(1);
  });
});

describe('asking again', () => {
  it('other words never return an old ask; the same words and tags do', async () => {
    const { agrim, sam, priya } = await world();
    const limited = await createUser('Lin', { askLimits: true });
    await meet(sam, limited);
    const first = await ask(limited, sam, 'A designer for a logo?');
    expect(await ask(limited, sam, '  A designer for a logo? ')).toBe(first);
    await expectApiError(ask(limited, sam, 'A lawyer?'), 'ask_open');
    await expectApiError(ask(limited, sam, 'A designer for a logo?', ['branding']), 'ask_open');
    // An ask that ended unseen still counts, and still answers a retry.
    await sam.api.passOnRequest(first);
    await expectApiError(ask(limited, sam, 'A lawyer?'), 'ask_open');
    expect(await ask(limited, sam, 'A designer for a logo?')).toBe(first);
    expect((await limited.api.getAskStatus()).mutuals).toMatchObject([{ mutual_id: sam.id, open_request_id: first }]);

    // Agrim has no limits: other words make another ask.
    const [one, two] = [await ask(agrim, sam, 'One'), await ask(agrim, sam, 'Two')];
    expect(two).not.toBe(one);
    await vouch(sam, one, priya);
    expect(await ask(agrim, sam, 'One')).toBe(one);
  });

  it('asks that ended unseen fill the five, and stopping one makes room', async () => {
    const lin = await createUser('Lin', { askLimits: true });
    const people = await Promise.all(['Ana', 'Ben', 'Cleo', 'Dev', 'Eve', 'Finn'].map((n) => createUser(n)));
    for (const p of people) await meet(p, lin);
    const asks: string[] = [];
    for (const p of people.slice(0, 5)) asks.push(await ask(lin, p));
    await people[0].api.passOnRequest(asks[0]);
    await people[1].api.blockUser(lin.id);
    expect(await lin.api.getAskStatus()).toMatchObject({ open_count: 5 });
    await expectApiError(ask(lin, people[5]), 'ask_open_limit');
    await lin.api.cancelIntroRequest(asks[0]);
    expect(await lin.api.getAskStatus()).toMatchObject({ open_count: 4 });
    await ask(lin, people[5]);
  });
});

describe('"I can help"', () => {
  it('ends the ask as helped and opens their direct chat with the ask at the top', async () => {
    const { agrim, sam, priya } = await world();
    const request = await ask(agrim, sam, 'Someone who can look at my landing page?');
    const { conversation_id } = await sam.api.helpDirectly({ request_id: request, note: '  Send me the link. ' });
    expect(conversation_id).toBe(await agrim.api.openDirectChat(sam.id));

    for (const user of [agrim, sam]) {
      const [note, line] = await user.api.listMessages(conversation_id);
      expect(line).toMatchObject({ kind: 'intro', sender_id: agrim.id, body: 'Someone who can look at my landing page?' });
      expect(note).toMatchObject({ kind: 'text', sender_id: sam.id, body: 'Send me the link.' });
      expect(await item(user, request)).toMatchObject({
        status: 'accepted', helped: true, can_add: false, conversation_id, target: null, vouch_note: null, outcome: null,
      });
    }
    expect((await item(sam, request))?.targets).toEqual([]);
    expect((await sam.api.getChats())[0]).toMatchObject({ id: conversation_id, unread: false });
    expect((await agrim.api.getChats())[0]).toMatchObject({ id: conversation_id, unread: true });
    expect(await kinds(agrim, request)).toEqual(['intro_helped']);
    expect(await kinds(sam, request)).toEqual(['intro_request']);
    expect((await agrim.api.exportMyData()).asks).toMatchObject([{ status: 'accepted', helped: true, introduced_to: null }]);
    expect((await agrim.api.getAskStatus()).open_count).toBe(0);

    // It is over: no second answer, no cancel, nobody to introduce.
    await expectApiError(sam.api.helpDirectly({ request_id: request }), 'not_allowed');
    await expectApiError(sam.api.passOnRequest(request), 'not_allowed');
    await expectApiError(vouch(sam, request, priya), 'not_allowed');
    await expectApiError(sam.api.getVouchCandidates(request), 'not_allowed');
    await expectApiError(agrim.api.cancelIntroRequest(request), 'not_allowed');
    await ageRequest(request, 8);
    expect((await agrim.api.getPastRequests()).map((r) => r.id)).toEqual([request]);
  });

  it('goes without a line, keeps the length and word rules, and changes nothing when refused', async () => {
    const { agrim, sam } = await world();
    const request = await ask(agrim, sam);
    await expectApiError(sam.api.helpDirectly({ request_id: request, note: 'x'.repeat(501) }), 'invalid_input');
    await expectApiError(sam.api.helpDirectly({ request_id: request, note: 'I will kill you' }), 'text_not_allowed');
    expect(await status(sam, request)).toBe('needs_answer');
    expect(await agrim.api.getChats()).toEqual([]);
    const { conversation_id } = await sam.api.helpDirectly({ request_id: request });
    expect((await agrim.api.listMessages(conversation_id)).map((m) => m.kind)).toEqual(['intro']);
  });

  it('only the person asked can, and only before a vouch', async () => {
    const { agrim, sam, priya } = await world();
    const request = await ask(agrim, sam);
    for (const user of [agrim, priya]) await expectApiError(user.api.helpDirectly({ request_id: request }), 'not_allowed');
    await vouch(sam, request, priya);
    await expectApiError(sam.api.helpDirectly({ request_id: request }), 'not_allowed');
    await agrim.api.cancelIntroRequest(request);
    const second = await ask(agrim, sam, 'Another');
    await agrim.api.cancelIntroRequest(second);
    await expectApiError(sam.api.helpDirectly({ request_id: second }), 'too_late');
  });

  it('what else is unread in the chat stays unread', async () => {
    const { agrim, sam } = await world();
    const chat = await agrim.api.openDirectChat(sam.id);
    await agrim.api.sendMessage({ conversation_id: chat, body: 'Hello', client_id: uuid() });
    const request = await ask(agrim, sam);
    expect((await sam.api.helpDirectly({ request_id: request })).conversation_id).toBe(chat);
    expect((await sam.api.getChats())[0].unread).toBe(true);
  });

  it('without a line the chat still reads as new for the asker, until they open it, and never for the helper', async () => {
    const { agrim, sam } = await world();
    const digest = async (user: TestUser) => (await user.api.getVersions()).chats;
    const row = async (user: TestUser) => (await user.api.getChats())[0];
    const chat = await agrim.api.openDirectChat(sam.id);
    for (const user of [agrim, sam]) await user.api.markRead(chat);
    const before = { agrim: await digest(agrim), sam: await digest(sam) };

    expect((await sam.api.helpDirectly({ request_id: await ask(agrim, sam) })).conversation_id).toBe(chat);
    expect(await row(agrim)).toMatchObject({ id: chat, unread: true });
    expect(await row(sam)).toMatchObject({ id: chat, unread: false });
    const told = await digest(agrim);
    expect(told).not.toBe(before.agrim);
    expect(await digest(sam)).not.toBe(before.sam); // A new line, not an unread one.

    await agrim.api.markRead(chat);
    expect((await row(agrim)).unread).toBe(false);
    expect(await digest(agrim)).not.toBe(told);
    // My own words stay read, also after it.
    await agrim.api.sendMessage({ conversation_id: chat, body: 'Thank you', client_id: uuid() });
    expect((await row(agrim)).unread).toBe(false);

    // The next one is new again, and the chat can be deleted while it is.
    const again = await ask(agrim, sam, 'Something else');
    await sam.api.helpDirectly({ request_id: again });
    expect((await row(agrim)).unread).toBe(true);
    await agrim.api.deleteConversation(chat);
    expect(await agrim.api.getChats()).toEqual([]);
  });

  it('a help I have not seen stays new when I help them in the same chat', async () => {
    const { agrim, sam } = await world();
    const { conversation_id } = await sam.api.helpDirectly({ request_id: await ask(agrim, sam) });
    const back = await ask(sam, agrim, 'Do you know a printer?');
    expect((await agrim.api.helpDirectly({ request_id: back })).conversation_id).toBe(conversation_id);
    for (const user of [agrim, sam]) expect((await user.api.getChats())[0]).toMatchObject({ unread: true });
  });

  it('one push for the asker, none for the helper', async () => {
    const { agrim, sam } = await world();
    for (const user of [agrim, sam]) await user.api.registerPushToken(`ExponentPushToken[${randomBytes(16).toString('hex')}]`, 'ios');
    const waiting = async (user: TestUser) => (await sql<{ kind: string }>(`
      select coalesce(n.kind, 'message') as kind from private.push_outbox o
      left join public.notifications n on n.id = o.notification_id where o.user_id = $1 order by o.id`, [user.id])).map((r) => r.kind);
    const request = await ask(agrim, sam);
    expect(await waiting(sam)).toEqual(['intro_request']);
    const { conversation_id } = await sam.api.helpDirectly({ request_id: request, note: 'Send me the link.' });
    expect(await waiting(agrim)).toEqual(['intro_helped']);
    expect(await waiting(sam)).toEqual(['intro_request']);
    // The next line in the chat pushes as any message does.
    await sam.api.sendMessage({ conversation_id, body: 'And a logo?', client_id: uuid() });
    expect(await waiting(agrim)).toEqual(['intro_helped', 'message']);

    // Without a line the push is the same one, beside a chat that reads as new.
    await sql('delete from private.push_outbox where user_id = $1', [agrim.id]);
    await agrim.api.markRead(conversation_id);
    await sam.api.helpDirectly({ request_id: await ask(agrim, sam, 'A second pair of eyes?') });
    expect((await agrim.api.getChats())[0].unread).toBe(true);
    expect(await waiting(agrim)).toEqual(['intro_helped']);

    // Introductions off: the line still arrives as a message.
    await agrim.api.setNotificationSettings({ introductions: false });
    await sql('delete from private.push_outbox where user_id = $1', [agrim.id]);
    await agrim.api.markRead(conversation_id);
    await sam.api.helpDirectly({ request_id: await ask(agrim, sam, 'Something else'), note: 'Sure.' });
    expect(await waiting(agrim)).toEqual(['message']);
  });
});

describe('whom to introduce', () => {
  it('everyone met, matches first, with my own line; no hint about anyone', async () => {
    const { agrim, sam, priya, others: [leo, mia, omar] } = await world(['Leo', 'Mia', 'Omar']);
    const nora = await createUser('Nora', { tags: ['design'] });
    await meet(nora, agrim);
    await agrim.api.submitVouch({
      request_id: await ask(sam, agrim, 'Who knows Nora?'),
      targets: [{ target_id: nora.id, note: NOTE }],
    });
    const [{ id: intro }] = await nora.api.getInbox();
    await nora.api.respondToIntro(intro, true);
    await sam.api.setNote(leo.id, 'Met at the ferry. Knows every printer in town.');
    await knowEachOther(leo, agrim);
    await mia.api.blockUser(agrim.id);
    await sam.api.blockUser(omar.id);

    const request = await ask(agrim, sam);
    const list = await sam.api.getVouchCandidates(request);
    expect(list.map((c) => [c.first_name, c.match])).toEqual([['Priya', true], ['Mia', false], ['Leo', false]]);
    expect(list[0]).toMatchObject({ id: priya.id, tags: ['design'], matched_tags: ['design'], note: null });
    expect(list.find((c) => c.id === leo.id)?.note).toBe('Met at the ferry. Knows every printer in town.');
    expect(Object.keys(list[1]).sort()).toEqual(['avatar', 'first_name', 'id', 'match', 'matched_tags', 'note', 'tags']);

    // Not in the list, not accepted: the asker, me, an introduced contact, someone I blocked, a stranger.
    const stranger = await createUser('Stranger');
    for (const person of [agrim, sam, nora, omar, stranger]) await expectApiError(vouch(sam, request, person), 'not_allowed');
    await expectApiError(vouch(sam, request, priya, stranger), 'not_allowed');
    expect(await status(sam, request)).toBe('needs_answer');
  });

  it('two people who know each other just get the chat', async () => {
    const { agrim, sam, priya } = await world();
    await knowEachOther(agrim, priya);
    const request = await ask(agrim, sam);
    await vouch(sam, request, priya);
    const { conversation_id } = await priya.api.respondToIntro(request, true);
    expect((await agrim.api.getChat(conversation_id!)).members.map((m) => m.first_name).sort()).toEqual(['Priya', 'Sam']);
    expect(await agrim.api.getProfile(priya.id)).toMatchObject({ kind: 'met' });
  });

  it('a yes tells the asker and, in its own kind, the connector', async () => {
    const { agrim, sam, priya } = await world();
    const live: AppNotification[] = [];
    const stop = await sam.api.realtime.onNotification((n) => live.push(n));
    const request = await ask(agrim, sam);
    await vouch(sam, request, priya);
    const { conversation_id } = await priya.api.respondToIntro(request, true);
    const told = await waitFor(() => live.find((n) => n.kind === 'intro_opened'), 15_000);
    await stop();
    expect(told).toMatchObject({ request_id: request, conversation_id, actor_id: null });
    expect(await kinds(sam, request)).toEqual(['intro_request', 'intro_opened']);
    expect(await kinds(agrim, request)).toEqual(['intro_accepted']);
    expect(await kinds(priya, request)).toEqual(['intro_vouched']);
  });

  it('build 1 still vouches for one person', async () => {
    const { agrim, sam, priya } = await world();
    const request = await ask(agrim, sam);
    expect(await refusal(sam, 'submit_vouch', { p_request: request, p_target: priya.id, p_note: NOTE })).toBeNull();
    expect(await status(priya, request)).toBe('needs_answer');
  });
});

describe('one reminder', () => {
  const remind = () => sql('select private.send_answer_reminders()');
  const reminded = async (user: TestUser) => (await user.api.listNotifications({ limit: 100 })).filter((n) => n.kind === 'answer_reminder').length;
  /** A time zone where it is this hour of the day now. */
  const zoneAt = (hour: number) => {
    const offset = ((hour - new Date().getUTCHours() + 36) % 24) - 12;
    return offset === 0 ? 'UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
  };

  it('to whoever holds the ask, in the last 24 hours of their own time, once, never to the asker', async () => {
    const { agrim, sam, priya } = await world();
    for (const user of [agrim, sam, priya]) await user.api.setTimeZone(zoneAt(12));
    const request = await ask(agrim, sam);
    await ageRequest(request, 2.99);
    await remind();
    expect(await reminded(sam)).toBe(0);
    await ageRequest(request, 0.02);
    await remind();
    await remind();
    expect(await reminded(sam)).toBe(1);
    await vouch(sam, request, priya);
    await ageRequest(request, 2.98);
    await remind();
    expect(await reminded(priya)).toBe(0);
    await ageRequest(request, 0.02);
    await remind();
    await remind();
    expect([await reminded(agrim), await reminded(sam), await reminded(priya)]).toEqual([0, 1, 1]);
  });

  it('not to someone who answered, nor for an ask that is over', async () => {
    const { agrim, sam, priya, others: [leo] } = await world(['Leo']);
    for (const user of [sam, priya, leo]) await user.api.setTimeZone(zoneAt(12));
    const [passed, stopped, picked] = [await ask(agrim, sam, 'One'), await ask(agrim, sam, 'Two'), await ask(agrim, sam, 'Three')];
    await sam.api.passOnRequest(passed);
    await agrim.api.cancelIntroRequest(stopped);
    await vouch(sam, picked, priya, leo);
    await priya.api.respondToIntro(picked, false);
    for (const id of [passed, stopped, picked]) await ageRequest(id, 3.5);
    await remind();
    expect(await reminded(sam)).toBe(0);
    await ageRequest(picked, 3);
    await remind();
    expect([await reminded(priya), await reminded(leo)]).toEqual([0, 1]);
    // Too late for anyone.
    const late = await ask(agrim, sam, 'Four');
    await ageRequest(late, 4.01);
    await remind();
    expect(await reminded(sam)).toBe(0);
  });

  it('between 9 and 20 where they are; not while reminders are off or paused', async () => {
    const { agrim, sam } = await world();
    const request = await ask(agrim, sam);
    await ageRequest(request, 3.1);
    for (const hour of [8, 20, 23, 3]) {
      await sam.api.setTimeZone(zoneAt(hour));
      await remind();
    }
    expect(await reminded(sam)).toBe(0);
    await sam.api.setTimeZone(zoneAt(9));
    await sam.api.setNotificationSettings({ reminders: false });
    await remind();
    await sam.api.setNotificationSettings({ reminders: true, paused_until: new Date(Date.now() + DAY).toISOString() });
    await remind();
    expect(await reminded(sam)).toBe(0);
    await sam.api.setNotificationSettings({ paused_until: null });
    await remind();
    expect(await reminded(sam)).toBe(1);
  });

  it('its push goes only while there is still something to answer', async () => {
    const { agrim, sam } = await world();
    await sam.api.registerPushToken(`ExponentPushToken[${randomBytes(16).toString('hex')}]`, 'android');
    await sam.api.setTimeZone(zoneAt(19));
    const request = await ask(agrim, sam);
    await ageRequest(request, 3.1);
    await remind();
    const allowed = async () => (await sql<{ ok: boolean }>(`
      select private.push_allowed(o.user_id, o.notification_id, null) as ok from private.push_outbox o
      join public.notifications n on n.id = o.notification_id
      where o.user_id = $1 and n.kind = 'answer_reminder'`, [sam.id])).map((r) => r.ok);
    expect(await allowed()).toEqual([true]);
    await ageRequest(request, 1);
    expect(await allowed()).toEqual([false]);
    await ageRequest(request, -1);
    await sam.api.passOnRequest(request);
    expect(await allowed()).toEqual([false]);
  });

  it('the time zone: a real name, mine alone, in my download', async () => {
    const [mia, noah] = [await createUser('Mia'), await createUser('Noah')];
    await meet(mia, noah);
    for (const zone of ['Europe/Berlin', 'America/Argentina/Buenos_Aires', 'Asia/Kolkata', 'Etc/GMT+3', 'UTC']) await mia.api.setTimeZone(zone);
    await mia.api.setTimeZone('Europe/Berlin');
    for (const bad of ['', 'Mars/Base', "UTC'; drop", '../etc/passwd', 'x'.repeat(65)]) await expectApiError(mia.api.setTimeZone(bad), 'invalid_input');
    expect((await mia.api.exportMyData()).settings.time_zone).toBe('Europe/Berlin');
    expect(JSON.stringify([await noah.api.getProfile(mia.id), await noah.api.getNetwork(), await noah.api.exportMyData()])).not.toContain('Berlin');
    const { error } = await (noah.client as unknown as SupabaseClient).from('profiles').select('time_zone');
    expect(error?.code).toBe('42501');
  });
});

describe('at the same moment', () => {
  const settle = async (...calls: Promise<unknown>[]) =>
    (await Promise.allSettled(calls)).map((r) => (r.status === 'fulfilled' ? 'ok' : (r.reason as { code: string }).code));

  it('of three answers one counts', async () => {
    for (let i = 0; i < 6; i += 1) {
      const { agrim, sam, priya } = await world();
      const request = await ask(agrim, sam);
      const results = await settle(
        sam.api.helpDirectly({ request_id: request, note: 'I can.' }),
        vouch(sam, request, priya),
        sam.api.passOnRequest(request));
      expect(results.filter((r) => r === 'ok'), results.join()).toHaveLength(1);
      expect(results.filter((r) => r !== 'ok' && r !== 'not_allowed')).toEqual([]);
      const helped = (await item(agrim, request))?.helped;
      expect(helped).toBe(results[0] === 'ok');
      expect((await agrim.api.getChats()).length).toBe(helped ? 1 : 0);
    }
  });

  it('two phones adding people never pass three', async () => {
    const { agrim, sam, priya, others: [leo, mia, noah] } = await world(['Leo', 'Mia', 'Noah']);
    const request = await ask(agrim, sam);
    const results = await settle(vouch(sam, request, priya, leo), vouch(sam, request, mia, noah), vouch(sam, request, priya, leo));
    expect(results.sort()).toEqual(['not_allowed', 'not_allowed', 'ok']);
    expect((await item(sam, request))?.targets).toHaveLength(2);
  });

  it('a vouch and a block between the two people: nobody meets across a block', async () => {
    for (let i = 0; i < 8; i += 1) {
      const { agrim, sam, priya } = await world();
      const request = await ask(agrim, sam);
      const blocker = i % 2 ? agrim : priya;
      const other = i % 2 ? priya : agrim;
      expect(await settle(vouch(sam, request, priya), blocker.api.blockUser(other.id))).toEqual(['ok', 'ok']);
      const [{ status: kept }] = await sql<{ status: string }>('select status from public.intro_targets where request_id = $1', [request]);
      // A block by the one who asked shows nowhere, so the card may stand; a yes leads nowhere.
      expect(blocker === agrim ? ['held', 'pending'] : ['held', 'closed']).toContain(kept);
      expect(await status(sam, request)).toBe('waiting');
      await expect(priya.api.respondToIntro(request, true)).rejects.toMatchObject({ code: expect.stringMatching(/^(not_allowed|too_late)$/) });
      expect(await agrim.api.getChats()).toEqual([]);
    }
  });

  it('a yes and a cancel, a removal or a block: one of them wins, whole', async () => {
    for (const end of ['cancel', 'cancel', 'remove', 'remove', 'block', 'block']) {
      const { agrim, sam, priya } = await world();
      const request = await ask(agrim, sam);
      await vouch(sam, request, priya);
      const [yes] = await settle(
        priya.api.respondToIntro(request, true),
        end === 'cancel' ? agrim.api.cancelIntroRequest(request)
          : end === 'remove' ? agrim.api.removeConnection(sam.id, true) : agrim.api.blockUser(sam.id));
      const [row] = await sql<{ status: string; target: string; chats: string }>(`
        select r.status, t.status as target, (select count(*) from public.conversations c where c.request_id = r.id) as chats
        from public.intro_requests r join public.intro_targets t on t.request_id = r.id where r.id = $1`, [request]);
      expect(row).toEqual(yes === 'ok' ? { status: 'accepted', target: 'accepted', chats: '1' } : { status: 'closed', target: 'closed', chats: '0' });
      if (yes !== 'ok') expect(yes).toBe('too_late');
    }
  });
});

describe('gone', () => {
  it('a deleted account takes its asks, picks, copied words and reminders along', async () => {
    for (const gone of [0, 1]) {
      const { agrim, sam } = await world();
      await sam.api.setTimeZone('Asia/Tokyo');
      const mark = `mark${randomBytes(5).toString('hex')}`;
      const request = await ask(agrim, sam, mark);
      await sam.api.helpDirectly({ request_id: request, note: 'Sure.' });
      const [leaving, staying] = gone ? [sam, agrim] : [agrim, sam];
      await leaving.api.deleteAccount();
      expect(await staying.api.getInbox()).toEqual([]);
      expect(await staying.api.getChats()).toEqual([]);
      const left = await sql(`select 1 from public.messages where body = $1 union all select 1 from public.intro_requests where message = $1
        union all select 1 from public.notifications where request_id = $2`, [mark, request]);
      expect(left).toEqual([]);
    }
  });

  it('a pick who deletes their account leaves room for another', async () => {
    const { agrim, sam, priya, others: [leo, mia] } = await world(['Leo', 'Mia']);
    const request = await ask(agrim, sam);
    await vouch(sam, request, priya, leo, mia);
    expect((await item(sam, request))?.can_add).toBe(false);
    await leo.api.deleteAccount();
    const noah = await createUser('Noah');
    await meet(sam, noah);
    await vouch(sam, request, noah);
    expect((await item(sam, request))?.targets?.map((t) => t.person.first_name)).toEqual(['Priya', 'Mia', 'Noah']);
  });
});
