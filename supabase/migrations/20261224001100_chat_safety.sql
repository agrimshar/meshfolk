-- Chats that say nothing about anybody else, and a block that holds.
--
-- 1. Numbers: the id of a message or a notification counts nothing (privacy1)
-- 2. What a system line is about (abuse2)
-- 3. A block freezes the other person: name, picture, read time, leaving (abuse2, abuse10, privacy5)
-- 4. What a member reads of a chat, and its messages by page (power1)
-- 5. Direct reads: only messages and notifications, found by an index (abuse4, privacy7, power1, privacy1)
-- 6. Typing and "read" are sent only when there is news, and leave no copy (abuse9, platform1)
-- 7. Words of pushes (product5)

-- ===========================================================================================
-- 1. Numbers
-- ===========================================================================================
-- messages.id and notifications.id came from two counters that the whole app shares. Two rows of
-- my own told me how many rows were written for others in between: who passed, how many were
-- picked, who blocked. Now an id is a time in milliseconds times 1,024, plus chance, and larger
-- than the one before it in the same chat (messages) or of the same person (notifications). It
-- fits a JavaScript number until the year 2248 and is larger than every id given out before, so
-- a 1.x app that asks for "id after the last one I saw" goes on working. Ids from before stay.
--
-- The identity columns stay as well: nothing reads their counters, and a load with triggers off
-- (a restore, the tests) still gets an id for each row.

-- One id: after p_from and after p_after, somewhere in the next p_spread. The chance comes from
-- the strong source: random() could be computed from a few ids, and would then tell how many
-- others were made in between.
create function private.new_id(p_from timestamptz, p_after bigint, p_spread integer)
returns bigint
language sql
volatile
set search_path = ''
as $$
  select greatest(floor(extract(epoch from p_from) * 1000)::bigint * 1024, p_after)
         + 1 + ('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % p_spread;
$$;

-- Built from the row's own time and its owner's own rows alone. The place among the rows of the
-- same call (one ask, three people picked) must not show, so the spread is wide: 16 seconds.
create function private.notifications_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  loop
    new.id := private.new_id(
      new.created_at,
      (select max(n.id) from public.notifications n where n.user_id = new.user_id),
      16777216);
    exit when not exists (select 1 from public.notifications n where n.id = new.id);
  end loop;
  return new;
end;
$$;

create trigger notifications_before_insert
  before insert on public.notifications
  for each row execute function private.notifications_before_insert();

-- ===========================================================================================
-- 2. What a system line is about
-- ===========================================================================================
-- A system line has no sender, so a block did not reach it: a blocked person could take a threat
-- as their name and leave the group. Now every line says whom it names. It goes with them (the
-- cascade), and it is hidden like a message from them.

alter table public.messages
  add column about_id uuid references public.profiles (id) on delete cascade,
  add constraint messages_about_check check (about_id is null or kind = 'system');
create index messages_about_idx on public.messages (about_id) where about_id is not null;

update public.messages m
   set about_id = cm.user_id
  from public.conversation_members cm
 where cm.conversation_id = m.conversation_id
   and m.kind = 'system'
   and ((cm.role = 'introducer' and m.body like '% introduced you. Everyone here can see this chat.')
     or (m.created_at = cm.left_at and m.body like '% left'));

create or replace function private.messages_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  new.created_at := now();
  if new.kind = 'text' then
    if new.sender_id is null or new.body !~ '[^[:space:]]' then
      raise exception 'invalid_input';
    end if;
    -- Security requirement 10: at most 300 messages per person per rolling hour.
    -- The advisory lock makes concurrent sends from one person count one at a time.
    perform pg_advisory_xact_lock(hashtextextended('meshfolk:messages:' || new.sender_id::text, 0));
    select count(*) into v_recent
    from public.messages m
    where m.sender_id = new.sender_id
      and m.kind = 'text'
      and m.created_at > now() - interval '1 hour';
    if v_recent >= 300 then
      raise exception 'rate_limited';
    end if;
  elsif new.kind = 'system' and new.about_id is null then
    -- private.open_introduction() writes the first line of a group chat: it names the introducer.
    select cm.user_id into new.about_id
    from public.conversation_members cm
    where cm.conversation_id = new.conversation_id and cm.role = 'introducer';
  end if;

  -- The message before mine may be one that a block hides from me. From the clock at this moment
  -- (not created_at, when the call began), and with a spread of one millisecond, my id never
  -- shows that it had to make room for one. The lock is there because two messages of the same
  -- millisecond cannot see each other yet.
  loop
    new.id := private.new_id(
      case when new.kind = 'text' then clock_timestamp() else new.created_at end,
      (select max(m.id) from public.messages m where m.conversation_id = new.conversation_id),
      1024);
    exit when pg_try_advisory_xact_lock(new.id)
      and not exists (select 1 from public.messages m where m.id = new.id);
  end loop;
  return new;
end;
$$;

-- A message, or a line about somebody, that a block keeps from a member stays hidden from them
-- for good, also after the block.
create or replace function private.messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid := coalesce(new.sender_id, new.about_id);
begin
  if v_from is not null then
    insert into private.hidden_messages (message_id, user_id, read_at)
    select new.id, cm.user_id, cm.read_at
    from public.conversation_members cm
    where cm.conversation_id = new.conversation_id
      and cm.user_id <> v_from
      and cm.left_at is null
      and not private.can_reach(new.conversation_id, v_from, cm.user_id);
  end if;
  return null;
end;
$$;

-- p_viewer may read this message: a member, from after they deleted the chat until they left, and
-- it did reach them. Between two people with a block, the blocker sees nothing the other wrote and
-- no line about them; the blocked one sees both up to the block.
create or replace function private.message_visible(
  p_viewer uuid,
  p_message bigint,
  p_conversation uuid,
  p_sender uuid,
  p_created_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.conversation_members cm
           where cm.conversation_id = p_conversation
             and cm.user_id = p_viewer
             and (cm.left_at is null or p_created_at <= cm.left_at)
             and p_created_at > coalesce(cm.hidden_before, '-infinity'::timestamptz)
         )
     and not exists (
           select 1 from private.hidden_messages h
           where h.message_id = p_message and h.user_id = p_viewer
         )
     and (
           p_sender is not distinct from p_viewer
        or not exists (
             select 1
             from (select coalesce(p_sender, (select m.about_id from public.messages m where m.id = p_message)) as id) as f
             join public.blocks b
               on (b.blocker_id = p_viewer and b.blocked_id = f.id)
               or (b.blocker_id = f.id and b.blocked_id = p_viewer and p_created_at >= b.created_at)
           )
         );
$$;

-- The system lines that carry a person's first name, and what follows it there: what a new name
-- goes into (update_profile), and what goes with the account (erase_person; about_id takes any
-- line that is not in this list). Left out: a line that somebody this person blocked still reads.
-- It keeps the old name, or it would hand the new one to the person it is kept from.
create or replace function private.lines_naming(p_user uuid)
returns table (message_id bigint, rest text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, w.rest
  from public.messages m
  join (values (' introduced you. Everyone here can see this chat.'), (' left')) as w (rest)
    on right(m.body, char_length(w.rest)) = w.rest
  where m.about_id = p_user
    and not exists (
      select 1
      from public.blocks b
      join public.conversation_members cm
        on cm.conversation_id = m.conversation_id and cm.user_id = b.blocked_id
      where b.blocker_id = p_user and b.created_at > m.created_at);
$$;

create or replace function public.leave_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_name text;
begin
  select p.first_name into v_name from public.profiles p where p.id = v_me for key share;

  update public.conversation_members cm
     set left_at = now()
    from public.conversations c
   where c.id = cm.conversation_id
     and c.kind = 'intro'
     and cm.conversation_id = p_conversation
     and cm.user_id = v_me
     and cm.left_at is null;

  if not found then
    raise exception 'not_allowed';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, about_id)
  values (p_conversation, null, 'system', v_name || ' left', v_me);
end;
$$;

-- ===========================================================================================
-- 3. A block freezes the other person
-- ===========================================================================================
-- From a block on, each of the two sees the other as they were at that moment, everywhere: the
-- name, the picture, when they last read a chat, whether they had left it. So a new name never
-- reaches the person it was taken because of, nobody can write through their own name, and to the
-- blocked one the chat looks like any chat in which the other has gone quiet. It ends when no
-- block is left between them. The rows go with either account.

create table private.block_views (
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null references public.profiles (id) on delete cascade,
  first_name text not null,
  avatar smallint not null,
  -- When the first block between the two began.
  since timestamptz not null,
  -- {conversation id: read_at of person_id at that moment}
  read_at jsonb not null default '{}',
  primary key (viewer_id, person_id)
);
create index block_views_person_idx on private.block_views (person_id);
alter table private.block_views enable row level security;
revoke all on private.block_views from public, anon, authenticated, service_role;

-- What p_viewer sees of p_person from p_since on. Kept as it is when there is one already: the
-- second of two blocks must not show what the first one hides.
create function private.freeze_view(p_viewer uuid, p_person uuid, p_since timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.block_views (viewer_id, person_id, first_name, avatar, since, read_at)
  select p_viewer, p.id, p.first_name, p.avatar, p_since, (
           select coalesce(jsonb_object_agg(them.conversation_id::text, least(them.read_at, p_since)), '{}')
           from public.conversation_members me
           join public.conversation_members them
             on them.conversation_id = me.conversation_id and them.user_id = p.id
           where me.user_id = p_viewer and them.read_at is not null)
  from public.profiles p
  where p.id = p_person
  on conflict (viewer_id, person_id) do nothing;
$$;

create function private.blocks_freeze_views()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.freeze_view(new.blocker_id, new.blocked_id, new.created_at);
  perform private.freeze_view(new.blocked_id, new.blocker_id, new.created_at);
  return null;
end;
$$;

create function private.blocks_thaw_views()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two people who unblock each other at the same moment: the second one ends it.
  perform pg_advisory_xact_lock(hashtextextended(
    'meshfolk:thaw:' || least(old.blocker_id, old.blocked_id)::text
                     || ':' || greatest(old.blocker_id, old.blocked_id)::text, 0));
  if private.blocked_either(old.blocker_id, old.blocked_id) then
    return null;
  end if;
  delete from private.block_views v
   where (v.viewer_id = old.blocker_id and v.person_id = old.blocked_id)
      or (v.viewer_id = old.blocked_id and v.person_id = old.blocker_id);
  -- A name that changed meanwhile goes into the lines that waited for this (private.lines_naming).
  update public.messages m
     set body = p.first_name || l.rest
    from public.profiles p
    cross join lateral private.lines_naming(p.id) as l
   where p.id in (old.blocker_id, old.blocked_id)
     and m.id = l.message_id
     and m.body <> p.first_name || l.rest;
  return null;
end;
$$;

create trigger blocks_freeze_views
  after insert on public.blocks
  for each row execute function private.blocks_freeze_views();
create trigger blocks_thaw_views
  after delete on public.blocks
  for each row execute function private.blocks_thaw_views();

-- Blocks from before: the name and the picture of today, and the read times as they show today.
do $$
begin
  perform private.freeze_view(x.viewer, x.person, min(x.since))
  from (
    select b.blocker_id as viewer, b.blocked_id as person, b.created_at as since from public.blocks b
    union all
    select b.blocked_id, b.blocker_id, b.created_at from public.blocks b
  ) as x
  group by x.viewer, x.person;
end;
$$;

-- {id, first_name, avatar} as the signed-in caller may see them: the way to name a person in any
-- answer. Runs inside the security definer functions.
create or replace function private.person(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id,
           'first_name', coalesce(v.first_name, p.first_name),
           'avatar', coalesce(v.avatar, p.avatar))
  from public.profiles p
  left join private.block_views v on v.viewer_id = (select auth.uid()) and v.person_id = p.id
  where p.id = p_id;
$$;

-- The first names of the other people in a chat, as p_me sees them.
create or replace function private.chat_names(p_me uuid, p_conversation uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(n.first_name order by cm.joined_at, n.first_name, p.id), '[]'::jsonb)
  from public.conversation_members cm
  join public.profiles p on p.id = cm.user_id
  left join private.block_views v on v.viewer_id = p_me and v.person_id = p.id
  cross join lateral (select coalesce(v.first_name, p.first_name) as first_name) as n
  where cm.conversation_id = p_conversation and cm.user_id <> p_me;
$$;

-- When p_member last read the chat, as p_viewer may see it: as it was when a block between the
-- two began, and never past a message of p_viewer that did not reach p_member.
create or replace function private.read_at_seen(
  p_conversation uuid,
  p_viewer uuid,
  p_member uuid,
  p_read_at timestamptz
)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  with seen as (
    select case when v.viewer_id is null then p_read_at
                else (v.read_at ->> p_conversation::text)::timestamptz end as read_at
    from (values (1)) as one
    left join private.block_views v on v.viewer_id = p_viewer and v.person_id = p_member
  ),
  first_unreached as (
    -- My first message after the newest one of mine that reached p_member.
    select h.read_at, m.created_at
    from public.messages m
    join private.hidden_messages h on h.message_id = m.id and h.user_id = p_member
    where m.conversation_id = p_conversation
      and m.sender_id = p_viewer
      and m.id > coalesce((
            select r.id from public.messages r
            where r.conversation_id = p_conversation
              and r.sender_id = p_viewer
              and not exists (
                select 1 from private.hidden_messages hr
                where hr.message_id = r.id and hr.user_id = p_member)
            order by r.id desc
            limit 1), 0)
    order by m.id
    limit 1
  )
  select case
           when u.created_at is not null and s.read_at >= u.created_at
             then case when u.read_at < u.created_at then u.read_at end
           else s.read_at
         end
  from seen s
  left join first_unreached u on true;
$$;

drop function private.block_started(uuid, uuid);

create or replace function public.get_blocked()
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
    select jsonb_agg(private.person(b.blocked_id) || jsonb_build_object('blocked_at', b.created_at)
                     order by b.created_at desc, b.blocked_id)
    from public.blocks b
    where b.blocker_id = v_me
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- 4. Reading a chat
-- ===========================================================================================

-- The chat screen. After I left: who was in it then, without what came later.
create or replace function public.get_chat(p_conversation uuid)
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
           'id', c.id,
           'kind', c.kind,
           'created_at', c.created_at,
           'can_send', me.left_at is null
                       and (c.kind = 'intro' or private.can_send_direct(c.id, v_me)),
           'me', jsonb_build_object(
                   'role', me.role, 'read_at', me.read_at,
                   'muted', me.muted, 'left_at', me.left_at),
           'members', (
             select coalesce(jsonb_agg(
                      jsonb_build_object(
                        'id', om.user_id,
                        'first_name', s.person ->> 'first_name',
                        'avatar', s.person -> 'avatar',
                        'role', om.role,
                        'joined_at', om.joined_at,
                        -- Not what came after I left, nor after a block between us.
                        'left_at', case when om.left_at <= least(me.left_at, v.since, 'infinity')
                                        then om.left_at end,
                        'read_at', case when me.left_at is null
                                        then private.read_at_seen(c.id, v_me, om.user_id, om.read_at) end,
                        'kind', mc.kind,
                        'introduced_by_name', case when mc.kind = 'introduced'
                                                   then private.person(mc.introduced_by) ->> 'first_name' end)
                      order by om.joined_at, s.person ->> 'first_name', om.user_id), '[]'::jsonb)
             from public.conversation_members om
             cross join lateral (select private.person(om.user_id) as person) as s
             left join private.block_views v on v.viewer_id = v_me and v.person_id = om.user_id
             left join public.connections mc on mc.user_a = v_me and mc.user_b = om.user_id
             where om.conversation_id = c.id
               and om.user_id <> v_me
               and (me.left_at is null or om.joined_at <= me.left_at)))
    into v_result
  from public.conversations c
  join public.conversation_members me on me.conversation_id = c.id and me.user_id = v_me
  where c.id = p_conversation
    and exists (
      select 1 from public.conversation_members om
      where om.conversation_id = c.id and om.user_id <> v_me);

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

-- Lists every chat, or a page: the chats older than p_before (the time of the last one I have),
-- at least p_limit of them, plus those that share the last one's time.
create or replace function public.get_chats(p_before timestamptz default null, p_limit integer default null)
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

  -- Whose messages, and lines about whom, a block hides from me, and from when: all of them when
  -- the block is mine.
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
                            'id', p.id, 'first_name', n.first_name, 'avatar', coalesce(v.avatar, p.avatar),
                            'role', om.role,
                            'left', coalesce(om.left_at <= coalesce(v.since, 'infinity'), false))
                          order by om.joined_at, n.first_name, p.id), '[]'::jsonb)
                 from public.conversation_members om
                 join public.profiles p on p.id = om.user_id
                 left join private.block_views v on v.viewer_id = v_me and v.person_id = p.id
                 cross join lateral (select coalesce(v.first_name, p.first_name) as first_name) as n
                 where om.conversation_id = x.id and om.user_id <> v_me),
               'last_message', case when x.last_id is null then null else jsonb_build_object(
                   'id', x.last_id,
                   'sender_id', x.last_sender,
                   'sender_first_name', private.person(x.last_sender) ->> 'first_name',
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
                     and (y.created_at < v_since[array_position(v_silent, coalesce(y.sender_id, y.about_id))]) is not false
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
            and (y.created_at < v_since[array_position(v_silent, coalesce(y.sender_id, y.about_id))]) is not false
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

-- A page of a chat's messages, newest first: the ones older than p_before (an id), or the newest.
-- Fewer than p_limit means there are no more. The planner thinks a chat holds a handful of
-- messages and would check all 5,000 of a long one, then sort; without a sort to choose, it walks
-- the index (conversation_id, id) from the newest and stops when the page is full.
create function public.get_messages(
  p_conversation uuid,
  p_before bigint default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set enable_sort = off
set enable_bitmapscan = off
as $$
declare
  v_me uuid := private.require_profile();
begin
  if coalesce(p_limit, 0) not between 1 and 100 then
    raise exception 'invalid_input';
  end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = v_me
  ) then
    raise exception 'not_allowed';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(page) order by page.id desc)
    from (
      select m.id, m.conversation_id, m.sender_id, m.kind, m.body, m.client_id, m.created_at
      from (
        select y.id, y.conversation_id, y.sender_id, y.kind, y.body, y.client_id, y.created_at
        from public.messages y
        where y.conversation_id = p_conversation
          and y.id < coalesce(p_before, 9223372036854775807)
          and not exists (select 1 from private.hidden_messages h
                          where h.message_id = y.id and h.user_id = v_me offset 0)
        order by y.id desc
        offset 0 -- see get_chats()
      ) as m
      where private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)
      limit p_limit
    ) as page
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- 5. Direct reads
-- ===========================================================================================
-- The app (1.x too) reads two tables itself: messages and notifications. conversations and
-- conversation_members go behind functions like all others: the second one still told a member who
-- had left who left after them, and when.

drop policy conversations_select_member on public.conversations;
drop policy conversation_members_select_member on public.conversation_members;
revoke select on public.conversations, public.conversation_members from authenticated;
revoke select (id, kind, request_id, created_at) on public.conversations from authenticated;
revoke select (conversation_id, user_id, role, joined_at, left_at) on public.conversation_members from authenticated;
drop function private.is_conversation_member(uuid);

-- The chats I am or was a member of; none for a caller who is signed out or suspended.
create function private.my_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.conversation_id from public.conversation_members cm where cm.user_id = private.live_uid();
$$;

-- Checks one message for the policy below. In plpgsql because that keeps the plan of
-- message_visible() for a whole request; in SQL each message planned it again, at five times the
-- cost, and 1.x reads long chats through the policy.
create or replace function private.can_read_message(
  p_message bigint,
  p_conversation uuid,
  p_sender uuid,
  p_created_at timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return private.message_visible(auth.uid(), p_message, p_conversation, p_sender, p_created_at);
end;
$$;

-- First my chats, by the index. The check of each message ran on every message of everybody when a
-- request had no filter: seconds of work for an empty answer.
drop policy messages_select_visible on public.messages;
create policy messages_select_visible on public.messages
  for select to authenticated
  using (
    conversation_id = any (array(select private.my_conversation_ids()))
    and private.can_read_message(id, conversation_id, sender_id, created_at)
  );

-- "Prefer: count=planned" answers with the planner's guess, and with a filter on my own id that
-- guess grew with everybody's rows: a counter again. The array in the policy is there so that such
-- a filter cannot take the policy's place, and told that no two rows share a person, the planner
-- multiplies the size of the table away. Not so for messages: there the guess says only how much
-- the average chat holds, and the same setting could make the planner sort a long chat for a page.
alter table public.notifications alter column user_id set (n_distinct = -1);
drop policy notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = any (array(select private.live_uid())));
analyze public.notifications;

-- ===========================================================================================
-- 6. Live events
-- ===========================================================================================

-- Sends one event to a private topic. Never raises.
create function private.send_to_topic(p_topic text, p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
as $$
begin
  perform realtime.send(p_payload, p_event, p_topic, true);
  -- realtime.send() stores a row, and Realtime reads it from the write-ahead log, where it
  -- stays readable after this delete. Without the delete, a copy of every message would live
  -- on for three days, also after "Delete account".
  begin
    delete from realtime.messages m
     where m.topic = p_topic
       and m.extension = 'broadcast'
       and m.private
       and m.inserted_at >= now() at time zone 'UTC';
  exception when others then
    raise log 'meshfolk live: a copy of % stays (%)', p_event, sqlstate;
  end;
exception when others then
  raise log 'meshfolk live: % skipped (%)', p_event, sqlstate;
end;
$$;

-- Sends one event to a person: every device they are signed in on (the ten used last), and none
-- while they are suspended. The caller decides that this person may know. Never raises: the app
-- also catches up by itself.
create or replace function private.send_live(p_user uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
as $$
begin
  if private.is_suspended(p_user) then
    return;
  end if;
  perform private.send_to_topic('user:' || s.user_id::text || ':' || s.id::text, p_event, p_payload)
     from (
       select x.id, x.user_id
       from auth.sessions x
       where x.user_id = p_user
         and (x.not_after is null or x.not_after > now())
       order by coalesce(x.refreshed_at at time zone 'UTC', x.created_at) desc
       limit 10
     ) as s;
exception when others then
  raise log 'meshfolk live: % skipped (%)', p_event, sqlstate;
end;
$$;

-- Sends one event to the other members of a chat who are still in it, on the channel each has
-- there. For a member whom a message of p_from would not reach it goes to a topic that nobody can
-- join: with less to do, the call would end sooner, and typing for a while would tell a block.
create function private.send_to_chat(p_conversation uuid, p_from uuid, p_event text, p_payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.send_to_topic(
           'conversation:' || p_conversation::text || ':'
             || case when private.can_reach(p_conversation, p_from, cm.user_id) then cm.user_id::text else 'nobody' end,
           p_event, p_payload)
  from public.conversation_members cm
  where cm.conversation_id = p_conversation
    and cm.user_id <> p_from
    and cm.left_at is null;
$$;

-- My last "typing" that went out, and whether I have not stopped since. Nobody can read them.
alter table public.conversation_members
  add column typing boolean not null default false,
  add column typing_at timestamptz;

-- Tells the other members that I am typing, or have stopped. The app repeats "typing" every
-- 2 seconds. Sooner it is dropped without a word, and so is a second "stopped". One person types
-- in one chat at a time, so the pause is the person's: a loop over a hundred chats sends no more
-- than a loop over one.
create or replace function public.set_typing(p_conversation uuid, p_typing boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
begin
  if p_typing is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id = v_me
      and cm.left_at is null
  ) then
    raise exception 'not_allowed';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('meshfolk:typing:' || v_me::text, 0));
  update public.conversation_members cm
     set typing = p_typing,
         typing_at = case when p_typing then now() else cm.typing_at end
   where cm.conversation_id = p_conversation
     and cm.user_id = v_me
     and case when p_typing then not exists (
                select 1 from public.conversation_members o
                where o.user_id = v_me and o.typing_at > now() - interval '1.5 seconds')
              else cm.typing end;
  if found then
    perform private.send_to_chat(p_conversation, v_me, 'typing',
                                 jsonb_build_object('user_id', v_me, 'typing', p_typing));
  end if;
end;
$$;

-- I have the chat open. The others hear of it only when there was something to read.
create or replace function public.mark_read(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_from timestamptz;
begin
  select greatest(cm.read_at, cm.hidden_before, '-infinity'::timestamptz) into v_from
  from public.conversation_members cm
  where cm.conversation_id = p_conversation
    and cm.user_id = v_me
    and cm.left_at is null
  for no key update;
  if not found then
    raise exception 'not_allowed';
  end if;

  update public.conversation_members cm
     set read_at = now()
   where cm.conversation_id = p_conversation and cm.user_id = v_me;

  if exists (
    select 1
    from (
      select m.id, m.conversation_id, m.sender_id, m.created_at
      from public.messages m
      where m.conversation_id = p_conversation
        and m.created_at > v_from
        and (m.sender_id is distinct from v_me or m.kind = 'intro')
        and not exists (select 1 from private.hidden_messages h
                        where h.message_id = m.id and h.user_id = v_me)
      offset 0
    ) as m
    where private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)
  ) then
    perform private.send_to_chat(p_conversation, v_me, 'read',
                                 jsonb_build_object('conversation_id', p_conversation));
  end if;
end;
$$;

-- ===========================================================================================
-- 7. Words of pushes
-- ===========================================================================================
-- An ask is for "you or someone you know", and the asker's introduction is theirs.

update private.push_kinds set body = 'Someone you met asks for your help' where kind = 'intro_request';
update private.push_kinds set body = 'Your introduction is open' where kind = 'intro_accepted';

-- ===========================================================================================
-- Grants
-- ===========================================================================================

revoke all on function
  private.new_id(timestamptz, bigint, integer),
  private.notifications_before_insert(),
  private.freeze_view(uuid, uuid, timestamptz),
  private.blocks_freeze_views(),
  private.blocks_thaw_views(),
  private.my_conversation_ids(),
  private.send_to_topic(text, text, jsonb),
  private.send_to_chat(uuid, uuid, text, jsonb),
  public.get_messages(uuid, bigint, integer)
from public, anon, authenticated, service_role;

grant execute on function public.get_messages(uuid, bigint, integer) to authenticated;
-- The policy on messages runs it as the caller, and it reads auth.uid() itself.
grant execute on function private.my_conversation_ids() to authenticated;
