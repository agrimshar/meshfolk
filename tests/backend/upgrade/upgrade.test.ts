// The migrations of version 2 on a database that holds people: old-rows.sql says who they are, and
// what the comments call "Ada" or "ask 9". CI starts from an empty database everywhere else, and the
// hosted one is not empty.
//
// A new migration runs here by itself. If it changes an older table, give old-rows.sql the row that
// it could break on, and say here what becomes of it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { id, startOldDatabase, type OldDatabase } from './database.ts';

const people = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12]; // 8 has no profile yet

interface Contact { id: string; kind: string; connected_at: string }
interface Chat { id: string }
interface Ask { id: string; role: string; status: string }
/** What one person sees. */
interface Seen { network: Contact[]; chats: Chat[]; blocked: Contact[]; asks: Ask[] }

let old: OldDatabase;
const before = new Map<number, Seen>();
const after = new Map<number, Seen>();

const n = (uuid: string) => Number(uuid.slice(-12));

async function look(person: number): Promise<Seen> {
  return {
    network: await old.as(person, 'select public.get_network() as a'),
    chats: await old.as(person, 'select public.get_chats() as a'),
    blocked: await old.as(person, 'select public.get_blocked() as a'),
    asks: [
      ...(await old.as<Ask[]>(person, 'select public.get_inbox() as a')),
      ...(await old.as<Ask[]>(person, 'select public.get_past_requests() as a')),
    ],
  };
}

beforeAll(async () => {
  old = await startOldDatabase({ name: 'meshfolk_upgrade_test' });
  for (const person of people) before.set(person, await look(person));
  await old.migrate();
  for (const person of people) after.set(person, await look(person));
}, 240_000);

afterAll(async () => {
  await old?.stop();
});

describe('everybody finds what they had', () => {
  it('the same people, connected on the same day', () => {
    const network = (seen: Seen) => seen.network.map((c) => `${n(c.id)} ${c.kind} ${c.connected_at}`).sort();
    for (const person of people) expect(network(after.get(person)!), `person ${person}`).toEqual(network(before.get(person)!));
  });

  it('the same chats and the same blocks', () => {
    for (const person of people) {
      const [was, is] = [before.get(person)!, after.get(person)!];
      expect(is.chats.map((c) => c.id).sort(), `person ${person}`).toEqual(was.chats.map((c) => c.id).sort());
      expect(is.blocked.map((c) => c.id).sort(), `person ${person}`).toEqual(was.blocked.map((c) => c.id).sort());
    }
  });

  it('an ask that its asker read as closed, open or answered reads the same', () => {
    const mine = (seen: Seen) =>
      Object.fromEntries(seen.asks.filter((r) => r.role === 'requester').map((r) => [n(r.id) - 3000, r.status]));
    for (const person of people) expect(mine(after.get(person)!), `person ${person}`).toEqual(mine(before.get(person)!));
    // Jon blocked somebody who was picked for him, and may not learn that: 9 and 19 wait until day 7.
    expect(mine(after.get(10)!)).toMatchObject({ 9: 'waiting', 10: 'closed', 19: 'waiting' });
    // Everyone said no to ask 13. Version 1 told its asker; that is not taken back.
    expect(mine(after.get(4)!)).toMatchObject({ 13: 'closed' });
  });
});

describe('what the new tables and columns say about the old rows', () => {
  it('an address is proven by a code or by Google or Apple, and by nothing else', async () => {
    const rows = await old.rows<{ user_id: string; how: string }>(
      'select user_id, how from private.proven_addresses order by user_id',
    );
    // Not Dan, who was never asked, and not Eve, who changed the address since.
    expect(rows.map((r) => [n(r.user_id), r.how])).toEqual([
      [1, 'mail'], [2, 'provider'], [3, 'provider'], [9, 'mail'], [11, 'provider'],
    ]);
  });

  it('the first day two people met is the day they connected', async () => {
    const [row] = await old.rows<{ met: number; meetings: number; same: number }>(`
      select (select count(*)::int from (select distinct least(user_a, user_b), greatest(user_a, user_b)
                                         from public.connections where kind = 'met') p) as met,
             count(distinct (m.user_low, m.user_high))::int as meetings,
             count(distinct (m.user_low, m.user_high)) filter (where c.created_at = m.met_at and m.how is null)::int as same
      from public.meetings m
      left join public.connections c on least(c.user_a, c.user_b) = m.user_low and greatest(c.user_a, c.user_b) = m.user_high`);
    expect(row).toEqual({ met: 12, meetings: 12, same: 12 });
  });

  it('how recently two people were in touch comes from the messages each of them can see', async () => {
    const days = await old.rows<{ pair: string; days: number }>(`
      select right(user_a::text, 2) || '-' || right(user_b::text, 2) as pair,
             round(extract(epoch from now() - last_activity_at) / 86400)::int as days
      from public.connections`);
    const of = Object.fromEntries(days.map((d) => [d.pair, d.days]));
    expect(of['01-02']).toBe(1); // their chat
    expect(of['01-12']).toBe(41); // never wrote: the day they met
    expect(of['01-10']).toBe(18); // Ada left the group chat before Jon wrote there
    expect(of['10-01']).toBe(15); // and Jon did not
    expect(of['02-04']).toBe(22); // what came after Ben deleted the chat
  });

  it('a name loses what nobody sees, in the profile and in the chats, and keeps the rest', async () => {
    const names = await old.rows<{ id: string; first_name: string; bio: string | null; changed: boolean }>(`
      select id, first_name, bio, updated_at > now() - interval '1 day' as changed from public.profiles order by id`);
    const person = Object.fromEntries(names.map((p) => [n(p.id), p]));
    expect(person[6]).toMatchObject({ first_name: 'Fay Ann', bio: 'Reads a lot', changed: true });
    expect(person[9]).toMatchObject({ first_name: 'Ivy', changed: true });
    expect(person[5]).toMatchObject({ first_name: 'Eve', bio: null, changed: true });
    expect(person[3]).toMatchObject({ bio: 'Two lines in one sentence', changed: true });
    // name_ok() would refuse both of these. They stay until their owner changes them.
    expect(person[7]).toMatchObject({ first_name: 'meshfolk support', changed: false });
    expect(person[12]).toMatchObject({ first_name: 'Ｌｏｕ', changed: false });

    const lines = await old.rows<{ body: string; about_id: string | null }>(
      "select body, about_id from public.messages where kind = 'system' order by created_at",
    );
    const welcome = 'introduced you. Everyone here can see this chat.';
    expect(lines.map((l) => [l.body, l.about_id && n(l.about_id)])).toEqual([
      [`Ada ${welcome}`, 1], [`Ada ${welcome}`, 1], ['Ada left', 1], [`Ivy ${welcome}`, 9],
      [`Fay Ann ${welcome}`, 6], ['Fay Ann left', 6],
    ]);
    // Somebody wrote this one. It names nobody.
    expect(await old.rows("select about_id from public.messages where kind = 'text' and body = 'Ben left'")).toEqual([{ about_id: null }]);
  });

  it('a block that stands keeps the name, the picture and the read time of the day of the upgrade', async () => {
    const views = await old.rows<{ viewer_id: string; person_id: string; first_name: string; read_at: Record<string, string>; since: Date }>(
      'select viewer_id, person_id, first_name, read_at, since from private.block_views order by viewer_id, person_id',
    );
    expect(views.map((v) => [n(v.viewer_id), n(v.person_id)])).toEqual([
      [2, 5], [5, 2], [7, 9], [9, 7], [9, 11], [10, 11], [10, 12], [11, 9], [11, 10], [12, 10],
    ]);
    // As it was before names were cleaned: a name that changes would say that it is not frozen.
    expect(views.find((v) => n(v.viewer_id) === 11 && n(v.person_id) === 9)!.first_name).toBe('Ivy\u2060');
    // Never later than the block: Kim read their group chat a day after it.
    const ivy = views.find((v) => n(v.viewer_id) === 9 && n(v.person_id) === 11)!;
    expect(new Date(ivy.read_at[id(4018)]!)).toEqual(ivy.since);
    // Jon and Lou blocked each other: the first of the two counts for both.
    const [jon, lou] = [views.find((v) => n(v.viewer_id) === 10 && n(v.person_id) === 12)!, views.find((v) => n(v.viewer_id) === 12)!];
    expect(jon.since).toEqual(lou.since);
  });

  it('the reports of the last 180 days are kept for staff, without the two names', async () => {
    const kept = await old.rows<{ report_id: string; note: string | null; reported_id: string }>(
      'select report_id, note, reported_id from private.kept_reports order by report_id',
    );
    expect(kept.map((r) => [Number(r.report_id), n(r.reported_id), r.note])).toEqual([
      [1, 5, '(name) keeps writing to (name)'],
      [2, 7, null],
      [3, 6, '(name) again, says (name)'],
      [4, 11, 'Something else'],
    ]);
    const [address] = await old.rows<{ found: number }>(
      "select count(*)::int as found from private.reports_about('OLD.Kim+x@gmail.test')",
    );
    expect(address).toEqual({ found: 1 });
  });

  it('nobody has chosen anything for them', async () => {
    const [row] = await old.rows(`
      select count(*)::int as people, count(ai_enabled)::int as ai, count(adult_confirmed_at)::int as adult,
             count(*) filter (where wears = 0)::int as nothing_on, (select count(*)::int from public.bumps) as bumps
      from public.profiles`);
    expect(row).toEqual({ people: 11, ai: 0, adult: 0, nothing_on: 11, bumps: 0 });
  });
});

describe('everything works for everybody', () => {
  it('every screen loads', async () => {
    const reads = [
      'get_my_profile()', 'get_network()', 'get_chats()', 'get_chats(null, 20)', 'get_inbox()', 'get_past_requests()',
      'get_inbox_introductions()', 'get_introductions()', 'get_open_thanks()', 'get_link_asks()', 'my_link_ask()',
      'get_ask_status()', 'get_kept_asks()', 'get_next_step()', 'get_notification_settings()', 'get_blocked()',
      'get_tips()', 'get_versions()', 'bump_status()', 'export_my_data()', "search_network('{design}', 'cello')",
    ];
    for (const person of people) {
      for (const read of reads) await old.as(person, `select public.${read} as a`);
      const { network, chats, asks } = after.get(person)!;
      for (const contact of network) {
        await old.as(person, 'select public.get_profile($1) as a', [contact.id]);
        await old.as(person, 'select public.get_story($1) as a', [contact.id]);
      }
      for (const chat of chats) {
        const seen = await old.as<{ body: string }[]>(person, 'select public.get_messages($1) as a', [chat.id]);
        expect(seen.map((m) => m.body)).not.toContain(
          { 2: 'This one Ben never sees', 9: 'Ivy does not see this one' }[person] ?? 'nothing is hidden from this one',
        );
        await old.as(person, 'select public.get_chat($1) as a', [chat.id]);
      }
      for (const ask of asks.filter((r) => r.role === 'mutual' && r.status === 'needs_answer')) {
        await old.as(person, 'select public.get_vouch_candidates($1) as a', [ask.id]);
      }
    }
  });

  it('an ask from before can still be answered, and what is late is late', async () => {
    const candidates = await old.as<Contact[]>(1, 'select public.get_vouch_candidates($1) as a', [id(3001)]);
    expect(candidates.map((c) => n(c.id))).toContain(10);
    await old.as(1, 'select public.submit_vouch($1, $2) as a', [id(3001), JSON.stringify([{ target: id(10), note: 'You both climb' }])]);
    // Ada had four days, and ask 2 is five days old.
    await expect(old.as(1, 'select public.pass_on_request($1) as a', [id(3002)])).rejects.toMatchObject({ hint: 'too_late' });
    await old.as(10, 'select public.respond_to_intro($1, true) as a', [id(3001)]);
    const network = await old.as<Contact[]>(2, 'select public.get_network() as a');
    expect(network.map((c) => n(c.id))).toContain(10);
  });

  it('a build of version 1 can still save a profile', async () => {
    const saved = await old.as<{ first_name: string; wears: number }>(4,
      "select public.update_profile(p_first_name => 'Dan', p_bio => 'Bakes', p_tags => '{bread}', p_avatar => 2) as a");
    expect(saved).toMatchObject({ first_name: 'Dan', wears: 0 });
  });

  it('everybody can delete their account, and nothing of it is left', async () => {
    for (const person of people) await old.as(person, 'select public.delete_account() as a');
    const [left] = await old.rows(`
      select (select count(*)::int from auth.users) as accounts, (select count(*)::int from public.profiles) as profiles,
             (select count(*)::int from public.connections) as connections, (select count(*)::int from public.messages where sender_id is not null) as messages,
             (select count(*)::int from private.block_views) as views, (select count(*)::int from private.proven_addresses) as addresses,
             (select count(*)::int from private.kept_reports) as reports`);
    expect(left).toEqual({ accounts: 1, profiles: 0, connections: 0, messages: 0, views: 0, addresses: 0, reports: 4 });
  });
});
