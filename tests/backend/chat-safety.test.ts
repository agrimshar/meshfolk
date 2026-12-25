// What a chat gives away (20261224001000_chats.sql): ids that count nothing, a block that
// freezes the other person, no direct read of who is in a chat, live events only when there is
// news, and a chat's messages by page.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Message } from '../../src/lib/api.types.ts';
import { conversationTopic } from '../../src/lib/api.ts';
import { ageRequest, createUser, expectApiError, introduce, meet, signIn, sleep, sql, sqlNoTriggers, type TestUser, uuid, waitFor, warmRealtime } from './helpers/world.ts';

const SILENCE_MS = 2500;
const bodies = (messages: Message[]) => messages.map((m) => m.body);
const chatRow = async (me: TestUser, id: string) => (await me.api.getChats()).find((c) => c.id === id)!;
const member = async (me: TestUser, chat: string, of: TestUser) => (await me.api.getChat(chat)).members.find((m) => m.id === of.id)!;

/** Vera asks Mia for an introduction to Hank: a group chat of three. Vera and Hank also met. */
async function groupOfThree() {
  const [vera, mia, hank] = [await createUser('Vera'), await createUser('Mia'), await createUser('Hank')];
  await meet(mia, vera);
  await meet(mia, hank);
  const { conversationId: group } = await introduce(vera, mia, hank);
  return { vera, mia, hank, group };
}

describe('an id counts nothing', () => {
  /** The least value an id made at this time can have. */
  const idAt = (time: string | Date) => Math.floor(new Date(time).getTime()) * 1024;

  it('a notification has its id from its own time, my own rows and chance, whatever others got in between', async () => {
    const owner = await createUser('Olga');
    for (let i = 0; i < 4; i += 1) {
      await meet(owner, await createUser('Una'));
      // Rows for others: before, they moved my next id by as many.
      if (i % 2) await meet(await createUser('Pia'), await createUser('Quin'));
    }
    const mine = await owner.api.listNotifications();
    expect(mine).toHaveLength(4);
    const offsets = mine.map((n, i) => n.id - Math.max(idAt(n.created_at), mine[i - 1]?.id ?? 0));
    for (const offset of offsets) {
      expect(offset).toBeGreaterThan(0);
      // One spread, and the part of a millisecond that a Date drops.
      expect(offset).toBeLessThanOrEqual(2 ** 24 + 1024);
    }
    expect(new Set(offsets).size).toBe(offsets.length);
    expect(Math.max(...mine.map((n) => n.id))).toBeLessThan(Number.MAX_SAFE_INTEGER);
  });

  it('three people told by one call cannot tell from their ids that there are three, or in which order', async () => {
    const [vera, mia] = [await createUser('Vera'), await createUser('Mia')];
    await meet(mia, vera);
    const picked = [await createUser('Ada'), await createUser('Ben'), await createUser('Cleo')];
    for (const one of picked) await meet(mia, one);
    let ordered = 0;
    for (let round = 0; round < 6; round += 1) {
      const request = await vera.api.createIntroRequest({ mutual_id: mia.id, message: 'Who sails?', tags: [] });
      await mia.api.submitVouch({ request_id: request, targets: picked.map((p) => ({ target_id: p.id, note: 'Vera sails.' })) });
      const ids = await Promise.all(picked.map(async (p) => (await p.api.listNotifications()).find((n) => n.request_id === request)!.id));
      const gaps = ids.map((id) => Math.abs(id - ids[0])).filter(Boolean);
      // Next to each other only by a chance of one in a million.
      expect(Math.min(...gaps)).toBeGreaterThan(3);
      ordered += ids[0] < ids[1] && ids[1] < ids[2] ? 1 : 0;
      await vera.api.cancelIntroRequest(request);
    }
    expect(ordered).toBeLessThan(6);
  });

  it('a message has its id from the clock: one that a block hides from me leaves no gap', async () => {
    const { vera, hank, group } = await groupOfThree();
    await vera.api.blockUser(hank.id);
    const now = async () => (await sql<{ at: string }>("select to_json(clock_timestamp()) #>> '{}' as at"))[0].at;
    for (let i = 0; i < 5; i += 1) {
      await vera.api.sendMessage({ conversation_id: group, body: 'Hidden from Hank' });
      const from = await now();
      const sent = await hank.api.sendMessage({ conversation_id: group, body: 'Mine' });
      const to = await now();
      expect(sent.id).toBeGreaterThan(idAt(from));
      expect(sent.id).toBeLessThanOrEqual(idAt(to) + 2048);
    }
    expect(new Set(bodies(await hank.api.listMessages(group)))).not.toContain('Hidden from Hank');
  });

  it('messages stay in order, also many at once and many in one request', async () => {
    const [ada, ben] = [await createUser('Ada'), await createUser('Ben')];
    await meet(ada, ben);
    const chat = await ada.api.openDirectChat(ben.id);
    const { error } = await ada.client.from('messages').insert(
      Array.from({ length: 60 }, (_, i) => ({ conversation_id: chat, body: `Line ${i}` })));
    expect(error).toBeNull();
    expect(bodies(await ben.api.listMessages(chat, { limit: 100 })).reverse()).toEqual(Array.from({ length: 60 }, (_, i) => `Line ${i}`));

    await Promise.all(Array.from({ length: 24 }, (_, i) => (i % 2 ? ada : ben).api.sendMessage({ conversation_id: chat, body: `At once ${i}` })));
    const all = await ben.api.listMessages(chat, { limit: 100 });
    expect(new Set(all.map((m) => m.id)).size).toBe(84);
    const last = await ada.api.sendMessage({ conversation_id: chat, body: 'Last' });
    expect(last.id).toBeGreaterThan(all[0].id);
  });

  it('a phone that kept the id of an old notification or message goes on from there', async () => {
    const [ada, ben] = [await createUser('Ada'), await createUser('Ben')];
    await meet(ada, ben);
    const chat = await ada.api.openDirectChat(ben.id);
    // As a row from before this change: a small id from the shared counter.
    const [{ id: old }] = await sqlNoTriggers(
      `insert into public.notifications (user_id, kind, actor_id, created_at) values ($1, 'connected', $2, now() - interval '1 day') returning id::int`, [ada.id, ben.id]);
    const [{ id: oldMessage }] = await sqlNoTriggers(
      `insert into public.messages (conversation_id, sender_id, body, created_at) values ($1, $2, 'Old', now() - interval '1 day') returning id::int`, [chat, ben.id]);
    const sent = await ben.api.sendMessage({ conversation_id: chat, body: 'New' });
    expect((await ada.api.listNotifications({ after_id: old })).map((n) => n.kind)).toEqual(['connected']);
    expect(sent.id).toBeGreaterThan(oldMessage);
    expect(bodies(await ada.api.listMessages(chat))).toEqual(['New', 'Old']);
    expect(bodies(await ada.api.listMessages(chat, { before_id: sent.id }))).toEqual(['Old']);
  });

  it('nothing else about a row is readable: not its place, its transaction or whom a line is about', async () => {
    const { client } = await createUser('Ada');
    for (const [table, columns] of [['messages', ['xmin', 'ctid', 'about_id']], ['notifications', ['xmin', 'ctid', 'introduction_id']]] as const) {
      for (const column of columns) {
        expect((await client.from(table).select(column as never)).error?.code, `${table}.${column}`).toBe('42501');
      }
    }
  });
});

describe('a block freezes the other person', () => {
  it('nobody writes to me through their own name: not in the chat, the list or "Blocked people"', async () => {
    const { vera, mia, hank, group } = await groupOfThree();
    await vera.api.blockUser(hank.id);
    const before = { chat: await vera.api.getChat(group), row: await chatRow(vera, group), messages: await vera.api.listMessages(group) };

    await hank.api.updateProfile({ first_name: 'I am near you', avatar: (await hank.api.getMyProfile())!.avatar === 3 ? 4 : 3 });
    await hank.api.leaveConversation(group);

    expect({ chat: await vera.api.getChat(group), row: await chatRow(vera, group), messages: await vera.api.listMessages(group) }).toEqual(before);
    expect((await vera.api.getBlocked()).map((b) => b.first_name)).toEqual(['Hank']);
    // The third one reads the line.
    expect(bodies(await mia.api.listMessages(group))[0]).toBe('I am near you left');

    // The line did not reach me then, so it does not come with the end of the block either.
    await vera.api.unblockUser(hank.id);
    expect(bodies(await vera.api.listMessages(group))).toEqual(bodies(before.messages));
    expect(await member(vera, group, hank)).toMatchObject({ first_name: 'I am near you', left_at: expect.any(String) });
  });

  it('the one who is blocked sees a chat that went quiet: no new name, picture, read time, or leaving', async () => {
    const { vera, hank, group } = await groupOfThree();
    await hank.api.sendMessage({ conversation_id: group, body: 'Hello both' });
    await vera.api.markRead(group);
    await vera.api.blockUser(hank.id);
    const before = { chat: await hank.api.getChat(group), row: await chatRow(hank, group), messages: await hank.api.listMessages(group), versions: await hank.api.getVersions() };
    expect(before.chat.members.find((m) => m.id === vera.id)!.read_at).toEqual(expect.any(String));

    await vera.api.markRead(group);
    await vera.api.updateProfile({ first_name: 'Verity', avatar: (await vera.api.getMyProfile())!.avatar === 3 ? 4 : 3 });
    await vera.api.leaveConversation(group);

    expect({ chat: await hank.api.getChat(group), row: await chatRow(hank, group), messages: await hank.api.listMessages(group), versions: await hank.api.getVersions() }).toEqual(before);
    // With a message of his own, too.
    await hank.api.sendMessage({ conversation_id: group, body: 'Vera?' });
    expect(await member(hank, group, vera)).toEqual(before.chat.members.find((m) => m.id === vera.id));
  });

  it('a line with an old name keeps it for as long as the person it is kept from can read it', async () => {
    const [mia, vera, hank] = [await createUser('Mia'), await createUser('Vera'), await createUser('Hank')];
    await meet(mia, vera);
    await meet(mia, hank);
    const { conversationId: group } = await introduce(vera, mia, hank);
    const first = async (who: TestUser) => bodies(await who.api.listMessages(group)).at(-1);
    await mia.api.blockUser(hank.id);
    await mia.api.updateProfile({ first_name: 'Miriam' });
    expect(await first(hank)).toBe('Mia introduced you. Everyone here can see this chat.');
    expect((await member(hank, group, mia)).first_name).toBe('Mia');
    expect((await member(vera, group, mia)).first_name).toBe('Miriam');

    await mia.api.unblockUser(hank.id);
    expect(await first(hank)).toBe('Miriam introduced you. Everyone here can see this chat.');
    expect(await first(vera)).toBe('Miriam introduced you. Everyone here can see this chat.');
  });

  it('two blocks: the first one counts, and it ends with the last', async () => {
    const { vera, hank, group } = await groupOfThree();
    await vera.api.blockUser(hank.id);
    await vera.api.updateProfile({ first_name: 'Verity' });
    await hank.api.blockUser(vera.id);
    expect((await hank.api.getBlocked()).map((b) => b.first_name)).toEqual(['Vera']);
    await vera.api.unblockUser(hank.id);
    expect((await member(hank, group, vera)).first_name).toBe('Vera');
    await hank.api.unblockUser(vera.id);
    expect((await member(hank, group, vera)).first_name).toBe('Verity');
    expect(await sql('select 1 from private.block_views where viewer_id = any($1) or person_id = any($1)', [[vera.id, hank.id]])).toEqual([]);
  });

  it('an account that goes takes the kept name and the lines about it along', async () => {
    const { vera, mia, hank, group } = await groupOfThree();
    await vera.api.blockUser(hank.id);
    await vera.api.leaveConversation(group);
    await vera.api.deleteAccount();
    expect(await sql('select 1 from private.block_views where person_id = $1 or viewer_id = $1', [vera.id])).toEqual([]);
    expect(bodies(await mia.api.listMessages(group)).filter((b) => b.startsWith('Vera left'))).toEqual([]);
    expect(bodies(await hank.api.listMessages(group))).toContain('Mia introduced you. Everyone here can see this chat.');
  });

  it('also where they only stand beside somebody else: who introduced us, and in my download', async () => {
    const [vera, mia, hank] = [await createUser('Vera'), await createUser('Mia'), await createUser('Hank', { tags: ['sailing'] })];
    await meet(mia, vera);
    await meet(mia, hank);
    await introduce(vera, mia, hank);
    // Once more, by Mia herself.
    const pair = await mia.api.introduceTwo({ a: { person_id: vera.id, note: 'You both sail.' }, b: { person_id: hank.id, note: 'You both sail.' } });
    await vera.api.answerIntroduction(pair, true);
    await hank.api.answerIntroduction(pair, true);
    await vera.api.blockUser(mia.id);
    const read = async () => ({
      network: await vera.api.getNetwork(), page: await vera.api.getProfile(hank.id),
      search: (await vera.api.searchNetwork({ tags: ['sailing'] })).direct,
      hers: { ...(await vera.api.exportMyData()), exported_at: null },
      his: { ...(await mia.api.exportMyData()), exported_at: null, profile: null },
    });
    const before = await read();
    expect(before.network.map((c) => c.introduced_by_name)).toEqual(['Mia']);
    expect(before.page.introduced_by_name).toBe('Mia');
    expect(before.search.map((c) => c.introduced_by_name)).toEqual(['Mia']);
    expect(before.hers).toMatchObject({
      connections: [{ introduced_by: 'Mia' }], asks: [{ asked: 'Mia' }], introduced: [{ by: 'Mia', introduced_to: 'Hank' }], blocked: [{ first_name: 'Mia' }],
    });
    expect(before.his).toMatchObject({ vouches: [{ for: 'Vera', to: 'Hank' }], introductions: [{ people: [{ first_name: 'Vera' }, { first_name: 'Hank' }] }] });

    await mia.api.updateProfile({ first_name: 'I am near you' });
    await vera.api.updateProfile({ first_name: 'Verity' });
    const after = await read();
    expect({ ...after, hers: { ...after.hers, profile: null } }).toEqual({ ...before, hers: { ...before.hers, profile: null } });
  });

  it('a line about somebody I blocked reaches no phone of mine', async () => {
    await warmRealtime();
    const { vera, mia, hank, group } = await groupOfThree();
    await vera.api.blockUser(hank.id);
    const heard: Record<string, string[]> = { vera: [], mia: [] };
    const stops = await Promise.all([
      vera.api.realtime.onMessage((m) => heard.vera.push(m.body)),
      mia.api.realtime.onMessage((m) => heard.mia.push(m.body)),
    ]);
    await hank.api.leaveConversation(group);
    await waitFor(() => (heard.mia.length ? true : undefined));
    await sleep(SILENCE_MS);
    expect(heard).toEqual({ vera: [], mia: ['Hank left'] });
    await Promise.all(stops.map((stop) => stop()));
  });
});

describe('direct reads', () => {
  it('who is in a chat is read through get_chat() only, also by somebody who left', async () => {
    const { vera, mia, hank, group } = await groupOfThree();
    await hank.api.leaveConversation(group);
    await vera.api.leaveConversation(group);
    for (const person of [vera, mia, hank]) {
      expect((await person.client.from('conversation_members').select('user_id, left_at')).error?.code).toBe('42501');
      expect((await person.client.from('conversations').select('id')).error?.code).toBe('42501');
    }
    // Hank left first: he does not see that Vera left after him.
    expect((await member(hank, group, vera)).left_at).toBeNull();
    expect((await member(vera, group, hank)).left_at).toEqual(expect.any(String));
  });

  it('messages without a filter: those of my chats, up to where I left', async () => {
    const { vera, mia, hank, group } = await groupOfThree();
    const direct = await mia.api.openDirectChat(vera.id);
    await mia.api.sendMessage({ conversation_id: direct, body: 'Between us' });
    await hank.api.leaveConversation(group);
    await mia.api.sendMessage({ conversation_id: group, body: 'After Hank' });
    const read = async (who: TestUser) => (await who.client.from('messages').select('body').order('id')).data!.map((m) => m.body);
    expect(await read(vera)).toEqual(expect.arrayContaining(['Between us', 'After Hank', 'Hank left']));
    expect(await read(hank)).toHaveLength(3); // the line and the two notes it opened with
    expect(await read(hank)).not.toContain('After Hank');
    expect(await read(await createUser('Otto'))).toEqual([]);
    await sql("select private.suspend_user($1, 'test')", [vera.id]);
    expect(await read(vera)).toEqual([]);
  });
});

describe('typing and "read"', () => {
  let ada: TestUser;
  let ben: TestUser;
  let cleo: TestUser;
  let chat: string;
  let other: string;
  beforeAll(async () => {
    await warmRealtime();
    [ada, ben, cleo] = [await createUser('Ada'), await createUser('Ben'), await createUser('Cleo')];
    await meet(ada, ben);
    await meet(ada, cleo);
    chat = await ada.api.openDirectChat(ben.id);
    other = await ada.api.openDirectChat(cleo.id);
  });

  /** Every event on the channel of `who` in a chat. */
  async function listen(who: TestUser, chat: string) {
    const { client } = await signIn(who.email, who.password);
    await client.realtime.setAuth((await client.auth.getSession()).data.session!.access_token);
    const heard: string[] = [];
    const channel = client
      .channel(conversationTopic(chat, who.id), { config: { private: true } })
      .on('broadcast', { event: '*' }, ({ event, payload }) => heard.push(event === 'typing' ? `typing ${payload.typing}` : event));
    await new Promise<void>((resolve) => channel.subscribe((s) => s === 'SUBSCRIBED' && resolve()));
    return { heard, stop: () => client.removeChannel(channel) };
  }
  const typing = async (value: boolean, id = chat) =>
    (await ada.client.rpc('set_typing', { p_conversation: id, p_typing: value })).error;

  it('a loop over all my chats is one event; no call is ever refused, so nobody learns anything from it', async () => {
    const [atBen, atCleo] = [await listen(ben, chat), await listen(cleo, other)];
    const heard = () => [...atBen.heard, ...atCleo.heard];
    const errors = await Promise.all(Array.from({ length: 30 }, (_, i) => typing(true, i % 2 ? chat : other)));
    for (const id of [chat, chat, other, other]) errors.push(await typing(false, id));
    expect(errors.filter(Boolean)).toEqual([]);
    await waitFor(() => (heard().includes('typing false') ? true : undefined));
    await sleep(1000);
    expect(heard()).toEqual(['typing true', 'typing false']);
    // The app repeats every 2 seconds: that comes through.
    await sleep(700);
    await typing(true);
    await waitFor(() => (atBen.heard.at(-1) === 'typing true' && heard().length === 3 ? true : undefined));
    await Promise.all([atBen.stop(), atCleo.stop()]);
  });

  it('"read" goes out once for what is new, and the read time still moves each time', async () => {
    const { heard, stop } = await listen(ben, chat);
    await ada.api.markRead(chat);
    heard.length = 0;
    await ben.api.sendMessage({ conversation_id: chat, body: 'News' });
    const times: (string | null)[] = [];
    for (let i = 0; i < 10; i += 1) {
      await ada.api.markRead(chat);
      times.push((await member(ben, chat, ada)).read_at);
    }
    await waitFor(() => (heard.length ? true : undefined));
    await sleep(1000);
    expect(heard).toEqual(['read']);
    expect(new Set(times).size).toBe(10);
    // Something of mine is not news to me.
    await ada.api.sendMessage({ conversation_id: chat, body: 'Mine' });
    await ada.api.markRead(chat);
    await sleep(1000);
    expect(heard).toEqual(['read']);
    await stop();
  });

  it('the last other person deletes the account: an open group chat hears "read", looks again and finds nobody', async () => {
    const { vera, mia, hank, group } = await groupOfThree();
    const [atVera, atMia] = [await listen(vera, group), await listen(mia, group)];
    await hank.api.deleteAccount();
    await waitFor(() => (atVera.heard.length && atMia.heard.length ? true : undefined));
    expect((await vera.api.getChat(group)).members.map((m) => m.id)).toEqual([mia.id]);
    // Who has left hears no more of the chat, as of everything else in it.
    await mia.api.leaveConversation(group);
    await mia.api.deleteAccount();
    await waitFor(() => (atVera.heard.length > 1 ? true : undefined));
    await sleep(1000);
    expect({ vera: atVera.heard, mia: atMia.heard }).toEqual({ vera: ['read', 'read'], mia: ['read'] });
    await expectApiError(vera.api.getChat(group), 'not_allowed');
    expect(await sql("select topic from realtime.messages where topic like 'conversation:%'")).toEqual([]);
    await Promise.all([atVera.stop(), atMia.stop()]);
  });

  it('nothing of it is kept, also where a block keeps an event back', async () => {
    const { vera, hank, group } = await groupOfThree();
    await vera.api.blockUser(hank.id);
    for (const person of [vera, hank]) {
      expect((await person.client.rpc('set_typing', { p_conversation: group, p_typing: true })).error).toBeNull();
      await person.api.markRead(group);
    }
    expect(await sql("select topic from realtime.messages where topic like 'conversation:%'")).toEqual([]);
  });
});

describe('a chat by page', () => {
  let ada: TestUser;
  let ben: TestUser;
  let chat: string;
  beforeAll(async () => {
    [ada, ben] = [await createUser('Ada'), await createUser('Ben')];
    await meet(ada, ben);
    chat = await ada.api.openDirectChat(ben.id);
    for (let i = 0; i < 7; i += 1) await (i % 2 ? ada : ben).api.sendMessage({ conversation_id: chat, body: `Line ${i}`, client_id: uuid() });
  });

  it('gives the rows of the table, newest first, and pages join up', async () => {
    const all = await ben.api.listMessages(chat);
    expect(await ben.api.getMessages(chat)).toEqual(all);
    const pages: Message[][] = [];
    do pages.push(await ben.api.getMessages(chat, { limit: 3, before_id: pages.at(-1)?.at(-1)?.id }));
    while (pages.at(-1)!.length === 3);
    expect(pages.map((p) => p.length)).toEqual([3, 3, 1]);
    expect(pages.flat()).toEqual(all);
  });

  it('is for members, and one who left reads up to there', async () => {
    const { vera, mia, hank, group } = await groupOfThree();
    await expectApiError(ada.api.getMessages(group), 'not_allowed');
    await expectApiError(ada.api.getMessages(uuid()), 'not_allowed');
    await hank.api.leaveConversation(group);
    await mia.api.sendMessage({ conversation_id: group, body: 'After Hank' });
    expect(bodies(await hank.api.getMessages(group))).not.toContain('After Hank');
    expect(await hank.api.getMessages(group)).toEqual(await hank.api.listMessages(group));
    await vera.api.blockUser(mia.id);
    expect(await vera.api.getMessages(group)).toEqual(await vera.api.listMessages(group));
    expect(bodies(await vera.api.getMessages(group))).toEqual(['Hank left']);
  });

  it('starts again after "Delete chat"; a page is 1 to 100', async () => {
    await ada.api.deleteConversation(chat);
    expect(await ada.api.getMessages(chat)).toEqual([]);
    expect(await ben.api.getMessages(chat)).toHaveLength(7);
    for (const p_limit of [0, -1, 101]) {
      expect((await ben.client.rpc('get_messages', { p_conversation: chat, p_limit })).error?.message).toBe('invalid_input');
    }
  });
});

describe('"Stop waiting"', () => {
  it('leaves the same behind for me, whatever the person I asked did', async () => {
    const seen: Record<string, unknown> = {};
    for (const [what, act] of [
      ['silent', async () => undefined],
      ['passed', async (k: TestUser, id: string) => k.api.passOnRequest(id)],
      ['picked', async (k: TestUser, id: string, t: TestUser) => k.api.submitVouch({ request_id: id, targets: [{ target_id: t.id, note: 'Ada sails.' }] })],
    ] as const) {
      const [ada, kai, tia] = [await createUser('Ada'), await createUser('Kai'), await createUser('Tia')];
      await meet(ada, kai);
      await meet(kai, tia);
      const id = await ada.api.createIntroRequest({ mutual_id: kai.id, message: 'Who sails?', tags: [] });
      await act(kai, id, tia);
      const before = await ada.api.listNotifications();
      const from = performance.now();
      await ada.api.cancelIntroRequest(id);
      // After a pass there is nobody to tell. It must not be quicker for it.
      expect(performance.now() - from, what).toBeGreaterThan(100);
      seen[what] = { new: (await ada.api.listNotifications()).length - before.length, kinds: before.map((n) => n.kind) };
      await ageRequest(id, 1);
    }
    expect(seen.passed).toEqual(seen.silent);
    expect(seen.picked).toEqual(seen.silent);
  });
});
