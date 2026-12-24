// mf/meshfolk-handoff.md, "Test these on the backend, not through the UI": all 11 items.
import { beforeAll, describe, expect, it } from 'vitest';
import type { InboxRequest } from '../../src/lib/api.types.ts';
import { env } from './helpers/env.ts';
import {
  ageRequest,
  createCast,
  createUser,
  expectApiError,
  introduce,
  meet,
  signedOut,
  sleep,
  sql,
  sqlNoTriggers,
  uuid,
  type TestUser,
} from './helpers/world.ts';

/** Dummy JSON arguments for an RPC, from the function's argument names and types. */
function dummyArgs(names: string[], types: string[]): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  names.forEach((name, i) => {
    const type = types[i];
    args[name] =
      type === 'uuid' ? uuid()
      : type === 'text' ? 'x'
      : type.endsWith('[]') ? []
      : type === 'boolean' ? true
      : type === 'integer' || type === 'smallint' || type === 'bigint' ? 0
      : null;
  });
  return args;
}

/** Everything the requester can read, as one string, to search for a hidden name or id. */
async function everythingVisibleTo(user: TestUser): Promise<string> {
  const parts = await Promise.all([
    user.api.getInbox(),
    user.api.getPastRequests(),
    user.api.getNetwork(),
    user.api.getChats(),
    user.api.listNotifications(),
    user.api.searchNetwork({ text: 'fundraising angel investing startups' }),
  ]);
  return JSON.stringify(parts);
}

describe('Backend checks from the handoff', () => {
  let agrim: TestUser;
  let sam: TestUser;
  let priya: TestUser;

  beforeAll(async () => {
    ({ agrim, sam, priya } = await createCast());
    await meet(priya, sam);
    await meet(sam, agrim);
  });

  it('Agrim cannot get Priya\'s identity before she accepts', async () => {
    const requestId = await agrim.api.createIntroRequest({
      mutual_id: sam.id,
      message: 'Looking for someone who raised a seed round.',
      tags: ['fundraising'],
    });
    expect(await everythingVisibleTo(agrim)).not.toMatch(new RegExp(`${priya.id}|Priya`));

    await sam.api.submitVouch({ request_id: requestId, targets: [{ target_id: priya.id, note: 'Agrim is great.' }] });
    // Vouched, not yet accepted: still nothing about Priya, not even the note.
    const visible = await everythingVisibleTo(agrim);
    expect(visible).not.toMatch(new RegExp(`${priya.id}|Priya`));
    expect(visible).not.toContain('Agrim is great.');
    await expectApiError(agrim.api.getProfile(priya.id), 'not_allowed');
    await expectApiError(agrim.api.openDirectChat(priya.id), 'not_allowed');
    // Direct reads give nothing either.
    const { data: rows } = await agrim.client.from('profiles').select('id').eq('id', priya.id);
    expect(rows).toEqual([]);

    await priya.api.respondToIntro(requestId, true);
    const [after] = (await agrim.api.getInbox()).filter((r) => r.id === requestId);
    expect(after.target).toMatchObject({ id: priya.id, first_name: 'Priya' });
  });

  it('Agrim cannot get Sam\'s candidate list', async () => {
    const dev = await createUser('Dev', { tags: ['fundraising'] });
    await meet(dev, sam);
    const requestId = await agrim.api.createIntroRequest({
      mutual_id: sam.id,
      message: 'Anyone for a seed round?',
      tags: ['fundraising'],
    });
    expect((await sam.api.getVouchCandidates(requestId)).map((c) => c.first_name).sort()).toEqual(['Dev', 'Priya']);
    await expectApiError(agrim.api.getVouchCandidates(requestId), 'not_allowed');
    await expectApiError(priya.api.getVouchCandidates(requestId), 'not_allowed');
    await expectApiError(dev.api.getVouchCandidates(requestId), 'not_allowed');
    // The same answer as for a request that does not exist.
    await expectApiError(agrim.api.getVouchCandidates(uuid()), 'not_allowed');
    await sam.api.passOnRequest(requestId);
  });

  it('Third hop data is unreachable', async () => {
    // Agrim - Sam - Priya - Kai. Kai is three hops from Agrim.
    const kai = await createUser('Kai', { bio: 'Mobile and React Native.', tags: ['react-native', 'mobile'] });
    await meet(kai, priya);

    const search = await agrim.api.searchNetwork({ text: 'react native mobile' });
    expect(search).toEqual({ tags: [], direct: [], through: [] });
    await expectApiError(agrim.api.getProfile(kai.id), 'not_allowed');
    await expectApiError(agrim.api.openDirectChat(kai.id), 'not_allowed');
    expect(JSON.stringify(await agrim.api.getNetwork())).not.toContain(kai.id);
    // The two hop tag list is for the ai Edge Function (service role) only.
    const { error } = await agrim.client.rpc('ai_network_tags', { p_user: agrim.id });
    expect(error?.code).toBe('42501');
    // Sam sees Kai as nothing: Kai is Priya's contact, two hops from Sam.
    expect((await sam.api.searchNetwork({ text: 'mobile' })).through).toEqual([
      { mutual: expect.objectContaining({ id: priya.id }), count: 1 },
    ]);
  });

  it('Decline, ignore, expiry and block return the same thing to Agrim', async () => {
    // Fresh people so nothing else in this file interferes.
    const a = await createUser('Agrim');
    const s = await createUser('Sam');
    const p = await createUser('Priya', { tags: ['fundraising'] });
    await meet(s, a);
    await meet(p, s);
    const message = 'Looking for someone who raised a seed round.';
    const ask = () => a.api.createIntroRequest({ mutual_id: s.id, message, tags: ['fundraising'] });
    // The same ask four times. An identical ask that still reads "waiting" to Agrim, whatever
    // happened to it, only returns that one: each is parked 8 days back while the next is sent.
    const parked = async (id: string) => {
      await ageRequest(id, 8);
      return id;
    };
    const passed = await ask();
    await s.api.passOnRequest(passed);
    expect(await ask()).toBe(passed);
    await parked(passed);
    const ignored = await ask();
    await s.api.submitVouch({ request_id: ignored, targets: [{ target_id: p.id, note: 'Good person.' }] });
    await p.api.respondToIntro(ignored, false);
    expect(await ask()).toBe(ignored);
    await parked(ignored);
    const blocked = await ask();
    await s.api.submitVouch({ request_id: blocked, targets: [{ target_id: p.id, note: 'Good person.' }] });
    await p.api.blockUser(a.id);
    expect(await ask()).toBe(blocked);
    await parked(blocked);
    const expired = await ask();
    for (const id of [passed, ignored, blocked]) await ageRequest(id, -8);
    const all = [passed, ignored, expired, blocked];
    expect(new Set(all).size).toBe(4);
    // One ask time for all four (one statement, one now()), so the items compare whole.
    await sqlNoTriggers(
      `update public.intro_requests set created_at = now() - interval '1 hour' where id = any($1)`, [all]);

    /** The whole item as Agrim gets it, without its id. */
    const view = (items: InboxRequest[], id: string) => {
      const item = items.find((r) => r.id === id);
      expect(item, `request ${id} is in the list`).toBeDefined();
      const { id: _id, ...rest } = item!;
      return rest;
    };
    const item = {
      role: 'requester', status: 'waiting', outcome: null, helped: false, answer_by: null, closes_at: expect.any(String), can_add: false,
      requester: expect.objectContaining({ id: a.id }), mutual: expect.objectContaining({ id: s.id }),
      target: null, message, tags: ['fundraising'], vouch_note: null,
      asked_at: expect.any(String), vouched_at: null, conversation_id: null, targets: null,
    };

    // At once, and until day 7: a pass, an ignore and a block read "waiting", like silence.
    let inbox = await a.api.getInbox();
    expect(view(inbox, passed)).toEqual(item);
    for (const id of all) expect(view(inbox, id)).toEqual(view(inbox, passed));
    // Sam sees his own answer, and nothing of what Priya did.
    const samInbox = await s.api.getInbox();
    expect(samInbox.find((r) => r.id === passed)).toMatchObject({ status: 'closed', outcome: 'passed' });
    for (const id of [ignored, blocked]) {
      expect(samInbox.find((r) => r.id === id)).toMatchObject({ status: 'waiting', outcome: 'vouched', targets: [{ status: 'waiting' }] });
    }

    // Past day 7 all four are closed, and still the same whole item.
    const closed = { ...item, status: 'closed' };
    for (const id of all) await ageRequest(id, 6.99);
    inbox = await a.api.getInbox();
    for (const id of all) expect(view(inbox, id)).toEqual(view(inbox, passed));
    expect(view(inbox, passed)).toEqual(closed);

    // And still the same in Past requests, once all four finished more than 7 days ago.
    for (const id of all) await ageRequest(id, 8);
    const past = await a.api.getPastRequests();
    expect(view(past, passed)).toEqual(closed);
    for (const id of all) expect(view(past, id)).toEqual(view(past, passed));
    expect(JSON.stringify(past)).not.toMatch(/done_at|closed_at|close_reason|ignored|blocked|passed/);

    // And the same function errors for each, if Agrim's app tried to act on them.
    for (const id of all) {
      await expectApiError(a.api.passOnRequest(id), 'not_allowed');
    }
  });

  it('An expired or used QR token is rejected', async () => {
    const kai = await createUser('Kai');
    const leo = await createUser('Leo');

    const used = await kai.api.createQrToken();
    await leo.api.redeemQrToken(used.token);
    await expectApiError(agrim.api.redeemQrToken(used.token), 'not_allowed');
    await expectApiError(leo.api.redeemQrToken(used.token), 'not_allowed');

    const old = await kai.api.createQrToken();
    await sqlNoTriggers(
      `update public.qr_tokens set created_at = now() - interval '2 minutes', expires_at = now() - interval '61 seconds'
        where user_id = $1 and redeemed_at is null`,
      [kai.id],
    );
    await expectApiError(agrim.api.redeemQrToken(old.token), 'not_allowed');

    // Own code: rejected the same way, and not used up by the attempt.
    const own = await kai.api.createQrToken();
    await expectApiError(kai.api.redeemQrToken(own.token), 'not_allowed');
    await expect(agrim.api.redeemQrToken(own.token)).resolves.toMatchObject({ contact: { id: kai.id } });

    // Made up, empty and absurd tokens: the same answer.
    await expectApiError(agrim.api.redeemQrToken('A'.repeat(43)), 'not_allowed');
    await expectApiError(agrim.api.redeemQrToken(''), 'not_allowed');
    await expectApiError(agrim.api.redeemQrToken('x'.repeat(5000)), 'not_allowed');

    // Only the SHA-256 hash is stored.
    const fresh = await kai.api.createQrToken();
    const stored = await sql<{ token_hash: string }>(
      'select token_hash from public.qr_tokens where user_id = $1 and redeemed_at is null', [kai.id]);
    expect(stored.map((r) => r.token_hash)).not.toContain(fresh.token);
    const [{ hash }] = await sql<{ hash: string }>(
      "select encode(sha256(convert_to($1, 'UTF8')), 'hex') as hash", [fresh.token]);
    expect(stored.map((r) => r.token_hash)).toContain(hash);
  });

  it('A signed-out caller is rejected by every function but claim_qr_token, which tells them nothing', async () => {
    // Enumerated from the catalog, so a function added later is covered without editing this.
    const functions = await sql<{ name: string; arg_names: string[] | null; arg_types: string[] }>(`
      select p.proname as name, p.proargnames as arg_names,
             array(select format_type(t, null) from unnest(p.proargtypes) as t) as arg_types
      from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
      order by 1`);
    expect(functions.length).toBeGreaterThanOrEqual(26);

    const { client } = signedOut();
    for (const fn of functions) {
      const args = dummyArgs(fn.arg_names ?? [], fn.arg_types);
      // Through supabase-js, as the app would call it.
      const { error, status } = await client.rpc(fn.name as never, args as never);
      // A newcomer opens a code as a link before they have an account (link-claims.test.ts).
      if (fn.name === 'claim_qr_token') {
        expect([status, error?.message]).toEqual([400, 'not_allowed']);
        continue;
      }
      expect(error, fn.name).not.toBeNull();
      expect([status, error!.code], fn.name).toEqual([401, '42501']);
      // And raw HTTP with only the anon key, no session at all.
      const raw = await fetch(`${env.apiUrl}/rest/v1/rpc/${fn.name}`, {
        method: 'POST',
        headers: { apikey: env.anonKey, 'content-type': 'application/json' },
        body: JSON.stringify(args),
      });
      expect(raw.status, fn.name).toBe(401);
    }

    // The contract maps that to one code.
    await expectApiError(signedOut().api.getInbox(), 'unauthenticated');
    await expectApiError(signedOut().api.redeemQrToken('abc'), 'unauthenticated');

    // And in the catalog: neither anon nor PUBLIC can execute anything else in public or private.
    const leaks = await sql(`
      select p.oid::regprocedure::text as fn
      from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
        and p.oid <> 'public.claim_qr_token(text)'::regprocedure
        and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
        and (has_function_privilege('anon', p.oid, 'execute')
             or p.proacl is null
             or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'))`);
    expect(leaks).toEqual([]);
  });

  it('A user cannot read or change a request they are not part of', async () => {
    const outsider = await createUser('Noor');
    await meet(outsider, agrim); // even a contact of the requester is an outsider here
    const requestId = await agrim.api.createIntroRequest({
      mutual_id: sam.id, message: 'Someone for fundraising?', tags: ['fundraising'],
    });

    for (const id of [requestId, uuid()]) {
      await expectApiError(outsider.api.getVouchCandidates(id), 'not_allowed');
      await expectApiError(outsider.api.submitVouch({ request_id: id, targets: [{ target_id: agrim.id, note: 'x' }] }), 'not_allowed');
      await expectApiError(outsider.api.passOnRequest(id), 'not_allowed');
      await expectApiError(outsider.api.respondToIntro(id, true), 'not_allowed');
      await expectApiError(outsider.api.respondToIntro(id, false), 'not_allowed');
    }
    expect(JSON.stringify(await outsider.api.getInbox())).not.toContain(requestId);

    // No direct access to the table at all.
    const read = await outsider.client.from('intro_requests' as never).select('id');
    expect(read.error?.code).toBe('42501');
    const write = await outsider.client.from('intro_requests' as never).update({ status: 'closed' } as never).eq('id', requestId);
    expect(write.error?.code).toBe('42501');

    // Unchanged for its people.
    const [samsView] = (await sam.api.getInbox()).filter((r) => r.id === requestId);
    expect(samsView.status).toBe('needs_answer');
    await sam.api.passOnRequest(requestId);
  });

  it('An introduced contact cannot read the other person\'s bio', async () => {
    // Agrim and Priya were introduced in the first test.
    const profile = await agrim.api.getProfile(priya.id);
    expect(profile.kind).toBe('introduced');
    expect(profile.bio).toBeNull();
    const back = await priya.api.getProfile(agrim.id);
    expect(back.bio).toBeNull();
    for (const row of await agrim.api.getNetwork()) expect(row).not.toHaveProperty('bio');
    const search = await agrim.api.searchNetwork({ text: 'fundraising' });
    expect(JSON.stringify(search)).not.toContain("Toronto's angel investors");
    const { data } = await agrim.client.from('profiles').select('bio').eq('id', priya.id);
    expect(data).toEqual([]);
    // A met contact can.
    expect((await sam.api.getProfile(priya.id)).bio).toBe("Raised two seed rounds, knows Toronto's angel investors.");
  });

  it('A blocked person cannot message, request, find or scan the blocker, and learns nothing a both-ways removal would not tell', async () => {
    const zara = await createUser('Zara', { tags: ['legal', 'incorporation'] });
    const theo = await createUser('Theo', { tags: ['security'] });
    const omar = await createUser('Omar', { tags: ['legal'] });
    await meet(zara, theo);
    await meet(zara, omar);
    const chat = await theo.api.openDirectChat(zara.id);
    await theo.api.sendMessage({ conversation_id: chat, body: 'Hi Zara' });
    const stranger = await createUser('Stranger');
    const theoNotesBefore = (await theo.api.listNotifications()).length;

    await zara.api.blockUser(theo.id);

    // Message: a new chat is refused exactly like for a stranger. In the old chat Theo's
    // message is refused exactly as after a both-ways removal (fixes F20): no connection row
    // is left either way, so the composer gives way to "You're not connected."
    await expectApiError(theo.api.openDirectChat(zara.id), 'not_allowed');
    await expectApiError(theo.api.openDirectChat(stranger.id), 'not_allowed');
    await expectApiError(theo.api.sendMessage({ conversation_id: chat, body: 'Are you there?' }), 'not_allowed');
    expect((await theo.api.getChat(chat)).can_send).toBe(false);
    expect((await zara.api.listMessages(chat)).map((m) => m.body)).not.toContain('Are you there?');
    expect((await zara.api.getChats()).map((c) => c.id)).not.toContain(chat);
    expect((await theo.api.getChats()).map((c) => c.id)).toContain(chat);

    // Request: refused exactly like for a stranger.
    await expectApiError(theo.api.createIntroRequest({ mutual_id: zara.id, message: 'Hi' }), 'not_allowed');
    await expectApiError(theo.api.createIntroRequest({ mutual_id: stranger.id, message: 'Hi' }), 'not_allowed');

    // Find: not in search, network or profile. Behind Omar she still counts, as after a removal: a
    // count that drops would tell of the block.
    await meet(omar, theo);
    expect(await theo.api.searchNetwork({ text: 'legal incorporation' })).toEqual({
      tags: ['legal'],
      direct: [expect.objectContaining({ id: omar.id })],
      through: [{ mutual: expect.objectContaining({ id: omar.id }), count: 1 }],
    });
    expect((await theo.api.getNetwork()).map((c) => c.id)).not.toContain(zara.id);
    await expectApiError(theo.api.getProfile(zara.id), 'not_allowed');

    // Scan: refused like a used code, and from then on it is one.
    const code = await zara.api.createQrToken();
    await expectApiError(theo.api.redeemQrToken(code.token), 'not_allowed');
    await expectApiError(stranger.api.redeemQrToken(code.token), 'not_allowed');

    // No sign: no notification of any kind, and Theo's view of the old chat is unchanged.
    await sleep(200);
    expect((await theo.api.listNotifications()).length).toBe(theoNotesBefore + 1); // only his own scan of Omar
    const theoChat = await theo.api.getChat(chat);
    expect(theoChat.members.map((m) => m.first_name)).toEqual(['Zara']);
  });

  it('No user can read any report', async () => {
    const reporter = await createUser('Maya');
    const reported = await createUser('Leo');
    await reporter.api.reportUser({ user_id: reported.id, reason: 'spam', note: 'Sends links' });
    const [{ count }] = await sql<{ count: string }>(
      'select count(*) from public.reports where reporter_id = $1', [reporter.id]);
    expect(count).toBe('1');

    for (const person of [reporter, reported, agrim]) {
      const { error } = await person.client.from('reports' as never).select('id');
      expect(error?.code).toBe('42501');
    }
    expect((await signedOut().client.from('reports' as never).select('id')).error?.code).toBe('42501');
    // Not even the service role (only used inside Edge Functions) can read them.
    const res = await fetch(`${env.apiUrl}/rest/v1/reports?select=id`, {
      headers: { apikey: env.serviceRoleKey, authorization: `Bearer ${env.serviceRoleKey}` },
    });
    expect(res.status).toBe(403);
    // No function returns them: only report_user mentions the table, and it returns nothing.
    const readers = await sql(`
      select p.proname from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.prosrc ilike '%public.reports%' and p.proname <> 'report_user'`);
    expect(readers).toEqual([]);
  });

  it('A member who left a chat cannot post to it', async () => {
    const a = await createUser('Agrim');
    const s = await createUser('Sam');
    const p = await createUser('Priya');
    await meet(s, a);
    await meet(p, s);
    const { conversationId } = await introduce(a, s, p);

    await p.api.leaveConversation(conversationId);
    await expectApiError(p.api.sendMessage({ conversation_id: conversationId, body: 'still here?' }), 'not_allowed');
    const raw = await p.client.from('messages').insert({ conversation_id: conversationId, body: 'raw insert' });
    expect(raw.error?.code).toBe('42501');
    await expectApiError(p.api.leaveConversation(conversationId), 'not_allowed');
    await expectApiError(p.api.markRead(conversationId), 'not_allowed');

    const bodies = (await a.api.listMessages(conversationId)).map((m) => [m.kind, m.body]);
    expect(bodies[0]).toEqual(['system', 'Priya left']);
    expect(bodies.map(([, b]) => b)).not.toContain('still here?');
  });
});
