// How long things may take: a person with 150 and with 500 connections, long chats, 500 people who
// keep an ask. The sizes: helpers/scale.sql, in one transaction that is rolled back.
//
// A limit is a number of yardsticks (helpers/scratch.ts), about four times what it costs today, so it
// fails when something becomes slow and not when the computer is. What a test measures may still
// meet a moment in which everything stands still: each has three tries.
//   SHOW_COSTS=1 npx vitest run time-budgets.test.ts     prints what everything costs now
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChatListItem } from '../../src/lib/api.types.ts';
import { zoneAt } from './helpers/clock.ts';
import { cost, scratch, type Scratch } from './helpers/scratch.ts';

for (const [connections, limits] of [
  [150, { search: 9, network: 2, chats: 3, page: 2, versions: 3, tags: 8 }],
  [500, { search: 55, network: 3, chats: 9, page: 6, versions: 10, tags: 45 }],
] as const) {
  describe(`${connections} connections, each with ${connections} of their own`, { retry: 2 }, () => {
    let db: Scratch;
    beforeAll(async () => {
      db = await scratch();
      await db.query(`select pg_temp.large_world(${connections}, ${connections})`);
      await db.query('set local session_replication_role = origin');
    });
    afterAll(() => db.close());

    it.each([
      ['search with a sentence', `select public.search_network('{}', 'I need help with design')`, limits.search],
      ['search with a long ask and tags', `select public.search_network('{law,photography}', 'A designer who runs marathons, invests in biotech and speaks French')`, limits.search],
      ['the network list', 'select public.get_network()', limits.network],
      ['all chats', 'select public.get_chats()', limits.chats],
      ['a page of chats', 'select public.get_chats(now(), 30)', limits.page],
      ['what changed', 'select public.get_versions()', limits.versions],
      ['tags for the AI', 'select public.ai_network_tags((select auth.uid()))', limits.tags],
    ])('%s', async (_name, text, limit) => {
      expect(await cost(db, text)).toBeLessThan(limit);
    });
  });
}

describe('long chats', { retry: 2 }, () => {
  it('20,000 lines I cannot see in a group chat cost my list next to nothing', async () => {
    const db = await scratch();
    try {
      const { rows: [{ me }] } = await db.query('select pg_temp.large_world(3, 3) as me');
      // Three group chats: I blocked the writer, the writer blocked me, the lines were never delivered.
      await db.query(`
        insert into public.conversations (id, kind, created_at) select md5(c.id::text)::uuid, 'intro', now() - interval '50 days' from big_chats c;
        insert into public.conversation_members (conversation_id, user_id, role, joined_at)
          select md5(c.id::text)::uuid, u.id, u.role, now() - interval '50 days'
          from big_chats c cross join lateral (values (c.other, 'target'), ('${me}'::uuid, 'requester')) as u(id, role);
        insert into public.messages (conversation_id, sender_id, kind, body, created_at)
          select md5(c.id::text)::uuid, c.other, 'text', 'Hello?', now() - interval '49 days' + s * interval '1 minute'
          from generate_series(1, 20000) as s cross join big_chats c;
        insert into public.blocks (blocker_id, blocked_id, created_at)
          select case n when 1 then '${me}'::uuid else other end, case n when 1 then other else '${me}'::uuid end, now() - interval '50 days'
          from big_chats where n in (1, 2);
        insert into private.hidden_messages (message_id, user_id)
          select m.id, '${me}' from public.messages m join big_chats c on c.n = 3 and m.conversation_id = md5(c.id::text)::uuid;
        analyze public.messages, private.hidden_messages, public.blocks;
        set local session_replication_role = origin`);
      const { rows: [{ chats }] } = await db.query(`
        select jsonb_path_query_array(public.get_chats(), '$[*] ? (@.kind == "intro")') as chats`);
      expect((chats as ChatListItem[]).map((c) => [c.last_message, c.unread])).toEqual(Array(3).fill([null, false]));
      expect(await cost(db, 'select public.get_chats()')).toBeLessThan(8);
    } finally {
      await db.close();
    }
  });

  it('a page of a chat of 5,000 messages, and a request for everybody\'s messages', async () => {
    const db = await scratch();
    try {
      const { rows: [{ me }] } = await db.query('select pg_temp.large_world(3, 3) as me');
      const { rows: [{ chat }] } = await db.query('select id as chat from big_chats where n = 1');
      // Mine, and 60,000 in 12,000 chats of others.
      await db.query(`
        insert into public.messages (conversation_id, sender_id, kind, body, created_at)
          select '${chat}', case when s % 2 = 0 then '${me}'::uuid else c.other end, 'text', 'An ordinary message.', now() - interval '19 days' + s * interval '1 minute'
          from generate_series(1, 5000) as s cross join big_chats c where c.n = 1;
        insert into public.messages (conversation_id, sender_id, kind, body)
          select o.id, c.other, 'text', 'Not mine.'
          from (select gen_random_uuid() as id from generate_series(1, 12000)) as o cross join generate_series(1, 5) cross join big_chats c where c.n = 2;
        analyze public.messages;
        set local session_replication_role = origin`);
      const { rows: [{ middle }] } = await db.query(`select id as middle from public.messages where conversation_id = '${chat}' order by id offset 2500 limit 1`);
      const { rows: [{ page }] } = await db.query(`select public.get_messages('${chat}', ${middle}, 50) as page`);
      expect(page).toHaveLength(50);
      expect(page[0].id).toBeLessThan(Number(middle));
      const direct = `select id, body from public.messages where conversation_id = '${chat}' and id < ${middle} order by id desc limit 50`;

      await db.query('set local role authenticated');
      // Both ways to plan it: PostgREST keeps its statements, and Postgres picks one of the two.
      for (const mode of ['force_custom_plan', 'force_generic_plan']) {
        await db.query(`set local plan_cache_mode = ${mode}`);
        expect(await cost(db, `select public.get_messages('${chat}', ${middle}, 50)`), mode).toBeLessThan(1.2);
        expect(await cost(db, `select public.get_messages('${chat}')`), mode).toBeLessThan(1.2);
        // What 1.x does, and the same with nothing to find it by.
        expect(await cost(db, direct), mode).toBeLessThan(2);
        expect(await cost(db, 'select id from public.messages order by body limit 1000'), mode).toBeLessThan(17);
      }
    } finally {
      await db.close();
    }
  });
});

describe('asks that are kept', { retry: 2 }, () => {
  it('500 connections, each with 500 of their own: keeping, listing, the next step and the jobs', async () => {
    const db = await scratch();
    try {
      const { rows: [{ me }] } = await db.query('select pg_temp.large_world(500, 500) as me');
      await db.query('set local session_replication_role = origin');
      await db.query(`
        update public.connections set created_at = (private.yesterday('UTC')).starts_at + interval '1 hour'
         where user_a = '${me}' and user_b in (select user_b from public.connections where user_a = '${me}' limit 100);
        update public.profiles set time_zone = '${zoneAt(12)}' where id = '${me}'`);
      const words = ['design', 'law and tax', 'climbing or yoga', 'postgres', 'a marathon runner'];
      const keep = [];
      for (const [i, word] of words.entries()) {
        keep.push(await cost(db, `select public.keep_ask('I need help with ${word}', '${i % 2 ? '{photography}' : '{}'}')`, 1));
      }
      expect(Math.min(...keep)).toBeLessThan(20);
      // Everybody was told of, today, for all five.
      await db.query(`update public.kept_ask_finds set due_at = now(), told_at = now() where owner_id = '${me}'`);
      await db.query('analyze public.kept_asks, public.kept_ask_finds');
      expect(await cost(db, 'select public.get_kept_asks()')).toBeLessThan(200);
      expect(await cost(db, 'select public.get_next_step()')).toBeLessThan(170);
      // Nothing found: the quiet day that most days are.
      await db.query(`update public.kept_ask_finds set due_at = null, told_at = null where owner_id = '${me}'`);
      expect(await cost(db, 'select public.get_next_step()')).toBeLessThan(4);
      await db.query(`update public.kept_asks set checked_at = now() - interval '2 days' where user_id = '${me}'`);
      expect(await cost(db, 'select private.check_kept_asks()', 1)).toBeLessThan(160);
      expect(await cost(db, 'select private.tell_kept_asks()', 1)).toBeLessThan(5);
    } finally {
      await db.close();
    }
  });

  it('500 people with 100 finds each, told today already: the others hear theirs in the same run', async () => {
    const db = await scratch();
    try {
      await db.query(`
        create temp table w on commit drop as select gen_random_uuid() as id, i, i <= 100 as contact from generate_series(1, 605) as i;
        insert into public.profiles (id, first_name, tags, avatar, time_zone)
          select id, 'Person', case when contact then array['design'] else '{}' end, 1, '${zoneAt(12)}' from w;
        insert into public.connections (user_a, user_b, kind)
          select a.id, b.id, 'met' from w a join w b on a.contact <> b.contact;
        insert into public.kept_asks (user_id, message, tags) select id, 'Someone who draws', '{design}' from w where not contact;
        insert into public.kept_ask_finds (ask_id, owner_id, contact_id, due_at)
          select k.id, k.user_id, c.id, now() - interval '1 day' from public.kept_asks k join w on w.id = k.user_id, w c where c.contact;
        insert into public.notifications (user_id, kind, actor_id)
          select w.id, 'ask_found', (select id from w limit 1) from w where i between 101 and 600;
        analyze public.kept_ask_finds, public.kept_asks, public.connections, public.profiles, public.notifications`);
      await db.query('set local session_replication_role = origin');
      expect(await cost(db, 'select private.tell_kept_asks()', 1)).toBeLessThan(50);
      const { rows } = await db.query('select n.user_id from public.notifications n join w on w.id = n.user_id where w.i > 600');
      expect(rows).toHaveLength(5);
    } finally {
      await db.close();
    }
  });
});
