// mf/meshfolk-handoff.md, "Done means": the ten step run with Agrim, Sam and Priya,
// at the API level through createApi().
import { beforeAll, describe, expect, it } from 'vitest';
import type { AppNotification } from '../../src/lib/api.types.ts';
import { createCast, expectApiError, signIn, sleep, waitFor, warmRealtime, type TestUser } from './helpers/world.ts';

describe('Done means', () => {
  let agrim: TestUser;
  let sam: TestUser;
  let priya: TestUser;
  let requestId: string;
  let groupChatId: string;

  beforeAll(async () => {
    await warmRealtime();
    ({ agrim, sam, priya } = await createCast());
  });

  it('1. Sam scans Priya\'s QR: both are connected and both phones show Connected', async () => {
    const priyaHeard: AppNotification[] = [];
    const stop = await priya.api.realtime.onNotification((n) => priyaHeard.push(n));
    await sleep(300); // let the subscription settle before timing

    const { token, expires_at } = await priya.api.createQrToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Date(expires_at).getTime() - Date.now()).toBeLessThanOrEqual(61_000);

    const started = Date.now();
    const connected = await sam.api.redeemQrToken(token);
    // Sam's phone: the Connected popup data comes back from the call.
    expect(connected).toMatchObject({
      outcome: 'connected',
      contact: {
        id: priya.id,
        first_name: 'Priya',
        bio: "Raised two seed rounds, knows Toronto's angel investors.",
        tags: ['fundraising', 'angel-investing', 'startups'],
      },
    });
    // Priya's phone: a "connected" notification with Sam's id, under 1 second.
    const note = await waitFor(() => priyaHeard.find((n) => n.kind === 'connected'), 1000, 5);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(note).toMatchObject({ kind: 'connected', actor_id: sam.id, request_id: null });
    const samFromPriya = await priya.api.getProfile(note.actor_id!);
    expect(samFromPriya).toMatchObject({ first_name: 'Sam', kind: 'met' });
    await stop();

    const samNetwork = await sam.api.getNetwork();
    expect(samNetwork.map((c) => [c.id, c.kind])).toEqual([[priya.id, 'met']]);
    const priyaNetwork = await priya.api.getNetwork();
    expect(priyaNetwork.map((c) => [c.id, c.kind])).toEqual([[sam.id, 'met']]);
  });

  it('2. Agrim scans Sam\'s QR: they are connected', async () => {
    const connected = await (async () => {
      const { token } = await sam.api.createQrToken();
      return agrim.api.redeemQrToken(token);
    })();
    expect(connected.contact.first_name).toBe('Sam');
    expect((await agrim.api.getNetwork()).map((c) => c.first_name)).toEqual(['Sam']);
  });

  it('3. Agrim searches for fundraising and finds that Sam may know someone who can help', async () => {
    const result = await agrim.api.searchNetwork({ text: 'I need someone who knows fundraising' });
    expect(result.through).toEqual([
      { mutual: { id: sam.id, first_name: 'Sam', avatar: expect.any(Number) }, count: 1 },
    ]);
    expect(result.direct).toEqual([]);
    // One unmet person holds it: counted, never named.
    expect(result.tags).toEqual([]);
    // No name, id or tag list of Priya anywhere in the payload.
    expect(JSON.stringify(result)).not.toContain(priya.id);
    expect(JSON.stringify(result)).not.toContain('Priya');
  });

  it('4. Agrim sends a request; Sam receives it; Agrim sees Waiting', async () => {
    const samHeard: AppNotification[] = [];
    const stop = await sam.api.realtime.onNotification((n) => samHeard.push(n));
    await sleep(300);

    requestId = await agrim.api.createIntroRequest({
      mutual_id: sam.id,
      message: 'Hi Sam, I am looking for someone who has raised a seed round. Would you introduce me to someone you trust?',
      tags: ['fundraising'],
    });
    const note = await waitFor(() => samHeard.find((n) => n.kind === 'intro_request'));
    expect(note.request_id).toBe(requestId);
    await stop();

    const [mine] = await agrim.api.getInbox();
    expect(mine).toMatchObject({ id: requestId, role: 'requester', status: 'waiting', target: null });

    const [samsCard] = await sam.api.getInbox();
    expect(samsCard).toMatchObject({
      id: requestId,
      role: 'mutual',
      status: 'needs_answer',
      requester: { id: agrim.id, first_name: 'Agrim' },
      target: null,
    });
  });

  it('5. Sam privately sees Priya as a candidate, picks her and vouches', async () => {
    const candidates = await sam.api.getVouchCandidates(requestId);
    expect(candidates).toEqual([
      expect.objectContaining({ id: priya.id, first_name: 'Priya', matched_tags: ['fundraising'] }),
    ]);
    await expectApiError(agrim.api.getVouchCandidates(requestId), 'not_allowed');

    await sam.api.submitVouch({ request_id: requestId, targets: [{ target_id: priya.id, note: 'Agrim is sharp and easy to work with. Worth twenty minutes.' }] });
    const [mine] = await agrim.api.getInbox();
    expect(mine).toMatchObject({ status: 'waiting', target: null, vouch_note: null });
  });

  it('6. Priya receives the introduction and accepts', async () => {
    const [card] = await priya.api.getInbox();
    expect(card).toMatchObject({
      id: requestId,
      role: 'target',
      status: 'needs_answer',
      requester: { first_name: 'Agrim' },
      mutual: { first_name: 'Sam' },
      vouch_note: 'Agrim is sharp and easy to work with. Worth twenty minutes.',
    });
    const { conversation_id } = await priya.api.respondToIntro(requestId, true);
    expect(conversation_id).toBeTruthy();
    groupChatId = conversation_id!;
  });

  it('7. A group chat opens with all three; all can message; read receipts and typing work', async () => {
    for (const person of [agrim, sam, priya]) {
      const [chat] = await person.api.getChats();
      expect(chat.id).toBe(groupChatId);
      expect(chat.kind).toBe('intro');
      expect(chat.members.map((m) => m.first_name).sort()).toEqual(
        ['Agrim', 'Priya', 'Sam'].filter((n) => n !== person.name).sort(),
      );
    }
    const opening = (await agrim.api.listMessages(groupChatId)).reverse();
    expect(opening.map((m) => [m.kind, m.body])).toEqual([
      ['system', 'Sam introduced you. Everyone here can see this chat.'],
      ['intro', 'Agrim is sharp and easy to work with. Worth twenty minutes.'],
    ]);
    expect(opening[1].sender_id).toBe(sam.id);

    // Agrim's chat screen is open: typing dots and read receipts arrive on the private channel.
    const typing: string[][] = [];
    let reads = 0;
    const channel = await agrim.api.realtime.joinConversation(groupChatId, {
      onTyping: (ids) => typing.push(ids),
      onRead: () => {
        reads += 1;
      },
    });
    const priyaChannel = await priya.api.realtime.joinConversation(groupChatId);
    await priyaChannel.setTyping(true);
    await waitFor(() => (typing.some((ids) => ids.includes(priya.id)) ? true : undefined));

    const sent = await agrim.api.sendMessage({ conversation_id: groupChatId, body: 'Thanks Sam. Priya, would you have twenty minutes this week?' });
    await sam.api.sendMessage({ conversation_id: groupChatId, body: 'Glad to help.' });
    await priya.api.sendMessage({ conversation_id: groupChatId, body: 'Happy to. Thursday morning works.' });
    await priyaChannel.setTyping(false);

    await priya.api.markRead(groupChatId);
    await waitFor(() => (reads > 0 ? true : undefined));
    const chat = await agrim.api.getChat(groupChatId);
    const priyaMember = chat.members.find((m) => m.id === priya.id)!;
    expect(priyaMember.role).toBe('target');
    expect(new Date(priyaMember.read_at!).getTime()).toBeGreaterThanOrEqual(new Date(sent.created_at).getTime());
    expect(chat.members.find((m) => m.id === sam.id)!.role).toBe('introducer');
    expect(chat.me.role).toBe('requester');

    await channel.leave();
    await priyaChannel.leave();
  });

  it('8. Agrim and Priya are introduced: "Not connected yet", no sentence, cannot vouch onward', async () => {
    const network = await agrim.api.getNetwork();
    const priyaRow = network.find((c) => c.id === priya.id)!;
    expect(priyaRow).toMatchObject({ kind: 'introduced', introduced_by_name: 'Sam', closeness_rank: null });

    const profile = await agrim.api.getProfile(priya.id);
    expect(profile).toMatchObject({
      kind: 'introduced',
      bio: null,
      introduced_by_name: 'Sam',
      intro_conversation_id: groupChatId,
    });
    // A weak tie cannot be asked to vouch...
    await expectApiError(
      priya.api.createIntroRequest({ mutual_id: agrim.id, message: 'Know anyone in data?' }),
      'not_allowed',
    );
    // ...and is not a second hop path: Priya does not reach Sam's other contacts through Agrim.
    const search = await priya.api.searchNetwork({ text: 'python' });
    expect(search.through.find((t) => t.mutual.id === agrim.id)).toBeUndefined();
  });

  it('9. Agrim searches for design, sees Sam by name and opens a direct chat (2 taps)', async () => {
    const result = await agrim.api.searchNetwork({ text: 'I need help with design' });
    expect(result.direct).toEqual([
      expect.objectContaining({
        id: sam.id,
        first_name: 'Sam',
        kind: 'met',
        tags: ['product-design', 'branding', 'figma'],
        matched_tags: ['product-design'],
      }),
    ]);
    const chatId = await agrim.api.openDirectChat(result.direct[0].id);
    expect(await agrim.api.openDirectChat(sam.id)).toBe(chatId);
    expect(await sam.api.openDirectChat(agrim.id)).toBe(chatId);
    await agrim.api.sendMessage({ conversation_id: chatId, body: 'Hey Sam, could you look over our landing page this week?' });
    const samChats = await sam.api.getChats();
    expect(samChats.find((c) => c.id === chatId)).toMatchObject({ kind: 'direct', unread: true });
  });

  it('10. Agrim signs in on a second device and sees the same network and chats', async () => {
    const second = await signIn(agrim.email, agrim.password);
    expect(await second.api.getNetwork()).toEqual(await agrim.api.getNetwork());
    expect(await second.api.getChats()).toEqual(await agrim.api.getChats());
    expect(await second.api.getInbox()).toEqual(await agrim.api.getInbox());
  });
});
