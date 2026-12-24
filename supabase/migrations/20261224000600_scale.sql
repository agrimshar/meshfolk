-- Fast at any size.
--
-- 1. connections.last_activity_at: how recently two people were in touch, kept by triggers, so
--    the network list no longer reads chat history.
-- 2. private.find_help(): who fits an ask, in one set-based pass. private.reach() holds the rules
--    of who counts, for search, topics and the AI tag list alike.
-- 3. get_chats() by page, get_versions() for an app that is open.
-- 4. An index for every foreign key, notifications pruned after 90 days, a fairer code limit.

-- ===========================================================================================
-- Last activity
-- ===========================================================================================

-- Rows are written in pairs, with one exception: when the introducer deletes their account, the
-- foreign key clears introduced_by row by row. Without it, a person whose two contacts are
-- connected one way only could never delete their account. Only the columns that make a pair are
-- watched, so a message may move last_activity_at on a one-way row.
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

-- As user_a sees it: the later of when they connected and that message.
alter table public.connections add column last_activity_at timestamptz;
update public.connections c
   set last_activity_at = greatest(c.created_at, private.newest_shared_message(c.user_a, c.user_b));
alter table public.connections
  alter column last_activity_at set default now(),
  alter column last_activity_at set not null;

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

-- Its callers ask about a connection that exists: they get the kept value.
create or replace function private.last_shared_activity(p_me uuid, p_other uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select c.last_activity_at
  from public.connections c
  where c.user_a = p_me and c.user_b = p_other;
$$;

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
               'tags', to_jsonb(n.tags),
               'kind', n.kind,
               'connected_at', n.connected_at,
               'introduced_by_name', n.introduced_by_name,
               'last_active_at', n.last_active_at,
               'closeness_rank', n.closeness_rank)
             order by (n.kind = 'met') desc, n.closeness_rank, n.connected_at desc, n.id)
    from (
      select p.id, p.first_name, p.avatar, p.tags, c.kind,
             c.created_at as connected_at,
             ip.first_name as introduced_by_name,
             c.last_activity_at as last_active_at,
             case when c.kind = 'met' then
               row_number() over (partition by c.kind order by c.last_activity_at desc, p.first_name, p.id)
             end as closeness_rank
      from public.connections c
      join public.profiles p on p.id = c.user_b
      left join public.profiles ip on ip.id = c.introduced_by
      where c.user_a = v_me
        and not exists (select 1 from public.blocks b where b.blocker_id = v_me and b.blocked_id = c.user_b)
        and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = v_me)
    ) as n
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- Who can help
-- ===========================================================================================

-- The rules of the second hop, in one place.
--   connectors  whom p_user may ask: met, both rows there, no block, neither suspended
--   left_out    who never counts as "someone they know": p_user, everyone p_user is connected
--               with in either direction, blocked in either direction, suspended
-- A connector's contact counts when that connection is met with both rows there.
create function private.reach(p_user uuid, out connectors uuid[], out left_out uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  with suspended as materialized (
    select s.user_id from private.suspensions s where s.until is null or s.until > now()
  ),
  blocked as materialized (
    select b.blocked_id as id from public.blocks b where b.blocker_id = p_user
    union
    select b.blocker_id from public.blocks b where b.blocked_id = p_user
  )
  select
    array(
      select c.user_b
      from public.connections c
      join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
      where c.user_a = p_user and c.kind = 'met'
        and not exists (select 1 from blocked b where b.id = c.user_b)
        and not exists (select 1 from suspended s where s.user_id in (c.user_a, c.user_b))),
    array(
      select p_user
      union select c.user_b from public.connections c where c.user_a = p_user
      union select c.user_a from public.connections c where c.user_b = p_user
      union select b.id from blocked b
      union select s.user_id from suspended s);
$$;

-- Who fits an ask, for search and for the daily check of kept asks: matched by tag, and by the
-- word stems of the text.
--   direct   [{ id, tags, suspended }]  contacts of p_user, best first. tags: which ones fit.
--            A suspended contact is listed as ever, so that nobody can tell; the daily check
--            leaves them out.
--   through  [{ id, people }]  connectors, closest first, with how many people p_user has not
--            met can help. Closest, not most: else every ask goes to the same generous few.
--   tags     [tag]  the tags that fit, to be named: what a contact holds, and what at least two of
--            the people p_user has not met hold. A tag that one of them alone holds is counted and
--            never named: it could point at a person (as private.ai_network_tags()).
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
  v_lexemes text[] := private.ask_lexemes(p_text);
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

create or replace function public.search_network(p_tags text[] default '{}', p_text text default '')
returns jsonb
language plpgsql
stable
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
  v_found := private.find_help(v_me, p_tags, p_text);

  return jsonb_build_object(
    'tags', v_found -> 'tags',
    'direct', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
                 'tags', to_jsonb(p.tags), 'kind', c.kind,
                 'introduced_by_name', ip.first_name,
                 'matched_tags', d.item -> 'tags')
               order by d.ord), '[]'::jsonb)
      from jsonb_array_elements(v_found -> 'direct') with ordinality as d(item, ord)
      join public.connections c on c.user_a = v_me and c.user_b = (d.item ->> 'id')::uuid
      join public.profiles p on p.id = c.user_b
      left join public.profiles ip on ip.id = c.introduced_by
      where d.ord <= 50),
    'through', (
      select coalesce(jsonb_agg(
               jsonb_build_object('mutual', private.person((t.item ->> 'id')::uuid), 'count', t.item -> 'people')
               order by t.ord), '[]'::jsonb)
      from jsonb_array_elements(v_found -> 'through') with ordinality as t(item, ord)
      where t.ord <= 20));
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

-- For app builds up to 1.1.0; the app no longer asks. The people a contact could introduce me to
-- are at least five, and each tag is held by at least two of them: nothing here is about one
-- person.
create or replace function public.get_ask_topics(p_mutual uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_connectors uuid[];
  v_left_out uuid[];
begin
  select r.connectors, r.left_out into v_connectors, v_left_out from private.reach(v_me) r;
  if p_mutual is null or p_mutual <> all (v_connectors) then
    raise exception 'not_allowed';
  end if;

  return coalesce((
    with people as materialized (
      select c.user_b as id
      from public.connections c
      join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
      where c.user_a = p_mutual and c.kind = 'met' and c.user_b <> all (v_left_out)
    ),
    top as (
      select u.tag, count(*) as holders
      from people pe
      join public.profiles p on p.id = pe.id
      cross join lateral unnest(p.tags) as u(tag)
      group by u.tag
      having count(*) >= 2
      order by count(*) desc, u.tag
      limit 20
    )
    select jsonb_agg(x.tag order by x.holders desc, x.tag)
    from top x
    where (select count(*) from people) >= 5
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- Chats by page
-- ===========================================================================================

-- What is unread, without reading the whole chat.
create index messages_conversation_time_idx on public.messages (conversation_id, created_at);

-- Newest first. Without arguments: all of them, as before. By page: p_limit (1 to 100) chats
-- older than p_before, the time of the last row I have (its last message, else the chat itself).
-- A page holds a few more when several share that last time, so the next one misses none.
-- private.message_visible() decides what I may see. It is slow for thousands of lines, so what a
-- block or hidden_messages takes out is left out first: else someone I blocked could write in our
-- group chat until my list no longer loads.
drop function public.get_chats();
create function public.get_chats(p_before timestamptz default null, p_limit integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_silent uuid[];
  v_since timestamptz[];
begin
  if p_limit not between 1 and 100 then
    raise exception 'invalid_input';
  end if;

  -- Whose messages a block hides from me, and from when: all of them when the block is mine.
  select array_agg(b.id), array_agg(b.since) into v_silent, v_since
  from (
    select x.id, min(x.since) as since
    from (
      select b.blocked_id as id, '-infinity'::timestamptz as since from public.blocks b where b.blocker_id = v_me
      union all
      select b.blocker_id, b.created_at from public.blocks b where b.blocked_id = v_me
    ) as x
    group by x.id
  ) as b;

  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', x.id,
               'kind', x.kind,
               'created_at', x.created_at,
               'members', (
                 select coalesce(jsonb_agg(
                          jsonb_build_object(
                            'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
                            'role', om.role, 'left', om.left_at is not null)
                          order by om.joined_at, p.first_name, p.id), '[]'::jsonb)
                 from public.conversation_members om
                 join public.profiles p on p.id = om.user_id
                 where om.conversation_id = x.id and om.user_id <> v_me),
               'last_message', case when x.last_id is null then null else jsonb_build_object(
                   'id', x.last_id,
                   'sender_id', x.last_sender,
                   'sender_first_name', (select p.first_name from public.profiles p where p.id = x.last_sender),
                   'kind', x.last_kind,
                   'preview', left(x.last_body, 160),
                   'created_at', x.last_at) end,
               'unread', exists (
                 select 1
                 from (
                   select y.id, y.conversation_id, y.sender_id, y.created_at
                   from public.messages y
                   where y.conversation_id = x.id
                     -- My ask, copied into our chat by "I can help", is news to me although it
                     -- stands in my name.
                     and (y.sender_id is distinct from v_me or (y.kind = 'intro' and x.kind = 'direct'))
                     and y.created_at > x.unread_from
                     and (y.created_at < v_since[array_position(v_silent, y.sender_id)]) is not false
                     and not exists (select 1 from private.hidden_messages h
                                     where h.message_id = y.id and h.user_id = v_me offset 0)
                   offset 0
                 ) as m
                 where private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)),
               'muted', x.muted)
             order by x.sort_at desc, x.id)
    from (
      select c.id, c.kind, c.created_at, me.muted,
             greatest(me.read_at, me.hidden_before, '-infinity'::timestamptz) as unread_from,
             lm.id as last_id, lm.sender_id as last_sender, lm.kind as last_kind,
             lm.body as last_body, lm.created_at as last_at,
             coalesce(lm.created_at, c.created_at) as sort_at
      from public.conversation_members me
      join public.conversations c on c.id = me.conversation_id
      left join lateral (
        select m.id, m.sender_id, m.kind, m.body, m.created_at
        from (
          select y.id, y.conversation_id, y.sender_id, y.kind, y.body, y.created_at
          from public.messages y
          where y.conversation_id = c.id
            and (y.created_at < v_since[array_position(v_silent, y.sender_id)]) is not false
            and not exists (select 1 from private.hidden_messages h
                            where h.message_id = y.id and h.user_id = v_me offset 0)
          -- "offset 0" keeps this a step of its own: the messages come newest first, and the
          -- checks below stop at the first that passes. In one step with them (or with a second
          -- "order by" outside) the planner may check every message of the chat, then sort.
          order by y.id desc
          offset 0
        ) as m
        where m.created_at > coalesce(me.hidden_before, '-infinity'::timestamptz)
          and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)
        limit 1
      ) as lm on true
      where me.user_id = v_me
        and me.left_at is null
        and me.removed_at is null
        and (c.kind = 'intro' or lm.id is not null)
        and (p_before is null or coalesce(lm.created_at, c.created_at) < p_before)
        and exists (
          select 1 from public.conversation_members om
          where om.conversation_id = c.id and om.user_id <> v_me)
      order by sort_at desc
      fetch first (coalesce(p_limit, 2147483647)) rows with ties
    ) as x
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- What changed
-- ===========================================================================================

-- One call for an app that is open: which of its lists changed. Compare each value with the last
-- one, fetch what differs. A value is a digest of the very answer its function gives me now, so
-- it can never tell me more than that answer does, not even that something happened, and a field
-- added to an answer counts by itself.
--   network        get_network(), but for last_active_at, which moves with every message
--   chats          get_chats()
--   inbox          get_inbox()
--   profile        get_my_profile()
--   notifications  the id of my newest notification, 0 for none
create function public.get_versions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  return jsonb_build_object(
    'network', (
      select md5(coalesce(string_agg((n.item - 'last_active_at')::text, ',' order by n.ord), ''))
      from jsonb_array_elements(public.get_network()) with ordinality as n(item, ord)),
    'chats', md5(public.get_chats()::text),
    'inbox', md5(public.get_inbox()::text),
    'profile', md5(public.get_my_profile()::text),
    'notifications', (
      select coalesce(max(x.id), 0) from public.notifications x where x.user_id = v_me));
end;
$$;

-- ===========================================================================================
-- My code
-- ===========================================================================================

-- As before, but for the hourly limit: it counts codes nobody used. Each scan of a host's code
-- calls for a new one, and counting those locked a host out after about 30 people. All codes
-- together still have a ceiling, one every six seconds, because a used code costs a caller
-- nothing (claim_qr_token() needs no account).
create or replace function public.create_qr_token()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_token text;
  v_expires timestamptz := now() + interval '60 seconds';
  v_unused integer;
  v_all integer;
begin
  -- One call at a time per person, so the count below sees every earlier code.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:qr:' || v_me::text, 0));

  -- Housekeeping: a code older than an hour no longer counts for anything.
  delete from public.qr_tokens t
   where t.user_id = v_me and t.created_at <= now() - interval '1 hour';

  -- Per person and rolling hour: 90 codes that nobody used (Meet makes at most 60), 600 in all.
  select count(*) filter (where t.redeemed_at is null), count(*)
    into v_unused, v_all
  from public.qr_tokens t where t.user_id = v_me;
  if v_unused >= 90 or v_all >= 600 then
    raise exception 'rate_limited';
  end if;

  -- One live code per person: my other unused codes stop working within 5 seconds. The grace
  -- covers the switch on screen (the app fetches the next code 3 seconds before the current
  -- one ends, and shows it at the end), so the code on screen always works.
  update public.qr_tokens t
     set expires_at = now() + interval '5 seconds'
   where t.user_id = v_me
     and t.redeemed_at is null
     and t.expires_at > now() + interval '5 seconds';

  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');

  insert into public.qr_tokens (token_hash, user_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_me, v_expires);

  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

-- ===========================================================================================
-- Deleting stays fast
-- ===========================================================================================

-- Deleting a row makes Postgres look for the rows that point at it, so every foreign key needs
-- an index that starts with its column (tests/backend/scale.test.ts fails without one). Empty
-- ones are left out of the index.
create index conversations_direct_low_idx on public.conversations (direct_low) where direct_low is not null;
create index conversations_direct_high_idx on public.conversations (direct_high) where direct_high is not null;
create index intro_requests_closed_by_idx on public.intro_requests (closed_by) where closed_by is not null;
create index intro_targets_closed_by_idx on public.intro_targets (closed_by) where closed_by is not null;
create index intro_targets_conversation_idx on public.intro_targets (conversation_id) where conversation_id is not null;
create index notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;
create index notifications_request_idx on public.notifications (request_id) where request_id is not null;
create index notifications_conversation_idx on public.notifications (conversation_id) where conversation_id is not null;
create index reports_reported_idx on public.reports (reported_id);

-- A notification only says "look again": after 90 days nobody needs it.
create index notifications_created_at_idx on public.notifications (created_at);

create function private.prune_notifications()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notifications n where n.created_at <= now() - interval '90 days';
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-prune-notifications', '41 3 * * *', 'select private.prune_notifications()');
  end if;
end;
$$;

-- ===========================================================================================
-- Grants
-- ===========================================================================================

revoke all on function
  private.connections_pair_check(),
  private.newest_shared_message(uuid, uuid),
  private.connections_last_activity(),
  private.messages_last_activity(),
  private.messages_hold_members(),
  private.members_last_activity(),
  private.last_shared_activity(uuid, uuid),
  private.reach(uuid),
  private.find_help(uuid, text[], text),
  private.prune_notifications(),
  public.get_network(),
  public.search_network(text[], text),
  public.ai_network_tags(uuid),
  public.get_ask_topics(uuid),
  public.get_chats(timestamptz, integer),
  public.get_versions(),
  public.create_qr_token()
from public, anon, authenticated, service_role;

grant execute on function
  public.get_network(),
  public.search_network(text[], text),
  public.get_ask_topics(uuid),
  public.get_chats(timestamptz, integer),
  public.get_versions(),
  public.create_qr_token()
to authenticated;
grant execute on function public.ai_network_tags(uuid) to service_role;
