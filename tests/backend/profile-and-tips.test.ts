// Onboarding (no profile row until it ends), update_profile, and first-time tips per account.
import { describe, expect, it } from 'vitest';
import { createUser, expectApiError, signedOut, signIn, sql } from './helpers/world.ts';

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
      'select (get_byte(sha256(uuid_send($1::uuid)), 0) % 8) as expected', [newcomer.id]);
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

describe('first-time tips', () => {
  it('stored per account: a second device sees the same dismissed tips', async () => {
    const user = await createUser('Omar');
    expect(await user.api.getTips()).toEqual([]);
    expect(await user.api.dismissTips(['meet'])).toEqual(['meet']);
    const second = await signIn(user.email, user.password);
    expect(await second.api.getTips()).toEqual(['meet']);
    // "Skip all", and repeats are harmless.
    expect(await second.api.dismissTips(['network', 'meet', 'inbox'])).toEqual(['inbox', 'meet', 'network']);
    expect(await user.api.getTips()).toEqual(['inbox', 'meet', 'network']);
  });

  it('own row only: one person\'s tips never show for another; no direct access', async () => {
    const a = await createUser('Jia');
    const b = await createUser('Theo');
    await a.api.dismissTips(['inbox']);
    expect(await b.api.getTips()).toEqual([]);
    const read = await b.client.from('tip_dismissals' as never).select('tip');
    expect(read.error?.code).toBe('42501');
    const write = await b.client.from('tip_dismissals' as never).insert({ user_id: a.id, tip: 'meet' } as never);
    expect(write.error?.code).toBe('42501');
  });

  it('only the three known tips; at least one', async () => {
    const user = await createUser('Zara');
    await expectApiError(user.api.dismissTips(['profile' as never]), 'invalid_input');
    await expectApiError(user.api.dismissTips([]), 'invalid_input');
    await expectApiError(user.api.dismissTips(['meet', 'meet', 'meet', 'meet']), 'invalid_input');
    expect(await user.api.getTips()).toEqual([]);
    await expect(sql(`insert into public.tip_dismissals (user_id, tip) values ($1, 'other')`, [user.id])).rejects.toThrow(/tip_dismissals_tip_check/);
  });

  it('works before onboarding ends (tips are per account, not per profile)', async () => {
    const newcomer = await createUser('Leo', { onboard: false });
    expect(await newcomer.api.dismissTips(['network'])).toEqual(['network']);
  });

  it('signed-out callers are rejected', async () => {
    const { api } = signedOut();
    await expectApiError(api.getTips(), 'unauthenticated');
    await expectApiError(api.dismissTips(['meet']), 'unauthenticated');
  });
});
