// Codes (fixes F21: one live code; F22: what a scan did), the guided tour (F17) and Delete
// chat (F14).
import { beforeEach, describe, expect, it } from 'vitest';
import { createUser, expectApiError, introduce, meet, signIn, sql, uuid, type TestUser } from './helpers/world.ts';

let agrim: TestUser;
let sam: TestUser;
let priya: TestUser;

beforeEach(async () => {
  agrim = await createUser('Agrim', { bio: 'Data pipelines.', tags: ['data-engineering'] });
  sam = await createUser('Sam', { bio: 'Designer.', tags: ['product-design'] });
  priya = await createUser('Priya', { bio: 'Raised two seed rounds.', tags: ['fundraising'] });
});

/** Now, for the database. The ids of two people cannot be compared, the times can. */
async function lastNotification(): Promise<string> {
  const [{ last }] = await sql<{ last: string }>('select clock_timestamp()::text as last');
  return last;
}

async function notificationsSince(last: string) {
  return sql<{ user_id: string; kind: string; actor_id: string | null }>(
    'select user_id, kind, actor_id from public.notifications where created_at > $1 order by created_at, id',
    [last],
  );
}

async function pair(a: TestUser, b: TestUser) {
  return sql<{ user_a: string; kind: string; introduced_by: string | null; created_at: Date }>(
    `select user_a, kind, introduced_by, created_at from public.connections
      where (user_a, user_b) in (($1::uuid, $2::uuid), ($2::uuid, $1::uuid)) order by user_a = $1 desc`,
    [a.id, b.id],
  );
}

describe('one live code (fixes F21)', () => {
  it('a newer code ends my older ones within 5 seconds; other people are not affected', async () => {
    const first = await agrim.api.createQrToken();
    const second = await agrim.api.createQrToken();
    const theirs = await sam.api.createQrToken();
    const rows = await sql<{ token_ends_in: number; owner: string }>(
      `select extract(epoch from expires_at - now()) as token_ends_in, user_id as owner
         from public.qr_tokens where user_id in ($1, $2) and redeemed_at is null order by created_at`,
      [agrim.id, sam.id],
    );
    expect(rows.map((r) => [r.owner, Number(r.token_ends_in) <= 5 ? 'grace' : 'live'])).toEqual([
      [agrim.id, 'grace'],
      [agrim.id, 'live'],
      [sam.id, 'live'],
    ]);
    // Inside the grace the older code still works (the screen may still show it).
    expect((await priya.api.redeemQrToken(first.token)).outcome).toBe('connected');
    expect(new Date(second.expires_at).getTime() - Date.now()).toBeGreaterThan(50_000);
    expect((await priya.api.redeemQrToken(theirs.token)).outcome).toBe('connected');
  });
});

describe('what a scan did (fixes F22)', () => {
  it('connected: no rows before; both get `connected`', async () => {
    const last = await lastNotification();
    const result = await meet(agrim, sam);
    expect(result).toMatchObject({ outcome: 'connected', contact: { id: agrim.id, first_name: 'Agrim', bio: 'Data pipelines.' } });
    expect((await pair(agrim, sam)).map((r) => r.kind)).toEqual(['met', 'met']);
    expect(await notificationsSince(last)).toEqual(
      expect.arrayContaining([
        { user_id: agrim.id, kind: 'connected', actor_id: sam.id },
        { user_id: sam.id, kind: 'connected', actor_id: agrim.id },
      ]),
    );
  });

  it('already: nothing changes; only the owner is told; the code is used up', async () => {
    await meet(agrim, sam);
    const before = await pair(agrim, sam);
    const { token } = await agrim.api.createQrToken();
    const last = await lastNotification();
    const result = await sam.api.redeemQrToken(token);
    expect(result).toMatchObject({ outcome: 'already', contact: { id: agrim.id } });
    expect(await pair(agrim, sam)).toEqual(before);
    expect(await notificationsSince(last)).toEqual([{ user_id: agrim.id, kind: 'already_connected', actor_id: sam.id }]);
    await expectApiError(priya.api.redeemQrToken(token), 'not_allowed');
  });

  it('upgraded: an introduced pair meets; both rows become met; both get `upgraded`', async () => {
    await meet(sam, agrim);
    await meet(priya, sam);
    await introduce(agrim, sam, priya);
    expect((await pair(agrim, priya)).map((r) => [r.kind, r.introduced_by])).toEqual([
      ['introduced', sam.id],
      ['introduced', sam.id],
    ]);
    const last = await lastNotification();
    const result = await meet(priya, agrim);
    expect(result).toMatchObject({ outcome: 'upgraded', contact: { id: priya.id, bio: 'Raised two seed rounds.' } });
    expect((await pair(agrim, priya)).map((r) => [r.kind, r.introduced_by])).toEqual([
      ['met', null],
      ['met', null],
    ]);
    expect(await notificationsSince(last)).toEqual(
      expect.arrayContaining([
        { user_id: priya.id, kind: 'upgraded', actor_id: agrim.id },
        { user_id: agrim.id, kind: 'upgraded', actor_id: priya.id },
      ]),
    );
  });

  it('reconnected: after a one-way removal the missing row comes back with the first date', async () => {
    await meet(agrim, sam);
    const [{ created_at: first }] = await pair(agrim, sam);
    await sam.api.removeConnection(agrim.id, false);
    const last = await lastNotification();
    const result = await meet(agrim, sam);
    expect(result.outcome).toBe('reconnected');
    expect(new Date(result.contact.connected_at).getTime()).toBe(first.getTime());
    expect((await pair(agrim, sam)).map((r) => [r.kind, r.created_at.getTime()])).toEqual([
      ['met', first.getTime()],
      ['met', first.getTime()],
    ]);
    expect((await notificationsSince(last)).map((n) => n.kind)).toEqual(['connected', 'connected']);
  });

  it('build 1 still reads the flat contact: the same fields, plus what the scan did', async () => {
    const { token } = await agrim.api.createQrToken();
    const { data, error } = await sam.client.rpc('redeem_qr_token', { p_token: token });
    expect(error).toBeNull();
    expect(Object.keys(data as object).sort()).toEqual([
      'avatar', 'bio', 'connected_at', 'first_name', 'id', 'last_met_at', 'met_again', 'outcome', 'tags', 'wears',
    ]);
  });
});

describe('the guided tour (fixes F17)', () => {
  it('done once, on every device; later calls keep the first time', async () => {
    // The scalar result and the profile's jsonb may print the time differently: compare instants.
    const time = (value: string | null | undefined) => (value ? new Date(value).getTime() : value);
    expect((await agrim.api.getMyProfile())?.tour_done_at).toBeNull();
    const at = time(await agrim.api.markTourDone());
    expect(time(await agrim.api.markTourDone())).toBe(at);
    const other = await signIn(agrim.email, agrim.password);
    expect(time((await other.api.getMyProfile())?.tour_done_at)).toBe(at);
    expect(time((await agrim.api.updateProfile({ avatar: 2 })).tour_done_at)).toBe(at);
    // Not readable by anyone through the table.
    const { error } = await sam.client.from('profiles').select('tour_done_at').eq('id', agrim.id);
    expect(error).not.toBeNull();
  });

  it('needs a profile', async () => {
    const newcomer = await createUser('Mae', { onboard: false });
    await expectApiError(newcomer.api.markTourDone(), 'needs_profile');
  });
});

describe('Delete chat (fixes F14)', () => {
  let chat: string;
  beforeEach(async () => {
    await meet(agrim, sam);
    chat = await agrim.api.openDirectChat(sam.id);
    await agrim.api.sendMessage({ conversation_id: chat, body: 'one' });
    await sam.api.sendMessage({ conversation_id: chat, body: 'two' });
  });

  it('hides the history from me only; a new message brings the chat back with only itself', async () => {
    await agrim.api.deleteConversation(chat);
    expect((await agrim.api.getChats()).map((c) => c.id)).not.toContain(chat);
    expect(await agrim.api.listMessages(chat)).toEqual([]);
    expect((await sam.api.listMessages(chat)).map((m) => m.body)).toEqual(['two', 'one']);
    expect((await sam.api.getChats()).find((c) => c.id === chat)?.last_message?.preview).toBe('two');

    await sam.api.sendMessage({ conversation_id: chat, body: 'three' });
    expect((await agrim.api.listMessages(chat)).map((m) => m.body)).toEqual(['three']);
    expect((await agrim.api.getChats()).find((c) => c.id === chat)).toMatchObject({ unread: true, last_message: { preview: 'three' } });
    // Opening it again from the person's page finds the same chat.
    expect(await agrim.api.openDirectChat(sam.id)).toBe(chat);
  });

  it('only my own direct chats', async () => {
    await meet(priya, sam);
    const { conversationId: group } = await introduce(agrim, sam, priya);
    await expectApiError(agrim.api.deleteConversation(group), 'not_allowed');
    await expectApiError(priya.api.deleteConversation(chat), 'not_allowed');
    await expectApiError(agrim.api.deleteConversation(uuid()), 'not_allowed');
  });
});
