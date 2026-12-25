-- My network: who is in it, how recently we were in touch, and who can help.
--
-- 1. Connections  written in pairs; connections.last_activity_at is kept by triggers, so the list
--                 reads no chat.
-- 2. The list, a person's page, my line about them.
-- 3. Search       private.find_help(): who fits an ask, in one set-based pass. private.reach() holds
--                 the rules of who counts, for search and the AI tag list alike.
-- 4. The `ai` Edge Function's two functions.

-- ===========================================================================================
-- 1. Connections
-- ===========================================================================================

-- Rows are written in pairs (same kind, same introducer); only a delete may leave one row:
-- remove_connection(contact, false) deletes the caller's row alone. One more exception: when the
-- introducer deletes their account, the foreign key clears introduced_by row by row. Without it, a
-- person whose two contacts are connected one way only could never delete their account. Only the
-- columns that make a pair are watched, so a message may move last_activity_at on a one-way row.
create or replace function private.connections_pair_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.introduced_by is null and old.introduced_by is not null
     and (new.user_a, new.user_b, new.kind) = (old.user_a, old.user_b, old.kind) then
    return null;
  end if;

  if not exists (
    select 1 from public.connections c
    where c.user_a = new.user_b and c.user_b = new.user_a
      and c.kind = new.kind
      and c.introduced_by is not distinct from new.introduced_by
  ) then
    raise exception 'connection rows must be written in pairs';
  end if;
  return null;
end;
$$;

drop trigger connections_pair_check on public.connections;
create constraint trigger connections_pair_check
  after insert or update of user_a, user_b, kind, introduced_by on public.connections
  deferrable initially deferred
  for each row execute function private.connections_pair_check();

-- The newest message that p_me may see and that p_me or p_other wrote, in any chat they share.
-- It reads messages: only the triggers below call it, when a connection starts or a chat is
-- deleted. Everything else reads connections.last_activity_at.
create function private.newest_shared_message(p_me uuid, p_other uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(lm.created_at)
  from public.conversation_members a
  join public.conversation_members b
    on b.conversation_id = a.conversation_id and b.user_id = p_other
  cross join lateral (
    select m.created_at
    from (
      select x.id, x.conversation_id, x.sender_id, x.created_at
      from public.messages x
      where x.conversation_id = a.conversation_id
      order by x.id desc
      offset 0 -- see get_chats()
    ) as m
    where m.created_at > coalesce(a.hidden_before, '-infinity'::timestamptz)
      and m.sender_id in (p_me, p_other)
      and private.message_visible(p_me, m.id, m.conversation_id, m.sender_id, m.created_at)
    limit 1
  ) as lm
  where a.user_id = p_me;
$$;

create function private.connections_last_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.last_activity_at :=
    greatest(new.created_at, private.newest_shared_message(new.user_a, new.user_b));
  return new;
end;
$$;

create trigger connections_last_activity
  before insert or update of created_at on public.connections
  for each row execute function private.connections_last_activity();

-- A new message: the writer was in touch with everyone in the chat, and everyone who may see it
-- with the writer. Runs after messages_after_insert (by name), which hides what does not arrive.
-- A row that someone else is changing right now is skipped, so a message never waits for it.
create function private.messages_last_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.connections c
     set last_activity_at = new.created_at
    from (
      select x.user_a, x.user_b
      from (
        select new.sender_id as a, cm.user_id as b
        from public.conversation_members cm
        where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id
        union all
        select cm.user_id, new.sender_id
        from public.conversation_members cm
        where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id
          and private.message_visible(cm.user_id, new.id, new.conversation_id, new.sender_id, new.created_at)
      ) as pair
      join public.connections x on x.user_a = pair.a and x.user_b = pair.b
      where x.last_activity_at < new.created_at
      for no key update of x skip locked
    ) as t
   where c.user_a = t.user_a and c.user_b = t.user_b;
  return null;
end;
$$;

create trigger messages_last_activity
  after insert on public.messages
  for each row when (new.sender_id is not null)
  execute function private.messages_last_activity();

-- A message touches rows that belong to everyone in the chat: their connections, their pushes.
-- Someone who deletes their account at that moment goes first, or waits: without this the two
-- could wait for each other, and the deletion failed. The same order as private.lock_pair().
create function private.messages_hold_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.profiles p
  where p.id in (
    select cm.user_id from public.conversation_members cm where cm.conversation_id = new.conversation_id)
  order by p.id
  for key share of p;
  return new;
end;
$$;

create trigger messages_hold_members
  before insert on public.messages
  for each row execute function private.messages_hold_members();

-- "Delete chat": what I can no longer see no longer counts, for me.
create function private.members_last_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.connections c
     set last_activity_at = greatest(c.created_at, private.newest_shared_message(c.user_a, c.user_b))
    from (
      select x.user_a, x.user_b
      from public.connections x
      join public.conversation_members cm
        on cm.conversation_id = new.conversation_id and cm.user_id = x.user_b
      where x.user_a = new.user_id
      for no key update of x skip locked
    ) as t
   where c.user_a = t.user_a and c.user_b = t.user_b;
  return null;
end;
$$;

create trigger conversation_members_last_activity
  after update of hidden_before on public.conversation_members
  for each row when (new.hidden_before is distinct from old.hidden_before)
  execute function private.members_last_activity();

-- The days two people met go with the last of their two rows. Of two removals at the same moment the
-- later one sees the earlier: a removal, a block and a meeting all hold the pair (private.lock_pair)
-- before they touch its rows.
create function private.connections_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.meetings m
   where m.user_low = least(old.user_a, old.user_b)
     and m.user_high = greatest(old.user_a, old.user_b)
     and not exists (select 1 from public.connections c
                     where c.user_a = old.user_b and c.user_b = old.user_a);
  return null;
end;
$$;

create trigger connections_after_delete
  after delete on public.connections
  for each row execute function private.connections_after_delete();

-- remove_connection(contact, both_ways): from my network, or from both. The other person is not told.
-- The two people first, then their rows, as everywhere: with someone who is deleting their account it
-- would otherwise end in a deadlock. Whatever open ask needs the two of us ends as well.
create or replace function public.remove_connection(p_contact uuid, p_both boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_row record;
begin
  if p_both is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();
  if p_contact is null or p_contact = v_me or not private.connected_either(v_me, p_contact) then
    raise exception 'not_allowed';
  end if;

  if not private.lock_pair(v_me, p_contact) then
    raise exception 'not_allowed';
  end if;

  delete from public.connections c where c.user_a = v_me and c.user_b = p_contact;
  if p_both then
    delete from public.connections c where c.user_a = p_contact and c.user_b = v_me;
  end if;

  for v_row in
    select r.id
    from public.intro_requests r
    where r.status in ('pending_vouch', 'vouched', 'accepted')
      and r.created_at > now() - private.request_ttl()
      and (v_me, p_contact) in ((r.requester_id, r.mutual_id), (r.mutual_id, r.requester_id))
  loop
    perform private.close_request(v_row.id, 'removed', v_me);
  end loop;

  for v_row in
    select t.request_id, t.target_id
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.status = 'pending'
      and r.created_at > now() - private.request_ttl()
      and (v_me, p_contact) in ((r.mutual_id, t.target_id), (t.target_id, r.mutual_id))
  loop
    perform private.close_target(v_row.request_id, v_row.target_id, 'removed', v_me);
  end loop;
end;
$$;

-- ===========================================================================================
-- 2. The list, a person's page, my line about them
-- ===========================================================================================

-- Everyone I am connected to, and nobody else. Met contacts first, by closeness (closeness_rank 1 is
-- closest, by last_activity_at), then introduced ones (closeness_rank null). No sentence, no counts,
-- no second hop. note is my own line.
create or replace function public.get_network()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', n.id,
               'first_name', n.first_name,
               'avatar', n.avatar,
               'wears', n.wears,
               'tags', to_jsonb(n.tags),
               'kind', n.kind,
               'connected_at', n.connected_at,
               'introduced_by_name', private.person(n.introduced_by) ->> 'first_name',
               'last_active_at', n.last_active_at,
               'closeness_rank', n.closeness_rank,
               'note', (select k.body from public.connection_notes k
                        where k.owner_id = v_me and k.contact_id = n.id))
             order by (n.kind = 'met') desc, n.closeness_rank, n.connected_at desc, n.id)
    from (
      select p.id, p.first_name, p.avatar, p.wears, p.tags, c.kind,
             c.created_at as connected_at,
             c.introduced_by,
             c.last_activity_at as last_active_at,
             case when c.kind = 'met' then
               row_number() over (partition by c.kind order by c.last_activity_at desc, p.first_name, p.id)
             end as closeness_rank
      from public.connections c
      join public.profiles p on p.id = c.user_b
      where c.user_a = v_me
        and not exists (select 1 from public.blocks b where b.blocker_id = v_me and b.blocked_id = c.user_b)
        and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = v_me)
    ) as n
  ), '[]'::jsonb);
end;
$$;

-- One of my contacts. Met: with tags, sentence and met date. Introduced: who introduced us and our
-- group chat, never the sentence (product rule 3). can_introduce: we are met both ways, so I can ask
-- them. Anyone else, or anyone blocked either way: not_allowed.
create or replace function public.get_profile(p_contact uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_result jsonb;
begin
  select jsonb_build_object(
           'id', p.id,
           'first_name', p.first_name,
           'avatar', p.avatar,
           'wears', p.wears,
           'tags', to_jsonb(p.tags),
           'kind', c.kind,
           'connected_at', c.created_at,
           'bio', case when c.kind = 'met' then p.bio end,
           'introduced_by_name', case when c.kind = 'introduced'
                                     then private.person(c.introduced_by) ->> 'first_name' end,
           'intro_conversation_id', case when c.kind = 'introduced' then (
              select conv.id
              from public.conversations conv
              join public.conversation_members a
                on a.conversation_id = conv.id and a.user_id = v_me and a.left_at is null
              join public.conversation_members b
                on b.conversation_id = conv.id and b.user_id = p.id
              where conv.kind = 'intro'
              order by conv.created_at desc
              limit 1) end,
           'can_introduce', private.met_both(v_me, p.id),
           'note', k.body)
    into v_result
  from public.connections c
  join public.profiles p on p.id = c.user_b
  left join public.connection_notes k on k.owner_id = v_me and k.contact_id = c.user_b
  where c.user_a = v_me
    and c.user_b = p_contact
    and not private.blocked_either(v_me, p_contact);

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

-- set_note(contact, text): my line about someone in my network, up to 280 characters. Spaces and
-- line breaks become one space, as in my own sentence. Empty or null deletes it. Returns the line
-- as it is kept now, or null. Someone who is not in my network: not_allowed. Too long:
-- invalid_input, before the table is touched, because a failed check would write the line to the
-- server's log.
create function public.set_note(p_contact uuid, p_body text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_body text := nullif(regexp_replace(private.trim_space(coalesce(p_body, '')), '[[:space:]]+', ' ', 'g'), '');
begin
  -- Held until the end, so a removal or a block at the same moment takes the line with it.
  perform 1 from public.connections c
   where c.user_a = v_me and c.user_b = p_contact
     for key share;
  if not found then
    raise exception 'not_allowed';
  end if;
  if char_length(v_body) > 280 then
    raise exception 'invalid_input';
  end if;

  if v_body is null then
    delete from public.connection_notes k where k.owner_id = v_me and k.contact_id = p_contact;
  else
    insert into public.connection_notes as k (owner_id, contact_id, body)
    values (v_me, p_contact, v_body)
    on conflict (owner_id, contact_id) do update
      set body = excluded.body, updated_at = excluded.updated_at;
  end if;
  return v_body;
end;
$$;

-- ===========================================================================================
-- 3. Search
-- ===========================================================================================

-- The rules of the second hop, in one place.
--   connectors  whom p_user may ask: met, both rows there, no block, neither suspended
--   left_out    who never counts as "someone they know": p_user, everyone p_user is connected
--               with in either direction, whoever p_user blocked, suspended
-- A connector's contact counts when that connection is met with both rows there.
--   Someone who blocked p_user is not left out: else a count that drops would tell a block from a
-- removal. If they are picked for p_user, the introduction is held and closes like any other.
create function private.reach(p_user uuid, out connectors uuid[], out left_out uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  with suspended as materialized (
    select s.user_id from private.suspensions s where s.until is null or s.until > now()
  )
  select
    array(
      select c.user_b
      from public.connections c
      join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
      where c.user_a = p_user and c.kind = 'met'
        and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = c.user_b)
        and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = p_user)
        and not exists (select 1 from suspended s where s.user_id in (c.user_a, c.user_b))),
    array(
      select p_user
      union select c.user_b from public.connections c where c.user_a = p_user
      union select c.user_a from public.connections c where c.user_b = p_user
      union select b.blocked_id from public.blocks b where b.blocker_id = p_user
      union select s.user_id from suspended s);
$$;

-- The word stems that a search looks for: the first 12 of the text that are no filler. The whole of a
-- compound ("angel-investing") is left out, because its parts are what tags are matched by.
create function private.search_lexemes(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(w.lexeme), '{}')
  from (
    select t.lexeme
    from unnest(to_tsvector('english'::regconfig, coalesce(left(p_text, 500), ''))) as t (lexeme, positions, weights)
    where position('-' in t.lexeme) = 0 and t.lexeme <> all (private.filler_lexemes())
    order by t.positions[1], t.lexeme
    limit 12
  ) as w;
$$;

-- Who fits an ask, for search and for the daily check of kept asks: matched by tag, and by the
-- word stems of the text (private.search_lexemes()).
--   direct   [{ id, tags, suspended }]  contacts of p_user, best first. tags: which ones fit.
--            A suspended contact is listed as ever, so that nobody can tell; the daily check
--            leaves them out.
--   through  [{ id, people }]  connectors, closest first, with how many people p_user has not
--            met can help. Closest, not most: else every ask goes to the same generous few.
--   tags     [tag]  the tags that fit, to be named: what a contact holds, and what at least two of
--            the people p_user has not met hold. A tag that one of them alone holds is counted and
--            never named: it could point at a person (as public.ai_network_tags()).
-- Works in steps, each on the answer of the one before: every person is looked at once, and
-- every tag, however many ways lead to them.
create function private.find_help(p_user uuid, p_tags text[], p_text text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set jit = off
as $$
declare
  v_wanted text[] := private.normalize_tags(coalesce(p_tags, '{}'));
  v_lexemes text[] := private.search_lexemes(p_text);
  v_connectors uuid[];
  v_left_out uuid[];
  v_contacts uuid[];
  v_people uuid[];
  v_fits text[];
  v_helpers uuid[];
  v_direct jsonb;
  v_through jsonb;
  v_tags jsonb;
begin
  if cardinality(v_wanted) = 0 and cardinality(v_lexemes) = 0 then
    return jsonb_build_object('direct', '[]'::jsonb, 'through', '[]'::jsonb, 'tags', '[]'::jsonb);
  end if;

  select r.connectors, r.left_out into v_connectors, v_left_out from private.reach(p_user) r;

  v_contacts := array(
    select c.user_b
    from public.connections c
    where c.user_a = p_user
      and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = c.user_b)
      and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = p_user));

  v_people := array(
    select distinct c.user_b
    from public.connections c
    where c.user_a = any (v_connectors) and c.kind = 'met' and c.user_b <> all (v_left_out));

  v_fits := array(
    select t.tag
    from (
      select distinct u.tag
      from public.profiles p
      cross join lateral unnest(p.tags) as u(tag)
      where p.id = any (v_contacts || v_people)
    ) as t
    where t.tag = any (v_wanted)
       or (cardinality(v_lexemes) > 0 and private.tag_lexemes(t.tag) && v_lexemes));

  v_helpers := array(
    select p.id from public.profiles p where p.id = any (v_people) and p.tags && v_fits);

  with pair as materialized (
    select c.user_a as connector, c.user_b as person
    from public.connections c
    join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
    where c.user_a = any (v_connectors) and c.user_b = any (v_helpers) and c.kind = 'met'
  ),
  direct as materialized (
    select c.user_b as id, c.kind, c.last_activity_at,
           array(select u.tag from unnest(p.tags) with ordinality as u(tag, ord)
                 where u.tag = any (v_fits) order by u.ord) as tags,
           exists (select 1 from private.suspensions s
                   where s.user_id = c.user_b and (s.until is null or s.until > now())) as suspended
    from public.connections c
    join public.profiles p on p.id = c.user_b
    where c.user_a = p_user and c.user_b = any (v_contacts) and p.tags && v_fits
  )
  select
    (select coalesce(jsonb_agg(
              jsonb_build_object('id', d.id, 'tags', to_jsonb(d.tags), 'suspended', d.suspended)
              order by cardinality(d.tags) desc, (d.kind = 'met') desc, d.last_activity_at desc, d.id),
            '[]'::jsonb)
       from direct d),
    (select coalesce(jsonb_agg(
              jsonb_build_object('id', g.connector, 'people', g.people)
              order by c.last_activity_at desc, p.first_name, p.id),
            '[]'::jsonb)
       from (select pair.connector, count(*) as people from pair group by pair.connector) g
       join public.connections c on c.user_a = p_user and c.user_b = g.connector
       join public.profiles p on p.id = g.connector),
    (select coalesce(jsonb_agg(f.tag order by f.tag), '[]'::jsonb)
       from (
         select u.tag from direct d cross join lateral unnest(d.tags) as u(tag)
         union
         (select u.tag
          from public.profiles p
          cross join lateral unnest(p.tags) as u(tag)
          where p.id = any (array(select pair.person from pair)) and u.tag = any (v_fits)
          group by u.tag
          having count(*) >= 2)
       ) as f)
    into v_direct, v_through, v_tags;

  return jsonb_build_object('direct', v_direct, 'through', v_through, 'tags', v_tags);
end;
$$;

-- Counts one search, or raises rate_limited. Without a limit, a few hundred searches list the hidden
-- tags of single people whom the caller has not met: a count for one word at a time, and for two.
-- The limit makes that slow, not impossible: 12 words and 12 tags a search, about 1,200 words an hour.
create function private.count_search(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.search_counts as c (user_id) values (p_user)
  on conflict (user_id) do update
    set hour_from = case when c.hour_from > now() - interval '1 hour' then c.hour_from else now() end,
        hour_searches = case when c.hour_from > now() - interval '1 hour' then c.hour_searches + 1 else 1 end,
        day_from = case when c.day_from > now() - interval '1 day' then c.day_from else now() end,
        day_searches = case when c.day_from > now() - interval '1 day' then c.day_searches + 1 else 1 end
    where not (c.hour_from > now() - interval '1 hour' and c.hour_searches >= 120)
      and not (c.day_from > now() - interval '1 day' and c.day_searches >= 500);
  if not found then
    raise exception 'rate_limited';
  end if;
end;
$$;

-- My network by tags, text or both: contacts by name (50 at most), and per connector (20 at most) how
-- many people behind them can help. At most 120 searches an hour and 500 a day (then rate_limited).
-- Volatile, because it counts.
create or replace function public.search_network(p_tags text[] default '{}', p_text text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_found jsonb;
begin
  if p_text is not null and char_length(p_text) > 500 then
    raise exception 'invalid_input';
  end if;
  perform private.count_search(v_me);
  v_found := private.find_help(v_me, p_tags, p_text);

  return jsonb_build_object(
    'tags', v_found -> 'tags',
    'direct', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar, 'wears', p.wears,
                 'tags', to_jsonb(p.tags), 'kind', c.kind,
                 'introduced_by_name', private.person(c.introduced_by) ->> 'first_name',
                 'matched_tags', d.item -> 'tags')
               order by d.ord), '[]'::jsonb)
      from jsonb_array_elements(v_found -> 'direct') with ordinality as d(item, ord)
      join public.connections c on c.user_a = v_me and c.user_b = (d.item ->> 'id')::uuid
      join public.profiles p on p.id = c.user_b
      where d.ord <= 50),
    'through', (
      select coalesce(jsonb_agg(
               jsonb_build_object('mutual', private.person((t.item ->> 'id')::uuid), 'count', t.item -> 'people')
               order by t.ord), '[]'::jsonb)
      from jsonb_array_elements(v_found -> 'through') with ordinality as t(item, ord)
      where t.ord <= 20));
end;
$$;

-- Always []. It named what the people behind a connection share, so its answer moved with a single
-- one of them. Version 1 asks for it and shows nothing for an empty list. The same for every p_mutual.
create or replace function public.get_ask_topics(p_mutual uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_profile();
  return '[]'::jsonb;
end;
$$;

-- Nothing calls these any more.
drop function private.connection_kind(uuid, uuid);
drop function private.last_shared_activity(uuid, uuid);

-- ===========================================================================================
-- 4. The `ai` Edge Function's two functions (service_role only)
-- ===========================================================================================

-- The most AI calls a day, all accounts together: a ceiling on the bill.
create function private.ai_daily_cap()
returns integer
language sql
immutable
set search_path = ''
as $$ select 5000 $$;

-- May this person's words go to the AI now? Counts the call if so.
--   Permission  with a profile: ai_enabled is true, nothing else counts. Before the profile
--               exists: only the two onboarding actions, and only with p_consent (the request's
--               own p_consent, sent after the person chose). Never while suspended.
--               draft_vouch also needs p_ask, the ask as it was sent to this person: it is
--               somebody else's text, so everybody who sent them that text must have said yes.
--   Limits      60 calls per rolling hour, 20 while the account is under a day old, and
--               private.ai_daily_cap() for everybody together.
drop function public.ai_allow_call(uuid, text);
create function public.ai_allow_call(
  p_user uuid,
  p_action text,
  p_consent boolean default false,
  p_ask text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_joined timestamptz;
  v_profile boolean;
  v_on boolean;
  v_recent integer;
begin
  select u.created_at, p.id is not null, p.ai_enabled
    into v_joined, v_profile, v_on
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user;

  if not found or private.is_suspended(p_user) then
    return false;
  end if;
  if v_profile then
    if v_on is not true then
      return false;
    end if;
  elsif p_consent is not true
        or p_action is null
        or p_action not in ('tags_from_bio', 'bio_from_speech') then
    return false;
  end if;
  if p_action = 'draft_vouch' and not coalesce((
       select bool_and(w.ai_enabled is true)
       from public.intro_requests r
       join public.profiles w on w.id = r.requester_id
       where r.mutual_id = p_user and r.message = p_ask), false) then
    return false;
  end if;

  -- One call at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:ai:' || p_user::text, 0));
  delete from private.ai_calls a
   where a.user_id = p_user and a.called_at <= now() - interval '1 hour';
  select count(*) into v_recent from private.ai_calls a where a.user_id = p_user;
  if v_recent >= (case when v_joined > now() - interval '1 day' then 20 else 60 end) then
    return false;
  end if;

  insert into private.ai_days as d (day, calls)
  values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update set calls = d.calls + 1
    where d.calls < private.ai_daily_cap();
  if not found then
    return false;
  end if;

  insert into private.ai_calls (user_id) values (p_user);
  return true;
end;
$$;

-- For the `ai` function: every tag of my contacts, and a tag of people I have not met when at
-- least two of them hold it.
create or replace function public.ai_network_tags(p_user uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set jit = off
as $$
declare
  v_connectors uuid[];
  v_left_out uuid[];
  v_people uuid[];
begin
  select r.connectors, r.left_out into v_connectors, v_left_out from private.reach(p_user) r;

  v_people := array(
    select distinct c.user_b
    from public.connections c
    join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
    where c.user_a = any (v_connectors) and c.kind = 'met' and c.user_b <> all (v_left_out));

  return array(
    select u.tag
    from public.connections c
    join public.profiles p on p.id = c.user_b
    cross join lateral unnest(p.tags) as u(tag)
    where c.user_a = p_user
      and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = c.user_b)
      and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = p_user)
    union
    (select u.tag
     from public.profiles p
     cross join lateral unnest(p.tags) as u(tag)
     where p.id = any (v_people)
     group by u.tag
     having count(*) >= 2)
    order by 1
    limit 500);
end;
$$;

revoke all on function
  private.newest_shared_message(uuid, uuid),
  private.connections_last_activity(),
  private.messages_last_activity(),
  private.messages_hold_members(),
  private.members_last_activity(),
  private.connections_after_delete(),
  public.set_note(uuid, text),
  private.reach(uuid),
  private.search_lexemes(text),
  private.find_help(uuid, text[], text),
  private.count_search(uuid),
  private.ai_daily_cap(),
  public.ai_allow_call(uuid, text, boolean, text)
from public, anon, authenticated, service_role;

grant execute on function
  public.set_note(uuid, text)
to authenticated;

grant execute on function
  public.ai_allow_call(uuid, text, boolean, text)
to service_role;
