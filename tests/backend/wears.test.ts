// How a person looks: the monster (avatar, 0 to 7) and what it wears (wears, 0 to 9), two columns
// that the contract joins into one number (src/lib/look.ts). Wherever an answer shows one it shows
// the other, after a block both stay as they were, and a build of version 1 goes on as before.
import { beforeAll, describe, expect, it } from 'vitest';
import { lookOf, monsterOf, thingOf } from '../../src/lib/look.ts';
import { createUser, expectApiError, introduce, meet, signedOut, sql, type TestUser } from './helpers/world.ts';

/** Every picture of `person` in an answer, wherever it stands. */
function looksOf(person: TestUser, answer: unknown): number[] {
  if (Array.isArray(answer)) return answer.flatMap((item) => looksOf(person, item));
  if (answer === null || typeof answer !== 'object') return [];
  const here = answer as { id?: string; first_name?: string; avatar?: number };
  const own = here.avatar !== undefined && (here.id === person.id || (here.id === undefined && here.first_name === person.name)) ? [here.avatar] : [];
  return [...own, ...Object.values(answer).flatMap((value) => looksOf(person, value))];
}

describe('the two always travel together', () => {
  it('every function that reads or writes avatar does the same with wears', async () => {
    const lone = await sql<{ name: string }>(`
      select n.nspname || '.' || p.proname as name
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and p.prokind = 'f'
         and p.proname <> 'default_avatar' and p.prosrc ~ '\\mavatar\\M' and p.prosrc !~ '\\mwears\\M'`);
    expect(lone.map((f) => f.name)).toEqual([]);
  });

  describe('Sam changes how he looks, and every answer that shows him says so', () => {
    let agrim: TestUser, sam: TestUser, priya: TestUser, kai: TestUser;
    let direct: string, group: string;
    const look = lookOf(6, 9);

    beforeAll(async () => {
      agrim = await createUser('Agrim', { tags: ['data-engineering'] });
      sam = await createUser('Sam', { tags: ['product-design'] });
      priya = await createUser('Priya', { tags: ['fundraising'] });
      kai = await createUser('Kai', { tags: ['fundraising'] });
      await meet(agrim, sam);
      await meet(sam, priya);
      await meet(sam, kai);
      ({ conversationId: group } = await introduce(agrim, sam, priya));
      await agrim.api.createIntroRequest({ mutual_id: sam.id, message: 'And someone who has raised money?', tags: ['fundraising'] });
      direct = await agrim.api.openDirectChat(sam.id);
      await agrim.api.sendMessage({ conversation_id: direct, body: 'Hello' });
      await sam.api.updateProfile({ avatar: look });
    });

    it('his own, in one number and in two columns', async () => {
      expect((await sam.api.getMyProfile())!.avatar).toBe(look);
      expect(await sql('select avatar, wears from public.profiles where id = $1', [sam.id])).toEqual([{ avatar: 6, wears: 9 }]);
      const mine = await sam.api.exportMyData();
      expect(mine.profile).toMatchObject({ avatar: 6, wears: 9 });
    });

    const readers: [string, () => Promise<unknown>][] = [
      ['getNetwork', () => agrim.api.getNetwork()],
      ['getProfile', () => agrim.api.getProfile(sam.id)],
      ['searchNetwork, somebody I met', () => agrim.api.searchNetwork({ text: 'product design' })],
      ['searchNetwork, through somebody', () => agrim.api.searchNetwork({ text: 'fundraising' })],
      ['getChats', () => agrim.api.getChats()],
      ['getChat, the two of us', () => agrim.api.getChat(direct)],
      ['getChat, a group', () => priya.api.getChat(group)],
      ['getInbox', () => agrim.api.getInbox()],
      ['getVouchCandidates', async () => {
        const ask = await kai.api.createIntroRequest({ mutual_id: sam.id, message: 'Who builds pipelines?', tags: [] });
        const candidates = await sam.api.getVouchCandidates(ask);
        // Sam reads this one: the people in it, each as they look now.
        for (const c of candidates) {
          const person = [agrim, priya].find((p) => p.id === c.id)!;
          expect(c.avatar, person.name).toBe((await person.api.getMyProfile())!.avatar);
        }
        expect(candidates.length).toBeGreaterThan(0);
        return { id: sam.id, avatar: look };
      }],
    ];
    it.each(readers)('%s', async (_name, read) => {
      const looks = looksOf(sam, await read());
      expect(looks.length, 'Sam is not in it: it proves nothing').toBeGreaterThan(0);
      expect(new Set(looks)).toEqual(new Set([look]));
    });

    it('a new contact, both ways, and the person who opened a link', async () => {
      const lea = await createUser('Lea');
      expect(looksOf(sam, await meet(sam, lea))).toEqual([look]);
      const { token } = await sam.api.createQrToken();
      const mia = await createUser('Mia');
      await mia.api.updateProfile({ avatar: lookOf(2, 5) });
      const { claim } = await signedOut().api.claimQrToken(token);
      await mia.api.askToConnect(claim);
      expect((await sam.api.getLinkAsks()).map((a) => a.avatar)).toEqual([lookOf(2, 5)]);
    });
  });
});

describe('after a block', () => {
  it('neither sees that the other has put something else on', async () => {
    const [agrim, sam, priya] = [await createUser('Agrim'), await createUser('Sam'), await createUser('Priya')];
    await meet(agrim, sam);
    await meet(sam, priya);
    const { conversationId: group } = await introduce(agrim, sam, priya);
    await agrim.api.updateProfile({ avatar: lookOf(1, 2) });
    await sam.api.updateProfile({ avatar: lookOf(3, 4) });
    await agrim.api.blockUser(sam.id);
    // The same monsters with other things on: only `wears` changes.
    await agrim.api.updateProfile({ avatar: lookOf(1, 7) });
    await sam.api.updateProfile({ avatar: lookOf(3, 8) });
    for (const [reader, of, was] of [[agrim, sam, lookOf(3, 4)], [sam, agrim, lookOf(1, 2)]] as const) {
      const seen = looksOf(of, [await reader.api.getChat(group), await reader.api.getChats(), await reader.api.getBlocked()]);
      expect(seen.length).toBeGreaterThan(0);
      expect(new Set(seen), `${reader.name} sees ${of.name}`).toEqual(new Set([was]));
    }
    // Who blocked nobody goes on as before.
    expect(looksOf(sam, await priya.api.getChat(group))).toEqual([lookOf(3, 8)]);
  });
});

describe('a new account', () => {
  it('gets a monster with something on, from its id alone', async () => {
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => createUser(`New${'abcdefgh'[i]}`)));
    for (const person of people) {
      const { avatar } = (await person.api.getMyProfile())!;
      const [{ face, thing }] = await sql<{ face: number; thing: number }>(
        `select get_byte(sha256(uuid_send($1::uuid)), 0) % 8 as face, 1 + get_byte(sha256(uuid_send($1::uuid)), 1) % 9 as thing`, [person.id]);
      expect(avatar).toBe(lookOf(face, thing));
      expect(thingOf(avatar)).toBeGreaterThan(0);
    }
  });

  it('gets what it picked, "nothing" too', async () => {
    const bare = await createUser('Bea', { onboard: false });
    expect((await bare.api.updateProfile({ first_name: 'Bea', avatar: 5 })).avatar).toBe(5);
    const dressed = await createUser('Cas', { onboard: false });
    expect((await dressed.api.updateProfile({ first_name: 'Cas', avatar: 45 })).avatar).toBe(45);
  });
});

describe('a build of version 1, which knows eight faces', () => {
  const raw = async (person: TestUser, args: object) => {
    const { data, error } = await person.client.rpc('update_profile', args);
    return error ? error.message : (data as { avatar: number; wears: number });
  };

  it('its calls work, avatar stays 0 to 7, and what the person wears stays on', async () => {
    const old = await createUser('Ola', { onboard: false });
    // A face that was shown on its own is taken as it was shown.
    expect(await raw(old, { p_first_name: 'Ola', p_avatar: 4, p_adult: true })).toMatchObject({ avatar: 4, wears: 0 });
    await old.api.updateProfile({ avatar: lookOf(4, 3) });
    expect(await raw(old, { p_avatar: 6 })).toMatchObject({ avatar: 6, wears: 3 });
    expect(await raw(old, { p_bio: 'Boats.' })).toMatchObject({ avatar: 6, wears: 3 });
  });

  it('refuses what is no monster and no thing', async () => {
    const person = await createUser('Pim');
    const { avatar } = (await person.api.getMyProfile())!;
    for (const args of [{ p_avatar: 8 }, { p_avatar: -1 }, { p_wears: 10 }, { p_wears: -1 }]) {
      expect(await raw(person, args), JSON.stringify(args)).toBe('invalid_input');
    }
    await expectApiError(person.api.updateProfile({ avatar: 80 }), 'invalid_input');
    expect(await raw(person, { p_wears: (thingOf(avatar) + 1) % 10 })).toMatchObject({ avatar: monsterOf(avatar) });
  });
});
