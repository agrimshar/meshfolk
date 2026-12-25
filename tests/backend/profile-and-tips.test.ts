// Onboarding (no profile row until it ends), update_profile, another first name, and first-time tips per account.
import { describe, expect, it } from 'vitest';
import { toApiError } from '../../src/lib/api/context.ts';
import { callHeld, during } from './helpers/races.ts';
import { createUser, expectApiError, meet, signedOut, signIn, sql, type TestUser } from './helpers/world.ts';

describe('onboarding and profile', () => {
  it('no profile row until onboarding ends; functions that need one say needs_profile', async () => {
    const newcomer = await createUser('Mae', { onboard: false });
    expect(await newcomer.api.getMyProfile()).toBeNull();
    await expectApiError(newcomer.api.createQrToken(), 'needs_profile');
    await expectApiError(newcomer.api.getNetwork(), 'needs_profile');
    await expectApiError(newcomer.api.getInbox(), 'needs_profile');
    // The first save needs a first name.
    await expectApiError(newcomer.api.updateProfile({ bio: 'hello' }), 'invalid_input');

    const created = await newcomer.api.updateProfile({
      first_name: 'Mae', bio: 'Pitch decks and storytelling.', tags: ['Pitch Decks', 'storytelling'],
    });
    const [{ expected }] = await sql<{ expected: number }>(
      // A monster and something it wears, both from the id: one look (src/lib/look.ts).
      'select get_byte(sha256(uuid_send($1::uuid)), 0) % 8 + 8 * (1 + get_byte(sha256(uuid_send($1::uuid)), 1) % 9) as expected', [newcomer.id]);
    expect(created).toMatchObject({
      id: newcomer.id, first_name: 'Mae', bio: 'Pitch decks and storytelling.',
      tags: ['pitch-decks', 'storytelling'], avatar: expected,
    });
    expect(await newcomer.api.getMyProfile()).toEqual(created);
  });

  it('updates keep what is left out; empty bio clears it; avatar changes', async () => {
    const user = await createUser('Ana', { bio: 'UX research.', tags: ['ux-research'] });
    await user.api.updateProfile({ avatar: 3 });
    let me = await user.api.getMyProfile();
    expect(me).toMatchObject({ first_name: 'Ana', bio: 'UX research.', tags: ['ux-research'], avatar: 3 });
    await user.api.updateProfile({ bio: '' });
    me = await user.api.getMyProfile();
    expect(me?.bio).toBeNull();
    await user.api.updateProfile({ tags: [] });
    expect((await user.api.getMyProfile())?.tags).toEqual([]);
  });

  it('signed-out callers cannot read or write a profile', async () => {
    const { api } = signedOut();
    await expectApiError(api.getMyProfile(), 'unauthenticated');
    await expectApiError(api.updateProfile({ first_name: 'Ghost' }), 'unauthenticated');
  });
});

describe('changing my first name', () => {
  const rename = (who: TestUser, first_name: string) => who.api.updateProfile({ first_name });
  const lines = async (who: TestUser, chat: string) =>
    (await who.api.listMessages(chat)).filter((m) => m.kind === 'system').map((m) => m.body).reverse();
  const introduced = (name: string) => `${name} introduced you. Everyone here can see this chat.`;

  /** Ines introduced Mia and Noah, on her own idea. */
  async function introducedByInes() {
    const [ines, mia, noah] = await Promise.all(['Ines', 'Mia', 'Noah'].map((name) => createUser(name))) as [TestUser, TestUser, TestUser];
    await meet(ines, mia);
    await meet(ines, noah);
    const id = await ines.api.introduceTwo({ a: { person_id: mia.id, note: 'Hi' }, b: { person_id: noah.id, note: 'Hi' } });
    await mia.api.answerIntroduction(id, true);
    return { ines, mia, noah, id };
  }
  async function groupChat() {
    const people = await introducedByInes();
    const { conversation_id } = await people.noah.api.answerIntroduction(people.id, true);
    return { ...people, chat: conversation_id! };
  }

  it('3 times in 30 days; the same name again costs nothing, and the 4th changes nothing', async () => {
    const ann = await createUser('Ann');
    expect((await rename(ann, ' Anna   Lena ')).first_name).toBe('Anna Lena');
    await rename(ann, 'Anna Lena');
    await ann.api.updateProfile({ first_name: 'Anna Lena', bio: 'Bakes.' });
    await rename(ann, 'Lena');
    await expectApiError(rename(ann, 'x'.repeat(41)), 'invalid_input');
    await expectApiError(rename(ann, '  '), 'invalid_input');
    await expectApiError(rename(ann, 'evil.com'), 'text_not_allowed');
    await rename(ann, 'Leni');
    await expectApiError(ann.api.updateProfile({ first_name: 'Ann', bio: 'Other words' }), 'rate_limited');
    expect(await ann.api.getMyProfile()).toMatchObject({ first_name: 'Leni', bio: 'Bakes.' });
    // Everything else can still be changed.
    await ann.api.updateProfile({ first_name: 'Leni', bio: 'Bakes bread.' });

    await sql("update private.name_changes set changed_at = changed_at - interval '30 days' where user_id = $1", [ann.id]);
    expect((await rename(ann, 'Ann')).first_name).toBe('Ann');
    expect(await sql('select 1 from private.name_changes where user_id = $1', [ann.id])).toHaveLength(1);
  });

  it('five at the same moment are three', async () => {
    const ann = await createUser('Ann');
    const results = await Promise.allSettled(['A', 'B', 'C', 'D', 'E'].map((name) => rename(ann, name)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  });

  it('everybody reads the new one, also in the lines of a group chat, and a deletion leaves neither', async () => {
    const { ines, mia, noah, chat } = await groupChat();
    const before = await noah.api.getVersions();
    await mia.api.leaveConversation(chat);
    await rename(ines, 'Inés');
    await rename(mia, 'Mia left');
    expect(await lines(noah, chat)).toEqual([introduced('Inés'), 'Mia left left']);
    await rename(mia, 'Maya');
    await rename(ines, 'Agnes');
    expect(await lines(noah, chat)).toEqual([introduced('Agnes'), 'Maya left']);
    expect((await noah.api.getNetwork()).map((c) => [c.first_name, c.introduced_by_name]).sort()).toEqual([['Agnes', null], ['Maya', 'Agnes']]);
    const after = await noah.api.getVersions();
    expect([after.network, after.chats].filter((v) => [before.network, before.chats].includes(v))).toEqual([]);

    await ines.api.deleteAccount();
    await mia.api.deleteAccount();
    expect(await lines(noah, chat)).toEqual([]);
    expect(await sql(`select body from public.messages where conversation_id = $1 and body ~ 'In|Agnes|Mia|Maya'`, [chat])).toEqual([]);
  });

  it('a line written at the same moment holds the new name', async () => {
    const a = await groupChat();
    await during(await callHeld(a.mia, 'update_profile', ['Maya']), () => a.mia.api.leaveConversation(a.chat));
    const b = await groupChat();
    await during(await callHeld(b.mia, 'leave_conversation', [b.chat]), () => rename(b.mia, 'Maya'));
    for (const { noah, chat } of [a, b]) expect(await lines(noah, chat)).toEqual([introduced('Ines'), 'Maya left']);

    const c = await introducedByInes();
    const opened = await during(await callHeld(c.ines, 'update_profile', ['Agnes']), () => c.noah.api.answerIntroduction(c.id, true));
    expect(await lines(c.noah, opened.conversation_id!)).toEqual([introduced('Agnes')]);
    const d = await introducedByInes();
    await during(await callHeld(d.noah, 'answer_introduction', [d.id, true]), () => rename(d.ines, 'Agnes'));
    const [chat] = await d.noah.api.getChats();
    expect(await lines(d.noah, chat!.id)).toEqual([introduced('Agnes')]);
  });
});

// The guided tour took their place; installed 1.x builds still call these two.
describe('first-time tips, which only version 1 calls', () => {
  type Caller = Pick<TestUser, 'client'>;
  const answered = <T>({ data, error, status }: { data: T; error: Parameters<typeof toApiError>[0] | null; status: number }) => {
    if (error) throw toApiError(error, status);
    return data;
  };
  const getTips = async ({ client }: Caller) => answered(await client.rpc('get_tips'));
  const dismissTips = async ({ client }: Caller, tips: string[]) => answered(await client.rpc('dismiss_tips', { p_tips: tips }));

  it('stored per account: a second device sees the same dismissed tips', async () => {
    const user = await createUser('Omar');
    expect(await getTips(user)).toEqual([]);
    expect(await dismissTips(user, ['meet'])).toEqual(['meet']);
    const second = await signIn(user.email, user.password);
    expect(await getTips(second)).toEqual(['meet']);
    // "Skip all", and repeats are harmless.
    expect(await dismissTips(second, ['network', 'meet', 'inbox'])).toEqual(['inbox', 'meet', 'network']);
    expect(await getTips(user)).toEqual(['inbox', 'meet', 'network']);
  });

  it('own row only: one person\'s tips never show for another; no direct access', async () => {
    const a = await createUser('Jia');
    const b = await createUser('Theo');
    await dismissTips(a, ['inbox']);
    expect(await getTips(b)).toEqual([]);
    const read = await b.client.from('tip_dismissals' as never).select('tip');
    expect(read.error?.code).toBe('42501');
    const write = await b.client.from('tip_dismissals' as never).insert({ user_id: a.id, tip: 'meet' } as never);
    expect(write.error?.code).toBe('42501');
  });

  it('only the three known tips; at least one', async () => {
    const user = await createUser('Zara');
    await expectApiError(dismissTips(user, ['profile']), 'invalid_input');
    await expectApiError(dismissTips(user, []), 'invalid_input');
    await expectApiError(dismissTips(user, ['meet', 'meet', 'meet', 'meet']), 'invalid_input');
    expect(await getTips(user)).toEqual([]);
    await expect(sql(`insert into public.tip_dismissals (user_id, tip) values ($1, 'other')`, [user.id])).rejects.toThrow(/tip_dismissals_tip_check/);
  });

  it('works before onboarding ends (tips are per account, not per profile)', async () => {
    const newcomer = await createUser('Leo', { onboard: false });
    expect(await dismissTips(newcomer, ['network'])).toEqual(['network']);
  });

  it('signed-out callers are rejected', async () => {
    await expectApiError(getTips(signedOut()), 'unauthenticated');
    await expectApiError(dismissTips(signedOut(), ['meet']), 'unauthenticated');
  });
});
