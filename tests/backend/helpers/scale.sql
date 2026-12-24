-- Helpers of scale.test.ts. Everything is temporary and runs in a transaction that is rolled back.

-- The rest of this transaction calls the API as this person.
create function pg_temp.act_as(p_me uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_me, 'session_id', p_me, 'role', 'authenticated')::text, true);
$$;

-- A signed-in person for each row of `people`, with the tags given.
create function pg_temp.add_people(p_ids uuid[], p_names text[], p_tags jsonb) returns void language sql as $$
  insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u || '@scale.invalid', now(), now()
    from unnest(p_ids) as u;
  insert into auth.sessions (id, user_id, created_at, updated_at) select u, u, now(), now() from unnest(p_ids) as u;
  insert into public.profiles (id, first_name, tags, avatar)
    select p_ids[i], p_names[i], array(select jsonb_array_elements_text(p_tags -> (i - 1))), i % 8
    from generate_subscripts(p_ids, 1) as i;
$$;

-- ---------------------------------------------------------------------------
-- The search as one rule for each person, one person at a time.
-- Correct and slow. Returns { tags, direct: [[id, matched tags]], through: { id: count } }.
-- ---------------------------------------------------------------------------
create function pg_temp.reference_activity(p_me uuid, p_other uuid) returns timestamptz language sql stable as $$
  select max(m.created_at)
  from public.conversation_members a
  join public.conversation_members b on b.conversation_id = a.conversation_id and b.user_id = p_other
  join public.messages m on m.conversation_id = a.conversation_id and m.sender_id in (p_me, p_other)
  where a.user_id = p_me and private.message_visible(p_me, m.id, m.conversation_id, m.sender_id, m.created_at);
$$;

create function pg_temp.reference_search(p_me uuid, p_tags text[], p_text text) returns jsonb language sql stable as $$
  with ask as materialized (
    select private.normalize_tags(coalesce(p_tags, '{}')) as wanted, private.search_lexemes(p_text) as lexemes
  ),
  direct as materialized (
    select p.id, c.kind, private.tag_hits(p.tags, ask.wanted, ask.lexemes) as hits,
           greatest(c.created_at, pg_temp.reference_activity(p_me, p.id)) as last_active_at
    from ask, public.connections c join public.profiles p on p.id = c.user_b
    where c.user_a = p_me and not private.blocked_either(p_me, c.user_b)
  ),
  second as materialized (
    select c1.user_b as mutual, c2.user_b as person, private.tag_hits(p.tags, ask.wanted, ask.lexemes) as hits
    from ask, public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.kind = 'met'
    join public.profiles p on p.id = c2.user_b
    where c1.user_a = p_me and c1.kind = 'met' and c2.user_b <> p_me
      and private.met_both(p_me, c1.user_b)
      and private.met_both(c1.user_b, c2.user_b)
      and not private.blocked_either(p_me, c1.user_b)
      and not exists (select 1 from public.blocks b where b.blocker_id = p_me and b.blocked_id = c2.user_b)
      and not private.connected_either(p_me, c2.user_b)
  )
  select jsonb_build_object(
    'tags', (select coalesce(jsonb_agg(t.tag order by t.tag), '[]')
             from (select unnest(d.hits) as tag from direct d
                   union
                   -- A tag of people I have not met is named from two of them on.
                   (select h.tag from second s cross join lateral unnest(s.hits) as h(tag)
                    group by h.tag having count(distinct s.person) >= 2)) as t),
    'direct', (select coalesce(jsonb_agg(jsonb_build_array(d.id, d.hits)
                 order by cardinality(d.hits) desc, (d.kind = 'met') desc, d.last_active_at desc, d.id), '[]')
               from direct d where cardinality(d.hits) > 0),
    'through', (select coalesce(jsonb_object_agg(t.mutual, t.n), '{}')
                from (select s.mutual, count(distinct s.person) as n from second s
                      where cardinality(s.hits) > 0 group by s.mutual) as t));
$$;

-- What search_network() answers now, in the same shape, and its connectors in their order.
create function pg_temp.search_now(p_tags text[], p_text text, out answer jsonb, out connectors uuid[]) language sql stable as $$
  with found as materialized (select public.search_network(p_tags, p_text) as r)
  select jsonb_build_object(
           'tags', r -> 'tags',
           'direct', (select coalesce(jsonb_agg(jsonb_build_array(d.x -> 'id', d.x -> 'matched_tags') order by d.i), '[]')
                      from jsonb_array_elements(r -> 'direct') with ordinality as d(x, i)),
           'through', (select coalesce(jsonb_object_agg(t.x -> 'mutual' ->> 'id', t.x -> 'count'), '{}')
                       from jsonb_array_elements(r -> 'through') as t(x))),
         array(select (t.x -> 'mutual' ->> 'id')::uuid from jsonb_array_elements(r -> 'through') with ordinality as t(x, i) order by t.i)
  from found;
$$;

-- ---------------------------------------------------------------------------
-- Small random worlds: 4 to 13 people with everything the rules know. Met and introduced pairs,
-- rows kept one way only, blocks (some beside a connection), suspensions (over, running, for
-- good), chats (some deleted, some group chats that someone left), and tags that share stems.
-- ---------------------------------------------------------------------------
create function pg_temp.small_world() returns uuid[] language plpgsql as $$
declare
  v_pool constant text[] := array['design', 'product-design', 'designing', 'angel-investing', 'investor',
    'fundraising', 'running', 'marathon-runner', 'cooking', 'law', 'immigration-law', 'sales'];
  n constant int := 4 + floor(random() * 10)::int;
  v_density constant float := 0.2 + random() * 0.5;
  ids uuid[] := array(select gen_random_uuid() from generate_series(1, n));
  v_chat uuid;
  t timestamptz;
begin
  perform pg_temp.add_people(ids,
    array(select (array['Ann', 'Ben', 'Cy'])[1 + floor(random() * 3)::int] from generate_series(1, n)),
    (select jsonb_agg(w.tags) from (
       select (select coalesce(jsonb_agg(x.tag order by x.r) filter (where x.r < 0.25), '[]')
               from (select p.tag, random() as r from unnest(v_pool) as p(tag) where g.i > 0) x) as tags
       from generate_series(1, n) as g(i)) as w));

  for i in 1..n loop for j in i + 1..n loop
    continue when random() > v_density;
    t := now() - (1 + floor(random() * 5)) * interval '1 day';
    insert into public.connections (user_a, user_b, kind, introduced_by, created_at)
      select v.a, v.b, w.kind, case when w.kind = 'introduced' and w.k not in (i, j) then ids[w.k] end, t
      from (select case when random() < 0.75 then 'met' else 'introduced' end as kind,
                   1 + floor(random() * n)::int as k) as w
      cross join (values (ids[i], ids[j]), (ids[j], ids[i])) as v(a, b);
    if random() < 0.4 then
      v_chat := gen_random_uuid();
      insert into public.conversations (id, kind, direct_low, direct_high, created_at)
        values (v_chat, 'direct', least(ids[i], ids[j]), greatest(ids[i], ids[j]), t);
      insert into public.conversation_members (conversation_id, user_id, role, hidden_before)
        values (v_chat, ids[i], 'member', case when random() < 0.3 then t + interval '5 hours' end), (v_chat, ids[j], 'member', null);
      insert into public.messages (conversation_id, sender_id, kind, body, created_at)
        select v_chat, case when random() < 0.5 then ids[i] else ids[j] end, 'text', 'hello',
               t + k * interval '3 hours' + random() * interval '1 hour'
        from generate_series(1, 1 + floor(random() * 3)::int) as k;
    end if;
  end loop; end loop;

  for i in 1..floor(random() * 4)::int loop
    v_chat := gen_random_uuid();
    t := now() - (1 + floor(random() * 4)) * interval '1 day';
    insert into public.conversations (id, kind, created_at) values (v_chat, 'intro', t);
    insert into public.conversation_members (conversation_id, user_id, role, left_at)
      select v_chat, q.id, (array['introducer', 'requester', 'target'])[q.i], case when q.i = 1 and random() < 0.6 then t + interval '8 hours' end
      from (select x.id, row_number() over (order by random()) as i from unnest(ids) as x(id)) as q where q.i <= 3;
    insert into public.messages (conversation_id, sender_id, kind, body, created_at)
      select v_chat, cm.user_id, 'text', 'hello', t + row_number() over (order by random()) * interval '4 hours'
      from public.conversation_members cm where cm.conversation_id = v_chat and random() < 0.7
      order by 5;
  end loop;

  delete from public.connections c where c.user_a = any (ids) and random() < 0.12;
  insert into public.blocks (blocker_id, blocked_id, created_at)
    select a, b, now() - random() * interval '5 days' from unnest(ids) as a, unnest(ids) as b where a <> b and random() < 0.05;
  insert into private.suspensions (user_id, reason, until)
    select u, 'test', (array[null, now() + interval '1 day', now() - interval '1 day'])[1 + floor(random() * 3)::int]
    from unnest(ids) as u where random() < 0.12;

  -- No triggers here (session_replication_role): what they would have kept.
  update public.connections c
     set last_activity_at = greatest(c.created_at, private.newest_shared_message(c.user_a, c.user_b))
   where c.user_a = any (ids);
  return ids;
end;
$$;

-- Everyone in p_worlds worlds searches three ways: by text, by tags, by both.
create function pg_temp.compare(p_worlds int, out searches int, out reached int, out different int, out first_difference jsonb) language plpgsql as $$
declare
  v_words constant text[] := array['design', 'designer', 'investing', 'angel', 'runner', 'law', 'lawyer', 'cook', 'sales', 'fundraise', 'help', 'people', 'need'];
  v_tags constant text[] := array['design', 'product-design', 'angel-investing', 'fundraising', 'running', 'cooking', 'law', 'nobody-has-this'];
  me uuid;
  tags text[];
  words text;
  before jsonb;
  after record;
  v_active boolean;
begin
  searches := 0; reached := 0; different := 0;
  for w in 1..p_worlds loop
    foreach me in array pg_temp.small_world() loop
      continue when private.is_suspended(me);
      perform pg_temp.act_as(me);
      select bool_and(c.last_activity_at = greatest(c.created_at, pg_temp.reference_activity(me, c.user_b)))
        into v_active from public.connections c where c.user_a = me;
      for q in 1..3 loop
        tags := array(select x from unnest(v_tags) as x where q > 1 and random() < 0.3);
        words := (select string_agg(x, ' ') from unnest(v_words) as x where q <> 2 and random() < 0.25);
        before := pg_temp.reference_search(me, tags, words);
        select s.answer, s.connectors into after from pg_temp.search_now(tags, words) s;
        searches := searches + 1;
        reached := reached + (before -> 'through' <> '{}')::int;
        if before is distinct from after.answer or v_active is false or after.connectors is distinct from array(
             select c.user_b from public.connections c join public.profiles p on p.id = c.user_b
             where c.user_a = me and c.user_b = any (after.connectors)
             order by c.last_activity_at desc, p.first_name, p.id) then
          different := different + 1;
          first_difference := coalesce(first_difference,
            jsonb_build_object('tags', tags, 'text', words, 'before', before, 'after', after.answer, 'connectors', after.connectors));
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- One large network. The person returned has p_n connections; so has each of them, among
-- 5 * p_n people with up to 4 tags of 50. p_chats chats of 20 messages.
-- ---------------------------------------------------------------------------
create function pg_temp.large_world(p_n int, p_chats int) returns uuid language plpgsql as $$
declare
  ids uuid[] := array(select gen_random_uuid() from generate_series(0, 5 * p_n));
  v_pool constant text[] := array(select x.t from unnest(string_to_array('design fundraising angel-investing react-native postgres photography cooking running marathon sales marketing growth hiring law immigration-law tax accounting product-design product-management data-science machine-learning rust gardening pottery music-production film writing copywriting teaching childcare nursing medicine real-estate architecture woodworking bike-repair climbing yoga translation spanish french japan-travel event-planning seo podcasting venture-capital robotics hardware biotech climate', ' ')) as x(t));
begin
  perform pg_temp.add_people(ids, array(select 'Person' from unnest(ids)),
    (select jsonb_agg(array(select distinct v_pool[k] from unnest(array[1 + i * 7 % 50, 1 + (i * 13 + 3) % 50, 1 + (i * 29 + 11) % 50, 1 + (i * 31 + 17) % 50]) as k) order by i)
     from generate_series(0, 5 * p_n) as i));

  insert into public.connections (user_a, user_b, kind, created_at, last_activity_at)
    select ids[1 + v.a], ids[1 + v.b], 'met', now() - v.b * interval '1 hour', now() - v.b * interval '1 hour'
    from (
      select 0 as a, i as b from generate_series(1, p_n) as i
      union
      select least(i, o.o), greatest(i, o.o)
      from generate_series(1, p_n) as i
      cross join lateral (select 1 + (i * 7919 + s * 104729) % (5 * p_n) as o from generate_series(1, p_n) as s) as o
      where o.o <> i
    ) as e
    cross join lateral (values (e.a, e.b), (e.b, e.a)) as v(a, b);

  create temp table big_chats on commit drop as
    select i as n, gen_random_uuid() as id, ids[1 + i] as other from generate_series(1, p_chats) as i;
  insert into public.conversations (id, kind, direct_low, direct_high, created_at)
    select c.id, 'direct', least(ids[1], c.other), greatest(ids[1], c.other), now() - interval '30 days' from big_chats c;
  insert into public.conversation_members (conversation_id, user_id, role, read_at)
    select c.id, u.id, 'member', now() from big_chats c cross join lateral (values (ids[1]), (c.other)) as u(id);
  insert into public.messages (conversation_id, sender_id, kind, body, created_at)
    select c.id, case when s % 2 = 0 then ids[1] else c.other end, 'text', 'An ordinary message about meeting.', now() - s * interval '1 day' - c.n * interval '1 minute'
    from generate_series(20, 1, -1) as s cross join big_chats c;

  analyze public.connections, public.profiles, public.conversations, public.conversation_members, public.messages;
  perform pg_temp.act_as(ids[1]);
  return ids[1];
end;
$$;
