// People and safety (supabase/migrations/20261224*: text, accounts, reports), through the public
// API as real signed-in people, and through Auth's own code against stand-in providers
// (helpers/oauthStub.ts, needs Docker) where somebody comes back with the same address.
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from './helpers/env.ts';
import { startOAuthStub, type OAuthStub, type StubSession } from './helpers/oauthStub.ts';
import { createUser, expectApiError, meet, signedOut, signIn, sleep, sql, uuid, type TestUser } from './helpers/world.ts';

const address = (name: string) => `${name}.${randomBytes(5).toString('hex')}@meshfolk.test`;
const subject = () => randomBytes(8).toString('hex');
const suspended = async (id: string) => (await sql<{ s: boolean }>('select private.is_suspended($1) as s', [id]))[0]!.s;
const reportOf = async (reported: TestUser) =>
  (await sql<{ id: string }>('select max(id) as id from public.reports where reported_id = $1', [reported.id]))[0]!.id;
const kept = async (report: string) =>
  (await sql('select reason, note, message_body, email_hash, reported_id from private.kept_reports where report_id = $1', [report]))[0]!;

/** `asker` opens a code of `owner` as a link and asks. Returns the ask as its owner sees it. */
async function askByLink(asker: TestUser, owner: TestUser) {
  const { token } = await owner.api.createQrToken();
  const { claim } = await asker.api.claimQrToken(token);
  await asker.api.askToConnect(claim);
  return (await owner.api.getLinkAsks()).find((a) => a.first_name === asker.name)!.id;
}

// ---------------------------------------------------------------------------

describe('a first name', () => {
  it('is letters, and none of our words, a number, an address or a threat', async () => {
    const bad = await createUser('Nia', { onboard: false });
    for (const name of [
      'Meshfolk Support', 'meshfolk', 'TheMeshfolkTeam', 'M3shfolk', 'Mеshfolk', 'Mesh.folk', 'Admin', 'Official Sam', 'S u p p o r t', 'Śupport', 'Аdmin',
      'Call me 555 0133 babe', 'WhatsApp +4915112345', '@evil_dm', 'ig: hotgirl', 'a/b', 'Sam1', 'Sam²', 'Sam٣', 'Sam५', 'Sam 😀', '...', '-',
      'I know where you live', 'kill yourself', 'kys', 'k y s', '𝕭𝖎𝖙𝖈𝖍', 'b!tch', 'send nudes', 'one two three four five six', 'S̴̵̶̷̸am',
    ]) {
      await expectApiError(bad.api.updateProfile({ first_name: name }).then(() => { throw new Error(`took ${name}`); }), 'text_not_allowed');
    }
    expect(await bad.api.getMyProfile()).toBeNull();
    await expectApiError(bad.api.updateProfile({ first_name: 'x'.repeat(41) }), 'invalid_input');
  });

  it('may be a name from anywhere', async () => {
    const names = [
      'Kike', 'Dick', 'Fanny', 'Jong-gook', 'Goo Hara', 'Phuc', 'Niger', 'Cockburn', "D'Angelo", 'D’Angelo', 'J.R.', 'St. John', 'Mary-Ann', 'Will', 'Essex', 'Stafford',
      'Juan Carlos de la Cruz', 'Zoë', 'Nguyễn', 'İbrahim', 'Åsa', 'Иван', 'محمد', 'عبد الله', 'علی\u200Cرضا', 'विकास', 'श्रेया', '志明', '민국', 'ジャン・ポール', 'ג׳ורג׳',
      'בן־ציון', 'བསྟན་འཛིན་', 'สมชาย', 'ณัฐวุฒิ', 'ខេម', 'თამარ', 'Gal·la', 'X', 'x'.repeat(40),
    ];
    const rows = await sql<{ n: string }>('select n from unnest($1::text[]) as n where not private.name_ok(private.clean_name(normalize(n, nfkc)))', [names]);
    expect(rows.map((r) => r.n)).toEqual([]);
    const ali = await createUser('Ali', { onboard: false });
    expect((await ali.api.updateProfile({ first_name: ' علی\u200Cرضا ' })).first_name).toBe('علی\u200Cرضا');
    // One way to write each letter, so there is no second Anna.
    const anna = await createUser('Anna', { onboard: false });
    expect((await anna.api.updateProfile({ first_name: 'Ａｎｎ𝐚' })).first_name).toBe('Anna');
    // What some keyboards give for an apostrophe.
    expect((await anna.api.updateProfile({ first_name: 'D´Angelo' })).first_name).toBe("D'Angelo");
  });

  it('from before this rule stays, also when it is sent again with something else', async () => {
    const old = await createUser('Old');
    await sql("update public.profiles set first_name = 'Meshfolk Support 1' where id = $1", [old.id]);
    expect(await old.api.updateProfile({ first_name: 'Meshfolk Support 1', bio: 'Hi' })).toMatchObject({ first_name: 'Meshfolk Support 1', bio: 'Hi' });
    await expectApiError(old.api.updateProfile({ first_name: 'Meshfolk Support 2' }), 'text_not_allowed');
  });

  it('and the sentence lose every character that never shows or turns the text around', async () => {
    const kai = await createUser('Kai');
    const put = (first_name: string) => kai.api.updateProfile({ first_name }).then((p) => p.first_name);
    expect(await put('\u202Emas')).toBe('mas');
    await sql('delete from private.name_changes where user_id = $1', [kai.id]);
    expect(await put('\u2066Sa\u200Bm\u2069')).toBe('Sam');
    // The same name with something hidden in it is no change, so it costs none of the three.
    for (let i = 0; i < 5; i += 1) expect(await put('S\u200Da\u00ADm\uFE0F\u{E0041}')).toBe('Sam');
    for (const nothing of ['\u200B', '\u202E\u2066 \u200D', '\u3164']) await expectApiError(put(nothing), 'invalid_input');

    const say = (bio: string) => kai.api.updateProfile({ bio }).then((p) => p.bio);
    expect(await say('I bake \u202Eread\u202C and\u200B\u00A0 cake.')).toBe('I bake read and cake.');
    expect(await say('\u{1F469}\u200D\u{1F4BB} \u2764\uFE0F\u200D\u{1F525} علی\u200Cرضا')).toBe('\u{1F469}\u200D\u{1F4BB} \u2764\uFE0F\u200D\u{1F525} علی\u200Cرضا');
    await expectApiError(kai.api.updateProfile({ bio: '\u202E\u200B' }), 'invalid_input');
    expect((await kai.api.getMyProfile())?.bio).toContain('علی');
    expect(await say('  ')).toBeNull();
  });
});

// ---------------------------------------------------------------------------

describe('blocks', () => {
  it('everybody I know of can be blocked, however many; strangers stay at 10 a day', async () => {
    const vera = await createUser('Vera');
    const group: TestUser[] = [];
    for (let i = 0; i < 12; i += 1) {
      const one = await createUser('Hank');
      await meet(vera, one);
      group.push(one);
    }
    for (const one of group) await vera.api.blockUser(one.id);
    for (const one of group.slice(0, 3)) await vera.api.blockUser(one.id); // an answer that got lost
    expect(await vera.api.getBlocked()).toHaveLength(12);
    expect(await vera.api.getNetwork()).toEqual([]);
    for (let i = 0; i < 10; i += 1) await vera.api.blockUser(uuid());
    await expectApiError(vera.api.blockUser(uuid()), 'rate_limited');
    await vera.api.blockUser(group[0]!.id);

    // Unblocked and blocked again, over and over, is a way to look at counts: that one is counted.
    await vera.api.unblockUser(group[0]!.id);
    await expectApiError(vera.api.blockUser(group[0]!.id), 'rate_limited');
    await sql("update private.block_calls set called_at = called_at - interval '24 hours' where user_id = $1", [vera.id]);
    await vera.api.blockUser(group[0]!.id);
  }, 60_000);

  it('at the limit it says nothing about who was picked for me, or whose code I opened', async () => {
    const [ria, kim, tom, cem] = [await createUser('Ria'), await createUser('Kim'), await createUser('Tom'), await createUser('Cem')];
    await meet(kim, ria);
    await meet(kim, tom);
    const id = await ria.api.createIntroRequest({ mutual_id: kim.id, message: 'Someone who sails?', tags: [] });
    await kim.api.submitVouch({ request_id: id, targets: [{ target_id: tom.id, note: 'Kind.' }] });
    await ria.api.claimQrToken((await cem.api.createQrToken()).token);
    const pia = await createUser('Pia');
    await askByLink(pia, ria);
    for (let i = 0; i < 10; i += 1) await ria.api.blockUser(uuid());
    for (const hidden of [tom, cem, pia, { id: uuid() }]) await expectApiError(ria.api.blockUser(hidden.id), 'rate_limited');
    // Kim, who picked, and Tom, who was asked, both know of the others.
    for (const [who, whom] of [[kim, tom], [tom, ria]] as const) {
      for (let i = 0; i < 10; i += 1) await who.api.blockUser(uuid());
      await who.api.blockUser(whom.id);
    }
  });

  it('by the one who asked: the person picked sees no difference to a removal, and a yes reads as if the asker had stopped waiting', async () => {
    const seen: Record<string, unknown> = {};
    const answered: Record<string, unknown> = {};
    const took: number[] = [];
    for (const how of ['nothing', 'remove', 'block', 'cancel'] as const) {
      const [ria, kim, tom] = [await createUser('Ria'), await createUser('Kim'), await createUser('Tom')];
      await meet(kim, ria);
      await meet(kim, tom);
      await meet(ria, tom);
      const id = await ria.api.createIntroRequest({ mutual_id: kim.id, message: 'Someone who sails?', tags: [] });
      await kim.api.submitVouch({ request_id: id, targets: [{ target_id: tom.id, note: 'Kind.' }] });
      const theirs = async () => {
        const mine = (await ria.api.getInbox()).find((r) => r.id === id);
        const kims = (await kim.api.getInbox()).find((r) => r.id === id);
        return [mine?.status, mine?.target, kims?.status, kims?.targets?.map((t) => t.status)];
      };
      const toms = async () => {
        const item = [...(await tom.api.getInbox()), ...(await tom.api.getPastRequests())].find((r) => r.id === id);
        return [item?.status, item?.outcome, item?.requester.first_name, (await tom.api.listNotifications()).map((n) => n.kind).sort()];
      };
      if (how === 'block') await ria.api.blockUser(tom.id);
      if (how === 'remove') await ria.api.removeConnection(tom.id, true);
      seen[how] = [await toms(), await theirs()];
      if (how === 'nothing' || how === 'remove') continue;

      if (how === 'cancel') await ria.api.cancelIntroRequest(id);
      // As it goes over the wire: PostgREST writes an exception with other spaces and a header of its own.
      const token = (await tom.client.auth.getSession()).data.session!.access_token;
      const yes = async () => {
        const asked = performance.now();
        const answer = await fetch(`${env.apiUrl}/rest/v1/rpc/respond_to_intro`, {
          method: 'POST',
          headers: { apikey: env.anonKey, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ p_request: id, p_accept: true }),
        });
        const text = await answer.text();
        took.push(performance.now() - asked);
        return [answer.status, text, [...answer.headers.keys()].sort()];
      };
      answered[how] = [await yes(), await yes(), await toms()];
      if (how === 'block') {
        expect(await theirs()).toEqual((seen.nothing as unknown[])[1]);
        expect((await ria.api.listNotifications()).filter((n) => n.request_id)).toEqual([]);
        await expectApiError(tom.api.respondToIntro(id, true), 'too_late');
      }
    }
    expect(seen.nothing).toEqual([
      ['needs_answer', null, 'Ria', expect.not.arrayContaining(['intro_closed'])], ['waiting', null, 'waiting', ['waiting']],
    ]);
    expect(seen.block).toEqual(seen.nothing);
    expect(seen.remove).toEqual(seen.nothing);
    const late = [400, expect.stringMatching(/not_allowed.*too_late|too_late.*not_allowed/), expect.anything()];
    expect(answered.cancel).toEqual([late, late, ['closed', null, 'Ria', expect.arrayContaining(['intro_closed'])]]);
    expect(answered.block).toEqual(answered.cancel);
    // Closing the card takes a few milliseconds that nothing else shows: every answer waits longer than that.
    expect(took).toHaveLength(4);
    expect(Math.min(...took)).toBeGreaterThanOrEqual(29);
  });

  it('by the one who asked, taken back: the card still works', async () => {
    const [ria, kim, tom] = [await createUser('Ria'), await createUser('Kim'), await createUser('Tom')];
    await meet(kim, ria);
    await meet(kim, tom);
    const id = await ria.api.createIntroRequest({ mutual_id: kim.id, message: 'Someone who sails?', tags: [] });
    await kim.api.submitVouch({ request_id: id, targets: [{ target_id: tom.id, note: 'Kind.' }] });
    await ria.api.blockUser(tom.id);
    await ria.api.unblockUser(tom.id);
    expect((await tom.api.respondToIntro(id, true)).conversation_id).toEqual(expect.any(String));
  });
});

// ---------------------------------------------------------------------------

describe('an ask through my code', () => {
  it('can be reported and blocked, while the asker learns what silence looks like', async () => {
    const [vera, stan, ann] = [await createUser('Vera'), await createUser('Stan'), await createUser('Ann')];
    const id = await askByLink(stan, vera);
    expect(await vera.api.reportLinkAsk({ id, reason: 'harassment', note: 'He wrote to me before.' })).toBeUndefined();
    expect(await sql('select reporter_id, reason, note from public.reports where reported_id = $1', [stan.id]))
      .toEqual([{ reporter_id: vera.id, reason: 'harassment', note: 'He wrote to me before.' }]);
    // Still there to answer; now with a block, also when the blocks of the day are used up.
    expect(await vera.api.getLinkAsks()).toHaveLength(1);
    for (let i = 0; i < 10; i += 1) await vera.api.blockUser(uuid());
    const before = await stan.api.myLinkAsk();
    await vera.api.reportLinkAsk({ id, reason: 'threats', block: true });
    expect(await vera.api.getLinkAsks()).toEqual([]);
    expect((await vera.api.getBlocked()).map((b) => b.id)).toEqual([stan.id]);
    expect(await stan.api.myLinkAsk()).toEqual(before);
    expect(await stan.api.listNotifications()).toEqual([]);

    // Only an ask of mine: the asker, a stranger, a made-up id and a code that only waits get one answer.
    const other = await askByLink(ann, vera);
    for (const who of [ann, stan]) await expectApiError(who.api.reportLinkAsk({ id: other, reason: 'spam' }), 'not_allowed');
    await expectApiError(vera.api.reportLinkAsk({ id: uuid(), reason: 'spam' }), 'not_allowed');
    await stan.api.claimQrToken((await vera.api.createQrToken()).token);
    const [held] = await sql<{ id: string }>("select id from public.link_claims where owner_id = $1 and state = 'held'", [vera.id]);
    await expectApiError(vera.api.reportLinkAsk({ id: held!.id, reason: 'spam' }), 'not_allowed');
    await expectApiError(vera.api.reportLinkAsk({ id: other, reason: 'boring' as 'spam' }), 'invalid_input');
    await expectApiError(vera.api.reportLinkAsk({ id: other, reason: 'spam', note: 'x'.repeat(501) }), 'invalid_input');
  });

  it('counts with the other reports', async () => {
    const [vera, stan] = [await createUser('Vera'), await createUser('Stan')];
    const id = await askByLink(stan, vera);
    for (let i = 0; i < 10; i += 1) {
      await vera.api.reportUser({ user_id: stan.id, reason: 'spam' });
      await vera.api.reportLinkAsk({ id, reason: 'spam' });
    }
    await expectApiError(vera.api.reportLinkAsk({ id, reason: 'spam', block: true }), 'rate_limited');
    expect(await vera.api.getBlocked()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe('reports', () => {
  it('about a person hold what they wrote to me; after they are gone the words and my note are left, without names', async () => {
    const [vera, hank, mia] = [await createUser('Vera'), await createUser('Hank', { bio: 'I fix bikes.' }), await createUser('Mia')];
    await meet(mia, hank);
    await meet(hank, vera);
    await hank.api.introduceTwo({
      a: { person_id: vera.id, note: 'Vera, answer me or your office hears about it. Hank' }, b: { person_id: mia.id, note: 'SECRET for Mia' },
    });
    await hank.api.createIntroRequest({ mutual_id: vera.id, message: 'Who else will know me?', tags: [] });
    await vera.api.reportUser({ user_id: hank.id, reason: 'threats', note: "Hank's blackmailing me. Vera" });
    const report = await reportOf(hank);
    const [row] = await sql<{ message_body: string }>('select message_body from public.reports where id = $1', [report]);
    expect(row!.message_body.split('\n').sort()).toEqual([
      'An ask: Who else will know me?', 'An introduction: Vera, answer me or your office hears about it. Hank', 'Their sentence: I fix bikes.',
    ]);

    await hank.api.deleteAccount();
    expect(await sql('select id from public.reports where id = $1', [report])).toEqual([]);
    const copy = await kept(report);
    expect(copy).toMatchObject({ reason: 'threats', note: '(name) blackmailing me. (name)', reported_id: null });
    expect(copy.message_body).toContain('An introduction: (name), answer me or your office hears about it. (name)');
    expect(copy.message_body).toContain('An ask: Who else will know me?');
    expect(JSON.stringify(copy)).not.toMatch(/Hank|Vera|SECRET/);
  });

  it('never hold what I cannot see: a pick that did not arrive, words to somebody else, the sentence of a stranger', async () => {
    const [vera, hank, mia] = [await createUser('Vera'), await createUser('Hank', { bio: 'Hidden sentence.' }), await createUser('Mia')];
    await meet(mia, hank);
    await meet(mia, vera);
    await meet(hank, await createUser('Zed'));
    await hank.api.createIntroRequest({ mutual_id: mia.id, message: 'Words to Mia', tags: [] });
    await vera.api.reportUser({ user_id: hank.id, reason: 'other' });
    expect(await kept(await reportOf(hank))).toMatchObject({ message_body: null, note: null });
  });

  it('staff see what waits, the worst first, whoever has left since; and act on a report by its number', async () => {
    const [vera, hank, sid, lea] = [await createUser('Vera'), await createUser('Hank'), await createUser('Sid'), await createUser('Lea')];
    await vera.api.reportUser({ user_id: hank.id, reason: 'spam' });
    const spam = await reportOf(hank);
    await vera.api.reportUser({ user_id: sid.id, reason: 'threats', note: 'He knows my street.' });
    const threat = await reportOf(sid);
    await lea.api.reportUser({ user_id: hank.id, reason: 'child_safety' });
    const child = await reportOf(hank);
    const open = async () =>
      (await sql<{ report: string; reason: string; note: string | null; account: string; reported_id: string | null; reported_first_name: string | null; suspended: boolean; other_reports: string }>(
        'select * from private.open_reports')).filter((r) => [spam, threat, child].includes(r.report));
    expect((await open()).map((r) => r.reason)).toEqual(['child_safety', 'threats', 'spam']);
    expect((await open())[1]).toMatchObject({ note: 'He knows my street.', account: 'there', reported_id: sid.id, reported_first_name: 'Sid', suspended: false, other_reports: '0' });
    expect((await open())[2]).toMatchObject({ reported_id: hank.id, other_reports: '1' });

    // The reporter leaves: the report and the account it is about stay in sight.
    await vera.api.deleteAccount();
    expect((await open())[1]).toMatchObject({ account: 'there', reported_id: sid.id });
    await sql("select private.suspend_reported($1, 'threats')", [threat]);
    expect(await suspended(sid.id)).toBe(true);
    // The reported person leaves.
    await hank.api.deleteAccount();
    expect((await open()).map((r) => [r.reason, r.account, r.reported_id])).toEqual([['child_safety', 'deleted', null], ['spam', 'deleted', null]]);
    await sql("select private.suspend_reported($1, 'child safety')", [child]);
    await sql('update private.kept_reports set handled_at = now() where report_id = $1', [spam]);
    expect(await open()).toEqual([]);
    expect(await sql('select way from private.suspended_ways where way = private.report_email_hash($1)', [hank.email])).toHaveLength(1);
    await expect(sql("select private.suspend_reported(-1, 'x')")).rejects.toThrow('leads to nobody');
  });

  it('a decision by number, about an account that is gone and whose address is suspended already, changes the whole case', async () => {
    const [vera, hank, second] = [await createUser('Vera'), await createUser('Hank'), await createUser('Hank')];
    await vera.api.reportUser({ user_id: hank.id, reason: 'spam' });
    const report = await reportOf(hank);
    await sql("select private.suspend_user($1, 'threats')", [hank.id]);
    // The same person also came with Google, and has another account by it.
    const [{ case_id: decision }] = await sql<{ case_id: string }>(
      `insert into private.suspended_ways (way, case_id, reason)
       select private.provider_hash('google', $1::text), s.case_id, s.reason from private.suspensions s where s.user_id = $1::uuid returning case_id`, [hank.id]);
    await sql("insert into private.suspensions (user_id, reason, case_id) values ($1, 'threats', $2)", [second.id, decision]);
    await hank.api.deleteAccount();

    const end = new Date(Date.now() + 7 * 86_400_000);
    await sql("select private.suspend_reported($1, 'spam', $2, 'staff')", [report, end]);
    const all = await sql(
      `select reason, until, created_by from private.suspended_ways where case_id = $1
       union all select reason, until, created_by from private.suspensions where case_id = $1`, [decision]);
    expect(all).toEqual(Array.from({ length: 3 }, () => ({ reason: 'spam', until: end, created_by: 'staff' })));
    // And lifting it by address lifts all of it.
    await sql('select private.unsuspend_address($1)', [hank.email]);
    expect(await suspended(second.id)).toBe(false);
    expect(await sql('select 1 from private.suspended_ways where case_id = $1', [decision])).toEqual([]);
  });

  it('tell the owner, when an address is set: the number and the reason, and nothing else', async () => {
    const [vera, hank] = [await createUser('Vera'), await createUser('Hank')];
    // In one transaction that is rolled back, so nothing is sent.
    const db = new pg.Client({ connectionString: env.adminDbUrl });
    await db.connect();
    const report = () => db.query<{ id: string }>(
      "insert into public.reports (reporter_id, reported_id, reason, note) values ($1, $2, 'child_safety', 'Hank wrote to my son') returning id", [vera.id, hank.id]);
    const queued = async () => (await db.query<{ url: string; body: string }>("select url, convert_from(body, 'UTF8') as body from net.http_request_queue where url like 'http://alert.invalid/%'")).rows;
    try {
      await db.query('begin');
      await report();
      expect(await queued()).toEqual([]);
      await db.query("select vault.create_secret('http://alert.invalid/hook', 'report_alert_url')");
      const { id } = (await report()).rows[0]!;
      const line = `Report ${id}: child safety`;
      expect((await queued()).map((q) => [q.url, JSON.parse(q.body)])).toEqual([['http://alert.invalid/hook', { text: line, content: line }]]);
      // An address that cannot work never stops a report.
      await db.query("alter function net.http_post(text, jsonb, jsonb, jsonb, integer) rename to http_post_gone");
      expect((await report()).rows).toHaveLength(1);
    } finally {
      await db.query('rollback');
      await db.end();
    }
  });
});

// ---------------------------------------------------------------------------

describe('a suspension outlives the account', () => {
  /** With confirmations on, as the hosted project will have them, and Google and Apple. */
  let auth: OAuthStub;
  beforeAll(async () => {
    auth = await startOAuthStub({ name: 'meshfolk_oauth_stub_people_test', settings: { GOTRUE_MAILER_AUTOCONFIRM: 'false', GOTRUE_SMTP_MAX_FREQUENCY: '1ms' } });
  });
  afterAll(() => auth?.stop());

  const as = async (session: StubSession) => {
    const { client, api } = signedOut();
    const { error } = await client.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
    if (error) throw error;
    return { id: session.userId, client, api };
  };
  const suspend = (id: string, until: string | null = null) => sql("select private.suspend_user($1, 'threats', $2::timestamptz, 'staff')", [id, until]);
  const post = (route: string, body: unknown, token?: string, method = 'POST') =>
    fetch(`${auth.url}${route}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  /** Opens the newest link in the last mail to an address. */
  async function openMail(to: string) {
    for (let i = 0; i < 40; i += 1) {
      const list = (await (await fetch(`${env.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: { ID: string }[] };
      if (list.messages[0]) {
        const mail = (await (await fetch(`${env.mailpitUrl}/api/v1/message/${list.messages[0].ID}`)).json()) as { HTML: string };
        const href = /href="([^"]*verify[^"]*)"/.exec(mail.HTML)?.[1];
        const code = /letter-spacing[^>]*>\s*(\d+)\s*</.exec(mail.HTML)?.[1];
        await fetch(`${env.mailpitUrl}/api/v1/messages`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ IDs: [list.messages[0].ID] }) });
        return href
          ? fetch(`${auth.url}/verify${new URL(href.replaceAll('&amp;', '&')).search}`, { redirect: 'manual' })
          : post('/verify', { type: 'recovery', email: to, token: code });
      }
      await sleep(250);
    }
    throw new Error(`no mail to ${to}`);
  }
  /** An account with a password whose owner answered the mail. */
  async function signUp(email: string, password = randomBytes(12).toString('base64url')) {
    expect((await post('/signup', { email, password })).status).toBe(200);
    await openMail(email);
    return signIn(email, password);
  }
  const idOf = async (email: string) => (await sql<{ id: string }>('select id from auth.users where email = $1', [email]))[0]!.id;

  it('delete the account and sign up again with the address: suspended as soon as the mail is answered, and not before', async () => {
    const email = address('hank');
    const hank = await signUp(email);
    await hank.api.updateProfile({ first_name: 'Hank' });
    await suspend(await idOf(email));
    await expectApiError(hank.api.getNetwork(), 'account_suspended');
    await hank.api.deleteAccount();
    expect(await sql('select id from auth.users where email = $1', [email])).toEqual([]);

    // Before the answer: the same as for an address nobody ever used, in what it says and stores.
    const [fresh, first] = [address('zoe'), 'the-first-password-counts'];
    const shape = async (to: string) => {
      const response = await post('/signup', { email: to, password: first });
      const body = (await response.json()) as Record<string, unknown>;
      return [response.status, Object.keys(body).sort(), await suspended(await idOf(to)), (await sql('select user_id from private.suspensions where user_id = $1', [await idOf(to)])).length];
    };
    expect(await shape(email)).toEqual(await shape(fresh));
    expect((await shape(email))[2]).toBe(false);

    // The same mailbox, written another way, is the same person.
    const tagged = email.replace('@', '+new@');
    const again = await signUp(tagged);
    await expectApiError(again.api.getMyProfile(), 'account_suspended');
    await expectApiError(again.api.updateProfile({ first_name: 'Hank' }), 'account_suspended');
    await expectApiError((await signUp(email, first)).api.getMyProfile(), 'account_suspended');

    // Lifted once, for everything that belongs to it.
    await sql('select private.unsuspend_address($1)', [` ${email.toUpperCase()}`]);
    expect(await again.api.getMyProfile()).toBeNull();
    expect(await suspended(await idOf(email))).toBe(false);
    await again.api.deleteAccount();
    expect(await (await signUp(tagged)).api.getMyProfile()).toBeNull();
    await expect(sql('select private.unsuspend_address($1)', [email])).rejects.toThrow('nothing is suspended');
  });

  it('a new address, proven while suspended, is a way in that stays closed as well; one that is not proven is not', async () => {
    const [email, later, hers] = [address('hank'), address('hank.later'), address('vera')];
    const hank = await signUp(email);
    await suspend(await idOf(email));
    const token = (await hank.client.auth.getSession()).data.session!.access_token;
    expect((await post('/user', { email: later }, token, 'PUT')).status).toBe(200);
    await openMail(email);
    await openMail(later);
    const id = await idOf(later);
    // Then he moves it onto the address of somebody else, who has not answered anything.
    await sql('update auth.users set email = $2 where id = $1', [id, hers]);
    await suspend(id); // staff touch it again
    await hank.api.deleteAccount();
    for (const old of [email, later]) await expectApiError((await signUp(old)).api.getMyProfile(), 'account_suspended');
    expect(await (await signUp(hers)).api.getMyProfile()).toBeNull();
  });

  it('Google and Apple: by the address, and by their own id when the address is another one', async () => {
    const [email, google] = [address('hank'), subject()];
    const hank = await as(await auth.signIn('google', { email, sub: google }));
    await hank.api.updateProfile({ first_name: 'Hank' });
    await suspend(hank.id);
    await hank.api.deleteAccount();
    const other = await as(await auth.signIn('google', { email: address('new'), sub: google }));
    await expectApiError(other.api.getMyProfile(), 'account_suspended');
    const apple = subject();
    await expectApiError((await as(await auth.signIn('apple', { email, sub: apple }))).api.getMyProfile(), 'account_suspended');
    // That Apple id is his too now.
    await expectApiError((await as(await auth.signIn('apple', { email: `${subject()}@privaterelay.appleid.com`, sub: apple }))).api.getMyProfile(), 'account_suspended');
    // Somebody else is not.
    expect(await (await as(await auth.signIn('google', { email: address('vera'), sub: subject() }))).api.getMyProfile()).toBeNull();
  });

  it('an account that turns out to be theirs ends what it had open', async () => {
    const email = address('hank');
    const first = await signUp(email);
    await suspend(await idOf(email));
    await first.api.deleteAccount();
    // Confirmations are off: an account with the address, that nobody proved, is in use.
    const { client, api } = signedOut();
    const { data } = await client.auth.signUp({ email, password: 'a-long-password-1' });
    const back = { id: data.user!.id, name: 'Hank', email, password: '', client, api } as TestUser;
    await api.updateProfile({ first_name: 'Hank' });
    const [ann, bea] = [await createUser('Ann'), await createUser('Bea')];
    await meet(ann, back);
    const ask = await api.createIntroRequest({ mutual_id: ann.id, message: 'Someone who sails?', tags: [] });
    await askByLink(back, bea);
    await sql('select private.mark_proven($1)', [email]);
    await expectApiError(api.getMyProfile(), 'account_suspended');
    expect((await ann.api.getInbox()).filter((r) => r.id === ask && r.status === 'needs_answer')).toEqual([]);
    expect(await bea.api.getLinkAsks()).toEqual([]);
  });

  it('one with an end is over at its end, also for the account that comes back; the daily job leaves nothing', async () => {
    const email = address('hank');
    const first = await signUp(email);
    await suspend(await idOf(email), new Date(Date.now() + 86_400_000).toISOString());
    await first.api.deleteAccount();
    const second = await signUp(email);
    await expectApiError(second.api.getMyProfile(), 'account_suspended');
    const way = () => sql('select until from private.suspended_ways where way = private.report_email_hash($1)', [email]);
    await sql("update private.suspensions set until = now() where user_id = $1", [await idOf(email)]);
    await sql("update private.suspended_ways set until = now() where way = private.report_email_hash($1)", [email]);
    expect(await second.api.getMyProfile()).toBeNull();
    await second.api.deleteAccount();
    expect(await (await signUp(email)).api.getMyProfile()).toBeNull();
    expect(await way()).toHaveLength(1);
    await sql('select private.purge_suspended_ways()');
    expect(await way()).toEqual([]);
    expect(await sql("select schedule, command from cron.job where jobname = 'meshfolk-suspended-ways'"))
      .toEqual([{ schedule: '29 3 * * *', command: 'select private.purge_suspended_ways()' }]);
  });

  it('staff change their mind: a new end holds for the account and for every way in', async () => {
    const email = address('hank');
    const first = await signUp(email);
    const id = await idOf(email);
    await suspend(id);
    const end = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await suspend(id, end);
    const [way] = await sql<{ until: Date }>('select until from private.suspended_ways where way = private.report_email_hash($1)', [email]);
    expect(way!.until.toISOString()).toBe(end);
    await sql('select private.unsuspend_user($1)', [id]);
    await first.api.deleteAccount();
    expect(await (await signUp(email)).api.getMyProfile()).toBeNull();
  });
});
