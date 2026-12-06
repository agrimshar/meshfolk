// Rate limits (security requirement 10) and every size limit (requirement 9).
import { beforeAll, describe, expect, it } from 'vitest';
import { createUser, expectApiError, introduce, meet, sql, sqlNoTriggers, uuid, type TestUser } from './helpers/world.ts';

describe('rate limits, per person per rolling hour', () => {
  it('20 introduction requests, then rate_limited', async () => {
    const agrim = await createUser('Agrim');
    const sam = await createUser('Sam');
    await meet(sam, agrim);
    // Twenty different asks (a different tag each; the same ask twice is one request).
    for (let i = 0; i < 20; i += 1) {
      await agrim.api.createIntroRequest({ mutual_id: sam.id, message: `ask ${i}`, tags: [`topic${i}`] });
    }
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'one more', tags: ['topic20'] }), 'rate_limited');
    // Per person: Sam can still ask Agrim.
    await sam.api.createIntroRequest({ mutual_id: agrim.id, message: 'my own ask' });
    // An hour later the window has moved on.
    await sqlNoTriggers(`update public.intro_requests set created_at = created_at - interval '61 minutes' where requester_id = $1`, [agrim.id]);
    await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'next hour', tags: ['topic21'] });
  });

  it('the same ask sent again counts once', async () => {
    const agrim = await createUser('Agrim');
    const sam = await createUser('Sam');
    await meet(sam, agrim);
    const same = { mutual_id: sam.id, message: 'Who knows fundraising?', tags: ['fundraising'] };
    const first = await agrim.api.createIntroRequest(same);
    for (let i = 0; i < 5; i += 1) expect(await agrim.api.createIntroRequest(same)).toBe(first);
    // 1 counted so far: 19 more different asks fit in the hour, the 21st does not.
    for (let i = 0; i < 19; i += 1) {
      await agrim.api.createIntroRequest({ mutual_id: sam.id, message: `ask ${i}`, tags: [`topic${i}`] });
    }
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'one more', tags: ['topic19'] }), 'rate_limited');
    // At the limit, the same ask still answers with the open request; nothing new is made.
    expect(await agrim.api.createIntroRequest(same)).toBe(first);
    const [{ n }] = await sql<{ n: string }>('select count(*) as n from public.intro_requests where requester_id = $1', [agrim.id]);
    expect(n).toBe('20');
  });

  it('300 messages, then rate_limited (system and intro lines do not count)', async () => {
    const agrim = await createUser('Agrim');
    const sam = await createUser('Sam');
    const priya = await createUser('Priya');
    await meet(sam, agrim);
    await meet(priya, sam);
    const { conversationId } = await introduce(agrim, sam, priya); // Sam "sends" the intro line
    for (let i = 0; i < 300; i += 1) {
      await sam.api.sendMessage({ conversation_id: conversationId, body: `message ${i}` });
    }
    await expectApiError(sam.api.sendMessage({ conversation_id: conversationId, body: 'one more' }), 'rate_limited');
    const raw = await sam.client.from('messages').insert({ conversation_id: conversationId, body: 'raw' });
    expect(raw.error?.message).toBe('rate_limited');
    await agrim.api.sendMessage({ conversation_id: conversationId, body: 'Agrim is not limited by Sam' });
    const [{ count }] = await sql<{ count: string }>(
      `select count(*) from public.messages where sender_id = $1 and kind = 'text'`, [sam.id]);
    expect(count).toBe('300');
  });

  it('20 reports, then rate_limited', async () => {
    const maya = await createUser('Maya');
    const leo = await createUser('Leo');
    for (let i = 0; i < 20; i += 1) {
      await maya.api.reportUser({ user_id: leo.id, reason: 'spam' });
    }
    await expectApiError(maya.api.reportUser({ user_id: leo.id, reason: 'other' }), 'rate_limited');
  });

  // Security review p2b: block then unblock showed whether someone is among a contact's
  // matches (the second hop count drops by one), for any id, as often as one liked.
  it('10 block calls per rolling 24 hours, then rate_limited; unknown ids count; unblocking gives none back', async () => {
    const agrim = await createUser('Agrim');
    const sam = await createUser('Sam');
    const priya = await createUser('Priya', { tags: ['fundraising'] });
    await meet(sam, agrim);
    await meet(priya, sam);
    const count = async () => (await agrim.api.searchNetwork({ tags: ['fundraising'] })).through[0]?.count ?? 0;
    expect(await count()).toBe(1);
    // Ten probes: unknown ids and a real one, each blocked then unblocked.
    for (let i = 0; i < 9; i += 1) {
      await agrim.api.blockUser(uuid());
      await agrim.api.unblockUser(uuid());
    }
    await agrim.api.blockUser(priya.id);
    expect(await count()).toBe(0);
    await agrim.api.unblockUser(priya.id);
    expect(await count()).toBe(1);
    // The eleventh is refused, whoever it names, and changes nothing.
    await expectApiError(agrim.api.blockUser(priya.id), 'rate_limited');
    await expectApiError(agrim.api.blockUser(uuid()), 'rate_limited');
    expect(await count()).toBe(1);
    expect(await agrim.api.getBlocked()).toEqual([]);
    // Unblocking still works, and per person: Sam can block.
    await sam.api.blockUser(uuid());
    // 24 hours later the window has moved on.
    await sql(`update private.block_calls set called_at = called_at - interval '24 hours 1 minute' where user_id = $1`, [agrim.id]);
    await agrim.api.blockUser(priya.id);
    expect(await agrim.api.getBlocked()).toHaveLength(1);
  });

  it('10 live QR codes per person, then rate_limited (not in the handoff; stops table filling)', async () => {
    const kai = await createUser('Kai');
    for (let i = 0; i < 10; i += 1) await kai.api.createQrToken();
    await expectApiError(kai.api.createQrToken(), 'rate_limited');
  });
});

describe('size limits', () => {
  let agrim: TestUser;
  let sam: TestUser;
  let chat: string;

  beforeAll(async () => {
    agrim = await createUser('Agrim');
    sam = await createUser('Sam');
    await meet(sam, agrim);
    chat = await agrim.api.openDirectChat(sam.id);
  });

  it('first name: 1 to 40 characters', async () => {
    await expect(agrim.api.updateProfile({ first_name: 'A'.repeat(40) })).resolves.toMatchObject({ first_name: 'A'.repeat(40) });
    await expectApiError(agrim.api.updateProfile({ first_name: 'A'.repeat(41) }), 'invalid_input');
    await expectApiError(agrim.api.updateProfile({ first_name: '   ' }), 'invalid_input');
    await expectApiError(agrim.api.updateProfile({ first_name: ' \n\t ' }), 'invalid_input');
    await agrim.api.updateProfile({ first_name: '  Agrim   ' });
    expect((await agrim.api.getMyProfile())?.first_name).toBe('Agrim');
  });

  it('bio: at most 120 characters', async () => {
    await agrim.api.updateProfile({ bio: 'b'.repeat(120) });
    await expectApiError(agrim.api.updateProfile({ bio: 'b'.repeat(121) }), 'invalid_input');
  });

  it('tags: at most 12, each at most 30 characters, lowercase words joined by hyphens', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `tag-${i}`);
    await agrim.api.updateProfile({ tags: twelve });
    await expectApiError(agrim.api.updateProfile({ tags: [...twelve, 'thirteen'] }), 'invalid_input');
    await agrim.api.updateProfile({ tags: ['a'.repeat(30)] });
    await expectApiError(agrim.api.updateProfile({ tags: ['a'.repeat(31)] }), 'invalid_input');
    await expectApiError(agrim.api.updateProfile({ tags: ['<script>'] }), 'invalid_input');
    await expectApiError(agrim.api.updateProfile({ tags: ['a,b'] }), 'invalid_input');
    // Normalised, not rejected: case, spaces, underscores, duplicates, empties.
    const profile = await agrim.api.updateProfile({ tags: ['Angel Investing', 'angel_investing', 'C++', ' ', 'Node.js'] });
    expect(profile.tags).toEqual(['angel-investing', 'c++', 'node.js']);
  });

  it('avatar: 0 to 7', async () => {
    await agrim.api.updateProfile({ avatar: 7 });
    await expectApiError(agrim.api.updateProfile({ avatar: 8 }), 'invalid_input');
    await expectApiError(agrim.api.updateProfile({ avatar: -1 }), 'invalid_input');
  });

  it('messages: 1 to 2,000 characters, not blank', async () => {
    await agrim.api.sendMessage({ conversation_id: chat, body: 'm'.repeat(2000) });
    await expectApiError(agrim.api.sendMessage({ conversation_id: chat, body: 'm'.repeat(2001) }), 'invalid_input');
    await expectApiError(agrim.api.sendMessage({ conversation_id: chat, body: '' }), 'invalid_input');
    await expectApiError(agrim.api.sendMessage({ conversation_id: chat, body: ' \n\t ' }), 'invalid_input');
  });

  it('report notes: at most 500 characters; reasons from the list only', async () => {
    await agrim.api.reportUser({ user_id: sam.id, reason: 'other', note: 'n'.repeat(500) });
    await expectApiError(agrim.api.reportUser({ user_id: sam.id, reason: 'other', note: 'n'.repeat(501) }), 'invalid_input');
    await expectApiError(agrim.api.reportUser({ user_id: sam.id, reason: 'rude' as never }), 'invalid_input');
  });

  it('the ask and the vouch note: 1 to 500 characters', async () => {
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'q'.repeat(501) }), 'invalid_input');
    await expectApiError(agrim.api.createIntroRequest({ mutual_id: sam.id, message: ' \n ' }), 'invalid_input');
    const id = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'q'.repeat(500) });
    await expectApiError(sam.api.submitVouch({ request_id: id, target_id: agrim.id, note: 'n'.repeat(501) }), 'invalid_input');
    await expectApiError(sam.api.submitVouch({ request_id: id, target_id: agrim.id, note: '' }), 'invalid_input');
  });

  it('search text: at most 500 characters; search tags follow the tag rules', async () => {
    await agrim.api.searchNetwork({ text: 's'.repeat(500) });
    await expectApiError(agrim.api.searchNetwork({ text: 's'.repeat(501) }), 'invalid_input');
    await expectApiError(agrim.api.searchNetwork({ tags: Array.from({ length: 13 }, (_, i) => `t${i}`) }), 'invalid_input');
  });

  it('the database enforces the limits itself, whoever writes', async () => {
    await expect(sql(`update public.profiles set bio = repeat('b', 121) where id = $1`, [agrim.id])).rejects.toThrow(/profiles_bio_check/);
    await expect(sql(`update public.profiles set first_name = repeat('a', 41) where id = $1`, [agrim.id])).rejects.toThrow(/profiles_first_name_check/);
    await expect(sql(`update public.profiles set tags = array['UPPER'] where id = $1`, [agrim.id])).rejects.toThrow(/profiles_tags_check/);
    await expect(sql(`insert into public.messages (conversation_id, sender_id, body) values ($1, $2, repeat('m', 2001))`, [chat, agrim.id])).rejects.toThrow(/messages_body_check/);
    await expect(sql(`insert into public.reports (reporter_id, reported_id, reason, note) values ($1, $2, 'spam', repeat('n', 501))`, [agrim.id, sam.id])).rejects.toThrow(/reports_note_check/);
  });
});
