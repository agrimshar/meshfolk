// Account safety (supabase/migrations/20261224000300_accounts.sql).
//
// 1. Signing out ends the session in the database at once, on every way in.
// 2. Suspension: the person is out, everyone else sees only what a block or a pass looks like.
// 3. Someone who signed up with an address they never proved loses the account, and the owner of
//    the address gets it empty, when that owner continues with Google or Apple. Whoever did prove
//    it keeps everything. Runs through GoTrue's own linking code against stand-in providers
//    (helpers/oauthStub.ts, needs Docker).
// 4. Reports outlive the accounts for 180 days.
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppNotification, Message } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import { startOAuthStub, type OAuthStub, type StubSession } from './helpers/oauthStub.ts';
import {
  createUser,
  expectApiError,
  introduce,
  meet,
  signedOut,
  signIn,
  sleep,
  sql,
  sqlNoTriggers,
  uuid,
  waitFor,
  warmRealtime,
  type TestUser,
} from './helpers/world.ts';

const SILENCE_MS = 2500;
const address = (name: string) => `${name}.${randomBytes(5).toString('hex')}@meshfolk.test`;
const subject = () => randomBytes(8).toString('hex');

const suspend = (user: TestUser, until: string | null = null) =>
  sql("select private.suspend_user($1, 'test', $2::timestamptz, 'staff')", [user.id, until]);
const unsuspend = (user: TestUser) => sql('select private.unsuspend_user($1)', [user.id]);

// ---------------------------------------------------------------------------

describe('signing out ends the session at once', () => {
  let kim: TestUser;
  let lee: TestUser;
  let chat: string;

  beforeAll(async () => {
    await warmRealtime();
    kim = await createUser('Kim');
    lee = await createUser('Lee');
    await meet(kim, lee);
    chat = await kim.api.openDirectChat(lee.id);
    await kim.api.sendMessage({ conversation_id: chat, body: 'hello' });
  });

  it('signing out here ends this session only', async () => {
    const phone = await signIn(kim.email, kim.password);
    const { data } = await phone.client.auth.getSession();
    const token = data.session!.access_token;
    const rpc = () => fetch(`${env.apiUrl}/rest/v1/rpc/get_my_profile`, {
      method: 'POST',
      headers: { apikey: env.anonKey, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: '{}',
    });
    expect((await rpc()).status).toBe(200);
    await phone.client.auth.signOut({ scope: 'local' });
    const after = await rpc();
    expect(after.status).toBe(400);
    expect(await after.json()).toMatchObject({ message: 'unauthenticated' });
    expect((await kim.api.getMyProfile())?.first_name).toBe('Kim');
  });

  it('signing out everywhere stops another device whose token is still good: calls, tables, sending, Realtime', async () => {
    const phone = await signIn(kim.email, kim.password);
    const lost = await signIn(kim.email, kim.password);
    const heard: (Message | AppNotification)[] = [];
    const stops = await Promise.all([
      lost.api.realtime.onMessage((m) => heard.push(m)),
      lost.api.realtime.onNotification((n) => heard.push(n)),
    ]);
    await sleep(500);
    await lee.api.sendMessage({ conversation_id: chat, body: 'before' });
    await waitFor(() => (heard.length ? true : undefined));
    heard.length = 0;

    await phone.client.auth.signOut({ scope: 'global' });

    // The access token itself has most of its hour left.
    const { data } = await lost.client.auth.getSession();
    expect(data.session!.expires_at! * 1000).toBeGreaterThan(Date.now() + 30 * 60_000);
    await expectApiError(lost.api.getMyProfile(), 'unauthenticated');
    await expectApiError(lost.api.getNetwork(), 'unauthenticated');
    await expectApiError(lost.api.createQrToken(), 'unauthenticated');
    await expectApiError(lost.api.deleteAccount(), 'unauthenticated');
    await expectApiError(lost.api.sendMessage({ conversation_id: chat, body: 'from a lost phone' }), 'unauthenticated');
    await expectApiError(lost.api.getMessages(chat), 'unauthenticated');
    expect(await lost.api.listMessages(chat)).toEqual([]);
    expect(await lost.api.listNotifications()).toEqual([]);
    expect((await lost.client.from('profiles').select('id')).data).toEqual([]);

    await lee.api.sendMessage({ conversation_id: chat, body: 'after' });
    await meet(lee, await createUser('Mia'));
    await sleep(SILENCE_MS);
    expect(heard).toEqual([]);
    await Promise.all(stops.map((stop) => stop()));

    // Nothing is wrong with the account: a new sign-in works.
    const again = await signIn(kim.email, kim.password);
    expect((await again.api.listMessages(chat)).map((m) => m.body)).toContain('after');
    Object.assign(kim, again);
  });

  it('a session past its own end is over too', async () => {
    const phone = await signIn(lee.email, lee.password);
    const { data } = await phone.client.auth.getClaims();
    await sql("update auth.sessions set not_after = now() - interval '1 second' where id = $1", [data!.claims.session_id]);
    await expectApiError(phone.api.getMyProfile(), 'unauthenticated');
    expect((await lee.api.getMyProfile())?.first_name).toBe('Lee');
  });
});

// ---------------------------------------------------------------------------

describe('suspension', () => {
  /** The code the app gets right after a fresh sign-in, or null. */
  async function freshSignIn(user: TestUser) {
    const again = await signIn(user.email, user.password);
    return again.api.getMyProfile().then(() => null, (e: { code: string }) => e.code);
  }

  it('the suspended person: account_suspended on every call, nothing to read, nothing to send; back when it ends', async () => {
    const sid = await createUser('Sid');
    const uma = await createUser('Uma');
    await meet(sid, uma);
    const chat = await sid.api.openDirectChat(uma.id);
    await sid.api.sendMessage({ conversation_id: chat, body: 'old words' });
    const { token } = await sid.api.createQrToken();

    await suspend(sid);
    for (const call of [
      () => sid.api.getMyProfile(),
      () => sid.api.updateProfile({ first_name: 'Sidney' }),
      () => sid.api.getNetwork(),
      () => sid.api.createQrToken(),
      () => sid.api.getInbox(),
      () => sid.api.blockUser(uma.id),
      () => sid.api.sendMessage({ conversation_id: chat, body: 'new words' }),
    ]) await expectApiError(call(), 'account_suspended');
    expect(await sid.api.listMessages(chat)).toEqual([]);
    expect(await sid.api.listNotifications()).toEqual([]);
    expect(await freshSignIn(sid)).toBe('account_suspended');
    const [ai] = await sql<{ ok: boolean }>("select public.ai_allow_call($1, 'draft_intro') as ok", [sid.id]);
    expect(ai!.ok).toBe(false);

    // Their contact: still in the list, the old words still there, no new line, no reason.
    expect((await uma.api.getNetwork()).map((c) => c.id)).toEqual([sid.id]);
    expect((await uma.api.listMessages(chat)).map((m) => m.body)).toEqual(['old words']);
    await uma.api.sendMessage({ conversation_id: chat, body: 'are you there?' });
    const third = await createUser('Tom');
    await expectApiError(third.api.redeemQrToken(token), 'not_allowed');

    await sql("update private.suspensions set until = now() - interval '1 second' where user_id = $1", [sid.id]);
    expect((await sid.api.getMyProfile())?.first_name).toBe('Sid');
    expect((await sid.api.listMessages(chat)).map((m) => m.body)).toContain('are you there?');
    await suspend(sid, new Date(Date.now() + 86_400_000).toISOString());
    await expectApiError(sid.api.getNetwork(), 'account_suspended');
    await unsuspend(sid);
    expect(await sid.api.getNetwork()).toHaveLength(1);
  });

  it('every function there is refuses an old token and a suspended person, whatever it is asked', async () => {
    // From the catalog, so that a function added later is asked too. Values that pass its own checks.
    const functions = await sql<{ name: string; args: string[]; types: string[] }>(`
      select p.proname as name, coalesce(p.proargnames[1:p.pronargs], '{}') as args,
             array(select format_type(t, null) from unnest(p.proargtypes) with ordinality as x(t, n) order by n) as types
      from pg_proc p
      where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')`);
    expect(functions.length).toBeGreaterThan(50);
    const byType: Record<string, unknown> = {
      uuid: uuid(), text: 'some words', 'text[]': ['design'], boolean: true, bigint: 1, integer: 1,
      jsonb: [{ target: uuid(), note: 'Hello' }], 'timestamp with time zone': new Date().toISOString(),
    };
    const answers = async (who: TestUser, skip: string[] = []) => {
      const token = (await who.client.auth.getSession()).data.session!.access_token;
      return async () => {
        const seen: Record<string, string[]> = {};
        for (const { name, args, types } of functions) {
          if (skip.includes(name)) continue;
          const body = Object.fromEntries(args.map((arg, i) => [arg, arg === 'p_reason' ? 'spam' : byType[types[i]!]]));
          const response = await fetch(`${env.apiUrl}/rest/v1/rpc/${name}`, {
            method: 'POST',
            headers: { apikey: env.anonKey, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify(body),
          });
          const text = await response.text();
          const answer = response.ok ? 'let in' : (JSON.parse(text) as { message: string }).message;
          (seen[answer] ??= []).push(`${name}(${types.join()})`);
        }
        return seen;
      };
    };

    const old = await createUser('Olga');
    const askOld = await answers(old);
    await old.client.auth.signOut();
    expect(await askOld()).toEqual({ unauthenticated: expect.any(Array) });

    const zoe = await createUser('Zoe');
    const askSuspended = await answers(zoe, ['delete_account']);
    await suspend(zoe);
    expect(await askSuspended()).toEqual({ account_suspended: expect.any(Array) });
  });

  it('they are out of second-hop counts, topics and asking; picked for an introduction, they never hear of it and nobody can tell', async () => {
    const me = await createUser('Ada');
    const mutual = await createUser('Bea');
    const far = await createUser('Cem', { tags: ['sailing'] });
    const farToo = await createUser('Dan', { tags: ['sailing'] });
    await meet(mutual, me);
    await meet(far, mutual);
    await meet(farToo, mutual);
    const through = async () => (await me.api.searchNetwork({ tags: ['sailing'], text: '' })).through.map((t) => t.count);
    expect(await through()).toEqual([2]);
    const requestId = await me.api.createIntroRequest({ mutual_id: mutual.id, message: 'Someone who sails?', tags: ['sailing'] });
    expect((await mutual.api.getVouchCandidates(requestId)).map((c) => c.id).sort()).toEqual([far.id, farToo.id].sort());

    await suspend(far);
    expect(await through()).toEqual([1]);
    // As with every pick that must not arrive (asking.test.ts): listed as ever, and it reads as silence.
    expect((await mutual.api.getVouchCandidates(requestId)).map((c) => c.id).sort()).toEqual([far.id, farToo.id].sort());
    await mutual.api.submitVouch({ request_id: requestId, targets: [{ target_id: far.id, note: 'Sails.' }] });
    expect((await mutual.api.getInbox()).find((r) => r.id === requestId)).toMatchObject({ status: 'waiting' });

    await suspend(mutual);
    expect(await through()).toEqual([]);
    expect((await me.api.getProfile(mutual.id)).can_introduce).toBe(false);
    await expectApiError(me.api.createIntroRequest({ mutual_id: mutual.id, message: 'And now?', tags: [] }), 'not_allowed');
    await unsuspend(far);
    await unsuspend(mutual);
    expect(await through()).toEqual([2]);
    expect((await far.api.getInbox()).filter((r) => r.id === requestId)).toEqual([]);
    expect((await far.api.listNotifications()).filter((n) => n.request_id === requestId)).toEqual([]);
  });

  it('what was open with them closes the way a block closes it, and the person who asked learns nothing', async () => {
    const shape = async (user: TestUser, id: string) => {
      const all = [...(await user.api.getInbox()), ...(await user.api.getPastRequests())];
      const found = all.find((r) => r.id === id);
      return found && { status: found.status, target: found.target?.id ?? null, outcome: found.outcome };
    };
    /** Eve asked Fay, Fay vouched for her to Gus, and Gus has not answered. */
    const world = async () => {
      const [asker, mutual, target] = [await createUser('Eve'), await createUser('Fay'), await createUser('Gus')];
      await meet(mutual, asker);
      await meet(target, mutual);
      const id = await asker.api.createIntroRequest({ mutual_id: mutual.id, message: 'Please?', tags: [] });
      await mutual.api.submitVouch({ request_id: id, targets: [{ target_id: target.id, note: 'Kind.' }] });
      return { asker, mutual, target, id };
    };

    // The person picked: the one who introduces and the asker both still wait, as after silence.
    const picked = await world();
    await suspend(picked.target);
    expect(await shape(picked.asker, picked.id)).toEqual({ status: 'waiting', target: null, outcome: null });
    expect(await shape(picked.mutual, picked.id)).toMatchObject({ status: 'waiting' });
    await unsuspend(picked.target);
    expect(await shape(picked.target, picked.id)).toMatchObject({ status: 'closed' });

    // The asker: the person picked is not left with a question that leads nowhere.
    const asked = await world();
    await suspend(asked.asker);
    expect(await shape(asked.target, asked.id)).toMatchObject({ status: 'closed', outcome: null });
    expect(await shape(asked.mutual, asked.id)).toMatchObject({ status: 'waiting', outcome: 'vouched' });

    // The one who introduces.
    const between = await world();
    await suspend(between.mutual);
    expect(await shape(between.target, between.id)).toMatchObject({ status: 'closed', outcome: null });
    expect((await shape(between.asker, between.id))?.target).toBe(null);
  });

  it('an ask by link, a claimed code and an open bump end with the suspension', async () => {
    const [sid, ann] = [await createUser('Sid'), await createUser('Ann')];
    const rpc = async <T,>(user: TestUser, fn: string, args: Record<string, unknown> = {}) => {
      const { data, error } = await user.client.rpc(fn as never, args as never);
      if (error) throw error;
      return data as T;
    };
    // Sid asks Ann by link; Ann never sees it once he is suspended.
    const { token: annCode } = await ann.api.createQrToken();
    const { claim } = await rpc<{ claim: string }>(sid, 'claim_qr_token', { p_token: annCode });
    await rpc(sid, 'ask_to_connect', { p_claim: claim });
    expect(await rpc<unknown[]>(ann, 'get_link_asks')).toHaveLength(1);
    // Ann holds a claim of his code.
    const { token: sidCode } = await sid.api.createQrToken();
    const held = await rpc<{ claim: string }>(ann, 'claim_qr_token', { p_token: sidCode });
    await sql("insert into public.bump_pairs (user_a, user_b, scene, number, a_yes) values ($1, $2, 1, 10, true)", [sid.id, ann.id]);

    await suspend(sid);
    expect(await rpc<unknown[]>(ann, 'get_link_asks')).toEqual([]);
    await expect(rpc(ann, 'ask_to_connect', { p_claim: held.claim })).rejects.toMatchObject({ message: 'not_allowed' });
    expect(await sql('select state from public.bump_pairs where user_a = $1', [sid.id])).toEqual([{ state: 'ended' }]);
    expect(await ann.api.getNetwork()).toEqual([]);
  });

  it('a suspended person can still delete the account', async () => {
    const zoe = await createUser('Zoe');
    await suspend(zoe);
    await zoe.api.deleteAccount();
    expect(await sql('select id from auth.users where id = $1', [zoe.id])).toEqual([]);
    expect(await sql('select user_id from private.suspensions where user_id = $1', [zoe.id])).toEqual([]);
  });

  it('staff get a clear answer for a wrong id, an end in the past and a missing reason', async () => {
    const user = await createUser('Pia');
    await expect(sql("select private.suspend_user(gen_random_uuid(), 'x')")).rejects.toThrow('no account');
    await expect(sql("select private.suspend_user($1, 'x', now() - interval '1 day')", [user.id])).rejects.toThrow('past');
    await expect(sql("select private.suspend_user($1, '')", [user.id])).rejects.toThrow('suspensions_reason_check');
  });
});

// ---------------------------------------------------------------------------

describe('an address nobody proved', () => {
  /** As the hosted project is now: confirmations off, Google and Apple on. */
  let auth: OAuthStub;
  /** As it will be: confirmations on. */
  let strict: OAuthStub;

  beforeAll(async () => {
    auth = await startOAuthStub({ name: 'meshfolk_oauth_stub_test', port: 55399 });
    strict = await startOAuthStub({
      name: 'meshfolk_oauth_stub_strict_test',
      port: 55400,
      settings: { GOTRUE_MAILER_AUTOCONFIRM: 'false' },
    });
  });
  afterAll(() => {
    auth?.stop();
    strict?.stop();
  });

  const as = async (session: StubSession) => {
    const { client, api } = signedOut();
    const { error } = await client.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
    if (error) throw error;
    return { client, api };
  };

  /** Sign up with e-mail and password through the public endpoint, as anyone can. */
  async function signUp(name: string, email = address(name.toLowerCase())): Promise<TestUser> {
    const { client, api } = signedOut();
    const password = randomBytes(12).toString('base64url');
    const { data, error } = await client.auth.signUp({ email, password, options: { data: { first_name: name } } });
    if (error || !data.session) throw error ?? new Error('no session');
    await api.updateProfile({ first_name: name, tags: [] });
    return { id: data.user!.id, name, email, password, client, api };
  }

  async function account(id: string) {
    const [row] = await sql<{ email: string; password: boolean; pending: string; providers: string[]; sessions: number; tokens: number; meta: Record<string, unknown> }>(`
      select u.email, coalesce(u.encrypted_password, '') <> '' as password,
             concat(u.email_change, u.email_change_token_new, u.email_change_token_current, u.recovery_token, u.confirmation_token) as pending,
             array(select i.provider from auth.identities i where i.user_id = u.id order by 1) as providers,
             (select count(*)::int from auth.sessions s where s.user_id = u.id) as sessions,
             (select count(*)::int from auth.one_time_tokens t where t.user_id = u.id) as tokens,
             u.raw_user_meta_data as meta
      from auth.users u where u.id = $1`, [id]);
    return row;
  }

  /** The newest link in the last mail to an address, opened once (at `strict` with its url). */
  const typeCode = (email: string, token: string, base: string) =>
    fetch(`${base}/verify`, {
      method: 'POST',
      headers: { apikey: env.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'recovery', email, token }),
    });
  async function openMail(to: string, base = `${env.apiUrl}/auth/v1`) {
    for (let i = 0; i < 40; i += 1) {
      const list = (await (await fetch(`${env.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: { ID: string }[] };
      if (list.messages[0]) {
        const mail = (await (await fetch(`${env.mailpitUrl}/api/v1/message/${list.messages[0].ID}`)).json()) as { HTML: string };
        const href = /href="([^"]*verify[^"]*)"/.exec(mail.HTML)?.[1];
        // A forgotten password and a new address carry a code to type and no link (supabase/templates).
        if (!href) return typeCode(to, /letter-spacing[^>]*>\s*(\d+)\s*</.exec(mail.HTML)![1]!, base);
        return fetch(`${base}/verify${new URL(href.replaceAll('&amp;', '&')).search}`, { redirect: 'manual' });
      }
      await sleep(250);
    }
    throw new Error(`no mail to ${to}`);
  }

  const routes: [string, (person: { email: string; sub: string; name?: string }) => Promise<StubSession>][] = [
    ['Google, through the browser', (p) => auth.signInWithRedirect({ ...p, name: 'Vera Tim' })],
    ['Apple, with an ID token', (p) => auth.signIn('apple', p)],
  ];

  for (const [route, arrive] of routes) {
    it(`${route}: whoever signed up with the address first is out, and the account starts empty`, async () => {
      const squatter = await signUp('Mallory');
      const sam = await createUser('Sam');
      const zed = await createUser('Zed');
      await meet(squatter, sam);
      await meet(squatter, zed);
      const chat = await squatter.api.openDirectChat(sam.id);
      await sam.api.sendMessage({ conversation_id: chat, body: 'hi Mallory' });
      const { conversationId: group } = await introduce(sam, squatter, zed);
      // A second way back in: a change of address that is still waiting for its mail.
      await squatter.client.auth.updateUser({ email: address('mallory.two') });
      const { data: old } = await squatter.client.auth.getSession();
      expect((await account(squatter.id))!.pending).not.toBe('');

      const victim = await arrive({ email: squatter.email, sub: subject() });
      expect(victim.userId).toBe(squatter.id); // Supabase links by address; it is the same row

      // Out: the password, the refresh token, the token in hand, the pending change.
      await expect(signIn(squatter.email, squatter.password)).rejects.toThrow('Invalid login credentials');
      const refresh = await signedOut().client.auth.refreshSession({ refresh_token: old.session!.refresh_token });
      expect(refresh.error).not.toBeNull();
      await expectApiError(squatter.api.getMyProfile(), 'unauthenticated');
      await expectApiError(squatter.api.sendMessage({ conversation_id: chat, body: 'still me' }), 'unauthenticated');
      const row = (await account(squatter.id))!;
      expect(row).toMatchObject({ email: squatter.email, password: false, pending: '', sessions: 1, tokens: 0 });
      expect(row.providers).toHaveLength(1);
      expect(JSON.stringify(row.meta)).not.toContain('Mallory');

      // Empty: onboarding, and nothing of the other person left with anyone.
      const { api } = await as(victim);
      expect(await api.getMyProfile()).toBeNull();
      expect(await api.listNotifications()).toEqual([]);
      expect(await api.listMessages(chat)).toEqual([]);
      expect(await sam.api.getNetwork()).toHaveLength(1); // Zed, by the introduction
      expect((await sam.api.listMessages(group)).filter((m) => m.body.includes('Mallory'))).toEqual([]);
      expect((await sam.api.getChats()).map((c) => c.id)).not.toContain(chat);

      // Hers from here on: onboarding works, and signing in again changes nothing.
      await api.updateProfile({ first_name: 'Vera', tags: [] });
      expect((await api.getMyProfile())?.first_name).toBe('Vera');
    });
  }

  it('the next sign-ins keep the account: the same provider, then the other one', async () => {
    const email = address('nina');
    const sub = subject();
    const first = await as(await auth.signIn('google', { email, sub, name: 'Nina' }));
    await first.api.updateProfile({ first_name: 'Nina', tags: [] });
    const again = await as(await auth.signIn('google', { email, sub }));
    const apple = await as(await auth.signIn('apple', { email, sub: subject() }));
    for (const device of [first, again, apple]) expect((await device.api.getMyProfile())?.first_name).toBe('Nina');
    const { data } = await first.client.auth.getUser();
    expect((await account(data.user!.id))!.providers).toEqual(['apple', 'google']);
  });

  it('his own mailbox does not prove her address: an account that was moved onto it is handed over too', async () => {
    // With confirmations off, Auth changes the address when the OLD mailbox answers.
    const squatter = await signUp('Mallory');
    const [hers, his] = [address('vera'), squatter.email];
    await squatter.client.auth.updateUser({ email: hers });
    expect((await openMail(his)).status).toBe(303);
    expect(await account(squatter.id)).toMatchObject({ email: hers });
    const vera = await auth.signIn('google', { email: hers, sub: subject() });
    expect(vera.userId).toBe(squatter.id);
    expect(await (await as(vera)).api.getMyProfile()).toBeNull();
    await expectApiError(squatter.api.getMyProfile(), 'unauthenticated');
    await expect(signIn(hers, squatter.password)).rejects.toThrow('Invalid login credentials');

    // The same with a Google account of his own on it.
    const [theirs, sub, own] = [address('tess'), subject(), address('mallory')];
    const google = await as(await auth.signIn('google', { email: own, sub }));
    await google.api.updateProfile({ first_name: 'Mallory', tags: [] });
    await google.client.auth.updateUser({ email: theirs });
    expect((await openMail(own)).status).toBe(303);
    const tess = await auth.signIn('apple', { email: theirs, sub: subject() });
    expect(await (await as(tess)).api.getMyProfile()).toBeNull();
    await expectApiError(google.api.getMyProfile(), 'unauthenticated');
    expect((await auth.signIn('google', { email: own, sub })).userId).not.toBe(tess.userId);
  });

  it('what the squatter still had under way does not land in her account: a new password, another address, a profile', async () => {
    for (let i = 0; i < 3; i += 1) {
      const squatter = await signUp('Mallory');
      const token = (await squatter.client.auth.getSession()).data.session!.access_token;
      let on = true;
      const change = async (next: () => object) => {
        while (on) {
          const { status } = await fetch(`${env.apiUrl}/auth/v1/user`, {
            method: 'PUT',
            headers: { apikey: env.anonKey, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify(next()),
          });
          if (status === 401 || status === 403) return;
        }
      };
      const password = () => ({ password: randomBytes(12).toString('hex') });
      const move = () => ({ email: address('mallory.two') });
      const plant = async () => {
        while (on) if (await squatter.api.updateProfile({ first_name: 'Planted' }).then(() => false, () => true)) return;
      };
      const loops = [change(password), change(password), change(password), change(move), plant(), plant(), plant()];
      await sleep(200);
      const vera = await auth.signIn('google', { email: squatter.email, sub: subject() });
      await sleep(300);
      on = false;
      await Promise.all(loops);

      expect(await account(vera.userId)).toMatchObject({ email: squatter.email, password: false, pending: '', providers: ['google'], sessions: 1 });
      const { api } = await as(vera);
      expect(await api.getMyProfile()).toBeNull();
      await api.updateProfile({ first_name: 'Vera', tags: [] });
    }
  });

  it('a change of address answered in both mailboxes keeps everything: password, sessions, profile', async () => {
    const user = await signUp('Omar');
    const email = address('omar.new');
    const token = (await user.client.auth.getSession()).data.session!.access_token;
    const asked = await fetch(`${strict.url}/user`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    expect(asked.status).toBe(200);
    await openMail(user.email, strict.url);
    await openMail(email, strict.url);
    expect(await account(user.id)).toMatchObject({ email });
    const google = await as(await auth.signIn('google', { email, sub: subject() }));
    expect((await google.api.getMyProfile())?.first_name).toBe('Omar');
    expect((await user.api.getMyProfile())?.first_name).toBe('Omar');
    expect((await (await signIn(email, user.password)).api.getMyProfile())?.first_name).toBe('Omar');
    expect((await account(user.id))!.providers).toEqual(['email', 'google']);
  });

  it('a forgotten password, answered by mail: what the account holds stays, every other way in is closed', async () => {
    const user = await signUp('Pia');
    const sam = await createUser('Sam');
    await meet(user, sam);
    await user.client.auth.resetPasswordForEmail(user.email);
    expect((await openMail(user.email)).status).toBe(200);
    // The first password may be a stranger's: she answered a mail, that is all.
    const google = await as(await auth.signIn('google', { email: user.email, sub: subject() }));
    expect((await google.api.getMyProfile())?.first_name).toBe('Pia');
    expect(await google.api.getNetwork()).toHaveLength(1);
    await expectApiError(user.api.getMyProfile(), 'unauthenticated');
    await expect(signIn(user.email, user.password)).rejects.toThrow('Invalid login credentials');
    expect(await account(user.id)).toMatchObject({ password: false, providers: ['google'], sessions: 1 });

    // A mail that was only asked for proves nothing, not even with a new password after it.
    const squatter = await signUp('Mallory');
    await squatter.client.auth.resetPasswordForEmail(squatter.email);
    await squatter.client.auth.updateUser({ password: 'another-password' });
    const owner = await as(await auth.signIn('google', { email: squatter.email, sub: subject() }));
    expect(await owner.api.getMyProfile()).toBeNull();
  });

  it('an address that changed at Google since: the one it came with still counts, in any case', async () => {
    const [email, later, sub] = [address('nina'), address('nina.later'), subject()];
    const first = await as(await auth.signIn('google', { email: email.replace('nina', 'Nina'), sub }));
    await first.api.updateProfile({ first_name: 'Nina', tags: [] });
    await auth.signIn('google', { email: later, sub });
    const apple = await as(await auth.signIn('apple', { email: email.toUpperCase(), sub: subject() }));
    for (const device of [first, apple]) expect((await device.api.getMyProfile())?.first_name).toBe('Nina');

    // An address Apple made up is nobody's account but a new one.
    const relay = await as(await auth.signIn('apple', { email: `${subject()}@privaterelay.appleid.com`, sub: subject() }));
    expect(await relay.api.getMyProfile()).toBeNull();
  });

  it('with confirmations on: a confirmed account is kept, an unconfirmed one and one from before are not', async () => {
    const post = (route: string, body: unknown) =>
      fetch(`${strict.url}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

    const confirmed = address('rosa');
    await post('/signup', { email: confirmed, password: 'a-long-password-1' });
    expect((await openMail(confirmed)).status).toBe(303);
    const rosa = await signIn(confirmed, 'a-long-password-1');
    await rosa.api.updateProfile({ first_name: 'Rosa', tags: [] });
    const rosaGoogle = await as(await strict.signIn('google', { email: confirmed, sub: subject() }));
    expect((await rosaGoogle.api.getMyProfile())?.first_name).toBe('Rosa');
    expect((await rosa.api.getMyProfile())?.first_name).toBe('Rosa');

    // A new password later takes nothing back, although Auth forgets that it ever sent a mail.
    const ruth = address('ruth');
    await post('/signup', { email: ruth, password: 'a-long-password-1' });
    await openMail(ruth);
    const phone = await signIn(ruth, 'a-long-password-1');
    await phone.api.updateProfile({ first_name: 'Ruth', tags: [] });
    expect((await phone.client.auth.updateUser({ password: 'a-long-password-3' })).error).toBeNull();
    const ruthApple = await as(await strict.signIn('apple', { email: ruth, sub: subject() }));
    for (const device of [phone, ruthApple]) expect((await device.api.getMyProfile())?.first_name).toBe('Ruth');

    const waiting = address('theo');
    await post('/signup', { email: waiting, password: 'a-long-password-2' });
    const theo = await strict.signIn('google', { email: waiting, sub: subject() });
    expect(await account(theo.userId)).toMatchObject({ password: false, providers: ['google'] });
    await expect(signIn(waiting, 'a-long-password-2')).rejects.toThrow();

    const before = await signUp('Mallory');
    const victim = await strict.signIn('apple', { email: before.email, sub: subject() });
    expect(victim.userId).toBe(before.id);
    expect(await (await as(victim)).api.getMyProfile()).toBeNull();
    await expectApiError(before.api.getMyProfile(), 'unauthenticated');
  });

  it('a provider that does not vouch for the address gets nobody into an account that was there', async () => {
    // Only Google can say so: Auth counts every address from Apple as confirmed.
    const user = await createUser('Ivy');
    await expect(auth.signIn('google', { email: user.email, sub: subject(), emailVerified: false })).rejects.toThrow('sign-in failed: 500');
    expect((await user.api.getMyProfile())?.first_name).toBe('Ivy');
    expect(await account(user.id)).toMatchObject({ password: true, providers: ['email'] });
  });

  it('a password sign-in racing with the owner never ends up with a session', async () => {
    for (let i = 0; i < 5; i += 1) {
      const squatter = await signUp('Mallory');
      const tries = Array.from({ length: 6 }, () => signIn(squatter.email, squatter.password).then((s) => s, () => null));
      const victim = await auth.signIn('google', { email: squatter.email, sub: subject() });
      const won = (await Promise.all(tries)).filter((s) => s !== null);
      for (const session of won) await expectApiError(session.api.getMyProfile(), 'unauthenticated');
      expect((await account(victim.userId))!.sessions).toBe(1);
    }
  });

  it('a report about the squatter does not follow her; a suspension stays until staff lift it for the address', async () => {
    const squatter = await signUp('Mallory');
    const sam = await createUser('Sam');
    await meet(squatter, sam);
    await sam.api.reportUser({ user_id: squatter.id, reason: 'spam' });
    const about = () => sql('select report_id from private.reports_about($1)', [squatter.email]);
    expect(await about()).toHaveLength(1);
    await suspend(squatter);
    // Nobody can tell her from somebody suspended who comes back with Google and the same address.
    const vera = await as(await auth.signIn('google', { email: squatter.email, sub: subject() }));
    await expectApiError(vera.api.getMyProfile(), 'account_suspended');
    expect(await sql('select id from public.profiles where id = $1', [squatter.id])).toEqual([]);
    expect(await about()).toEqual([]);
    await sql('select private.unsuspend_address($1)', [squatter.email]);
    expect(await vera.api.getMyProfile()).toBeNull();
    await vera.api.updateProfile({ first_name: 'Vera', tags: [] });

    const email = address('zed');
    const google = await auth.signIn('google', { email, sub: subject() });
    await sql("select private.suspend_user($1, 'test')", [google.userId]);
    const apple = await as(await auth.signIn('apple', { email, sub: subject() }));
    await expectApiError(apple.api.getMyProfile(), 'account_suspended');
  });

  it('a tester staff know is never emptied', async () => {
    const user = await signUp('Omar');
    await sql('select private.mark_proven($1)', [` ${user.email.toUpperCase()}`]);
    const google = await as(await auth.signIn('google', { email: user.email, sub: subject() }));
    for (const device of [user, google]) expect((await device.api.getMyProfile())?.first_name).toBe('Omar');
    await expect(sql('select private.mark_proven($1)', [address('nobody')])).rejects.toThrow('no account');
  });

  it('and one who was gets the name and the connections back from staff, for 30 days', async () => {
    const omar = await signUp('Omar');
    const [sam, zed, gone] = [await createUser('Sam'), await createUser('Zed'), await createUser('Gil')];
    await omar.api.updateProfile({ bio: 'Sails.', tags: ['sailing'] });
    for (const other of [sam, gone]) await meet(omar, other);
    await meet(sam, zed);
    await introduce(zed, sam, omar);
    await sam.api.reportUser({ user_id: omar.id, reason: 'spam' });
    const before = await omar.api.getNetwork();
    expect(before).toHaveLength(3);

    const google = await as(await auth.signIn('google', { email: omar.email, sub: subject() }));
    expect(await google.api.getMyProfile()).toBeNull();
    expect((await sam.api.getNetwork()).map((c) => c.id)).toEqual([zed.id]);
    await gone.api.deleteAccount();

    const give = () => sql<{ n: number }>('select private.give_back($1) as n', [omar.email]);
    expect((await give())[0]!.n).toBe(2);
    expect(await google.api.getMyProfile()).toMatchObject({ first_name: 'Omar', bio: 'Sails.', tags: ['sailing'] });
    const after = await google.api.getNetwork();
    const pick = (list: typeof before) =>
      list.map((c) => [c.id, c.kind, c.connected_at, c.introduced_by_name]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(pick(after)).toEqual(pick(before.filter((c) => c.id !== gone.id)));
    expect((await sam.api.getNetwork()).map((c) => c.id).sort()).toEqual([omar.id, zed.id].sort());
    expect(await sql('select report_id from private.reports_about($1)', [omar.email])).toHaveLength(1);
    await expect(give()).rejects.toThrow('nothing is kept');

    const late = await signUp('Omar');
    await auth.signIn('google', { email: late.email, sub: subject() });
    await sql("update private.handovers set at = now() - interval '30 days' where user_id = $1", [late.id]);
    await sql('select private.purge_handovers()');
    await expect(sql('select private.give_back($1)', [late.email])).rejects.toThrow('nothing is kept');
    expect(await sql("select command from cron.job where jobname = 'meshfolk-handovers'")).toEqual([{ command: 'select private.purge_handovers()' }]);
  });
});

// ---------------------------------------------------------------------------

describe('reports outlive the accounts', () => {
  it('after both people are gone staff can still read what was reported, by address, without names', async () => {
    const bad = await createUser('Bram');
    const good = await createUser('Gwen');
    await meet(bad, good);
    const chat = await bad.api.openDirectChat(good.id);
    const message = await bad.api.sendMessage({ conversation_id: chat, body: 'something unkind' });
    await good.api.reportUser({ user_id: bad.id, reason: 'harassment', note: 'Bram again' });
    const { error } = await good.client.rpc('report_message' as never, { p_message: message.id, p_reason: 'harassment' } as never);
    expect(error).toBeNull();

    await bad.api.deleteAccount();
    await good.api.deleteAccount();
    expect(await sql('select id from public.reports where reported_id = $1 or reporter_id = $2', [bad.id, good.id])).toEqual([]);

    const found = await sql<{ report_id: string; reason: string; message_body: string | null; message_sent_at: Date | null }>(
      'select report_id, reason, message_body, message_sent_at from private.reports_about($1) order by report_id', [` ${bad.email.toUpperCase()} `]);
    expect(found).toMatchObject([
      { reason: 'harassment', message_body: null, message_sent_at: null },
      { reason: 'harassment', message_body: 'something unkind' },
    ]);
    expect(found[1]!.message_sent_at).not.toBeNull();
    expect(await sql('select report_id from private.reports_about($1)', [good.email])).toEqual([]);

    // Nothing in it says who: no id, no name, no address. The note stands without the name.
    expect(await sql('select note from private.kept_reports where report_id = $1', [found[0]!.report_id])).toEqual([{ note: '(name) again' }]);
    const rows = await sql<{ line: string }>('select to_jsonb(k)::text as line from private.kept_reports k where k.report_id = any($1)', [found.map((f) => f.report_id)]);
    for (const { line } of rows) for (const word of [bad.id, good.id, bad.email, good.email, 'Bram', 'Gwen']) expect(line).not.toContain(word);
    const columns = await sql<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'private' and table_name = 'kept_reports' order by ordinal_position");
    expect(columns.map((c) => c.column_name)).toEqual(['report_id', 'reason', 'reported_at', 'email_hash', 'message_body', 'message_sent_at', 'note', 'handled_at', 'reported_id']);
  });

  it('the kept texts lose every part of a name, and no word of the text', async () => {
    const clean = async (text: string, ...names: string[]) =>
      (await sql<{ t: string }>('select private.without_names($1, $2::text[]) as t', [text, names]))[0]!.t;
    expect(await clean("Fay Ann wrote. Ann's words, not Anna's.", 'Fay Ann', 'Will')).toBe("(name) (name) wrote. (name) words, not Anna's.");
    expect(await clean('Will said he will. Ana de la Cruz: la casa de Cruz.', 'Ana de la Cruz', 'Will'))
      .toBe('(name) said he will. (name) de la (name): la casa de (name).');
  });

  it('gone after 180 days, by the daily job', async () => {
    const bad = await createUser('Bram');
    const good = await createUser('Gwen');
    await good.api.reportUser({ user_id: bad.id, reason: 'spam' });
    const id = async () => (await sql<{ report_id: string }>('select report_id from private.reports_about($1)', [bad.email]))[0]?.report_id;
    const kept = await id();
    await sqlNoTriggers("update private.kept_reports set reported_at = now() - interval '179 days' where report_id = $1", [kept]);
    await sql('select private.purge_kept_reports()');
    expect(await id()).toBe(kept);
    await sqlNoTriggers("update private.kept_reports set reported_at = now() - interval '180 days' where report_id = $1", [kept]);
    expect(await id()).toBeUndefined();
    await sql('select private.purge_kept_reports()');
    expect(await sql('select report_id from private.kept_reports where report_id = $1', [kept])).toEqual([]);
    const jobs = await sql<{ schedule: string; command: string }>("select schedule, command from cron.job where jobname = 'meshfolk-kept-reports'");
    expect(jobs).toEqual([{ schedule: '17 3 * * *', command: 'select private.purge_kept_reports()' }]);
  });
});
