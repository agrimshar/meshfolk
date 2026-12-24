// Remove from network (fixes F20), one way and both ways, and what rests on the same "met both
// ways" rule: the suggested-ask topics (F23), the vouch (F20, F26) and the tag list the `ai`
// Edge Function picks from (ai_network_tags).
// Agrim removes Sam. Sam's other contacts: Priya, Dev. Agrim's other contact: Leo.
import { beforeEach, describe, expect, it } from 'vitest';
import { env } from './helpers/env.ts';
import { createUser, expectApiError, meet, sql, uuid, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;
let dev: TestUser;
let leo: TestUser;
let stranger: TestUser;
let chat: string;

beforeEach(async () => {
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['product-design'] });
  priya = await createUser('Priya', { tags: ['fundraising', 'startups'] });
  dev = await createUser('Dev', { tags: ['fundraising', 'backend'] });
  leo = await createUser('Leo', { tags: ['hackathons'] });
  stranger = await createUser('Stranger', { tags: ['fundraising'] });
  await meet(sam, agrim);
  await meet(priya, sam);
  await meet(dev, sam);
  await meet(leo, agrim);
  chat = await agrim.api.openDirectChat(sam.id);
  await agrim.api.sendMessage({ conversation_id: chat, body: 'hi Sam' });
});

async function rows() {
  return sql<{ user_a: string }>(
    'select user_a from public.connections where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid)) order by user_a = $1 desc',
    [agrim.id, sam.id],
  );
}

async function lastNotification(): Promise<number> {
  const [{ last }] = await sql<{ last: string }>('select coalesce(max(id), 0) as last from public.notifications');
  return Number(last);
}

async function notificationsSince(last: number) {
  return sql<{ user_id: string; kind: string; request_id: string | null }>(
    'select user_id, kind, request_id from public.notifications where id > $1 order by id',
    [last],
  );
}

describe('one way', () => {
  it('only my row goes: they keep me in their network; nobody is told', async () => {
    const last = await lastNotification();
    await agrim.api.removeConnection(sam.id, false);
    expect((await rows()).map((r) => r.user_a)).toEqual([sam.id]);
    expect(await notificationsSince(last)).toEqual([]);

    expect((await agrim.api.getNetwork()).map((c) => c.id)).not.toContain(sam.id);
    await expectApiError(agrim.api.getProfile(sam.id), 'not_allowed');
    expect((await sam.api.getNetwork()).map((c) => c.id)).toContain(agrim.id);
    expect(await sam.api.getProfile(agrim.id)).toMatchObject({ kind: 'met', bio: 'Data pipelines.', can_introduce: false });
  });

  it('neither can ask through the other, and neither is a bridge in search', async () => {
    expect((await sam.api.searchNetwork({ tags: ['hackathons'] })).through.map((t) => t.mutual.id)).toEqual([agrim.id]);
    expect((await agrim.api.searchNetwork({ tags: ['fundraising'] })).through.map((t) => t.mutual.id)).toEqual([sam.id]);
    expect(await agrim.api.getProfile(sam.id)).toMatchObject({ can_introduce: true });

    await agrim.api.removeConnection(sam.id, false);
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'hi' }), 'not_allowed');
    await expectApiError(sam.api.createIntroRequest({ mutual_id: agrim.id, message: 'hi' }), 'not_allowed');
    await expectApiError(sam.api.getAskTopics(agrim.id), 'not_allowed');
    expect((await sam.api.searchNetwork({ tags: ['hackathons'] })).through).toEqual([]);
    expect((await agrim.api.searchNetwork({ tags: ['fundraising'] })).through).toEqual([]);
    // Sam still finds Agrim himself (his row is still there).
    expect((await sam.api.searchNetwork({ tags: ['data-engineering'] })).direct.map((d) => d.id)).toEqual([agrim.id]);
  });

  it('the direct chat stays open both ways', async () => {
    await agrim.api.removeConnection(sam.id, false);
    await sam.api.sendMessage({ conversation_id: chat, body: 'still here' });
    await agrim.api.sendMessage({ conversation_id: chat, body: 'me too' });
    expect((await agrim.api.listMessages(chat)).map((m) => m.body)).toEqual(['me too', 'still here', 'hi Sam']);
    expect((await sam.api.getChat(chat))).toMatchObject({ can_send: true, members: [{ id: agrim.id, kind: 'met' }] });
    expect((await agrim.api.getChat(chat))).toMatchObject({ can_send: true, members: [{ id: sam.id, kind: null }] });
  });

  it('removing again, both ways, takes their row too', async () => {
    await agrim.api.removeConnection(sam.id, false);
    await agrim.api.removeConnection(sam.id, true);
    expect(await rows()).toEqual([]);
  });
});

describe('both ways', () => {
  it('both rows go; the chat stays in both lists but nobody can send; a scan reconnects', async () => {
    const last = await lastNotification();
    await agrim.api.removeConnection(sam.id, true);
    expect(await rows()).toEqual([]);
    expect(await notificationsSince(last)).toEqual([]);
    expect((await sam.api.getNetwork()).map((c) => c.id)).not.toContain(agrim.id);

    await expectApiError(sam.api.sendMessage({ conversation_id: chat, body: 'hello?' }), 'not_allowed');
    await expectApiError(agrim.api.sendMessage({ conversation_id: chat, body: 'bye' }), 'not_allowed');
    await expectApiError(sam.api.openDirectChat(agrim.id), 'not_allowed');
    for (const u of [agrim, sam]) {
      expect((await u.api.getChat(chat))).toMatchObject({ can_send: false, members: [{ kind: null, introduced_by_name: null }] });
      expect((await u.api.getChats()).map((c) => c.id)).toContain(chat);
    }

    const { outcome } = await meet(sam, agrim);
    expect(outcome).toBe('connected');
    expect((await agrim.api.getChat(chat)).can_send).toBe(true);
  });
});

describe('requests across the removed link', () => {
  it('a request between the two closes; an introduction between the two closes; nothing else', async () => {
    // r1: Agrim asks Sam (requester and mutual).
    const r1 = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone for fundraising?', tags: ['fundraising'] });
    // r2: Dex asks Sam; Sam vouches to Agrim and Priya (mutual and target).
    const dex = await createUser('Dex');
    await meet(sam, dex);
    const r2 = await dex.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone?', tags: [] });
    await sam.api.submitVouch({
      request_id: r2,
      targets: [
        { target_id: agrim.id, note: 'Agrim, meet Dex.' },
        { target_id: priya.id, note: 'Priya, meet Dex.' },
      ],
    });
    // r3: Leo asks Agrim; Agrim vouches to Sam (mutual and target, the other way round).
    const r3 = await leo.api.createIntroRequest({ mutual_id: agrim.id, message: 'Anyone for design?', tags: ['product-design'] });
    await agrim.api.submitVouch({ request_id: r3, targets: [{ target_id: sam.id, note: 'Sam, meet Leo.' }] });

    const last = await lastNotification();
    await agrim.api.removeConnection(sam.id, false);

    // r1: closed for Sam, the mutual, who gets the id-only intro_closed. Agrim asked: he reads
    // waiting until day 7 or his own cancel, whatever happened, and may still cancel.
    expect((await agrim.api.getInbox()).find((r) => r.id === r1)?.status).toBe('waiting');
    expect((await sam.api.getInbox()).find((r) => r.id === r1)?.status).toBe('closed');
    // r2: only Agrim's introduction closes; Priya can still answer. Sam and Dex read Waiting.
    expect((await sam.api.getInbox()).find((r) => r.id === r2)!.targets!.map((t) => [t.person.id, t.status])).toEqual([
      [agrim.id, 'waiting'],
      [priya.id, 'waiting'],
    ]);
    expect((await dex.api.getInbox()).find((r) => r.id === r2)?.status).toBe('waiting');
    // r3: Sam's introduction closes. Leo reads Waiting, exactly as if Sam had ignored it (rule 8).
    expect((await sam.api.getInbox()).find((r) => r.id === r3)).toMatchObject({ status: 'closed', outcome: null });
    expect((await leo.api.getInbox()).find((r) => r.id === r3)?.status).toBe('waiting');

    expect((await notificationsSince(last)).map((n) => [n.user_id, n.kind, n.request_id]).sort()).toEqual(
      [
        [sam.id, 'intro_closed', r1],
        [sam.id, 'intro_closed', r3],
      ].sort(),
    );
  });

  it('an introduction between a requester and a target is left alone (removing someone never tests if they were picked)', async () => {
    // Agrim asks Sam; Sam picks Priya; then Agrim and Priya meet, and Agrim removes Priya.
    const id = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone for fundraising?', tags: ['fundraising'] });
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Priya, meet Agrim.' }] });
    await meet(priya, agrim);
    const last = await lastNotification();
    await agrim.api.removeConnection(priya.id, true);
    expect(await notificationsSince(last)).toEqual([]);
    expect((await priya.api.getInbox()).find((r) => r.id === id)?.status).toBe('needs_answer');
  });

  it('a person I have no row with, an unknown id and myself are refused the same way', async () => {
    await expectApiError(agrim.api.removeConnection(stranger.id, true), 'not_allowed');
    await expectApiError(agrim.api.removeConnection(priya.id, false), 'not_allowed');
    await expectApiError(agrim.api.removeConnection(uuid(), true), 'not_allowed');
    await expectApiError(agrim.api.removeConnection(agrim.id, false), 'not_allowed');
    await agrim.api.removeConnection(sam.id, true);
    await expectApiError(agrim.api.removeConnection(sam.id, true), 'not_allowed');
  });
});

describe('suggested-ask topics (fixes F23)', () => {
  // With Priya and Dev, Sam's circle for Agrim is five people: fundraising 2, startups 3,
  // mobile 2, backend 2, and one tag that one person holds.
  beforeEach(async () => {
    for (const tags of [['startups', 'mobile'], ['startups', 'mobile', 'pottery'], ['backend']]) {
      await meet(await createUser('Kai', { tags }), sam);
    }
  });

  it('the tags of the people Sam can introduce me to, most widely held first; never one that a single person holds', async () => {
    expect(await agrim.api.getAskTopics(sam.id)).toEqual(['startups', 'backend', 'fundraising', 'mobile']);
  });

  it('leaves out me, people I already know, and people blocked either way with me; fewer than five say nothing', async () => {
    await meet(dev, agrim);
    expect(await agrim.api.getAskTopics(sam.id)).toEqual([]);
    const lea = await createUser('Lea', { tags: ['mobile', 'fundraising'] });
    await meet(lea, sam);
    expect(await agrim.api.getAskTopics(sam.id)).toEqual(['mobile', 'startups', 'fundraising']);
    await lea.api.blockUser(agrim.id);
    expect(await agrim.api.getAskTopics(sam.id)).toEqual([]);
  });

  it('only for a mutual met both ways and not blocked', async () => {
    await expectApiError(agrim.api.getAskTopics(stranger.id), 'not_allowed');
    await expectApiError(agrim.api.getAskTopics(uuid()), 'not_allowed');
    await expectApiError(agrim.api.getAskTopics(agrim.id), 'not_allowed');
    await sam.api.removeConnection(agrim.id, false);
    await expectApiError(agrim.api.getAskTopics(sam.id), 'not_allowed');
  });

  it("counts only the mutual's contacts met both ways: one who removed Sam is left out (F20)", async () => {
    await meet(await createUser('Lea', { tags: ['mobile'] }), sam);
    expect(await agrim.api.getAskTopics(sam.id)).toEqual(['mobile', 'startups', 'backend', 'fundraising']);
    await priya.api.removeConnection(sam.id, false);
    // Sam still has his row to Priya, but she no longer counts: only Dev holds "fundraising" now.
    expect(await agrim.api.getAskTopics(sam.id)).toEqual(['mobile', 'backend', 'startups']);
  });
});

// F20, "Am I a vouch candidate for others, or them for me? No": a step through the mutual counts
// only while both rows are there. The mutual is not told (docs/product.md): whoever they have met
// stays in their list, and a pick that cannot arrive is taken, never delivered, and reads waiting.
describe('vouching across a one-way removal (fixes F20, F26)', () => {
  const askSam = (tags = ['fundraising']) =>
    agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone you would introduce me to?', tags });
  const candidates = async (id: string) => (await sam.api.getVouchCandidates(id)).map((c) => c.id).sort();
  const picked = async (id: string) =>
    sql<{ target_id: string }>('select target_id from public.intro_targets where request_id = $1', [id]);

  it('a contact who removed the mutual stays in the list; a vouch to them is taken and never arrives; nobody is told', async () => {
    const id = await askSam();
    const before = await sam.api.getVouchCandidates(id);
    expect(before.map((c) => c.id)).toEqual(expect.arrayContaining([priya.id, dev.id]));

    const last = await lastNotification();
    await priya.api.removeConnection(sam.id, false);
    // Sam still has his row to Priya: she stays in his network, but he no longer bridges to her.
    expect((await sam.api.getNetwork()).map((c) => c.id)).toContain(priya.id);
    expect(await sam.api.getVouchCandidates(id)).toEqual(before);
    // Someone Sam never met is still refused, and nothing is written.
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: stranger.id, note: 'Hi.' }] }), 'not_allowed');
    expect(await picked(id)).toEqual([]);

    // TestFlight build 1 vouches for one person through the old signature: the same rule.
    const { error } = await sam.client.rpc('submit_vouch', { p_request: id, p_target: priya.id, p_note: 'Priya, meet Agrim.' });
    expect(error).toBeNull();
    const ours = [agrim.id, sam.id, priya.id, dev.id];
    expect((await notificationsSince(last)).filter((n) => ours.includes(n.user_id))).toEqual([]);
    expect(await priya.api.getInbox()).toEqual([]);
    await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
    expect((await sam.api.getInbox()).find((r) => r.id === id)?.targets).toMatchObject([{ status: 'waiting' }]);

    // Dev, added next, is asked as ever.
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: dev.id, note: 'Dev, meet Agrim.' }] });
    expect((await dev.api.getInbox()).find((r) => r.id === id)?.status).toBe('needs_answer');
  });

  it('a contact the mutual removed cannot be picked, though they still have him', async () => {
    const id = await askSam();
    await sam.api.removeConnection(priya.id, false);
    expect((await priya.api.getNetwork()).map((c) => c.id)).toContain(sam.id);
    expect(await candidates(id)).not.toContain(priya.id);
    await expectApiError(sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Priya, meet Agrim.' }] }), 'not_allowed');
    expect(await picked(id)).toEqual([]);
  });

  it('a person the requester removed, who still has the requester, is a candidate like anyone: the list never maps who knows whom', async () => {
    await meet(leo, sam);
    await agrim.api.removeConnection(leo.id, false);
    const id = await askSam(['hackathons']);
    // The match comes first, then everyone else Sam has met.
    const all = await sam.api.getVouchCandidates(id);
    expect(all[0]).toMatchObject({ id: leo.id, match: true });
    expect(all.slice(1).map((c) => c.id)).toEqual(expect.arrayContaining([priya.id, dev.id]));
    expect(all.slice(1).every((c) => !c.match)).toBe(true);
    await sam.api.submitVouch({ request_id: id, targets: [{ target_id: leo.id, note: 'Leo, meet Agrim.' }] });
    expect((await leo.api.getInbox()).find((r) => r.id === id)?.status).toBe('needs_answer');
  });

  it('half a bridge between requester and mutual: no vouch goes out', async () => {
    // remove_connection closes a request between the two it removes ("requests across the
    // removed link" above), so only a direct delete leaves one waiting with one row. The check
    // inside submit_vouch is the second line behind that close.
    const fromAgrim = await askSam();
    const fromDev = await dev.api.createIntroRequest({ mutual_id: sam.id, message: 'Anyone you would introduce me to?', tags: ['fundraising'] });
    await sql('delete from public.connections where user_a = $1 and user_b = $2', [agrim.id, sam.id]); // the requester's row
    await sql('delete from public.connections where user_a = $1 and user_b = $2', [sam.id, dev.id]); // the mutual's row
    for (const id of [fromAgrim, fromDev]) {
      await sam.api.submitVouch({ request_id: id, targets: [{ target_id: priya.id, note: 'Priya, meet them.' }] });
      await expectApiError(priya.api.respondToIntro(id, true), 'not_allowed');
    }
    expect(await priya.api.getInbox()).toEqual([]);
  });
});

/**
 * tags_from_ask's list, read the way the `ai` Edge Function reads it (supabase/functions/ai,
 * networkTags): the service role key, over REST. No API role may call it (access.test.ts).
 */
async function aiNetworkTags(user: TestUser): Promise<string[]> {
  const res = await fetch(`${env.apiUrl}/rest/v1/rpc/ai_network_tags`, {
    method: 'POST',
    headers: {
      apikey: env.serviceRoleKey,
      authorization: `Bearer ${env.serviceRoleKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_user: user.id }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as string[];
}

// F20, "Can they reach my contacts through me (second hop)? No". ai_network_tags lists my
// contacts' tags, and my second hop's when at least two of them hold the tag, with the same
// both-ways rule as search, so no tag from beyond a removed link reaches the model.
describe("the ai function's tag list across a one-way removal (fixes F20)", () => {
  it('a contact who removed the mutual is no longer a second hop: their tags leave my list', async () => {
    // Priya and Dev both hold "fundraising". Her "startups" and his "backend" would each point
    // at one person, so they are never in it.
    expect(await aiNetworkTags(agrim)).toEqual(['fundraising', 'hackathons', 'product-design']);
    await priya.api.removeConnection(sam.id, false);
    // Only Dev is left to hold "fundraising".
    expect(await aiNetworkTags(agrim)).toEqual(['hackathons', 'product-design']);
  });

  it('a mutual who removed me keeps his own tags in my list (he is still in my network) but bridges to nobody', async () => {
    // A second person behind Agrim with Leo's tag, so that Sam's list has it.
    await meet(await createUser('Mia', { tags: ['hackathons'] }), agrim);
    expect(await aiNetworkTags(sam)).toEqual(['backend', 'data-engineering', 'fundraising', 'hackathons', 'startups']);
    await sam.api.removeConnection(agrim.id, false);
    expect(await aiNetworkTags(agrim)).toEqual(['hackathons', 'product-design']);
    // Sam's side: Agrim and everyone through him are gone.
    expect(await aiNetworkTags(sam)).toEqual(['backend', 'fundraising', 'startups']);
  });
});
