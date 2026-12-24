// Fast at any size (20261224000600_scale.sql): the set-based search against the old rule, the
// kept last activity, chats by page, versions, pruning, the code limit, an index for every
// foreign key, and a time budget for a person with 150 and with 500 connections.
//
// The random worlds and the large network are built by helpers/scale.sql in one transaction with
// triggers off, and rolled back.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ChatListItem } from '../../src/lib/api.types.ts';
import { chatList } from '../../src/lib/contract/chats.ts';
import { checkAnswer } from '../../src/lib/contract/check.ts';
import { env } from './helpers/env.ts';
import { createUser, expectApiError, introduce, meet, signedOut, sleep, sql, sqlNoTriggers, type TestUser } from './helpers/world.ts';

const helpers = readFileSync(path.join(import.meta.dirname, 'helpers/scale.sql'), 'utf8');

/** One transaction with the helpers of scale.sql, rolled back at the end. */
async function scratch() {
  const db = new pg.Client({ connectionString: env.adminDbUrl });
  await db.connect();
  await db.query("begin; set local statement_timeout = '100s'; set local session_replication_role = replica");
  await db.query(helpers);
  return {
    query: db.query.bind(db),
    async close() {
      await db.query('rollback');
      await db.end();
    },
  };
}
type Scratch = Awaited<ReturnType<typeof scratch>>;

const contact = async (me: TestUser, other: TestUser) => (await me.api.getNetwork()).find((c) => c.id === other.id);
const lastActive = async (me: TestUser, other: TestUser) => (await contact(me, other))?.last_active_at;

describe('who can help', () => {
  it('finds the same people, counts and tags as the rule for one person at a time, in random worlds', async () => {
    let searches = 0;
    let reached = 0;
    for (let round = 0; round < 4; round += 1) {
      const db = await scratch();
      try {
        const [result] = (await db.query('select * from pg_temp.compare(12)')).rows;
        expect(result.first_difference).toBeNull();
        expect(result.different).toBe(0);
        searches += result.searches;
        reached += result.reached;
      } finally {
        await db.close();
      }
    }
    // Enough happened: hundreds of searches, and many reach someone through a connection.
    expect(searches).toBeGreaterThan(400);
    expect(reached).toBeGreaterThan(80);
  });

  it('lists connectors closest first, not the one with the most people', async () => {
    const [ada, busy, quiet] = [await createUser('Ada'), await createUser('Busy'), await createUser('Quiet')];
    await meet(quiet, ada);
    await meet(busy, ada);
    for (const mutual of [busy, busy, quiet]) await meet(await createUser('Far', { tags: ['sailing'] }), mutual);
    const order = async () => (await ada.api.searchNetwork({ text: 'sailing' })).through.map((t) => [t.mutual.first_name, t.count]);
    expect(await order()).toEqual([['Busy', 2], ['Quiet', 1]]);
    // Ada and Quiet write: now Quiet is closer.
    await ada.api.sendMessage({ conversation_id: await ada.api.openDirectChat(quiet.id), body: 'Back from the lake?' });
    expect(await order()).toEqual([['Quiet', 1], ['Busy', 2]]);
  });
});

describe('last activity', () => {
  let ada: TestUser;
  let ben: TestUser;
  let chat: string;
  beforeEach(async () => {
    [ada, ben] = [await createUser('Ada'), await createUser('Ben')];
    await meet(ben, ada);
    chat = await ada.api.openDirectChat(ben.id);
  });

  it('starts at the day they met and moves for both with a message', async () => {
    expect(await lastActive(ada, ben)).toBe((await contact(ada, ben))?.connected_at);
    const sent = await ben.api.sendMessage({ conversation_id: chat, body: 'Hello Ada' });
    expect(await lastActive(ada, ben)).toBe(sent.created_at);
    expect(await lastActive(ben, ada)).toBe(sent.created_at);
  });

  it('a message still arrives, and counts, when only one of the two kept the other', async () => {
    await ada.api.removeConnection(ben.id, false);
    const sent = await ben.api.sendMessage({ conversation_id: chat, body: 'Are you there?' });
    expect(await lastActive(ben, ada)).toBe(sent.created_at);
    // Meeting again starts from what Ada can see.
    await meet(ben, ada);
    expect(await lastActive(ada, ben)).toBe(sent.created_at);
  });

  it('two people writing at the same moment never hold each other up', async () => {
    const lines = Array.from({ length: 12 }, (_, i) => i);
    const sent = await Promise.all(lines.map((i) =>
      (i % 2 ? ada : ben).api.sendMessage({ conversation_id: chat, body: `Line ${i}` })));
    // A row that is just being moved is left alone, so it may show one of the twelve, not the last.
    expect(sent.map((m) => m.created_at)).toContain(await lastActive(ada, ben));
  });

  it('"Delete chat" takes it back, for me only', async () => {
    const sent = await ben.api.sendMessage({ conversation_id: chat, body: 'Hello Ada' });
    await ada.api.deleteConversation(chat);
    expect(await lastActive(ada, ben)).toBe((await contact(ada, ben))?.connected_at);
    expect(await lastActive(ben, ada)).toBe(sent.created_at);
  });

  it('a group chat counts between the writer and each member, not between two who only read', async () => {
    const cleo = await createUser('Cleo');
    await meet(cleo, ben);
    const { conversationId } = await introduce(ada, ben, cleo);
    const before = await lastActive(ben, cleo);
    const sent = await ada.api.sendMessage({ conversation_id: conversationId, body: 'Thank you both.' });
    expect(await lastActive(ada, ben)).toBe(sent.created_at);
    expect(await lastActive(cleo, ada)).toBe(sent.created_at);
    expect(await lastActive(ben, cleo)).toBe(before);
  });

  it('an introducer can delete their account when the two kept each other one way only', async () => {
    const cleo = await createUser('Cleo');
    await meet(cleo, ben);
    await introduce(ada, ben, cleo);
    await cleo.api.removeConnection(ada.id, false);
    await ben.api.deleteAccount();
    expect(await contact(ada, cleo)).toMatchObject({ kind: 'introduced', introduced_by_name: null });
  });

  it('an account can go while its contacts are writing to it', async () => {
    for (let round = 0; round < 8; round += 1) {
      const eva = await createUser('Eva');
      await eva.api.registerPushToken(`ExponentPushToken[${eva.id}]`, 'ios');
      const writers = await Promise.all(['Finn', 'Gus', 'Hana'].map((name) => createUser(name)));
      const chats: string[] = [];
      for (const writer of writers) {
        await meet(eva, writer);
        chats.push(await writer.api.openDirectChat(eva.id));
      }
      // Some of the messages come too late: their chat is gone. The deletion always works.
      const lines = writers.flatMap((writer, i) => [1, 2, 3].map((n) => async () => {
        await sleep(n * 4);
        await writer.api.sendMessage({ conversation_id: chats[i], body: `Line ${n}` });
      }));
      const [gone] = await Promise.allSettled([sleep(8).then(() => eva.api.deleteAccount()), ...lines.map((send) => send())]);
      expect(gone, `round ${round}`).toMatchObject({ status: 'fulfilled' });
    }
  });

  it('connection rows are still written in pairs', async () => {
    await expect(sql(`insert into public.connections (user_a, user_b, kind) values ($1, $2, 'introduced')`,
      [ada.id, (await createUser('Cleo')).id])).rejects.toThrow('connection rows must be written in pairs');
  });
});

describe('chats by page', () => {
  let ada: TestUser;
  let all: ChatListItem[];
  const time = (chat: ChatListItem) => chat.last_message?.created_at ?? chat.created_at;

  // Five chats; the second and the third share their time.
  beforeAll(async () => {
    ada = await createUser('Ada');
    const ids: string[] = [];
    for (const name of ['Ben', 'Cleo', 'Dan', 'Eva', 'Finn']) {
      const other = await createUser(name);
      await meet(other, ada);
      const id = await other.api.openDirectChat(ada.id);
      await other.api.sendMessage({ conversation_id: id, body: `Hi from ${name}` });
      ids.push(id);
    }
    await sqlNoTriggers(
      `update public.messages m set created_at = date_trunc('second', now()) + interval '123 microseconds'
         - (array[1, 2, 2, 3, 4])[array_position($1::uuid[], m.conversation_id)] * interval '1 hour'
       where m.conversation_id = any($1::uuid[])`, [ids]);
    all = await ada.api.getChats();
  });

  it('without arguments every chat comes, newest first, also for an app that sends none', async () => {
    expect(all.map((c) => c.members[0].first_name).sort()).toEqual(['Ben', 'Cleo', 'Dan', 'Eva', 'Finn']);
    expect(all.map(time)).toEqual([...all.map(time)].sort().reverse());
    const old = await ada.client.rpc('get_chats');
    expect(checkAnswer('get_chats', chatList, old.data).value).toEqual(all);
  });

  it('pages join up to the whole list; chats with the same time stay on one page', async () => {
    const first = await ada.api.getChats({ limit: 2 });
    expect(first).toEqual(all.slice(0, 3));
    const second = await ada.api.getChats({ limit: 2, before: time(first.at(-1)!) });
    expect(second).toEqual(all.slice(3));
    expect(await ada.api.getChats({ limit: 2, before: time(second.at(-1)!) })).toEqual([]);
    expect(await ada.api.getChats({ before: time(first[0]) })).toEqual(all.slice(1));
  });

  it('a page is 1 to 100 chats', async () => {
    for (const limit of [0, -1, 101]) await expectApiError(ada.api.getChats({ limit }), 'invalid_input');
    expect(await ada.api.getChats({ limit: 100 })).toEqual(all);
  });
});

describe('what changed', () => {
  let ada: TestUser;
  let ben: TestUser;
  let cleo: TestUser;
  beforeEach(async () => {
    [ada, ben, cleo] = [await createUser('Ada'), await createUser('Ben'), await createUser('Cleo')];
    await meet(ben, ada);
    await meet(cleo, ben);
  });

  /** The names of the versions of `me` that `change` moved. */
  async function moved(me: TestUser, change: () => Promise<unknown>) {
    const before = await me.api.getVersions();
    expect(await me.api.getVersions(), 'the same while nothing happens').toEqual(before);
    await change();
    const after = await me.api.getVersions();
    return Object.keys(after).filter((k) => after[k as keyof typeof after] !== before[k as keyof typeof before]).sort();
  }

  it('moves only what changed for me', async () => {
    expect(await moved(ada, () => ada.api.updateProfile({ bio: 'Sails.' }))).toEqual(['profile']);
    expect(await moved(ben, () => ada.api.updateProfile({ tags: ['sailing'] }))).toEqual(['network']);
    expect(await moved(ada, async () => meet(await createUser('Dan'), ada))).toEqual(['network', 'notifications']);
    const chat = await ada.api.openDirectChat(ben.id);
    await ada.api.sendMessage({ conversation_id: chat, body: 'One' });
    // Ben is Ada's closest already, so her network list stays as it is.
    expect(await moved(ada, () => ben.api.sendMessage({ conversation_id: chat, body: 'Two' }))).toEqual(['chats']);
    expect(await moved(ada, () => ada.api.markRead(chat))).toEqual(['chats']);
    expect(await moved(ben, () => ada.api.markRead(chat))).toEqual([]);
    expect(await moved(cleo, () => ben.api.sendMessage({ conversation_id: chat, body: 'Three' }))).toEqual([]);
  });

  it('an ask moves the inbox of the person asked, and a pass moves nothing for the one who asked', async () => {
    let id = '';
    const ask = async () => {
      id = await ada.api.createIntroRequest({ mutual_id: ben.id, message: 'Someone who sails?', tags: [] });
    };
    expect(await moved(ben, ask)).toEqual(['inbox', 'notifications']);
    expect(await moved(ada, () => ben.api.passOnRequest(id))).toEqual([]);
  });

  it('nothing moves for the asker when the person picked blocks or ignores, or when a stranger acts', async () => {
    const id = await ada.api.createIntroRequest({ mutual_id: ben.id, message: 'Someone who sails?', tags: [] });
    expect(await moved(ada, () => ben.api.submitVouch({ request_id: id, targets: [{ target_id: cleo.id, note: 'Ada sails.' }] }))).toEqual([]);
    expect(await moved(ada, () => cleo.api.passOnRequest(id).catch(() => cleo.api.respondToIntro(id, false)))).toEqual([]);
    expect(await moved(ada, () => cleo.api.blockUser(ben.id))).toEqual([]);
  });

  it('only for me, once onboarded', async () => {
    await expectApiError(signedOut().api.getVersions(), 'unauthenticated');
    await expectApiError((await createUser('New', { onboard: false })).api.getVersions(), 'needs_profile');
    await sql(`insert into private.suspensions (user_id, reason) values ($1, 'test')`, [cleo.id]);
    await expectApiError(cleo.api.getVersions(), 'account_suspended');
  });
});

describe('housekeeping', () => {
  it('notifications older than 90 days go, every night', async () => {
    const [ada, ben] = [await createUser('Ada'), await createUser('Ben')];
    await meet(ben, ada);
    await meet(await createUser('Cleo'), ada);
    const [newest, oldest] = await ada.api.listNotifications();
    await sqlNoTriggers(`update public.notifications set created_at = now() - interval '91 days' where id = $1`, [oldest.id]);
    await sqlNoTriggers(`update public.notifications set created_at = now() - interval '89 days' where id = $1`, [newest.id]);
    await sql('select private.prune_notifications()');
    expect((await ada.api.listNotifications()).map((n) => n.id)).toEqual([newest.id]);
    expect(await sql(`select schedule from cron.job where command = 'select private.prune_notifications()'`)).toEqual([{ schedule: '41 3 * * *' }]);
  });

  it('a host can be scanned all evening: only codes nobody used count for the 90 an hour', async () => {
    const host = await createUser('Host');
    const addCodes = (n: number, used: boolean) => sqlNoTriggers(
      `insert into public.qr_tokens (token_hash, user_id, created_at, expires_at, redeemed_at)
       select encode(sha256(convert_to($1::text || $2 || i, 'UTF8')), 'hex'), $1::uuid,
              now() - interval '30 minutes', now() - interval '29 minutes', case when $3 then now() - interval '30 minutes' end
       from generate_series(1, $4::int) as i`, [host.id, `${used}${n}`, used, n]);
    await addCodes(200, true);
    await addCodes(89, false);
    await host.api.createQrToken();
    await expectApiError(host.api.createQrToken(), 'rate_limited');

    // Used ones have a ceiling of their own.
    await sqlNoTriggers('delete from public.qr_tokens where user_id = $1', [host.id]);
    await addCodes(599, true);
    await host.api.createQrToken();
    await expectApiError(host.api.createQrToken(), 'rate_limited');
  });

  it('every foreign key in public and private has an index that starts with its columns', async () => {
    const rows = await sql(`
      select c.conrelid::regclass::text as table, pg_get_constraintdef(c.oid) as key
      from pg_constraint c
      where c.contype = 'f' and c.connamespace in ('public'::regnamespace, 'private'::regnamespace)
        and not exists (
          select 1 from pg_index i
          where i.indrelid = c.conrelid and i.indisvalid
            and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
            -- A partial index serves when it leaves out nothing but empty ones.
            and (i.indpred is null or pg_get_expr(i.indpred, i.indrelid) in (
                  select '(' || quote_ident(a.attname) || ' IS NOT NULL)' from pg_attribute a
                  where a.attrelid = c.conrelid and a.attnum = any (c.conkey))))`);
    expect(rows, 'add an index in the migration that adds the key').toEqual([]);
  });
});

describe('"Prefer: count=planned"', () => {
  it('the guess about my notifications does not grow with what others get', async () => {
    const db = await scratch();
    try {
      const { rows: [{ me }] } = await db.query('select pg_temp.large_world(3, 3) as me');
      const add = (user: string, rows: number) => db.query(`
        insert into public.notifications (user_id, kind, actor_id)
        select ${user}, 'connected', c.other from big_chats c, generate_series(1, ${rows}) where c.n = 2`);
      await add(`'${me}'::uuid`, 300);
      await add('gen_random_uuid()', 300);
      await db.query('analyze public.notifications');
      // The guess is what EXPLAIN shows, which is where PostgREST takes it from.
      const guesses = async () => {
        await db.query('set local role authenticated');
        const all = [];
        for (const where of ['', `where user_id = '${me}'`, `where user_id in ('${me}')`, "where kind = 'connected'", 'where id > 0', 'order by id desc limit 50']) {
          const { rows: [row] } = await db.query(`explain (format json) select id from public.notifications ${where}`);
          all.push(row['QUERY PLAN'][0].Plan['Plan Rows']);
        }
        await db.query('reset role');
        return all;
      };
      const before = await guesses();
      await add('gen_random_uuid()', 3000);
      expect(await guesses()).toEqual(before);
    } finally {
      await db.close();
    }
  });
});

describe('time budgets', () => {
  // The best of three: this machine does other things too.
  async function best(db: Scratch, text: string) {
    let ms = Infinity;
    for (let i = 0; i < 3; i += 1) {
      const start = performance.now();
      await db.query(text);
      ms = Math.min(ms, performance.now() - start);
    }
    return Math.round(ms);
  }

  for (const { connections, search } of [{ connections: 150, search: 300 }, { connections: 500, search: 1000 }]) {
    describe(`${connections} connections, each with ${connections} of their own`, () => {
      let db: Scratch;
      beforeAll(async () => {
        db = await scratch();
        await db.query(`select pg_temp.large_world(${connections}, ${connections})`);
        await db.query('set local session_replication_role = origin');
      });
      afterAll(() => db.close());

      it.each([
        ['search with a sentence', `select public.search_network('{}', 'I need help with design')`, search],
        ['search with a long ask and tags', `select public.search_network('{law,photography}', 'A designer who runs marathons, invests in biotech and speaks French')`, search],
        ['the network list', 'select public.get_network()', 300],
        ['all chats', 'select public.get_chats()', 500],
        ['a page of chats', 'select public.get_chats(now(), 30)', 300],
        ['what changed', 'select public.get_versions()', 500],
        ['tags for the AI', 'select public.ai_network_tags((select auth.uid()))', 1500],
      ])('%s', async (_name, text, budget) => {
        expect(await best(db, text)).toBeLessThan(budget);
      });
    });
  }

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
      expect(await best(db, 'select public.get_chats()')).toBeLessThan(400);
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
        expect(await best(db, `select public.get_messages('${chat}', ${middle}, 50)`), mode).toBeLessThan(50);
        expect(await best(db, `select public.get_messages('${chat}')`), mode).toBeLessThan(50);
        // What 1.x does, and the same with nothing to find it by.
        expect(await best(db, direct), mode).toBeLessThan(500);
        expect(await best(db, 'select id from public.messages order by body limit 1000'), mode).toBeLessThan(1000);
      }
    } finally {
      await db.close();
    }
  });
});
