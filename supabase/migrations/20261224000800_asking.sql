-- A fair ask: three answers and one honest clock.
--
-- One clock. An ask lives 7 days (private.request_ttl). The person asked, the connector, answers
-- until day 4 (private.answer_ttl); each person they pick answers until day 7.
--
-- What each of them reads (private.request_items):
--   the asker       waiting until a yes, their own cancel or day 7, whatever happened. Every time
--                   they can see is built from the day they asked, never from a real closing.
--   the connector   needs_answer until day 4. After a vouch, waiting for each person they picked
--                   until that person's yes or day 7, whatever happened.
--   a target        needs_answer until day 7, or until the introduction really ends.
--
-- Three answers: introduce someone (submit_vouch), help_directly, pass_on_request. Until day 4 the
-- connector can add another person, three in all. They choose from everyone they have met. A pick
-- that must not arrive (a block, a removal, an ask that ended unseen) is kept as `held`: it is
-- never delivered and reads like silence, so the list and the answer never show who knows or
-- blocks whom.
--
-- Written in full here: request_items, close_request, close_target, open_for_requester,
-- create_intro_request, cancel_intro_request, get_ask_status, get_vouch_candidates, submit_vouch,
-- pass_on_request, respond_to_intro and the two guards. Gone: roll_up_request, vouch_eligible.
-- Changed in place, in whatever they are by now: push_allowed, export_my_data, remove_connection.

-- ===========================================================================================
-- The clock
-- ===========================================================================================

-- How long the connector has. private.request_ttl() is the whole ask, and a target's time.
create function private.answer_ttl()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '4 days' $$;

-- ===========================================================================================
-- Tables
-- ===========================================================================================

-- helped: the connector helped themselves, before any vouch.
-- cancelled_at: when the asker stopped waiting. closed_at is when the ask really ended, which only
-- its own side may see.
alter table public.intro_requests
  add column cancelled_at timestamptz,
  drop constraint intro_requests_status_check,
  drop constraint intro_requests_close_reason_check,
  drop constraint intro_requests_shape_check;

-- Asks from before: what their asker already read as closed stays closed. Nobody's silence closes
-- an ask any more, so `answered` goes.
alter table public.intro_requests disable trigger intro_requests_guard;
update public.intro_requests r
   set cancelled_at = case when not exists (
                             select 1 from public.intro_targets t
                             where t.request_id = r.id and t.requester_closed_at > now())
                           then r.closed_at end,
       close_reason = case when r.close_reason = 'answered' then 'cancelled' else r.close_reason end
 where r.status = 'closed';
alter table public.intro_requests enable trigger intro_requests_guard;

alter table public.intro_requests
  add constraint intro_requests_status_check
    check (status in ('pending_vouch', 'vouched', 'accepted', 'helped', 'closed')),
  add constraint intro_requests_close_reason_check
    check (close_reason in ('passed', 'blocked', 'removed', 'cancelled')),
  add constraint intro_requests_shape_check check (
       (status = 'pending_vouch' and vouched_at is null and closed_at is null and close_reason is null)
    or (status = 'vouched' and vouched_at is not null and closed_at is null and close_reason is null)
    or (status = 'accepted' and vouched_at is not null and closed_at is not null and close_reason is null)
    or (status = 'helped' and vouched_at is null and closed_at is not null and close_reason is null)
    or (status = 'closed' and closed_at is not null and close_reason is not null)),
  add constraint intro_requests_cancelled_check check (cancelled_at is null or status = 'closed');

-- For the reminders.
create index intro_requests_created_idx on public.intro_requests (created_at);

-- held: picked, never delivered.
alter table public.intro_targets
  drop constraint intro_targets_status_check,
  drop constraint intro_targets_shape_check,
  add constraint intro_targets_status_check check (status in ('pending', 'accepted', 'held', 'closed')),
  add constraint intro_targets_shape_check check (
       (status in ('pending', 'held') and answered_at is null and closed_at is null and close_reason is null
          and conversation_id is null)
    or (status = 'accepted' and answered_at is not null and closed_at is null and close_reason is null)
    or (status = 'closed' and closed_at is not null and close_reason is not null
          and (answered_at is not null) = (close_reason = 'ignored')));

create or replace function private.intro_requests_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.requester_id <> old.requester_id
     or new.mutual_id <> old.mutual_id
     or new.message <> old.message
     or new.tags <> old.tags
     or new.created_at <> old.created_at
     or (old.vouched_at is not null and new.vouched_at is distinct from old.vouched_at)
     or (old.cancelled_at is not null and new.cancelled_at is distinct from old.cancelled_at)
  then
    raise exception 'intro request fields are immutable';
  end if;

  if new.status is distinct from old.status and not (
       (old.status = 'pending_vouch' and new.status in ('vouched', 'helped', 'closed'))
    or (old.status = 'vouched' and new.status in ('accepted', 'closed'))
  ) then
    raise exception 'intro request status cannot move from % to %', old.status, new.status;
  end if;

  -- What may still change: the asker stops waiting, and who closed it deletes their account.
  if old.status in ('accepted', 'helped', 'closed') and new is distinct from old then
    if (new.status, new.vouched_at, new.closed_at, new.close_reason, new.updated_at)
         is not distinct from (old.status, old.vouched_at, old.closed_at, old.close_reason, old.updated_at)
       and (new.closed_by is not distinct from old.closed_by or new.closed_by is null) then
      return new;
    end if;
    raise exception 'a finished intro request cannot change';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.intro_targets_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.request_id <> old.request_id
     or new.target_id <> old.target_id
     or new.pick <> old.pick
     or new.vouch_note <> old.vouch_note
     or new.created_at <> old.created_at
  then
    raise exception 'intro target fields are immutable';
  end if;

  if new.status is distinct from old.status
     and not (old.status = 'pending' and new.status in ('accepted', 'closed')) then
    raise exception 'intro target status cannot move from % to %', old.status, new.status;
  end if;

  if old.status <> 'pending' and new is distinct from old then
    if (new.status, new.answered_at, new.closed_at, new.close_reason)
         is not distinct from (old.status, old.answered_at, old.closed_at, old.close_reason)
       and (new.closed_by is not distinct from old.closed_by or new.closed_by is null)
       and (new.conversation_id is not distinct from old.conversation_id or new.conversation_id is null)
       and (new.requester_closed_at is not distinct from old.requester_closed_at
            or new.requester_closed_at < old.requester_closed_at) then
      return new;
    end if;
    raise exception 'a finished intro target cannot change';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- When it is day for this person. Only their own export shows it.
alter table public.profiles
  add column time_zone text not null default 'UTC',
  add constraint profiles_time_zone_check check (char_length(time_zone) between 1 and 64);

-- ===========================================================================================
-- Kinds
-- ===========================================================================================

-- intro_opened     to the connector: someone they picked said yes (request_id, conversation_id).
-- intro_helped     to the asker: the connector helps themselves (request_id, conversation_id).
-- answer_reminder  to whoever holds the ask: one day left (request_id).
-- Added to the rule that stands, whatever it is.
do $$
declare
  v_rule text;
begin
  select pg_get_expr(c.conbin, c.conrelid) into strict v_rule
  from pg_constraint c
  where c.conrelid = 'public.notifications'::regclass and c.conname = 'notifications_shape_check';

  alter table public.notifications drop constraint notifications_shape_check;
  execute format(
    'alter table public.notifications add constraint notifications_shape_check check (
       %s
       or (kind in (''intro_opened'', ''intro_helped'')
             and request_id is not null and conversation_id is not null and actor_id is null)
       or (kind = ''answer_reminder''
             and request_id is not null and conversation_id is null and actor_id is null))',
    v_rule);
end;
$$;

-- One reminder per person and ask.
create unique index notifications_answer_reminder_idx on public.notifications (request_id, user_id)
  where kind = 'answer_reminder';

insert into private.push_kinds (kind, setting, body, path, hours) values
  ('intro_opened', 'introductions', 'Someone said yes to your introduction', '/chat/:conversation', 72),
  ('intro_helped', 'introductions', 'Someone can help with what you asked', '/chat/:conversation', 72),
  ('answer_reminder', 'reminders', 'Your time to answer is nearly over', '/inbox', 12);

-- ===========================================================================================
-- Shared rules
-- ===========================================================================================

-- Does the asker still read it as waiting? From what they know alone: their ask, a yes, their own
-- cancel and the time.
drop function private.open_for_requester(uuid, text, timestamptz);
create function private.open_for_requester(p_status text, p_created_at timestamptz, p_cancelled_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_status not in ('accepted', 'helped')
     and p_cancelled_at is null
     and now() < p_created_at + private.request_ttl();
$$;

-- The asks that count as open for p_user, as their own list shows them (an ask to someone they
-- blocked is not in it).
create function private.open_asks(p_user uuid)
returns table (id uuid, mutual_id uuid, message text, tags text[], created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.mutual_id, r.message, r.tags, r.created_at
  from public.intro_requests r
  where r.requester_id = p_user
    and r.created_at > now() - private.request_ttl()
    and private.open_for_requester(r.status, r.created_at, r.cancelled_at)
    and not exists (select 1 from public.blocks b
                    where b.blocker_id = p_user and b.blocked_id = r.mutual_id);
$$;

-- Nobody blocks, removes, meets or deletes any of these pairs until the transaction ends. Always
-- in one order, and always before a request row is locked. False when one of them is gone.
create function private.hold_pairs(p_a uuid[], p_b uuid[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair record;
begin
  for v_pair in
    select distinct least(x.a, x.b) as low, greatest(x.a, x.b) as high
    from unnest(p_a, p_b) as x (a, b)
    order by 1, 2
  loop
    if not private.lock_pair(v_pair.low, v_pair.high) then
      return false;
    end if;
  end loop;

  perform 1
  from (select x.a, x.b from unnest(p_a, p_b) as x (a, b)
        union
        select x.b, x.a from unnest(p_a, p_b) as x (a, b)) as p
  join public.connections c on c.user_a = p.a and c.user_b = p.b
  order by c.user_a, c.user_b
  for key share of c;
  return true;
end;
$$;

-- The people an ask names stay until the transaction ends. A deletion locks the person first and
-- then what is theirs, so this comes before the request row is locked.
create function private.hold_people(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_people uuid[] := array(
    select x.id
    from public.intro_requests r
    cross join lateral (
      select r.requester_id union all select r.mutual_id
      union all
      select t.target_id from public.intro_targets t where t.request_id = r.id) as x (id)
    where r.id = p_request);
begin
  perform 1 from public.profiles p where p.id = any (v_people) order by p.id for key share;
end;
$$;

-- An answer that cannot be taken. `not_allowed`, with the hint `too_late` when the ask did reach me,
-- I have not answered it, and it is over: its time, or whatever ended it. The hint says nothing
-- that my own list does not show. p_vouching: a pick, which is also late when the ask has a vouch.
create function private.refuse_answer(p_me uuid, p_request uuid, p_vouching boolean default false)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
       select 1 from public.intro_requests r
       where r.id = p_request
         and r.mutual_id = p_me
         and (r.status = 'pending_vouch'
              or (r.status = 'closed' and r.vouched_at is null and r.close_reason <> 'passed')
              or (p_vouching and r.vouched_at is not null and now() >= r.created_at + private.answer_ttl()))
         and not exists (select 1 from public.blocks b
                         where b.blocker_id = p_me and b.blocked_id = r.requester_id))
     or exists (
       select 1 from public.intro_targets t
       join public.intro_requests r on r.id = t.request_id
       where t.request_id = p_request
         and t.target_id = p_me
         and (t.status = 'pending' or (t.status = 'closed' and t.close_reason <> 'ignored'))
         and not exists (select 1 from public.blocks b
                         where b.blocker_id = p_me and b.blocked_id in (r.requester_id, r.mutual_id))) then
    raise exception 'not_allowed' using hint = 'too_late';
  end if;
  raise exception 'not_allowed';
end;
$$;

-- Ends an ask for real. The connector is told while it was still theirs to answer; later they
-- read waiting, so nobody tells them. The people they picked are told.
create or replace function private.close_request(p_request uuid, p_reason text, p_by uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_told uuid[];
begin
  perform private.hold_people(p_request);
  -- Then the request row, as every answer does: nobody can add a person to it meanwhile.
  perform 1 from public.intro_requests r where r.id = p_request for update;

  v_told := array(
    select r.mutual_id
    from public.intro_requests r
    where r.id = p_request
      and r.status = 'pending_vouch'
      and r.created_at > now() - private.answer_ttl()
    union all
    select t.target_id
    from public.intro_targets t
    where t.request_id = p_request and t.status = 'pending');
  -- "for key share" leaves out someone who is deleting their account at this moment. Otherwise the
  -- insert fails, and its message would name them to whoever closed the ask.
  insert into public.notifications (user_id, kind, request_id)
  select p.id, 'intro_closed', p_request
  from public.profiles p
  where p.id = any (v_told) and p.id is distinct from p_by
  order by p.id
  for key share;

  update public.intro_targets t
     set status = 'closed', close_reason = p_reason, closed_by = p_by, closed_at = now()
   where t.request_id = p_request and t.status = 'pending';

  update public.intro_requests r
     set status = 'closed', close_reason = p_reason, closed_by = p_by, closed_at = now()
   where r.id = p_request and r.status in ('pending_vouch', 'vouched');
end;
$$;

-- Ends one introduction. The request stays as it is: neither the asker nor the connector may
-- notice. p_mask is what block_user() and suspend_user() still pass; nothing reads it any more.
create or replace function private.close_target(p_request uuid, p_target uuid, p_reason text, p_by uuid, p_mask timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.intro_requests r where r.id = p_request for update;

  update public.intro_targets t
     set status = 'closed', close_reason = p_reason, closed_by = p_by, closed_at = now(),
         answered_at = case when p_reason = 'ignored' then now() end
   where t.request_id = p_request and t.target_id = p_target and t.status = 'pending';

  if found and p_target is distinct from p_by then
    insert into public.notifications (user_id, kind, request_id)
    values (p_target, 'intro_closed', p_request);
  end if;
end;
$$;

drop function private.roll_up_request(uuid);

-- ===========================================================================================
-- The Inbox
-- ===========================================================================================

-- The direct chat of the two, and the newest group chat of an ask, while p_me is in it.
create function private.direct_chat(p_me uuid, p_other uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.conversations c
  join public.conversation_members cm
    on cm.conversation_id = c.id and cm.user_id = p_me and cm.left_at is null and cm.removed_at is null
  where c.kind = 'direct'
    and c.direct_low = least(p_me, p_other)
    and c.direct_high = greatest(p_me, p_other);
$$;

create function private.intro_chat(p_me uuid, p_request uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.conversations c
  join public.conversation_members cm
    on cm.conversation_id = c.id and cm.user_id = p_me and cm.left_at is null
  where c.request_id = p_request
  order by c.created_at desc, c.id
  limit 1;
$$;

-- Every ask p_viewer has a part in, as they may see it. status, outcome and the targets' status
-- keep the words that older builds know; what is new are fields:
--   answer_by  until when I can answer (the asker has nothing to answer: null)
--   closes_at  day 7
--   helped     the connector helps themselves: status accepted, no target, and conversation_id is
--              the direct chat of the two
--   can_add    the connector can still add someone
-- done_at decides between Inbox and Past requests.
create or replace function private.request_items(p_viewer uuid)
returns table (item jsonb, done_at timestamptz, needs_answer boolean, group_rank integer,
               activity_at timestamptz, sort_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- As the asker. Targets are hidden until they accept; then the latest one who accepted (and
  -- whom I have not blocked) is `target`, with their note and the newest chat. Nothing here may
  -- depend on r.closed_at or r.close_reason unless someone said yes.
  with req as (
    select r.id, r.requester_id, r.mutual_id, r.message, r.tags, r.created_at,
           r.created_at + private.request_ttl() as closes_at,
           r.status = 'helped' as helped,
           case
             when r.status in ('accepted', 'helped') then 'accepted'
             when private.open_for_requester(r.status, r.created_at, r.cancelled_at) then 'waiting'
             else 'closed'
           end as v_status,
           case when r.status in ('accepted', 'helped') then r.closed_at end as yes_at,
           r.cancelled_at,
           m.last_accept, s.target_id as shown_target, s.vouch_note as shown_note
    from public.intro_requests r
    cross join lateral (
      select max(t.answered_at) as last_accept
      from public.intro_targets t
      where t.request_id = r.id and t.status = 'accepted'
    ) m
    left join lateral (
      select t.target_id, t.vouch_note
      from public.intro_targets t
      where t.request_id = r.id
        and t.status = 'accepted'
        and not exists (select 1 from public.blocks bl
                        where bl.blocker_id = p_viewer and bl.blocked_id = t.target_id)
      order by t.answered_at desc, t.target_id
      limit 1
    ) s on true
    where r.requester_id = p_viewer
  ),
  -- As the connector. After a vouch nothing here may depend on how the ask or a pick ended,
  -- only on who said yes.
  mut as (
    select r.id, r.requester_id, r.mutual_id, r.message, r.tags, r.status, r.created_at,
           r.vouched_at, r.closed_at,
           r.close_reason = 'passed' as passed,
           r.created_at + private.answer_ttl() as answer_by,
           r.created_at + private.request_ttl() as closes_at,
           case
             when r.status in ('accepted', 'helped') then 'accepted'
             when r.vouched_at is not null and now() < r.created_at + private.request_ttl() then 'waiting'
             when r.status = 'pending_vouch' and now() < r.created_at + private.answer_ttl() then 'needs_answer'
             else 'closed'
           end as v_status,
           m.last_accept, m.picked
    from public.intro_requests r
    cross join lateral (
      select max(t.answered_at) filter (where t.status = 'accepted') as last_accept, count(*) as picked
      from public.intro_targets t
      where t.request_id = r.id
    ) m
    where r.mutual_id = p_viewer
  ),
  -- As a target: my own introduction only, and only if it was delivered.
  tgt as (
    select r.id, r.requester_id, r.mutual_id, r.message, r.tags,
           r.created_at + private.request_ttl() as closes_at,
           t.status, t.close_reason = 'ignored' as ignored, t.created_at, t.answered_at, t.closed_at,
           t.vouch_note, t.conversation_id,
           case
             when t.status = 'accepted' then 'accepted'
             when t.status = 'pending' and now() < r.created_at + private.request_ttl() then 'needs_answer'
             else 'closed'
           end as v_status
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.target_id = p_viewer and t.status <> 'held'
  )
  select
    jsonb_build_object(
      'id', q.id,
      'role', 'requester',
      'status', q.v_status,
      'outcome', null,
      'requester', private.person(q.requester_id),
      'mutual', private.person(q.mutual_id),
      'target', private.person(q.shown_target),
      'message', q.message,
      'tags', to_jsonb(q.tags),
      'vouch_note', q.shown_note,
      'asked_at', q.created_at,
      'vouched_at', null,
      'conversation_id', case
                           when q.helped then private.direct_chat(p_viewer, q.mutual_id)
                           when q.v_status = 'accepted' then private.intro_chat(p_viewer, q.id)
                         end,
      'targets', null,
      'answer_by', null,
      'closes_at', q.closes_at,
      'helped', q.helped,
      'can_add', false),
    case q.v_status
      when 'waiting' then null
      when 'accepted' then q.yes_at
      else least(q.cancelled_at, q.closes_at)
    end,
    false,
    case q.v_status when 'waiting' then 1 when 'accepted' then 2 else 3 end,
    case q.v_status when 'accepted' then coalesce(q.last_accept, q.yes_at) else q.created_at end,
    q.created_at
  from req q
  where not exists (select 1 from public.blocks bl
                    where bl.blocker_id = p_viewer and bl.blocked_id = q.mutual_id)
    -- Every person who accepted is someone I blocked: the ask is left out.
    and not (q.last_accept is not null and q.shown_target is null)

  union all

  select
    jsonb_build_object(
      'id', u.id,
      'role', 'mutual',
      'status', u.v_status,
      'outcome', case when u.passed then 'passed' when u.vouched_at is not null then 'vouched' end,
      'requester', private.person(u.requester_id),
      'mutual', private.person(u.mutual_id),
      -- The first one of `targets`, for builds that know only one.
      'target', p.targets -> 0 -> 'person',
      'message', u.message,
      'tags', to_jsonb(u.tags),
      'vouch_note', p.targets -> 0 -> 'note',
      'asked_at', u.created_at,
      'vouched_at', u.vouched_at,
      'conversation_id', case
                           when u.status = 'helped' then private.direct_chat(p_viewer, u.requester_id)
                           when u.status = 'accepted' then private.intro_chat(p_viewer, u.id)
                         end,
      -- Always an array for the connector ([] before a vouch); null for the other roles.
      'targets', p.targets,
      'answer_by', u.answer_by,
      'closes_at', u.closes_at,
      'helped', u.status = 'helped',
      'can_add', u.vouched_at is not null and now() < u.answer_by and u.picked < 3),
    case
      when u.v_status in ('needs_answer', 'waiting') then null
      when u.v_status = 'accepted' then u.closed_at
      when u.vouched_at is not null then u.closes_at
      else least(u.closed_at, u.answer_by)
    end,
    u.v_status = 'needs_answer',
    case u.v_status when 'needs_answer' then 0 when 'waiting' then 1 when 'accepted' then 2 else 3 end,
    case u.v_status when 'accepted' then coalesce(u.last_accept, u.closed_at) else u.created_at end,
    u.created_at
  from mut u
  cross join lateral (
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'person', private.person(t.target_id),
               'status', case
                           when t.status = 'accepted' then 'accepted'
                           when now() < u.closes_at then 'waiting'
                           else 'closed'
                         end,
               'note', t.vouch_note,
               'conversation_id', case when t.status = 'accepted' then (
                   select cm.conversation_id from public.conversation_members cm
                   where cm.conversation_id = t.conversation_id
                     and cm.user_id = p_viewer and cm.left_at is null) end)
             order by t.created_at, t.pick), '[]'::jsonb) as targets
    from public.intro_targets t
    where t.request_id = u.id
      and not exists (select 1 from public.blocks bl
                      where bl.blocker_id = p_viewer and bl.blocked_id = t.target_id)
  ) p
  where not exists (select 1 from public.blocks bl
                    where bl.blocker_id = p_viewer and bl.blocked_id = u.requester_id)

  union all

  select
    jsonb_build_object(
      'id', g.id,
      'role', 'target',
      'status', g.v_status,
      'outcome', case when g.ignored then 'ignored' end,
      'requester', private.person(g.requester_id),
      'mutual', private.person(g.mutual_id),
      'target', private.person(p_viewer),
      'message', g.message,
      'tags', to_jsonb(g.tags),
      'vouch_note', g.vouch_note,
      'asked_at', null,
      'vouched_at', g.created_at,
      'conversation_id', case when g.v_status = 'accepted' then (
          select cm.conversation_id from public.conversation_members cm
          where cm.conversation_id = g.conversation_id
            and cm.user_id = p_viewer and cm.left_at is null) end,
      'targets', null,
      'answer_by', g.closes_at,
      'closes_at', g.closes_at,
      'helped', false,
      'can_add', false),
    case g.v_status
      when 'needs_answer' then null
      when 'accepted' then g.answered_at
      else least(g.closed_at, g.closes_at)
    end,
    g.v_status = 'needs_answer',
    case g.v_status when 'needs_answer' then 0 when 'accepted' then 2 else 3 end,
    case g.v_status when 'accepted' then g.answered_at else g.created_at end,
    g.created_at
  from tgt g
  where not exists (select 1 from public.blocks bl
                    where bl.blocker_id = p_viewer and bl.blocked_id in (g.requester_id, g.mutual_id));
$$;

-- ===========================================================================================
-- Asking
-- ===========================================================================================

-- Ask p_mutual for help or an introduction. The same words and tags again while that ask is open
-- (a double tap, a retry) answer with its id. Any other words are another ask: ask_open.
-- What get_ask_status() says about my own asks to them comes first. Were it last, not_allowed
-- would tell me that an ask which reads waiting was ended by a removal or a block.
create or replace function public.create_intro_request(p_mutual uuid, p_message text, p_tags text[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := private.trim_space(coalesce(p_message, ''));
  v_tags text[];
  v_me uuid;
  v_id uuid;
  v_limited boolean;
begin
  if char_length(v_message) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_tags := private.normalize_tags(coalesce(p_tags, '{}'));
  v_me := private.require_profile();

  -- One ask at a time per person, so the checks below see every earlier ask of mine.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:requests:' || v_me::text, 0));

  select o.id into v_id
  from private.open_asks(v_me) o
  where o.mutual_id = p_mutual
    and o.message = v_message
    and o.tags @> v_tags
    and o.tags <@ v_tags
  order by o.created_at, o.id
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  v_limited := not exists (select 1 from private.ask_limit_exempt e where e.user_id = v_me);
  if v_limited then
    if exists (select 1 from private.open_asks(v_me) o where o.mutual_id = p_mutual) then
      raise exception 'ask_open';
    end if;

    if exists (
      select 1 from public.intro_requests r
      where r.requester_id = v_me and r.mutual_id = p_mutual
        and r.created_at > now() - interval '12 hours'
    ) then
      raise exception 'ask_cooldown';
    end if;
  end if;

  -- Security requirement 3 and F20: the mutual must be met, both ways, and not blocked. Before the
  -- limits on all my asks, so those never answer for a mutual out of reach.
  if p_mutual is null
     or p_mutual = v_me
     or not private.hold_pairs(array[v_me], array[p_mutual]) then
    raise exception 'not_allowed';
  end if;
  -- Its own statement: it has to see a block or a removal that the lock waited for.
  if not private.met_both(v_me, p_mutual) or private.blocked_either(v_me, p_mutual) then
    raise exception 'not_allowed';
  end if;

  if v_limited then
    if (select count(*) from private.open_asks(v_me)) >= 5 then
      raise exception 'ask_open_limit';
    end if;

    if (select count(*) from public.intro_requests r
        where r.requester_id = v_me
          and r.created_at > now() - interval '24 hours') >= 10 then
      raise exception 'ask_daily_limit';
    end if;
  end if;

  insert into public.intro_requests (requester_id, mutual_id, message, tags)
  values (v_me, p_mutual, v_message, v_tags)
  returning id into v_id;

  insert into public.notifications (user_id, kind, request_id)
  values (p_mutual, 'intro_request', v_id);

  return v_id;
end;
$$;

-- "Stop waiting". Works for as long as the ask reads as waiting, also when it ended unseen.
create or replace function public.cancel_intro_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if exists (select 1 from public.intro_requests r where r.id = p_request and r.requester_id = v_me) then
    perform private.hold_people(p_request);
  end if;

  perform 1
  from public.intro_requests r
  where r.id = p_request
    and r.requester_id = v_me
    and private.open_for_requester(r.status, r.created_at, r.cancelled_at)
  for update;
  if not found then
    raise exception 'not_allowed';
  end if;

  perform private.close_request(p_request, 'cancelled', v_me);
  update public.intro_requests r set cancelled_at = now() where r.id = p_request;
end;
$$;

create or replace function public.get_ask_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_open integer;
  v_daily integer;
  v_free timestamptz;
  v_mutuals jsonb;
begin
  select count(*) into v_open from private.open_asks(v_me);

  select count(*) into v_daily
  from public.intro_requests r
  where r.requester_id = v_me and r.created_at > now() - interval '24 hours';

  if v_daily >= 10 then
    select min(x.created_at) + interval '24 hours' into v_free
    from (select r.created_at from public.intro_requests r
          where r.requester_id = v_me and r.created_at > now() - interval '24 hours'
          order by r.created_at desc
          limit 10) x;
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object('mutual_id', m.mutual_id, 'open_request_id', m.open_id,
                              'cooldown_until', m.cooldown_until)
           order by m.mutual_id), '[]'::jsonb)
    into v_mutuals
  from (
    select r.mutual_id,
           (array_agg(o.id order by o.created_at desc) filter (where o.id is not null))[1] as open_id,
           case when max(r.created_at) > now() - interval '12 hours'
                then max(r.created_at) + interval '12 hours' end as cooldown_until
    from public.intro_requests r
    left join private.open_asks(v_me) o on o.id = r.id
    where r.requester_id = v_me
      and r.created_at > now() - private.request_ttl()
    group by r.mutual_id
  ) m
  where m.open_id is not null or m.cooldown_until is not null;

  return jsonb_build_object(
    'open_count', v_open,
    'open_limit', 5,
    'daily_count', v_daily,
    'daily_limit', 10,
    'daily_free_at', v_free,
    'mutuals', v_mutuals);
end;
$$;

-- ===========================================================================================
-- Three answers
-- ===========================================================================================

-- Whom I can introduce: everyone I have met, as get_network() lists them, without the asker and
-- without those I picked for this ask already. The best matches first (who holds more of the ask's
-- tags, then who shares more with its words), then by how recently we were in touch. The words
-- always count: a tag that only one person holds is not named to the asker (private.find_help), so
-- their ask cannot carry it. `match` says whether their tags fit, `note` is my own private line. Nothing says
-- why someone may not work out, and nobody is left out for it: a gap in this list would tell me
-- who knows or blocks whom.
create or replace function public.get_vouch_candidates(p_request uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_requester uuid;
  v_tags text[];
  v_lexemes text[];
begin
  select r.requester_id, r.tags, private.ask_lexemes(r.message)
    into v_requester, v_tags, v_lexemes
  from public.intro_requests r
  where r.id = p_request
    and r.mutual_id = v_me
    and (r.status = 'pending_vouch' or r.vouched_at is not null)
    and now() < r.created_at + private.answer_ttl()
    and (select count(*) from public.intro_targets t where t.request_id = r.id) < 3
    and not exists (select 1 from public.blocks b
                    where b.blocker_id = v_me and b.blocked_id = r.requester_id);
  if v_requester is null then
    perform private.refuse_answer(v_me, p_request, true);
  end if;

  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', x.id, 'first_name', x.first_name, 'avatar', x.avatar,
               'tags', to_jsonb(x.tags), 'matched_tags', to_jsonb(x.hits),
               'match', cardinality(x.hits) > 0, 'note', x.note)
             order by x.exact desc, cardinality(x.hits) desc, x.last_activity_at desc, x.id)
    from (
      select p.id, p.first_name, p.avatar, p.tags, c.last_activity_at, k.body as note,
             private.tag_hits(p.tags, v_tags, v_lexemes) as hits,
             (select count(*) from unnest(p.tags) as u(tag) where u.tag = any (v_tags)) as exact
      from public.connections c
      join public.profiles p on p.id = c.user_b
      left join public.connection_notes k on k.owner_id = c.user_a and k.contact_id = c.user_b
      where c.user_a = v_me
        and c.kind = 'met'
        and c.user_b <> v_requester
        and not private.blocked_either(v_me, c.user_b)
        and not exists (select 1 from public.intro_targets t
                        where t.request_id = p_request and t.target_id = c.user_b)
    ) as x
  ), '[]'::jsonb);
end;
$$;

-- Introduce one to three people: [{"target": uuid, "note": "1 to 500 characters"}]. Until day 4 I
-- can add more, three in all. Someone from my list is always taken. When they must not hear of it
-- the pick is `held`, and I read the same as for someone who stays silent.
create or replace function public.submit_vouch(p_request uuid, p_targets jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_requester uuid;
  v_item jsonb;
  v_target uuid;
  v_note text;
  v_targets uuid[] := '{}';
  v_notes text[] := '{}';
  v_open boolean;
begin
  if p_targets is null
     or jsonb_typeof(p_targets) <> 'array'
     or jsonb_array_length(p_targets) not between 1 and 3 then
    raise exception 'invalid_input';
  end if;
  for v_item in select e.value from jsonb_array_elements(p_targets) as e(value) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'target') is distinct from 'string'
       or jsonb_typeof(v_item -> 'note') is distinct from 'string'
       or (v_item ->> 'target') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'invalid_input';
    end if;
    v_target := (v_item ->> 'target')::uuid;
    v_note := private.trim_space(v_item ->> 'note');
    if char_length(v_note) not between 1 and 500 or v_target = any (v_targets) then
      raise exception 'invalid_input';
    end if;
    v_targets := v_targets || v_target;
    v_notes := v_notes || v_note;
  end loop;
  v_me := private.require_profile();

  select r.requester_id into v_requester
  from public.intro_requests r
  where r.id = p_request and r.mutual_id = v_me;
  if v_requester is null
     or v_me = any (v_targets)
     or v_requester = any (v_targets)
     or not private.hold_pairs(array_fill(v_me, array[cardinality(v_targets)]) || array_fill(v_requester, array[cardinality(v_targets)]),
                               v_targets || v_targets) then
    raise exception 'not_allowed';
  end if;

  -- Only someone I have met. Before the clock, so a late pick reads the same for an account that
  -- is gone and for someone who blocked me.
  if exists (select 1 from unnest(v_targets) as x (target)
             where private.blocked_either(v_me, x.target)
                or not exists (select 1 from public.connections c
                               where c.user_a = v_me and c.user_b = x.target and c.kind = 'met')) then
    raise exception 'not_allowed';
  end if;

  perform 1 from public.intro_requests r where r.id = p_request for update;

  -- Picked before: most likely this very vouch, sent again.
  if exists (select 1 from public.intro_targets t
             where t.request_id = p_request and t.target_id = any (v_targets)) then
    raise exception 'not_allowed';
  end if;

  -- Still mine to answer? After a vouch this must not depend on how the ask went on.
  select r.status in ('pending_vouch', 'vouched', 'accepted') into v_open
  from public.intro_requests r
  where r.id = p_request
    and (r.status = 'pending_vouch' or r.vouched_at is not null)
    and now() < r.created_at + private.answer_ttl()
    and not exists (select 1 from public.blocks b where b.blocker_id = v_me and b.blocked_id = v_requester);
  if v_open is null then
    perform private.refuse_answer(v_me, p_request, true);
  end if;

  if (select count(*) from public.intro_targets t where t.request_id = p_request) + cardinality(v_targets) > 3 then
    raise exception 'not_allowed';
  end if;

  update public.intro_requests r
     set status = 'vouched', vouched_at = now()
   where r.id = p_request and r.status = 'pending_vouch';

  insert into public.intro_targets (request_id, target_id, pick, vouch_note, status)
  select p_request, x.target, free.pick, x.note,
         case when v_open
                   and private.met_both(v_me, x.target)
                   and private.met_both(v_me, v_requester)
                   and not private.blocked_either(x.target, v_requester)
              then 'pending' else 'held' end
  from unnest(v_targets, v_notes) with ordinality as x (target, note, ord)
  join (select g.pick, row_number() over (order by g.pick) as ord
        from generate_series(1, 3) as g (pick)
        where not exists (select 1 from public.intro_targets t
                          where t.request_id = p_request and t.pick = g.pick)) as free
    on free.ord = x.ord;

  insert into public.notifications (user_id, kind, request_id)
  select t.target_id, 'intro_vouched', p_request
  from public.intro_targets t
  where t.request_id = p_request and t.target_id = any (v_targets) and t.status = 'pending'
  order by t.pick;
end;
$$;

-- "I can help": the ask ends as helped and our direct chat opens with the asker's words at the
-- top, then my own line (p_note: up to 500 characters, or empty). Only before a vouch.
-- Returns { conversation_id }.
create function public.help_directly(p_request uuid, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.trim_space(coalesce(p_note, ''));
  v_me uuid;
  v_requester uuid;
  v_message text;
  v_conversation uuid;
  v_told bigint;
  v_line bigint;
begin
  if char_length(v_note) > 500 then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  select r.requester_id, r.message into v_requester, v_message
  from public.intro_requests r
  where r.id = p_request and r.mutual_id = v_me;
  if v_requester is null or not private.hold_pairs(array[v_me], array[v_requester]) then
    raise exception 'not_allowed';
  end if;

  update public.intro_requests r
     set status = 'helped', closed_at = now()
   where r.id = p_request
     and r.status = 'pending_vouch'
     and now() < r.created_at + private.answer_ttl()
     and private.met_both(v_me, v_requester)
     and not private.blocked_either(v_me, v_requester);
  if not found then
    perform private.refuse_answer(v_me, p_request);
  end if;

  v_conversation := public.open_direct_chat(v_requester);

  -- I have read the ask, so the copy is not news to me. Something else unread stays unread, by the
  -- rule of get_chats(): also an ask of mine that they helped with.
  update public.conversation_members cm
     set read_at = greatest(cm.read_at, now())
   where cm.conversation_id = v_conversation
     and cm.user_id = v_me
     and not exists (
       select 1 from public.messages m
       where m.conversation_id = v_conversation
         and (m.sender_id is distinct from v_me or m.kind = 'intro')
         and m.created_at > greatest(cm.read_at, cm.hidden_before, '-infinity'::timestamptz)
         and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at));

  -- Kind intro: words from an introduction. Never pushed, not counted as something they sent, and
  -- new to them until they open the chat (get_chats).
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conversation, v_requester, 'intro', v_message);

  insert into public.notifications (user_id, kind, request_id, conversation_id)
  values (v_requester, 'intro_helped', p_request, v_conversation)
  returning id into v_told;

  if v_note <> '' then
    insert into public.messages (conversation_id, sender_id, kind, body)
    values (v_conversation, v_me, 'text', v_note)
    returning id into v_line;
    -- One push for both: the one that says what this is.
    delete from private.push_outbox o
     where o.message_id = v_line
       and exists (select 1 from private.push_outbox t
                   where t.notification_id = v_told and t.token = o.token);
  end if;

  return jsonb_build_object('conversation_id', v_conversation);
end;
$$;

-- "Pass". The asker reads waiting until day 7, as for silence.
create or replace function public.pass_on_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  update public.intro_requests r
     set status = 'closed',
         close_reason = 'passed',
         closed_by = v_me,
         closed_at = now()
   where r.id = p_request
     and r.mutual_id = v_me
     and r.status = 'pending_vouch'
     and now() < r.created_at + private.answer_ttl();

  if not found then
    perform private.refuse_answer(v_me, p_request);
  end if;
end;
$$;

-- A target's answer. A no changes nothing for anyone else. Two people who are connected already
-- just get the chat; if one of them had removed the other, they have each other again.
create or replace function public.respond_to_intro(p_request uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_requester uuid;
  v_mutual uuid;
  v_note text;
  v_conversation uuid;
  v_mutual_name text;
begin
  if p_accept is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  select r.requester_id, r.mutual_id into v_requester, v_mutual
  from public.intro_targets t
  join public.intro_requests r on r.id = t.request_id
  where t.request_id = p_request and t.target_id = v_me and t.status <> 'held';
  if v_requester is null
     or (p_accept and not private.hold_pairs(array[v_requester, v_requester, v_mutual],
                                             array[v_mutual, v_me, v_me])) then
    raise exception 'not_allowed';
  end if;

  -- The request row is locked so two targets who answer at once come one after the other.
  perform 1
  from public.intro_requests r
  where r.id = p_request
    and r.status in ('vouched', 'accepted')
    and now() < r.created_at + private.request_ttl()
  for update;
  if found then
    select t.vouch_note into v_note
    from public.intro_targets t
    where t.request_id = p_request and t.target_id = v_me and t.status = 'pending'
    for update;
  end if;
  if v_note is null then
    perform private.refuse_answer(v_me, p_request);
  end if;

  if not p_accept then
    perform private.close_target(p_request, v_me, 'ignored', v_me, null);
    return jsonb_build_object('conversation_id', null);
  end if;

  -- A block between any two of the three ends every path (security requirement 3).
  -- block_user() already closes such rows; this is the second lock on the door.
  if private.blocked_either(v_requester, v_mutual)
     or private.blocked_either(v_requester, v_me)
     or private.blocked_either(v_mutual, v_me) then
    perform private.refuse_answer(v_me, p_request);
  end if;

  insert into public.connections (user_a, user_b, kind, introduced_by, created_at)
  select c.user_b, c.user_a, c.kind, c.introduced_by, c.created_at
  from public.connections c
  where (c.user_a = v_requester and c.user_b = v_me) or (c.user_a = v_me and c.user_b = v_requester)
  on conflict (user_a, user_b) do nothing;
  if not private.connected_either(v_requester, v_me) then
    insert into public.connections (user_a, user_b, kind, introduced_by)
    values (v_requester, v_me, 'introduced', v_mutual),
           (v_me, v_requester, 'introduced', v_mutual)
    on conflict (user_a, user_b) do nothing;
  end if;

  insert into public.conversations (kind, request_id)
  values ('intro', p_request)
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation, v_requester, 'requester'),
         (v_conversation, v_mutual, 'introducer'),
         (v_conversation, v_me, 'target');

  select p.first_name into v_mutual_name from public.profiles p where p.id = v_mutual;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conversation, null, 'system',
          v_mutual_name || ' introduced you. Everyone here can see this chat.');
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conversation, v_mutual, 'intro', v_note);

  update public.intro_targets t
     set status = 'accepted', answered_at = now(), conversation_id = v_conversation
   where t.request_id = p_request and t.target_id = v_me;
  update public.intro_requests r
     set status = 'accepted', closed_at = now()
   where r.id = p_request and r.status = 'vouched';

  insert into public.notifications (user_id, kind, request_id, conversation_id)
  values (v_requester, 'intro_accepted', p_request, v_conversation),
         (v_mutual, 'intro_opened', p_request, v_conversation);

  return jsonb_build_object('conversation_id', v_conversation);
end;
$$;

drop function private.vouch_eligible(uuid, uuid, uuid);

-- ===========================================================================================
-- One reminder
-- ===========================================================================================

-- The app says which time zone the phone is in: an IANA name ("Europe/Berlin").
create function public.set_time_zone(p_zone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if p_zone is null or char_length(p_zone) > 64 or p_zone !~ '^[A-Za-z]{2,}([/_+-][A-Za-z0-9]+)*$' then
    raise exception 'invalid_input';
  end if;
  begin
    perform now() at time zone p_zone;
  exception when invalid_parameter_value then
    raise exception 'invalid_input';
  end;
  update public.profiles p set time_zone = p_zone where p.id = v_me and p.time_zone <> p_zone;
end;
$$;

-- The hour of the day there. A zone the server no longer knows counts as UTC.
create function private.local_hour(p_zone text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return extract(hour from now() at time zone p_zone);
exception when invalid_parameter_value then
  return extract(hour from now() at time zone 'UTC');
end;
$$;

-- Once per ask, to the person who can still answer it, in the last 24 hours of their own time and
-- between 9 and 20 where they are. Never to the asker, and not while reminders are off or paused.
create function private.send_answer_reminders()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, request_id)
  select h.user_id, 'answer_reminder', h.request_id
  from (
    select r.mutual_id as user_id, r.id as request_id
    from public.intro_requests r
    where r.status = 'pending_vouch'
      and r.created_at > now() - private.answer_ttl()
      and r.created_at <= now() - private.answer_ttl() + interval '24 hours'
    union all
    select t.target_id, r.id
    from public.intro_requests r
    join public.intro_targets t on t.request_id = r.id and t.status = 'pending'
    where r.created_at > now() - private.request_ttl()
      and r.created_at <= now() - private.request_ttl() + interval '24 hours'
  ) h
  join public.profiles p on p.id = h.user_id
  left join private.notification_settings s on s.user_id = h.user_id
  where coalesce(s.reminders, true)
    and (s.paused_until is null or s.paused_until <= now())
    and not private.is_suspended(h.user_id)
    and private.local_hour(p.time_zone) between 9 and 19
  on conflict (request_id, user_id) where kind = 'answer_reminder' do nothing;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-answer-reminders', '4-59/15 * * * *', 'select private.send_answer_reminders()');
  end if;
end;
$$;

-- ===========================================================================================
-- Small changes in functions that other migrations own
-- ===========================================================================================

-- A pattern that is there exactly once, and what takes its place.
do $$
declare
  v_change record;
  v_body text;
begin
  for v_change in
    select x.fn, x.pattern, x.new
    from (values
      -- A reminder leaves only while there is still something to answer.
      ('private.push_allowed(uuid, bigint, bigint)',
       '(t\.request_id = n\.request_id and t\.target_id = p_user and t\.status = ''pending''\))',
       E'\\1
            when ''answer_reminder'' then exists (
              select 1 from public.intro_requests r
              where r.id = n.request_id
                and ((r.mutual_id = p_user and r.status = ''pending_vouch''
                      and now() < r.created_at + private.answer_ttl())
                     or (now() < r.created_at + private.request_ttl()
                         and exists (select 1 from public.intro_targets t
                                     where t.request_id = r.id and t.target_id = p_user
                                       and t.status = ''pending''))))'),
      ('public.export_my_data()',
       'case when r\.status = ''accepted'' then ''accepted'' else ''closed'' end\),',
       E'case when r.status in (''accepted'', ''helped'') then ''accepted'' else ''closed'' end),
                 ''helped'', r.status = ''helped'','),
      ('public.export_my_data()', '(''tour_done_at'', p\.tour_done_at,)',
       E'\\1\n               ''time_zone'', p.time_zone,'),
      -- The two people first, then their rows, as everywhere: with someone who is deleting their
      -- account it would otherwise end in a deadlock.
      ('public.remove_connection(uuid, boolean)',
       '(delete from public\.connections c where c\.user_a = v_me and c\.user_b = p_contact;)',
       E'if not private.lock_pair(v_me, p_contact) then
    raise exception ''not_allowed'';
  end if;

  \\1')
    ) as x (fn, pattern, new)
  loop
    v_body := pg_get_functiondef(v_change.fn::regprocedure);
    if regexp_count(v_body, v_change.pattern) <> 1 then
      raise exception 'asking: % does not hold % exactly once', v_change.fn, v_change.pattern;
    end if;
    execute regexp_replace(v_body, v_change.pattern, v_change.new);
  end loop;
end;
$$;

-- ===========================================================================================
-- Grants
-- ===========================================================================================

revoke all on function
  private.answer_ttl(),
  private.open_for_requester(text, timestamptz, timestamptz),
  private.open_asks(uuid),
  private.hold_pairs(uuid[], uuid[]),
  private.hold_people(uuid),
  private.refuse_answer(uuid, uuid, boolean),
  private.direct_chat(uuid, uuid),
  private.intro_chat(uuid, uuid),
  private.local_hour(text),
  private.send_answer_reminders(),
  public.help_directly(uuid, text),
  public.set_time_zone(text)
from public, anon, authenticated, service_role;

grant execute on function
  public.help_directly(uuid, text),
  public.set_time_zone(text)
to authenticated;
