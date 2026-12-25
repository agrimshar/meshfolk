// Asking and meeting, after the review (supabase/migrations/20261224*: network, meeting, asking): how much a
// person can search, what a block may show, a link that arrives late, the wait after a yes, what is
// answered first, a closed ask on Network, and how two people met. The bump is in bump.test.ts.
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { env } from './helpers/env.ts';
import { ageRequest, createUser, expectApiError, introduce, meet, signedOut, sql, sqlNoTriggers, type TestUser, uuid } from './helpers/world.ts';

const people = (...names: string[]) => Promise.all(names.map((name) => createUser(name)));
/** A word that nothing else in the database holds. */
const newTag = () => `zq${randomBytes(6).toString('hex').replace(/\d/g, 'x')}`;
const ask = (from: TestUser, to: TestUser, message = 'Do you know someone?', tags: string[] = []) =>
  from.api.createIntroRequest({ mutual_id: to.id, message, tags });
const step = (user: TestUser) => user.api.getNextStep();

describe('how much one person can search', () => {
  const search = (user: TestUser) => user.api.searchNetwork({ text: 'chess' });
  const counts = async (user: TestUser) =>
    (await sql('select hour_searches, day_searches from private.search_counts where user_id = $1', [user.id]))[0];
  const later = (user: TestUser, by: string) =>
    sql('update private.search_counts set hour_from = hour_from - $2::interval, day_from = day_from - $2::interval where user_id = $1', [user.id, by]);

  it('120 in an hour, also when they all come at once; other people are not held up', async () => {
    const [ada, ben] = await people('Ada', 'Ben');
    const all = await Promise.allSettled(Array.from({ length: 130 }, () => search(ada)));
    expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(120);
    for (const r of all) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'rate_limited' });
    await expectApiError(search(ada), 'rate_limited');
    await search(ben);
    // A search that was refused does not count, so waiting always helps.
    expect(await counts(ada)).toEqual({ hour_searches: 120, day_searches: 120 });
    await later(ada, '59 minutes');
    await expectApiError(search(ada), 'rate_limited');
    await later(ada, '1 minute');
    await search(ada);
    expect(await counts(ada)).toEqual({ hour_searches: 1, day_searches: 121 });
  });

  it('500 in a day', async () => {
    const ada = await createUser('Ada');
    await search(ada);
    await sql('update private.search_counts set day_searches = 499 where user_id = $1', [ada.id]);
    await search(ada);
    await expectApiError(search(ada), 'rate_limited');
    await later(ada, '23 hours');
    await expectApiError(search(ada), 'rate_limited');
    await later(ada, '1 hour');
    await search(ada);
    expect(await counts(ada)).toEqual({ hour_searches: 1, day_searches: 1 });
  });

  it('keeps two numbers, and no word of what was searched for', async () => {
    const columns = await sql<{ name: string }>(
      `select column_name as name from information_schema.columns where table_schema = 'private' and table_name = 'search_counts' order by 1`);
    expect(columns.map((c) => c.name)).toEqual(['day_from', 'day_searches', 'hour_from', 'hour_searches', 'user_id']);
  });

  it('the first 12 words that mean something count, in the order they were written', async () => {
    const [ada, kim] = await people('Ada', 'Kim');
    await kim.api.updateProfile({ tags: ['falconry'] });
    await meet(kim, ada);
    const words = 'zebra yacht xylophone walrus violin umbrella tulip saffron rocket quartz pepper';
    const finds = async (text: string) => (await ada.api.searchNetwork({ text })).direct.length;
    expect(await finds(`${words} falconry`)).toBe(1);
    expect(await finds(`${words} orchid falconry`)).toBe(0);
    // Small words, and the same word again, take no place.
    expect(await finds(`Hi, I need help from someone who knows ${words}, rocket, or anything about falconry`)).toBe(1);
    // "well-known" is its two parts.
    await kim.api.updateProfile({ tags: ['angel-investing'] });
    expect(await finds('angel-investing')).toBe(1);
    expect(await finds('investing')).toBe(1);
  });
});

describe('a block shows nowhere', () => {
  it('search: whoever blocked me counts like whoever removed me; whom I blocked does not count', async () => {
    const tag = newTag();
    const [kim, xavi, yan] = await people('Kim', 'Xavi', 'Yan');
    await xavi.api.updateProfile({ tags: [tag] });
    for (const contact of [xavi, yan]) await meet(contact, kim);
    await meet(xavi, yan);
    const seen = async () => (await yan.api.searchNetwork({ text: tag })).through.map((t) => [t.mutual.id, t.count]);

    await xavi.api.removeConnection(yan.id, true);
    const removed = await seen();
    expect(removed).toEqual([[kim.id, 1]]);
    await meet(xavi, yan);
    expect(await seen()).toEqual([]);
    await xavi.api.blockUser(yan.id);
    expect(await seen()).toEqual(removed);

    await yan.api.blockUser(xavi.id);
    expect(await seen()).toEqual([]);
  });

  it('a link: signed in or not, the code answers the same, and the owner never hears of it', async () => {
    const [xavi, yan] = await people('Xavi', 'Yan');
    await xavi.api.blockUser(yan.id);
    const { token } = await xavi.api.createQrToken();
    const { claim } = await yan.api.claimQrToken(token);
    expect(claim).toMatch(/^[0-9a-f]{64}$/);
    // Used up, as it would be for anybody else.
    await expectApiError(signedOut().api.claimQrToken(token), 'not_allowed');
    expect(await yan.api.askToConnect(claim)).toEqual({ status: 'asked' });
    expect(await xavi.api.getLinkAsks()).toEqual([]);
    expect((await xavi.api.listNotifications()).map((n) => n.kind)).toEqual(['code_held']);
    expect(await yan.api.myLinkAsk()).toMatchObject({ status: 'asked' });
  });

  it('a scan: a code whose owner blocked me, one that is used up and my own are refused with the same bytes', async () => {
    const [xavi, yan, zoe] = await people('Xavi', 'Yan', 'Zoe');
    await xavi.api.blockUser(yan.id);
    const bearer = (await yan.client.auth.getSession()).data.session!.access_token;
    const scan = async (token: string) => {
      const answer = await fetch(`${env.apiUrl}/rest/v1/rpc/redeem_qr_token`, {
        method: 'POST',
        headers: { apikey: env.anonKey, authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_token: token }),
      });
      const headers = [...answer.headers].filter(([name]) => name !== 'date' && !name.includes('latency'));
      return { status: answer.status, headers, body: await answer.text() };
    };
    const used = await zoe.api.createQrToken();
    await xavi.api.redeemQrToken(used.token);
    const refused = await scan(used.token);
    expect(refused).toMatchObject({ status: 400, body: expect.stringContaining('not_allowed') });

    const { token } = await xavi.api.createQrToken();
    expect(await scan(token)).toEqual(refused);
    expect(await scan((await yan.api.createQrToken()).token)).toEqual(refused);
    expect(await scan('x'.repeat(43))).toEqual(refused);
    // The code is gone now, so nothing else can tell either: no link and no other phone.
    await expectApiError(yan.api.claimQrToken(token), 'not_allowed');
    await expectApiError(zoe.api.redeemQrToken(token), 'not_allowed');
    expect((await xavi.api.listNotifications()).map((n) => [n.kind, n.actor_id]).sort()).toEqual([['code_held', null], ['connected', zoe.id]]);
  });

  it('the card of an introduction made for me stands as long as my Inbox says that it waits', async () => {
    for (const how of ['removeConnection', 'blockUser'] as const) {
      const [ria, kim, tom] = await people('Ria', 'Kim', 'Tom');
      for (const contact of [ria, tom]) await meet(contact, kim);
      await meet(ria, tom);
      const id = await ask(ria, kim);
      await kim.api.submitVouch({ request_id: id, targets: [{ target_id: tom.id, note: 'Ria is kind.' }] });
      const card = { kind: 'answer_offer', ref: id, person: { id: kim.id } };
      expect(await step(tom)).toMatchObject(card);
      await (how === 'blockUser' ? ria.api.blockUser(tom.id) : ria.api.removeConnection(tom.id, true));
      expect((await tom.api.getInbox()).map((r) => r.status), how).toEqual(['needs_answer']);
      expect(await step(tom), how).toMatchObject(card);
    }
  });

  it('topics: nothing any more, and the same nothing for a connection, a stranger and nobody', async () => {
    const [ada, hub, stranger] = await people('Ada', 'Hub', 'Stranger');
    await meet(hub, ada);
    for (let i = 0; i < 5; i += 1) await meet(await createUser('Far', { tags: ['law'] }), hub);
    for (const id of [hub.id, stranger.id, uuid()]) expect((await ada.client.rpc('get_ask_topics', { p_mutual: id })).data).toEqual([]);
  });
});

describe('a link that takes its time', () => {
  const age = (owner: TestUser, seconds: number) => sql(
    `update public.qr_tokens set created_at = created_at - $2::float8 * interval '1 second', expires_at = expires_at - $2::float8 * interval '1 second'
     where user_id = $1`, [owner.id, seconds]);

  it('works for 3 minutes, also when a newer code stands on the screen; the scanner keeps to 60 seconds', async () => {
    const [ada, ben] = await people('Ada', 'Ben');
    const { token } = await ada.api.createQrToken();
    await age(ada, 61);
    await ada.api.createQrToken();
    await expectApiError(ben.api.redeemQrToken(token), 'not_allowed');
    await age(ada, 114);
    expect((await signedOut().api.claimQrToken(token)).claim).toMatch(/^[0-9a-f]{64}$/);
    // Once is still once.
    await expectApiError(signedOut().api.claimQrToken(token), 'not_allowed');
  });

  it('and not a second longer', async () => {
    const ada = await createUser('Ada');
    const { token } = await ada.api.createQrToken();
    await age(ada, 181);
    await expectApiError(signedOut().api.claimQrToken(token), 'not_allowed');
  });

  it('a claim connects nobody: it still takes the yes of the person who showed the code', async () => {
    const [ada, ben] = await people('Ada', 'Ben');
    const { token } = await ada.api.createQrToken();
    await age(ada, 170);
    const { claim } = await ben.api.claimQrToken(token);
    await ben.api.askToConnect(claim);
    expect(await ben.api.getNetwork()).toEqual([]);
    expect(await ada.api.getLinkAsks()).toMatchObject([{ first_name: 'Ben' }]);
  });
});

describe('the 12 hours between two asks', () => {
  async function world() {
    const ada = await createUser('Ada', { askLimits: true });
    const [sam, tia] = await people('Sam', 'Tia');
    for (const contact of [ada, tia]) await meet(contact, sam);
    const wait = async () => (await ada.api.getAskStatus()).mutuals;
    return { ada, sam, tia, wait };
  }

  it('end with "I can help"', async () => {
    const { ada, sam, wait } = await world();
    const first = await ask(ada, sam, 'Could you look at my deck?');
    expect(await wait()).toMatchObject([{ mutual_id: sam.id, open_request_id: first }]);
    await sam.api.helpDirectly({ request_id: first, note: 'Send it over.' });
    expect(await wait()).toEqual([]);
    const second = await ask(ada, sam, 'And one more thing');
    // The next one has a wait of its own.
    await ada.api.cancelIntroRequest(second);
    expect(await wait()).toMatchObject([{ mutual_id: sam.id, open_request_id: null, cooldown_until: expect.any(String) }]);
    await expectApiError(ask(ada, sam, 'A third'), 'ask_cooldown');
  });

  it('end with an introduction, when it opens and not before', async () => {
    const { ada, sam, tia, wait } = await world();
    const first = await ask(ada, sam);
    await sam.api.submitVouch({ request_id: first, targets: [{ target_id: tia.id, note: 'Ada is kind.' }] });
    await expectApiError(ask(ada, sam, 'Another'), 'ask_open');
    await tia.api.respondToIntro(first, true);
    expect(await wait()).toEqual([]);
    await ask(ada, sam, 'Another');
  });

  it('stay whole after everything else: a pass, a no, a block and silence read the same', async () => {
    const seen = [];
    for (const ending of ['silence', 'pass', 'no', 'block'] as const) {
      const { ada, sam, tia, wait } = await world();
      const id = await ask(ada, sam);
      if (ending === 'pass') await sam.api.passOnRequest(id);
      if (ending === 'no') {
        await sam.api.submitVouch({ request_id: id, targets: [{ target_id: tia.id, note: 'Ada is kind.' }] });
        await tia.api.respondToIntro(id, false);
      }
      if (ending === 'block') await sam.api.blockUser(ada.id);
      const [entry] = await wait();
      const hours = (Date.parse(entry!.cooldown_until!) - Date.now()) / 3_600_000;
      expect(hours, ending).toBeGreaterThan(11.9);
      const again = await ask(ada, sam, 'Another').catch((e: { code: string }) => e.code);
      seen.push([entry!.open_request_id === id, again]);
    }
    expect(seen).toEqual(Array.from({ length: 4 }, () => [true, 'ask_open']));
  });
});

describe('what needs my answer', () => {
  it('stands in the order in which it closes, before everything else', async () => {
    const [ada, sam, kim, leo, tia] = await people('Ada', 'Sam', 'Kim', 'Leo', 'Tia');
    for (const contact of [ada, kim, leo, tia]) await meet(contact, sam);
    // Asks to Sam: a new one, one that closes tomorrow, one in between.
    const fresh = await ask(ada, sam);
    const last = await ask(kim, sam);
    const middle = await ask(leo, sam);
    await ageRequest(last, 3);
    await ageRequest(middle, 1);
    // An introduction to Sam, sent before all of them, has until day 7.
    await meet(tia, ada);
    const offered = await ask(tia, ada);
    await ada.api.submitVouch({ request_id: offered, targets: [{ target_id: sam.id, note: 'Tia is kind.' }] });
    await ageRequest(offered, 3.5);
    // What Sam sent himself waits, however new it is.
    const mine = await ask(sam, ada);
    expect((await sam.api.getInbox()).map((r) => r.id)).toEqual([last, middle, offered, fresh, mine]);
    // The card on Network names the same one first.
    expect(await step(sam)).toMatchObject({ kind: 'answer_ask', ref: last });
  });

  it('the rest stays newest first', async () => {
    const [ada, sam, kim] = await people('Ada', 'Sam', 'Kim');
    for (const contact of [sam, kim]) await meet(contact, ada);
    const older = await ask(ada, sam);
    const newer = await ask(ada, kim);
    await ageRequest(older, 2);
    expect((await ada.api.getInbox()).map((r) => r.id)).toEqual([newer, older]);
  });
});

describe('my ask has closed', () => {
  const card = (id: string, message = 'Do you know someone?', tags: string[] = []) => ({ kind: 'ask_closed', ref: id, message, tags });

  it('the same card at the same moment, whatever ended the ask', async () => {
    const endings: Record<string, (id: string, sam: TestUser, tia: TestUser, ada: TestUser) => Promise<unknown>> = {
      silence: async () => {},
      pass: (id, sam) => sam.api.passOnRequest(id),
      no: async (id, sam, tia) => {
        await sam.api.submitVouch({ request_id: id, targets: [{ target_id: tia.id, note: 'Ada is kind.' }] });
        await tia.api.respondToIntro(id, false);
      },
      'no answer from the one who was picked': (id, sam, tia) =>
        sam.api.submitVouch({ request_id: id, targets: [{ target_id: tia.id, note: 'Ada is kind.' }] }),
      'picked someone who blocked me': async (id, sam, tia, ada) => {
        await tia.api.blockUser(ada.id);
        await sam.api.submitVouch({ request_id: id, targets: [{ target_id: tia.id, note: 'Ada is kind.' }] });
      },
      block: (_id, sam, _tia, ada) => sam.api.blockUser(ada.id),
      removal: (_id, sam, _tia, ada) => sam.api.removeConnection(ada.id, true),
      suspension: (_id, sam) => sql("select private.suspend_user($1, 'test', null, 'staff')", [sam.id]),
    };
    for (const [name, end] of Object.entries(endings)) {
      const [ada, sam, tia] = await people('Ada', 'Sam', 'Tia');
      for (const contact of [ada, tia]) await meet(contact, sam);
      const id = await ask(ada, sam, 'Who has moved a bakery?', ['baking']);
      await end(id, sam, tia, ada);
      expect(await step(ada), `${name}, day 0`).toBeNull();
      await ageRequest(id, 6.999);
      expect(await step(ada), `${name}, just before day 7`).toBeNull();
      await ageRequest(id, 0.001);
      expect(await step(ada), `${name}, day 7`).toEqual(card(id, 'Who has moved a bakery?', ['baking']));
      await ageRequest(id, 13.9);
      expect(await step(ada), `${name}, day 20`).toEqual(card(id, 'Who has moved a bakery?', ['baking']));
      await ageRequest(id, 0.2);
      expect(await step(ada), `${name}, day 21`).toBeNull();
    }
  });

  it('not after a yes, and not when it was me who ended it', async () => {
    const [ada, sam, kim, leo, tia] = await people('Ada', 'Sam', 'Kim', 'Leo', 'Tia');
    for (const contact of [sam, kim, leo]) await meet(contact, ada);
    await meet(tia, sam);
    const yes = await ask(ada, sam);
    await sam.api.submitVouch({ request_id: yes, targets: [{ target_id: tia.id, note: 'Ada is kind.' }] });
    await tia.api.respondToIntro(yes, true);
    const helped = await ask(ada, kim);
    await kim.api.helpDirectly({ request_id: helped, note: 'Ask me anything.' });
    const stopped = await ask(ada, leo);
    await ada.api.cancelIntroRequest(stopped);
    const blocked = await ask(ada, leo, 'Something else');
    await ada.api.blockUser(leo.id);
    for (const id of [yes, helped, stopped, blocked]) await ageRequest(id, 8);
    // Only the three chats and the days we met could be steps now.
    await sql(`insert into public.step_dismissals (user_id, kind, ref) select $1, 'opened', id::text from public.conversations where request_id = $2`, [ada.id, yes]);
    expect((await step(ada))?.kind).not.toBe('ask_closed');
  });

  it('gone once I keep the ask, ask again, or close the card, which closes the older ones too', async () => {
    const [ada, sam, kim, leo] = await people('Ada', 'Sam', 'Kim', 'Leo');
    for (const contact of [sam, kim, leo]) await meet(contact, ada);
    const [older, newer] = [await ask(ada, sam, 'The older one'), await ask(ada, kim, 'The newer one')];
    await ageRequest(older, 9);
    await ageRequest(newer, 8);
    expect(await step(ada)).toEqual(card(newer, 'The newer one'));

    const kept = await ada.api.keepAsk({ message: 'The newer one', tags: [] });
    expect(await step(ada)).toEqual(card(older, 'The older one'));
    await ada.api.dropAsk(kept);
    expect(await step(ada)).toEqual(card(newer, 'The newer one'));

    const again = await ask(ada, leo, 'A new one');
    expect(await step(ada)).toBeNull();
    await ada.api.cancelIntroRequest(again);
    await sqlNoTriggers('delete from public.intro_requests where id = $1', [again]);

    await ada.api.dismissStep('ask_closed', newer);
    expect(await step(ada)).toBeNull();
  });

  it('comes after everything else, so a build that does not know it misses nothing', async () => {
    const [ada, sam, kim] = await people('Ada', 'Sam', 'Kim');
    for (const contact of [sam, kim]) await meet(contact, ada);
    const mine = await ask(ada, sam);
    await ageRequest(mine, 8);
    expect(await step(ada)).toEqual(card(mine));
    const theirs = await ask(kim, ada);
    expect(await step(ada)).toMatchObject({ kind: 'answer_ask', ref: theirs });
  });

  it('closing one says nothing about an ask that is not mine or has not closed yet', async () => {
    const [ada, sam, mallory] = await people('Ada', 'Sam', 'Mallory');
    await meet(sam, ada);
    const id = await ask(ada, sam);
    await sam.api.passOnRequest(id);
    await ada.api.dismissStep('ask_closed', id);
    await ageRequest(id, 8);
    await mallory.api.dismissStep('ask_closed', id);
    await sam.api.dismissStep('ask_closed', id);
    await ada.api.dismissStep('ask_closed', uuid());
    expect(await sql('select 1 from public.step_dismissals where user_id = any ($1)', [[ada.id, sam.id, mallory.id]])).toEqual([]);
    expect(await step(ada)).toEqual(card(id));
  });
});

describe('how we met', () => {
  it('the story says scan, bump or link, the same for both; nothing for the rest', async () => {
    const [ada, sam, nora, tia] = await people('Ada', 'Sam', 'Nora', 'Tia');
    const how = async (me: TestUser, them: TestUser) => (await me.api.getStory(them.id)).map((f) => [f.kind, f.how]);
    await meet(sam, ada);
    expect(await how(ada, sam)).toEqual([['met', 'scan']]);

    const { claim } = await nora.api.claimQrToken((await ada.api.createQrToken()).token);
    await nora.api.askToConnect(claim);
    await ada.api.answerLinkAsk((await ada.api.getLinkAsks())[0]!.id, true);
    expect(await how(ada, nora)).toEqual([['met', 'link']]);
    expect(await how(nora, ada)).toEqual([['met', 'link']]);

    await meet(tia, sam);
    await introduce(ada, sam, tia);
    expect(await how(ada, tia)).toEqual([['introduced_by', null]]);
    expect(await how(ada, sam)).toEqual([['met', 'scan'], ['introduced_me', null]]);

    // Before it was written down.
    await sql('update public.meetings set how = null where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)', [ada.id, sam.id]);
    expect(await how(ada, sam)).toEqual([['met', null], ['introduced_me', null]]);
  });
});

describe('left behind', () => {
  it('two helpers that nothing called are gone', async () => {
    expect(await sql(`select p.proname from pg_proc p where p.proname in ('connection_kind', 'last_shared_activity')`)).toEqual([]);
  });
});
