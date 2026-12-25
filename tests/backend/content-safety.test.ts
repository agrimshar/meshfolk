// Content safety, the AI choice and data rights (supabase/migrations/20261224*: text, people, reports), through
// the public API as real signed-in people. The `ai` function itself is in ai.test.ts.
// Blocked words are read from private.blocked_terms, so this file spells out none of the slurs.
import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { toApiError } from '../../src/lib/api/context.ts';
import type { MyProfile } from '../../src/lib/api.types.ts';
import { lookOf } from '../../src/lib/look.ts';
import { env } from './helpers/env.ts';
import { createUser, expectApiError, introduce, meet, sql, sqlNoTriggers, uuid, type TestUser } from './helpers/world.ts';

/** A function the generated types do not know yet, called as the app would. */
async function rpc<T>(user: TestUser, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await user.client.rpc(fn as never, args as never);
  if (error) throw toApiError(error, status);
  return data as T;
}

const allowed = async (check: 'text_ok' | 'label_ok', texts: string[]) =>
  sql<{ t: string; ok: boolean }>(`select t, private.${check}(t) as ok from unnest($1::text[]) as t`, [texts]);
const passing = async (check: 'text_ok' | 'label_ok', texts: string[]) =>
  (await allowed(check, texts)).filter((r) => r.ok).map((r) => r.t);
const refused = async (check: 'text_ok' | 'label_ok', texts: string[]) =>
  (await allowed(check, texts)).filter((r) => !r.ok).map((r) => r.t);

const THREAT = 'I will kill you';

describe('my choices: AI and "I\'m 18 or older"', () => {
  it('both are null until I choose, also for an app that does not send them', async () => {
    const mia = await createUser('Mia');
    expect(await mia.api.getMyProfile()).toMatchObject({ ai_enabled: null, adult_confirmed_at: null });
  });

  it('both can be given when the profile is created', async () => {
    const mia = await createUser('Mia', { onboard: false });
    const { wears, ...mine } = await rpc<MyProfile & { wears: number }>(mia, 'update_profile', { p_first_name: 'Mia', p_ai_enabled: true, p_adult: true });
    expect(mine.ai_enabled).toBe(true);
    expect(Date.now() - Date.parse(mine.adult_confirmed_at!)).toBeLessThan(60_000);
    expect(await mia.api.getMyProfile()).toEqual({ ...mine, avatar: lookOf(mine.avatar, wears) });
    const no = await createUser('Noa', { onboard: false });
    expect(await rpc(no, 'update_profile', { p_first_name: 'Noa', p_ai_enabled: false })).toMatchObject({ ai_enabled: false, adult_confirmed_at: null });
  });

  it('p_adult counts once and its time never moves; false is invalid_input', async () => {
    const mia = await createUser('Mia');
    const first = await rpc<MyProfile>(mia, 'update_profile', { p_adult: true });
    const again = await rpc<MyProfile>(mia, 'update_profile', { p_adult: true, p_bio: 'I bake.' });
    expect(again).toMatchObject({ bio: 'I bake.', adult_confirmed_at: first.adult_confirmed_at });
    await expectApiError(rpc(mia, 'update_profile', { p_adult: false }), 'invalid_input');
    expect((await mia.api.updateProfile({ avatar: 3 })).adult_confirmed_at).toBe(first.adult_confirmed_at);
  });

  it('set_ai_enabled switches it on and off; other edits keep it; it needs a profile and an answer', async () => {
    const mia = await createUser('Mia');
    expect(await rpc(mia, 'set_ai_enabled', { p_on: true })).toMatchObject({ first_name: 'Mia', ai_enabled: true });
    expect((await mia.api.updateProfile({ bio: 'I bake.' })).ai_enabled).toBe(true);
    expect(await rpc(mia, 'set_ai_enabled', { p_on: false })).toMatchObject({ ai_enabled: false });
    await expectApiError(rpc(mia, 'set_ai_enabled', { p_on: null }), 'invalid_input');
    const newcomer = await createUser('Nia', { onboard: false });
    await expectApiError(rpc(newcomer, 'set_ai_enabled', { p_on: true }), 'needs_profile');
  });

  it('nobody else can see either choice', async () => {
    const mia = await createUser('Mia');
    const leo = await createUser('Leo');
    await meet(mia, leo);
    await rpc(mia, 'update_profile', { p_ai_enabled: true, p_adult: true });
    const seen = JSON.stringify([await leo.api.getProfile(mia.id), await leo.api.getNetwork()]);
    expect(seen).not.toMatch(/ai_enabled|adult/);
    const own = await mia.client.from('profiles').select('adult_confirmed_at' as never);
    expect(own.error?.code).toBe('42501');
  });
});

describe('ai_allow_call', () => {
  it('nothing for a suspended person, or for somebody who does not exist', async () => {
    const mia = await createUser('Mia');
    await rpc(mia, 'set_ai_enabled', { p_on: true });
    const call = async (id: string) =>
      (await sql<{ ok: boolean }>(`select public.ai_allow_call($1, 'tags_from_bio', true) as ok`, [id]))[0].ok;
    expect(await call(mia.id)).toBe(true);
    expect(await call(uuid())).toBe(false);
    await sql(`select private.suspend_user($1, 'a test')`, [mia.id]);
    expect(await call(mia.id)).toBe(false);
  });

  it('stops for everybody at the daily cap, and counts only the calls it lets through', async () => {
    const mia = await createUser('Mia');
    // In one transaction that is rolled back: the cap is shared with every other test.
    const db = new pg.Client({ connectionString: env.dbUrl });
    await db.connect();
    try {
      await db.query('begin');
      await db.query('update public.profiles set ai_enabled = true where id = $1', [mia.id]);
      await db.query(`
        insert into private.ai_days (day, calls) values ((now() at time zone 'utc')::date, private.ai_daily_cap() - 1)
        on conflict (day) do update set calls = excluded.calls`);
      const call = async () =>
        (await db.query<{ ok: boolean }>(`select public.ai_allow_call($1, 'draft_intro') as ok`, [mia.id])).rows[0].ok;
      expect([await call(), await call()]).toEqual([true, false]);
      const { rows } = await db.query<{ mine: number; everybody: number }>(`
        select (select count(*)::int from private.ai_calls where user_id = $1) as mine,
               (select calls - private.ai_daily_cap() from private.ai_days where day = (now() at time zone 'utc')::date) as everybody`, [mia.id]);
      expect(rows).toEqual([{ mine: 1, everybody: 0 }]);
    } finally {
      await db.query('rollback');
      await db.end();
    }
    expect((await mia.api.getMyProfile())?.ai_enabled).toBeNull();
  });
});

describe('the text filter: what it refuses', () => {
  let terms: { term: string; severity: number }[] = [];
  beforeAll(async () => {
    terms = await sql('select term, severity from private.blocked_terms order by term');
  });

  it('every term, on its own, in a sentence and in capitals; milder ones only in names and tags', async () => {
    expect(terms.length).toBeGreaterThan(50);
    const forms = (t: string) => [t, t.toUpperCase(), `well, ${t}!`, `"${t}"...`];
    const strong = terms.filter((t) => t.severity === 2).flatMap((t) => forms(t.term));
    const mild = terms.filter((t) => t.severity === 1).flatMap((t) => forms(t.term));
    expect(await passing('text_ok', strong)).toEqual([]);
    expect(await passing('label_ok', [...strong, ...mild])).toEqual([]);
    expect(await refused('text_ok', mild)).toEqual([]);
  });

  it('accents, invisible characters, digits, signs, look-alikes, repeated and spelled-out letters', async () => {
    const swap = (t: string, map: Record<string, string>) => [...t].map((c) => map[c] ?? c).join('');
    // Long enough that a swap leaves letters to go by.
    const words = terms.filter((t) => t.severity === 2 && !t.term.includes(' ') && t.term.length > 5).map((t) => t.term);
    expect(words.length).toBeGreaterThan(5);
    const disguised = words.flatMap((w) => [
      swap(w, { a: 'á', e: 'ë', i: 'ï', o: 'ô' }),
      [...w].join('\u200B'),
      swap(w, { i: '1', e: '3', o: '0' }),
      swap(w, { a: '4', g: '9' }),
      swap(w, { a: '@', i: '!' }),
      swap(w, { a: 'а', e: 'е', o: 'о', i: 'і' }), // Cyrillic
      w.replace(/[aeiou]/g, '$&$&$&'),
      [...w].join(' '),
      `you are a ${[...w].join('.')}`,
      [...w].join('-'),
    ]);
    expect(await passing('text_ok', disguised)).toEqual([]);
    expect(await passing('text_ok', [
      "I'll kill you", 'I’LL  KILL\nYOU', 'i w1ll k1ll y0u', "I'm going to kill you", 'Ｉ will kill you', 'go kill yourself.',
    ])).toEqual([]);
  });

  it('the tricks that got through the first version', async () => {
    const at = (w: string, i: number, mark: string) => w.slice(0, i) + mark + w.slice(i);
    const glyphs = (w: string, first: number) => [...w].map((c) => String.fromCodePoint(first + c.charCodeAt(0) - 97)).join('');
    const map = (w: string, from: string, to: string) => [...w].map((c) => ([...to][[...from].indexOf(c)] ?? c)).join('');
    const words = terms.filter((t) => t.severity === 2 && !t.term.includes(' ') && t.term.length > 5).map((t) => t.term);
    const disguised = words.flatMap((w) => [
      // One mark, visible or not, somewhere inside the word.
      ...['-', '_', '.', '/', '*', '·', '・', '😀', '\u00AD', '\u034F', '\u061C', '\u180E', '\u202D', '\u2066', '\u206A', '\u20DD', '\u0488', '\u1DC4', '\u2800', '\u3164', '\u{E0041}', '\u{E0101}']
        .map((mark) => at(w, 3, mark)),
      `${w}88`, `2${w}`, `_${w}_`,
      map(w, 'aeio', 'αειο'), // Greek
      map(w, 'aegino', 'ᴀᴇɢɪɴᴏ'), map(w, 'g', 'ɡ'), // small capitals, IPA
      glyphs(w, 0x1f170), glyphs(w, 0x1f1e6), // letter emoji
      [...map(w, 'eio', '310')].map((c) => (c === 'j' ? c : String.fromCodePoint(c.charCodeAt(0) + 0xfee0))).join(''), // full width with digits
    ]);
    expect(await passing('text_ok', disguised)).toEqual([]);
    expect(await passing('text_ok', [
      'I will fucking kill you', "I'm gonna fuckin kill u", "I'll literally kill you", 'ima kill you', 'imma really kill ya', 'I will k i l l you',
      "I'll murder you", 'im gonna murder u', 'go kill urself', 'i will slit ur throat',
      "I'll beat you to death", 'ima rape your sister', 'go hang urself', 'I will find you and kill you',
    ])).toEqual([]);
  });

  it('plain abuse aimed at the reader, as people type it', async () => {
    expect(await passing('text_ok', [
      'go fuck yourself', 'Go fuck urself!', 'You piece of shit.', "you're a piece of shit", 'ur a worthless piece of shit',
      'your a fucking piece of shit', 'You are a stupid bitch', 'YOU DUMB BITCH', 'u fucking whore', 'you ugly sl\u200But',
      'youre a fucking cunt', "ur an ugly bitch", 'y0u stup1d b1tch', "I hope you get raped", 'eat shit and die', 'suck my dick', 'You’re retarded.',
    ])).toEqual([]);
  });

  it('links in names and tags, not in sentences and messages', async () => {
    const links = ['https://x.test', 'www.evil', 'evil.com', 'Mia evil.xyz', 'bit.ly', 't.me', 'ｅｖｉｌ.com', 'mysite.io', 'shop.co.uk',
      'casino.es', 'evil.tech', 'youtu.be', 'evil。com', 'evil\u034F.com', 'evil\u202E.com', 'http:evil', 'socket.io.com'];
    expect(await passing('label_ok', links)).toEqual([]);
    expect(await refused('text_ok', links)).toEqual([]);
  });
});

describe('the text filter: innocent words are never caught', () => {
  it('names of people and places', async () => {
    expect(await refused('label_ok', [
      'Kike', 'Dick', 'Fanny', 'Gaylord', 'Jong-gook', 'Goo Hara', 'Nigel', 'Nigella', 'Nikki', 'Kunta', 'Fuk', 'Phuc', 'Dikshit', 'Paki',
      'Niger', 'Nigeria', 'Pakistan', 'Scunthorpe', 'Penistone', 'Cockburn', 'Spica', 'Chinka', "D'Angelo", 'J.R.', 'St. John', 'Mary-Ann',
      "Kike's", 'Los hermanos de Kike’s', "Jong-gook's", 'Špics', 'Md.Rahman', 'Ma.Theresa', 'St.John', 'will.i.am', 'Dr.Dre',
      'Ana de la Cruz', 'Zoë', 'José', 'Nguyễn', 'Иван', 'Андрей', 'محمد', 'विकास', '志明', '민국', 'X Æ A-12',
    ])).toEqual([]);
  });

  it('tags, with dots, digits and signs', async () => {
    expect(await refused('label_ok', [
      'node.js', 'next.js', 'asp.net', 'vb.net', 'socket.io', 'c++', 'c#', 'web3', '3d', 'web-2.0', 'ph.d', 'k9-training', 'b2b', 'a/b-testing',
      'llama.cpp', 'deck.gl', 'asp.net-core', 'spics', 'spices', 'spicy-food', 'classics', 'assessment', 'analysis', 'cocktails', 'therapist', 'essex', 'kinderbetreuung', 'child-care', 'sex-education',
    ])).toEqual([]);
  });

  it('sentences', async () => {
    expect(await refused('text_ok', [
      'She tried not to snigger at the niggardly offer.', 's n i g g e r', 'Everything is spic and span.', 'There is a chink in the armour.',
      "Kike's bakery is the best, and so is Jong-gook's.", 'Hvad kikkes der efter?', 'We fit the curve in SPICS.', 'Jauns špics.', // Danish, a program, Latvian
      'He fell ill. Kill your darlings, they say.', 'I just want to say you will kill it.',
      "I'll find you a designer and kill two birds.", 'They beat you to the punch.', 'Go hang the painting yourself.', 'The deadline will kill you.',
      'Désolé, je suis en retard.', 'This deadline will kill me.', 'My boss will kill me if I am late.', "I'll shoot you an email tomorrow.",
      'I would kill for a coffee with you.', 'You killed it on stage!', 'Do not kill yourself over the slides.', 'I will kill the server, you restart it.',
      'I work with children and teach them about consent.',
      'I help parents talk about sex with kids.', 'I work for a charity against child pornography.', 'Flame retardant fabric.',
      'Call me on 1 800 555 0134 or at 11.', 'Step 1, 2, 3 and 4 5 6 7', 'a b c d e f g', 'Rapeseed oil from the grapevine', 'I will stab at it again tomorrow.',
    ])).toEqual([]);
  });

  it('swearing that is not aimed at the reader, and the words one would use to comfort them', async () => {
    expect(await refused('text_ok', [
      'This fucking printer is a piece of shit.', 'Holy shit, you are good!', 'What the fuck you up to tomorrow?', 'Fuck, I forgot the cake.',
      'Fuck you, you beautiful genius. You won!', 'You lucky bastard.', 'You bitch about the rain, and then it rains.', 'Karma is a bitch.',
      'I sold you a piece of shit car, sorry.', 'He told me to go fuck myself.', 'He called me a stupid bitch and I left.', 'Resting bitch face, that is me.',
      'You are not a piece of shit.', 'Do not call yourself a stupid bitch.', 'You are not worthless, and nobody hopes that you die.',
      'The world would not be better without you.', 'I hope you die laughing at this one.', 'I hope you get the cancer screening done.',
      'If you retard the ignition by two degrees it runs cooler.', 'Your retarded-growth study was great.', 'Eat, shower and dye your hair.',
      'Your a cappella group sounded great.', 'ur a star', 'Your a is too narrow in this typeface.', 'You are a dumb luck magnet.',
      'Read Moby-Dick with me.', 'People die in a fire when doors are locked.', 'The Whore of Babylon is a chapter in my thesis.',
    ])).toEqual([]);
  });

  it('a very long text costs little', async () => {
    const started = Date.now();
    await allowed('text_ok', ['a b c d '.repeat(100_000), 'I will never. '.repeat(20_000), 'n i '.repeat(2_000)]);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe('private.check_text', () => {
  it('a trigger that names a column its table does not have fails loudly, instead of guarding nothing', async () => {
    await expect(sql(`
      do $$ begin
        create table private.zz_check (body text);
        create trigger zz before insert on private.zz_check for each row execute function private.check_text('text', 'bodi');
        insert into private.zz_check values ('hi');
        raise exception 'nothing happened';
      end $$`)).rejects.toThrow(/bodi/);
  });
});

describe('the text filter: where it stands', () => {
  let ana: TestUser;
  let ben: TestUser;
  let cleo: TestUser;
  beforeAll(async () => {
    ana = await createUser('Ana', { bio: 'I bake.', tags: ['baking'] });
    ben = await createUser('Ben');
    cleo = await createUser('Cleo');
    await meet(ana, ben);
    await meet(ben, cleo);
  });

  it('first name, sentence and tags: text_not_allowed, and nothing changes', async () => {
    const before = await ana.api.getMyProfile();
    await expectApiError(ana.api.updateProfile({ first_name: 'evil.com' }), 'text_not_allowed');
    await expectApiError(ana.api.updateProfile({ first_name: 'Child Porn' }), 'text_not_allowed');
    await expectApiError(ana.api.updateProfile({ bio: THREAT }), 'text_not_allowed');
    await expectApiError(ana.api.updateProfile({ tags: ['baking', 'evil.com'] }), 'text_not_allowed');
    await expectApiError(ana.api.updateProfile({ tags: ['child-porn'] }), 'text_not_allowed');
    expect(await ana.api.getMyProfile()).toEqual(before);
    const newcomer = await createUser('Nia', { onboard: false });
    await expectApiError(newcomer.api.updateProfile({ first_name: 'www.nia' }), 'text_not_allowed');
    expect(await newcomer.api.getMyProfile()).toBeNull();
  });

  it('a value from before a word was added stays, and does not block other edits', async () => {
    const old = await createUser('Old');
    await sqlNoTriggers(`update public.profiles set first_name = 'old.com', tags = '{evil.com}' where id = $1`, [old.id]);
    expect(await old.api.updateProfile({ first_name: 'old.com', tags: ['evil.com', 'baking'], bio: 'Hi' }))
      .toMatchObject({ first_name: 'old.com', tags: ['evil.com', 'baking'], bio: 'Hi' });
    await expectApiError(old.api.updateProfile({ tags: ['evil.com', 'worse.com'] }), 'text_not_allowed');
  });

  it('asks, their tags and vouch notes: only the writer is told', async () => {
    await expectApiError(ana.api.createIntroRequest({ mutual_id: ben.id, message: THREAT, tags: [] }), 'text_not_allowed');
    await expectApiError(ana.api.createIntroRequest({ mutual_id: ben.id, message: 'Hi', tags: ['evil.com'] }), 'text_not_allowed');
    expect(await ben.api.getInbox()).toEqual([]);

    const requestId = await ana.api.createIntroRequest({ mutual_id: ben.id, message: 'Someone who sells flour?', tags: ['baking'] });
    await expectApiError(ben.api.submitVouch({ request_id: requestId, targets: [{ target_id: cleo.id, note: `Tell Ana: ${THREAT}` }] }), 'text_not_allowed');
    expect(await cleo.api.getInbox()).toEqual([]);
    expect((await ben.api.getInbox())[0]).toMatchObject({ id: requestId, status: 'needs_answer' });
    // A better note goes through, and so does the Accept that posts it in the group chat.
    await ben.api.submitVouch({ request_id: requestId, targets: [{ target_id: cleo.id, note: 'Ana is lovely.' }] });
    expect((await cleo.api.respondToIntro(requestId, true)).conversation_id).toBeTruthy();
  });

  it('messages: the sender is told, the other person sees and hears nothing', async () => {
    const chat = await ana.api.openDirectChat(ben.id);
    await ana.api.sendMessage({ conversation_id: chat, body: 'Hi Ben, see https://example.org' });
    const notified = (await ben.api.listNotifications()).length;
    await expectApiError(ana.api.sendMessage({ conversation_id: chat, body: THREAT }), 'text_not_allowed');
    for (const person of [ana, ben]) {
      expect((await person.api.listMessages(chat)).map((m) => m.body)).toEqual(['Hi Ben, see https://example.org']);
    }
    expect((await ben.api.listNotifications()).length).toBe(notified);
    expect((await ben.api.getChats()).find((c) => c.id === chat)?.last_message?.preview).toBe('Hi Ben, see https://example.org');
  });
});

interface StaffReport {
  reason: string;
  note: string | null;
  reporter_first_name: string;
  reported_first_name: string;
  message_id: string | null;
  message_body: string | null;
}
const staffReports = (reported: TestUser) =>
  sql<StaffReport>(
    `select reason, note, reporter_first_name, reported_first_name, message_id, message_body
     from private.staff_reports where reported_id = $1 order by id`, [reported.id]);

describe('reports', () => {
  it('report_user takes child_safety, sexual_content and threats, and staff see them', async () => {
    const [ana, ben] = [await createUser('Ana'), await createUser('Ben')];
    for (const reason of ['child_safety', 'sexual_content', 'threats']) {
      await rpc(ana, 'report_user', { p_user: ben.id, p_reason: reason });
    }
    expect((await staffReports(ben)).map((r) => [r.reason, r.reporter_first_name, r.message_body]))
      .toEqual([['child_safety', 'Ana', null], ['sexual_content', 'Ana', null], ['threats', 'Ana', null]]);
    await expectApiError(rpc(ana, 'report_user', { p_user: ben.id, p_reason: 'boring' }), 'invalid_input');
  });

  it('report_message keeps a copy of the message for staff, also when the chat is gone', async () => {
    const [ana, ben] = [await createUser('Ana'), await createUser('Ben')];
    await meet(ana, ben);
    const chat = await ben.api.openDirectChat(ana.id);
    const message = await ben.api.sendMessage({ conversation_id: chat, body: 'Something unkind.' });
    const heard = (await ben.api.listNotifications()).length;
    expect(await rpc(ana, 'report_message', { p_message: message.id, p_reason: 'harassment', p_note: '  He keeps doing it. ' })).toBeNull();
    const copy = {
      reason: 'harassment', note: 'He keeps doing it.', reporter_first_name: 'Ana', reported_first_name: 'Ben', message_body: 'Something unkind.',
    };
    expect(await staffReports(ben)).toEqual([{ ...copy, message_id: String(message.id) }]);
    // Ben is not told: no notification, and his chat looks the same.
    expect((await ben.api.listNotifications()).length).toBe(heard);
    expect((await ben.api.listMessages(chat)).map((m) => m.id)).toEqual([message.id]);
    await sql('delete from public.messages where id = $1', [message.id]);
    expect(await staffReports(ben)).toEqual([{ ...copy, message_id: null }]);
  });

  it('only a message I can see and did not write; everything else is the same not_allowed', async () => {
    const [ana, ben, cleo, zed] = [await createUser('Ana'), await createUser('Ben'), await createUser('Cleo'), await createUser('Zed')];
    await meet(ana, ben);
    await meet(ben, cleo);
    const { conversationId } = await introduce(ana, ben, cleo);
    const mine = await ana.api.sendMessage({ conversation_id: conversationId, body: 'Hello both' });
    const system = (await ana.api.listMessages(conversationId)).find((m) => m.kind === 'system')!;
    const report = (user: TestUser, id: number) => rpc(user, 'report_message', { p_message: id, p_reason: 'spam' });
    for (const [user, id] of [[zed, mine.id], [ana, mine.id], [ana, system.id], [ana, 9_007_199_254_740_991]] as const) {
      await expectApiError(report(user, id), 'not_allowed');
    }
    // The introducer's note is a person's words, so it can be reported.
    const note = (await ana.api.listMessages(conversationId)).find((m) => m.kind === 'intro')!;
    await report(ana, note.id);
    expect((await staffReports(ben)).map((r) => r.message_body)).toEqual([note.body]);
    // Sent while I block them: I cannot see it, so I cannot report it.
    await cleo.api.blockUser(ana.id);
    const unseen = await ana.api.sendMessage({ conversation_id: conversationId, body: 'Are you there?' });
    await expectApiError(report(cleo, unseen.id), 'not_allowed');
    expect(await staffReports(ana)).toEqual([]);
    await expectApiError(rpc(cleo, 'report_message', { p_message: mine.id, p_reason: 'boring' }), 'invalid_input');
    await expectApiError(rpc(cleo, 'report_message', { p_message: mine.id, p_reason: 'spam', p_note: 'x'.repeat(501) }), 'invalid_input');
  });

  it('both kinds share the limit of 20 an hour', async () => {
    const [ana, ben] = [await createUser('Ana'), await createUser('Ben')];
    await meet(ana, ben);
    const chat = await ben.api.openDirectChat(ana.id);
    const { id } = await ben.api.sendMessage({ conversation_id: chat, body: 'Hi' });
    for (let i = 0; i < 10; i += 1) {
      await rpc(ana, 'report_message', { p_message: id, p_reason: 'spam' });
      await rpc(ana, 'report_user', { p_user: ben.id, p_reason: 'spam' });
    }
    await expectApiError(rpc(ana, 'report_message', { p_message: id, p_reason: 'spam' }), 'rate_limited');
    await expectApiError(rpc(ana, 'report_user', { p_user: ben.id, p_reason: 'spam' }), 'rate_limited');
  });
});

interface Export {
  exported_at: string;
  profile: Record<string, unknown>;
  connections: { first_name: string; kind: string; connected_at: string; introduced_by: string | null }[];
  asks: { asked: string; message: string; tags: string[]; asked_at: string; status: string; introduced_to: string | null }[];
  vouches: { for: string; to: string; note: string; vouched_at: string }[];
  link_asks: { asked_at: string; status: string; first_name: string | null }[];
  messages: { chat_with: string[]; body: string; sent_at: string }[];
  blocked: { first_name: string; blocked_at: string }[];
  settings: Record<string, unknown>;
}

describe('export_my_data', () => {
  let ana: TestUser;
  let mine: Export;
  const people = new Map<string, TestUser>();
  const get = (name: string) => people.get(name)!;

  // Ana met Ben, Gus, Fay and Hal. Ben introduced her to Cleo; Dov ignored her; Ivo has not
  // answered. Eve is someone Ben knows. Fay blocked her, she blocked Gus, Hal reported her.
  beforeAll(async () => {
    ana = await createUser('Ana', { bio: 'I bake.', tags: ['baking'] });
    for (const name of ['Ben', 'Cleo', 'Dov', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivo']) people.set(name, await createUser(name, { tags: [`tag-of-${name.toLowerCase()}`] }));
    for (const name of ['Ben', 'Fay', 'Gus', 'Hal']) await meet(ana, get(name));
    for (const name of ['Cleo', 'Dov', 'Eve', 'Ivo']) await meet(get('Ben'), get(name));

    const { conversationId } = await introduce(ana, get('Ben'), get('Cleo'), ['baking']);
    await ana.api.sendMessage({ conversation_id: conversationId, body: 'Hello Cleo' });
    await get('Cleo').api.sendMessage({ conversation_id: conversationId, body: 'Words of Cleo' });
    for (const name of ['Dov', 'Ivo']) {
      const request = await ana.api.createIntroRequest({ mutual_id: get('Ben').id, message: `Ask for the case of ${name === 'Dov' ? 'one' : 'two'}`, tags: [] });
      await get('Ben').api.submitVouch({ request_id: request, targets: [{ target_id: get(name).id, note: 'Secret note' }] });
      if (name === 'Dov') await get('Dov').api.respondToIntro(request, false);
    }
    // Ana vouches too: Hal asks her for Ben.
    const asked = await get('Hal').api.createIntroRequest({ mutual_id: ana.id, message: 'Words of the asker', tags: [] });
    await ana.api.submitVouch({ request_id: asked, targets: [{ target_id: get('Ben').id, note: 'Hal is kind.' }] });

    const direct = await ana.api.openDirectChat(get('Ben').id);
    await ana.api.sendMessage({ conversation_id: direct, body: 'Hi Ben' });
    await get('Ben').api.sendMessage({ conversation_id: direct, body: 'Words of Ben' });
    await ana.api.setMuted(direct, true);
    await get('Fay').api.blockUser(ana.id);
    await ana.api.blockUser(get('Gus').id);
    await get('Hal').api.reportUser({ user_id: ana.id, reason: 'spam', note: 'Reported by somebody' });
    await rpc(ana, 'update_profile', { p_ai_enabled: true, p_adult: true });
    mine = await rpc<Export>(ana, 'export_my_data');
  });

  it('holds what I put in', async () => {
    expect(mine.profile).toMatchObject({ email: ana.email, first_name: 'Ana', sentence: 'I bake.', tags: ['baking'] });
    expect(mine.profile.adult_confirmed_at).toBeTruthy();
    expect(mine.connections.map((c) => [c.first_name, c.kind, c.introduced_by]))
      .toEqual([['Ben', 'met', null], ['Hal', 'met', null], ['Cleo', 'introduced', 'Ben']]);
    // Their statuses are compared with the Inbox below.
    expect(mine.asks.map((a) => [a.asked, a.message, a.tags, a.introduced_to])).toEqual([
      ['Ben', expect.stringContaining('introduce me'), ['baking'], 'Cleo'],
      ['Ben', 'Ask for the case of one', [], null],
      ['Ben', 'Ask for the case of two', [], null],
    ]);
    expect(mine.vouches.map((v) => [v.for, v.to, v.note])).toEqual([['Hal', 'Ben', 'Hal is kind.']]);
    expect(mine.messages.map((m) => [[...m.chat_with].sort(), m.body])).toEqual([[['Ben', 'Cleo'], 'Hello Cleo'], [['Ben'], 'Hi Ben']]);
    expect(mine.blocked.map((b) => b.first_name)).toEqual(['Gus']);
    expect(mine.settings).toEqual({
      ai_enabled: true, tour_done_at: null, muted_chats: [['Ben']],
      notifications: { introductions: true, messages: true, reminders: true, paused_until: null },
      time_zone: 'UTC',
    });
  });

  it('agrees with what the app shows me: asks as in my Inbox, connections as in Network', async () => {
    const inbox = [...(await ana.api.getInbox()), ...(await ana.api.getPastRequests())].filter((r) => r.role === 'requester');
    expect(new Map(mine.asks.map((a) => [a.message, a.status]))).toEqual(new Map(inbox.map((r) => [r.message, r.status])));
    expect(mine.connections.map((c) => c.first_name).sort()).toEqual((await ana.api.getNetwork()).map((c) => c.first_name).sort());
  });

  it('names nobody I must not know about, says nothing of blocks and reports against me, holds no id and no words of others', () => {
    const text = JSON.stringify(mine);
    for (const hidden of ['Dov', 'Eve', 'Ivo', 'Fay', 'ignored', 'passed', 'tag-of-', 'Secret note', 'Words of', 'Reported by', 'report']) {
      expect(text, hidden).not.toContain(hidden);
    }
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/);
    expect(Object.keys(mine).sort()).toEqual(['asks', 'blocked', 'closed_steps', 'connections', 'exported_at', 'introduced', 'introductions', 'kept_asks', 'link_asks', 'messages', 'profile', 'settings', 'vouches']);
  });

  it('an ask I can no longer see, because I blocked who I asked, keeps my words and names nobody new', async () => {
    const [ola, pim, rob] = [await createUser('Ola'), await createUser('Pim'), await createUser('Rob')];
    await meet(ola, pim);
    await meet(pim, rob);
    const request = await ola.api.createIntroRequest({ mutual_id: pim.id, message: 'My own words', tags: [] });
    await pim.api.submitVouch({ request_id: request, targets: [{ target_id: rob.id, note: 'A note' }] });
    await ola.api.blockUser(pim.id);
    const out = await rpc<Export>(ola, 'export_my_data');
    expect(out.asks.map((a) => [a.asked, a.message, a.status, a.introduced_to])).toEqual([['Pim', 'My own words', 'closed', null]]);
    expect(JSON.stringify(out)).not.toContain('Rob');
  });

  it('my asks through a link read as the app shows them: a name after the yes only, and a no like silence', async () => {
    const mia = await createUser('Mia');
    const asks = async () => (await rpc<Export>(mia, 'export_my_data')).link_asks.map((a) => [a.status, a.first_name]);
    const owners: TestUser[] = [];
    const answered = [true, false, null];
    for (const [i, yes] of answered.entries()) {
      const owner = await createUser(`Owner${'abc'[i]}`);
      owners.push(owner);
      const { claim } = await rpc<{ claim: string }>(mia, 'claim_qr_token', { p_token: (await owner.api.createQrToken()).token });
      await rpc(mia, 'ask_to_connect', { p_claim: claim });
      const [ask] = await rpc<{ id: string }[]>(owner, 'get_link_asks');
      if (yes !== null) await rpc(owner, 'answer_link_ask', { p_id: ask!.id, p_accept: yes });
    }
    expect(await asks()).toEqual([['connected', 'Ownera'], ['asked', null], ['asked', null]]);
    await owners[0]!.api.blockUser(mia.id);
    expect((await asks())[0]).toEqual(['closed', null]);
    await sql(`update public.link_claims set asked_at = asked_at - interval '25 hours' where asked_by = $1`, [mia.id]);
    expect(await asks()).toEqual([['closed', null], ['closed', null], ['closed', null]]);
    // An owner reads nothing of who asked: that is not theirs.
    expect((await rpc<Export>(owners[2]!, 'export_my_data')).link_asks).toEqual([]);
    await sql(`update public.link_claims set asked_at = asked_at - interval '7 days' where asked_by = $1`, [mia.id]);
    expect(await asks()).toEqual([]);
  });

  it('5 in 24 hours, then rate_limited; the sixth works a day later', async () => {
    const mia = await createUser('Mia');
    for (let i = 0; i < 5; i += 1) await rpc(mia, 'export_my_data');
    await expectApiError(rpc(mia, 'export_my_data'), 'rate_limited');
    await sql(`update private.export_calls set called_at = called_at - interval '24 hours' where user_id = $1`, [mia.id]);
    expect(await rpc<Export>(mia, 'export_my_data')).toMatchObject({ connections: [], asks: [], messages: [] });
    await mia.api.deleteAccount();
    expect(await sql('select 1 from private.export_calls where user_id = $1', [mia.id])).toEqual([]);
  });

  it('needs a finished profile', async () => {
    await expectApiError(rpc(await createUser('Nia', { onboard: false }), 'export_my_data'), 'needs_profile');
  });
});
