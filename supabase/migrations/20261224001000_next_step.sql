-- A reason to come back: asks that are kept, and one next step.
--
-- 1. keep_ask(), get_kept_asks(), drop_ask()   words I keep for 60 days, 5 at most, seen by me alone
-- 2. private.check_kept_asks()                 looks once a day, for each, who newly fits
--    private.tell_kept_asks()                  tells it one to three days later (kind ask_found)
-- 3. get_next_step(), dismiss_step()           the one card on Network, checked at every call
-- 4. Pushes, the data download and the notification shape know about it.
--
-- What a kept ask may say. Someone who fits is a contact of mine whose tags match, or one who has
-- met a person whose tags match: what search_network() shows me at any moment. Only that contact's
-- id is stored, never why, how many, or anyone I have not met. The delay is random so that a line
-- about Sam does not say whom Sam met last night, and until it is over nothing shows the find: not
-- get_kept_asks(), not the next step, not the download. Who fitted when I kept the ask is known to
-- me from the search, so nobody tells me.
--
-- Changed in place, in whatever they are by now: push_allowed, export_my_data and
-- notifications_shape_check.

-- ===========================================================================================
-- Tables. Reached only through the functions below.
-- ===========================================================================================

create table public.kept_asks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  -- When the daily look was last at it.
  checked_at timestamptz not null default now(),
  constraint kept_asks_message_check check (char_length(message) between 1 and 500),
  constraint kept_asks_tags_check check (private.tags_valid(tags))
);
create index kept_asks_user_idx on public.kept_asks (user_id, created_at);
create index kept_asks_created_idx on public.kept_asks (created_at);
create index kept_asks_checked_idx on public.kept_asks (checked_at);

create trigger kept_asks_check_text before insert or update of message on public.kept_asks
  for each row execute function private.check_text('text', 'message');
create trigger kept_asks_check_labels before insert or update of tags on public.kept_asks
  for each row execute function private.check_text('labels', 'tags');

-- A contact who fits a kept ask. It goes with the ask and with my connection to them, so a removal,
-- a block and a deleted account take it along.
create table public.kept_ask_finds (
  id uuid primary key default gen_random_uuid(),
  ask_id uuid not null references public.kept_asks (id) on delete cascade,
  owner_id uuid not null,
  contact_id uuid not null,
  -- Null: they fitted when I kept the ask, so there is nothing to tell.
  due_at timestamptz,
  told_at timestamptz,
  constraint kept_ask_finds_once unique (ask_id, contact_id),
  constraint kept_ask_finds_connection_fkey foreign key (owner_id, contact_id)
    references public.connections (user_a, user_b) on delete cascade,
  constraint kept_ask_finds_told_check check (told_at is null or due_at is not null)
);
create index kept_ask_finds_connection_idx on public.kept_ask_finds (owner_id, contact_id);
create index kept_ask_finds_due_idx on public.kept_ask_finds (owner_id, due_at)
  where told_at is null and due_at is not null;

-- A closed card. The reason stays closed, on every phone; the person can come back in another one.
create table public.step_dismissals (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  -- What the card was about: an id, or a day for the people I met.
  ref text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, kind, ref),
  constraint step_dismissals_kind_check check (
    kind in ('link_ask', 'answer_ask', 'answer_offer', 'opened', 'ask_found', 'met', 'thanks')),
  constraint step_dismissals_ref_check check (char_length(ref) between 1 and 36)
);
create index step_dismissals_at_idx on public.step_dismissals (dismissed_at);

alter table public.kept_asks enable row level security;
alter table public.kept_ask_finds enable row level security;
alter table public.step_dismissals enable row level security;
revoke all on public.kept_asks, public.kept_ask_finds, public.step_dismissals
  from public, anon, authenticated, service_role;

-- "At most one a day" looks here.
create index notifications_ask_found_idx on public.notifications (user_id, created_at)
  where kind = 'ask_found';

-- ===========================================================================================
-- Small rules
-- ===========================================================================================

create function private.keep_ttl()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '60 days' $$;

-- Someone a card may be about: in my network, no block either way, not suspended. Null otherwise.
create function private.step_person(p_me uuid, p_other uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.person(p_other)
  where exists (select 1 from public.connections c where c.user_a = p_me and c.user_b = p_other)
    and not private.blocked_either(p_me, p_other)
    and not private.is_suspended(p_other);
$$;

-- Who fits these words now: a contact with a matching tag (direct), or one who can introduce me to
-- someone with one. A suspended contact is still in my network, so the search shows them too.
create function private.ask_fits(p_user uuid, p_tags text[], p_message text)
returns table (contact_id uuid, direct boolean, suspended boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with found as materialized (select private.find_help(p_user, p_tags, p_message) as r)
  select (d.item ->> 'id')::uuid, true, (d.item ->> 'suspended')::boolean
  from found cross join lateral jsonb_array_elements(found.r -> 'direct') as d (item)
  union all
  select (t.item ->> 'id')::uuid, false, false
  from found cross join lateral jsonb_array_elements(found.r -> 'through') as t (item)
  where not exists (
    select 1 from jsonb_array_elements(found.r -> 'direct') as d (item)
    where d.item ->> 'id' = t.item ->> 'id');
$$;

-- Of these finds of mine, the ones that still hold. Each ask is searched once.
create function private.finds_that_fit(p_user uuid, p_finds uuid[])
returns table (id uuid, ask_id uuid, contact_id uuid, direct boolean, told_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as materialized (
    select f.id, f.ask_id, f.contact_id, f.told_at, k.message, k.tags
    from public.kept_ask_finds f
    join public.kept_asks k on k.id = f.ask_id
    where f.id = any (p_finds) and k.user_id = p_user and k.created_at > now() - private.keep_ttl()
  ),
  fits as materialized (
    select a.ask_id, h.contact_id, h.direct
    from (select distinct m.ask_id, m.message, m.tags from mine m) a
    cross join lateral private.ask_fits(p_user, a.tags, a.message) h
    where not h.suspended
  )
  select m.id, m.ask_id, m.contact_id, h.direct, m.told_at
  from mine m
  join fits h on h.ask_id = m.ask_id and h.contact_id = m.contact_id;
$$;

create function private.asked_lately(p_user uuid, p_contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.intro_requests r
    where r.requester_id = p_user and r.mutual_id = p_contact and r.created_at > now() - interval '7 days');
$$;

-- For the push, which may leave later: I was told about them, the ask is still kept, and I have
-- not asked them since.
create function private.told_find_stands(p_user uuid, p_contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.kept_ask_finds f
    join public.kept_asks k on k.id = f.ask_id
    where f.owner_id = p_user and f.contact_id = p_contact and f.told_at is not null
      and k.created_at > now() - private.keep_ttl())
    and not private.asked_lately(p_user, p_contact);
$$;

-- The day before today where this person is.
create function private.yesterday(
  p_zone text, out day date, out starts_at timestamptz, out ends_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  day := (now() at time zone p_zone)::date - 1;
  starts_at := day::timestamp at time zone p_zone;
  ends_at := (day + 1)::timestamp at time zone p_zone;
exception when invalid_parameter_value then
  day := (now() at time zone 'UTC')::date - 1;
  starts_at := day::timestamp at time zone 'UTC';
  ends_at := (day + 1)::timestamp at time zone 'UTC';
end;
$$;

-- ===========================================================================================
-- 1. Kept asks
-- ===========================================================================================

-- Keeps the words and returns their id. The same words and tags again are the same ask.
create function public.keep_ask(p_message text, p_tags text[] default '{}')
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
  v_fits uuid[];
begin
  if char_length(v_message) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_tags := private.normalize_tags(coalesce(p_tags, '{}'));
  v_me := private.require_profile();

  -- One at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:kept-asks:' || v_me::text, 0));

  select k.id into v_id
  from public.kept_asks k
  where k.user_id = v_me
    and k.created_at > now() - private.keep_ttl()
    and k.message = v_message
    and k.tags @> v_tags
    and k.tags <@ v_tags
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  if (select count(*) from public.kept_asks k
      where k.user_id = v_me and k.created_at > now() - private.keep_ttl()) >= 5 then
    raise exception 'ask_open_limit';
  end if;

  insert into public.kept_asks (user_id, message, tags)
  values (v_me, v_message, v_tags)
  returning id into v_id;

  -- Whoever fits today is what I have just seen: nothing to tell. A row that is being deleted at
  -- this moment is left out instead of waited for, here and in the jobs below.
  v_fits := array(select h.contact_id from private.ask_fits(v_me, v_tags, v_message) h);
  insert into public.kept_ask_finds (ask_id, owner_id, contact_id)
  select v_id, h.user_a, h.user_b
  from (
    select c.user_a, c.user_b
    from public.connections c
    where c.user_a = v_me and c.user_b = any (v_fits)
    order by c.user_b
    for key share skip locked
  ) as h;

  return v_id;
end;
$$;

-- Mine, newest first. found: the contacts I was told about who still fit, most recent first.
create function public.get_kept_asks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_told uuid[] := array(
    select f.id from public.kept_ask_finds f where f.owner_id = v_me and f.told_at is not null);
begin
  return coalesce((
    with found as materialized (
      select h.ask_id, h.direct, h.told_at, h.id, private.step_person(v_me, h.contact_id) as person
      from private.finds_that_fit(v_me, v_told) h
      where cardinality(v_told) > 0
    )
    select jsonb_agg(
             jsonb_build_object(
               'id', k.id, 'message', k.message, 'tags', to_jsonb(k.tags),
               'kept_at', k.created_at, 'closes_at', k.created_at + private.keep_ttl(),
               'found', (
                 select coalesce(jsonb_agg(
                          jsonb_build_object('person', f.person, 'direct', f.direct, 'told_at', f.told_at)
                          order by f.told_at desc, f.id), '[]'::jsonb)
                 from found f
                 where f.ask_id = k.id and f.person is not null))
             order by k.created_at desc, k.id)
    from public.kept_asks k
    where k.user_id = v_me and k.created_at > now() - private.keep_ttl()
  ), '[]'::jsonb);
end;
$$;

-- Stops keeping it. Silent for anything that is not mine, or is gone already.
create function public.drop_ask(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  delete from public.kept_asks k where k.id = p_id and k.user_id = v_me;
end;
$$;

-- ===========================================================================================
-- 2. The two jobs. What they write stays locked until they end, and a person who deletes their
--    account waits for that. So each stops after two seconds and goes on at its next run, and
--    neither ever waits for a row: one that somebody else holds is for the next run too. (Two that
--    wait for each other would end in an error for whoever is deleting their account.)
-- ===========================================================================================

-- Looks at every ask that was last looked at a day ago or more. A find that no longer holds and
-- was not told goes, so that the next one starts its own delay.
create function private.check_kept_asks()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until constant timestamptz := clock_timestamp() + interval '2 seconds';
  v_ask record;
  v_fits uuid[];
begin
  -- The finds first: with a find that somebody holds, the ask stays for the next run.
  delete from public.kept_ask_finds f
   where f.id in (
     select o.id
     from public.kept_ask_finds o
     join public.kept_asks k on k.id = o.ask_id
     where k.created_at <= now() - private.keep_ttl()
     for update skip locked);
  delete from public.kept_asks k
   where k.id in (
     select o.id from public.kept_asks o
     where o.created_at <= now() - private.keep_ttl()
       and not exists (select 1 from public.kept_ask_finds f where f.ask_id = o.id)
     for update skip locked);
  delete from public.step_dismissals d
   where (d.user_id, d.kind, d.ref) in (
     select o.user_id, o.kind, o.ref from public.step_dismissals o
     where o.dismissed_at <= now() - interval '90 days'
     for update skip locked);

  for v_ask in
    select k.id, k.user_id, k.message, k.tags
    from public.kept_asks k
    where k.checked_at <= now() - interval '1 day'
    order by k.checked_at
    limit 200
  loop
    exit when clock_timestamp() > v_until;
    begin
      perform 1 from public.kept_asks k
        where k.id = v_ask.id and k.checked_at <= now() - interval '1 day'
        for no key update skip locked;
      continue when not found;
      update public.kept_asks k set checked_at = now() where k.id = v_ask.id;
      continue when private.is_suspended(v_ask.user_id);

      -- Their own tags stay hidden while staff has suspended them: found once that is over.
      v_fits := array(
        select h.contact_id from private.ask_fits(v_ask.user_id, v_ask.tags, v_ask.message) h
        where not h.suspended);

      delete from public.kept_ask_finds f
       where f.id in (
         select o.id from public.kept_ask_finds o
         where o.ask_id = v_ask.id and o.due_at is not null and o.told_at is null
           and o.contact_id <> all (v_fits)
         for update skip locked);

      -- It came true at some moment of the last day, so it is told one to three days after that.
      insert into public.kept_ask_finds (ask_id, owner_id, contact_id, due_at)
      select v_ask.id, h.user_a, h.user_b, now() + interval '1 day' + random() * interval '1 day'
      from (
        select c.user_a, c.user_b
        from public.connections c
        where c.user_a = v_ask.user_id and c.user_b = any (v_fits)
          and not private.asked_lately(c.user_a, c.user_b)
        order by c.user_b
        for key share skip locked
      ) as h
      on conflict (ask_id, contact_id) do nothing;
    exception when others then
      raise log 'meshfolk kept asks: one was not looked at (%)', sqlstate;
    end;
  end loop;
end;
$$;

-- Tells what is due: one contact a day at most to one person, by day where they are, and never
-- about someone they asked in the last 7 days (that find waits). The switches for reminders and for
-- a break decide about the push (push_allowed); the card in the app is there either way.
create function private.tell_kept_asks()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until constant timestamptz := clock_timestamp() + interval '2 seconds';
  v_owner uuid;
  v_contact uuid;
  v_here integer;
  v_same uuid[];
  v_hold uuid[];
begin
  -- Two runs at once would tell two things on one day.
  if not pg_try_advisory_xact_lock(hashtextextended('meshfolk:tell-kept-asks', 0)) then
    return;
  end if;

  -- Person by person: however much waits for one of them, it keeps nobody else waiting. In no
  -- order, so that nobody stands behind the same people at every run.
  for v_owner in
    select d.owner_id
    from (
      select distinct f.owner_id from public.kept_ask_finds f
      where f.told_at is null and f.due_at <= now()
    ) as d
    join public.profiles p on p.id = d.owner_id
    where not exists (
        select 1 from public.notifications n
        where n.user_id = d.owner_id and n.kind = 'ask_found' and n.created_at > now() - interval '1 day')
      and private.local_hour(p.time_zone) between 9 and 19
      -- p.id: of d.owner_id it would be asked for every find that waits.
      and not private.is_suspended(p.id)
    order by random()
  loop
    exit when clock_timestamp() > v_until;
    begin
      -- Whoever waits longest, and the next one when that is over or has to wait on.
      for v_contact in
        select f.contact_id
        from public.kept_ask_finds f
        where f.owner_id = v_owner and f.told_at is null and f.due_at <= now()
        group by f.contact_id
        order by min(f.due_at), f.contact_id
      loop
        exit when clock_timestamp() > v_until;
        continue when private.asked_lately(v_owner, v_contact)
          or private.step_person(v_owner, v_contact) is null;
        perform 1 from public.profiles p
          where p.id in (v_owner, v_contact)
          for key share skip locked;
        get diagnostics v_here = row_count;
        continue when v_here < 2;

        -- One line for everything they fit by now. What no longer holds goes, as in the look.
        v_same := array(
          select f.id from public.kept_ask_finds f
          where f.owner_id = v_owner and f.contact_id = v_contact
            and f.told_at is null and f.due_at <= now()
          for update skip locked);
        v_hold := array(select h.id from private.finds_that_fit(v_owner, v_same) h);
        delete from public.kept_ask_finds f where f.id = any (v_same) and f.id <> all (v_hold);
        if cardinality(v_hold) > 0 then
          update public.kept_ask_finds f set told_at = now() where f.id = any (v_hold);
          insert into public.notifications (user_id, kind, actor_id)
          values (v_owner, 'ask_found', v_contact);
          exit;
        end if;
      end loop;
    exception when others then
      raise log 'meshfolk kept asks: one was not told (%)', sqlstate;
    end;
  end loop;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-kept-asks-check', '2-59/5 * * * *', 'select private.check_kept_asks()');
    perform cron.schedule('meshfolk-kept-asks-tell', '9-59/15 * * * *', 'select private.tell_kept_asks()');
  end if;
end;
$$;

-- ===========================================================================================
-- 3. One next step
-- ===========================================================================================

-- The first of these that is true now and that I have not closed, or null:
--   link_ask      someone scanned my code and waits for my yes. ref: the ask in get_link_asks().
--                 No id of theirs, as there.
--   answer_ask    someone asks me for an introduction. ref: the request
--   answer_offer  someone wants to introduce me. ref: the request, or without a request_id the
--                 introduction in get_inbox_introductions(). Both kinds together, by time left.
--   opened        an introduction opened in the last 14 days and I have not written. ref: the chat
--   ask_found     a kept ask found someone, told in the last 14 days, and I have not written to
--                 them or asked them since. ref: the find
--   met           the people I met yesterday, where I am, without a line of mine about them or a
--                 message to them since. ref: that day
--   thanks        tell the introducer how it went (get_open_thanks(), ask_now). ref: the chat
-- Nobody blocked, removed or suspended, and no number and no word of an ask: the app has the words.
create function public.get_next_step()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_step jsonb;
  v_finds uuid[];
  v_find record;
  v_asks uuid[] := '{}';
  v_fits jsonb := '{}';
  v_day record;
  v_written uuid[];
begin
  select jsonb_build_object(
           'kind', 'link_ask', 'ref', a.item ->> 'id',
           'person', jsonb_build_object('first_name', a.item -> 'first_name', 'avatar', a.item -> 'avatar'))
    into v_step
  from jsonb_array_elements(public.get_link_asks()) as a (item)
  where not exists (
    select 1 from public.step_dismissals d
    where d.user_id = v_me and d.kind = 'link_ask' and d.ref = a.item ->> 'id')
  order by (a.item ->> 'asked_at')::timestamptz, a.item ->> 'id'
  limit 1;
  if v_step is not null then return v_step; end if;

  select jsonb_build_object('kind', w.kind, 'ref', w.id, 'request_id', w.request_id, 'person', p.person)
    into v_step
  from (
    select 'answer_ask' as kind, r.id, r.requester_id as person_id, r.id as request_id,
           r.created_at + private.answer_ttl() as answer_by
    from public.intro_requests r
    where r.mutual_id = v_me and r.status = 'pending_vouch' and r.created_at > now() - private.answer_ttl()
    union all
    select 'answer_offer', r.id, r.mutual_id, r.id, r.created_at + private.request_ttl()
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.target_id = v_me and t.status = 'pending' and r.created_at > now() - private.request_ttl()
      and not private.blocked_either(v_me, r.requester_id)
    union all
    select 'answer_offer', i.id, i.introducer_id, null, i.created_at + private.request_ttl()
    from public.introduction_sides s
    join public.introductions i on i.id = s.introduction_id
    where s.person_id = v_me and s.answer is null and s.created_at > now() - private.request_ttl()
      and private.introduction_waits_for(v_me, i.id)
  ) as w
  cross join lateral (select private.step_person(v_me, w.person_id) as person) as p
  where p.person is not null
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = w.kind and d.ref = w.id::text)
  order by w.answer_by, w.id
  limit 1;
  if v_step is not null then return v_step; end if;

  select jsonb_build_object(
           'kind', 'opened', 'ref', c.id, 'conversation_id', c.id, 'person', p.person,
           'other', private.step_person(v_me, private.introducer_of(v_me, c.id)))
    into v_step
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id and c.kind = 'intro'
  join public.conversation_members o
    on o.conversation_id = c.id and o.user_id <> v_me and o.role in ('requester', 'target') and o.left_at is null
  cross join lateral (select private.step_person(v_me, o.user_id) as person) as p
  where me.user_id = v_me
    and me.role in ('requester', 'target')
    and me.left_at is null
    and me.removed_at is null
    and c.created_at > now() - interval '14 days'
    and p.person is not null
    and not exists (
      select 1 from public.messages m
      where m.conversation_id in (c.id, private.direct_chat(v_me, o.user_id))
        and m.sender_id = v_me and m.kind = 'text' and m.created_at >= c.created_at)
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = 'opened' and d.ref = c.id::text)
  order by c.created_at desc, c.id
  limit 1;
  if v_step is not null then return v_step; end if;

  v_finds := array(
    select f.id
    from public.kept_ask_finds f
    where f.owner_id = v_me
      and f.told_at > now() - interval '14 days'
      and private.step_person(v_me, f.contact_id) is not null
      and not private.asked_lately(v_me, f.contact_id)
      and not exists (
        select 1 from public.intro_requests r
        where r.requester_id = v_me and r.mutual_id = f.contact_id and r.created_at >= f.told_at)
      and not exists (
        select 1 from public.messages m
        where m.conversation_id = private.direct_chat(v_me, f.contact_id)
          and m.sender_id = v_me and m.kind = 'text' and m.created_at >= f.told_at)
      and not exists (
        select 1 from public.step_dismissals d
        where d.user_id = v_me and d.kind = 'ask_found' and d.ref = f.id::text));
  -- The latest one that still holds. Searching is the slow part: each ask once, and only until then.
  for v_find in
    select f.id, f.ask_id, f.contact_id from public.kept_ask_finds f
    where f.id = any (v_finds)
    order by f.told_at desc, f.id
  loop
    if v_find.ask_id <> all (v_asks) then
      v_asks := v_asks || v_find.ask_id;
      v_fits := v_fits || (
        select coalesce(jsonb_object_agg(h.id, h.direct), '{}'::jsonb)
        from private.finds_that_fit(v_me, array(
          select f.id from public.kept_ask_finds f
          where f.id = any (v_finds) and f.ask_id = v_find.ask_id)) h);
    end if;
    if v_fits ? v_find.id::text then
      return jsonb_build_object(
        'kind', 'ask_found', 'ref', v_find.id, 'ask_id', v_find.ask_id,
        'direct', v_fits -> v_find.id::text, 'person', private.step_person(v_me, v_find.contact_id));
    end if;
  end loop;

  select y.day, y.starts_at, y.ends_at into v_day
  from public.profiles p cross join lateral private.yesterday(p.time_zone) y
  where p.id = v_me;
  if not exists (
    select 1 from public.step_dismissals d
    where d.user_id = v_me and d.kind = 'met' and d.ref = to_char(v_day.day::timestamp, 'YYYY-MM-DD')) then
    -- Everyone in a chat I have written in since.
    v_written := array(
      select distinct cm.user_id
      from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id <> v_me
      where m.sender_id = v_me and m.created_at >= v_day.starts_at and m.kind = 'text');
    select jsonb_build_object(
             'kind', 'met', 'ref', to_char(v_day.day::timestamp, 'YYYY-MM-DD'),
             'people', jsonb_agg(q.person order by q.created_at, q.user_b))
      into v_step
    from (
      select c.created_at, c.user_b, p.person
      from public.connections c
      cross join lateral (select private.step_person(v_me, c.user_b) as person) as p
      where c.user_a = v_me and c.kind = 'met'
        and c.created_at >= v_day.starts_at and c.created_at < v_day.ends_at
        and c.user_b <> all (v_written)
        and p.person is not null
        and not exists (
          select 1 from public.connection_notes k where k.owner_id = v_me and k.contact_id = c.user_b)
      order by c.created_at, c.user_b
      limit 100
    ) as q
    having count(*) > 0;
    if v_step is not null then return v_step; end if;
  end if;

  select jsonb_build_object(
           'kind', 'thanks', 'ref', t.item ->> 'conversation_id',
           'conversation_id', t.item ->> 'conversation_id', 'person', p.introducer, 'other', p.other)
    into v_step
  from jsonb_array_elements(public.get_open_thanks()) with ordinality as t (item, ord)
  cross join lateral (
    select private.step_person(v_me, (t.item -> 'introducer' ->> 'id')::uuid) as introducer,
           private.step_person(v_me, (t.item -> 'other' ->> 'id')::uuid) as other
  ) as p
  where (t.item ->> 'ask_now')::boolean
    and p.introducer is not null
    and p.other is not null
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = 'thanks' and d.ref = t.item ->> 'conversation_id')
  order by t.ord
  limit 1;
  return v_step;
end;
$$;

-- Closes that reason for good, on every phone. A ref that names nothing of mine is ignored without
-- a word, so nothing can be learned or piled up here.
create function public.dismiss_step(p_kind text, p_ref text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_id uuid;
  v_day date;
  v_refs text[];
begin
  if p_kind = 'met' and p_ref ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(p_ref, 'date') then
    v_day := p_ref::date;
  elsif p_kind in ('link_ask', 'answer_ask', 'answer_offer', 'opened', 'ask_found', 'thanks')
        and p_ref ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    v_id := p_ref::uuid;
  else
    raise exception 'invalid_input';
  end if;

  v_refs := case p_kind
    when 'met' then array(select p_ref where v_day between current_date - 3 and current_date + 1)
    when 'link_ask' then array(
      select l.id::text from public.link_claims l where l.id = v_id and l.owner_id = v_me)
    when 'answer_ask' then array(
      select r.id::text from public.intro_requests r where r.id = v_id and r.mutual_id = v_me)
    when 'answer_offer' then array(
      select t.request_id::text from public.intro_targets t
      where t.request_id = v_id and t.target_id = v_me and t.status <> 'held'
      union all
      select s.introduction_id::text from public.introduction_sides s
      where s.introduction_id = v_id and s.person_id = v_me and s.delivered)
    -- Everything I was told about them so far: the same card would follow otherwise.
    when 'ask_found' then array(
      select o.id::text
      from public.kept_ask_finds f
      join public.kept_ask_finds o
        on o.owner_id = f.owner_id and o.contact_id = f.contact_id and o.told_at <= f.told_at
      where f.id = v_id and f.owner_id = v_me)
    -- Also when whoever introduced us has deleted their account.
    when 'opened' then array(
      select c.id::text
      from public.conversations c
      join public.conversation_members me on me.conversation_id = c.id
      where c.id = v_id and c.kind = 'intro' and me.user_id = v_me and me.role in ('requester', 'target'))
    else array(select v_id::text where private.introducer_of(v_me, v_id) is not null)
  end;

  insert into public.step_dismissals (user_id, kind, ref)
  select v_me, p_kind, r.ref from unnest(v_refs) as r (ref)
  on conflict (user_id, kind, ref) do nothing;

  -- The thank-you has a "Not now" of its own: closed here is closed there.
  if p_kind = 'thanks' and cardinality(v_refs) > 0 then
    perform public.dismiss_thanks(v_id);
  end if;
end;
$$;

-- ===========================================================================================
-- 4. Pushes, the data download, the notification shape
-- ===========================================================================================

-- actor_id: the contact.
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
       (%s) or (kind = ''ask_found'' and actor_id is not null and request_id is null
                and conversation_id is null and introduction_id is null))', v_rule);
end;
$$;

insert into private.push_kinds (kind, setting, body, path, hours)
values ('ask_found', 'reminders', 'Someone may now be able to help with an ask you kept', '/network', 24);

do $$
declare
  v_change record;
  v_body text;
begin
  for v_change in
    select x.fn, x.pattern, x.new
    from (values
      ('private.push_allowed(uuid, bigint, bigint)',
       '(when ''answer_reminder'' then private\.introduction_waits_for)',
       E'when ''ask_found'' then private.told_find_stands(p_user, n.actor_id)\n            \\1'),
      -- Whom an ask found, once I was told. What waits to be told is not said here either.
      ('public.export_my_data()', '(''messages'', \(\n)',
       E'''kept_asks'', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 ''message'', k.message, ''tags'', to_jsonb(k.tags), ''kept_at'', k.created_at,
                 ''closes_at'', k.created_at + private.keep_ttl(),
                 ''found'', (
                   select coalesce(jsonb_agg(jsonb_build_object(''first_name'', p.first_name, ''told_at'', f.told_at)
                                             order by f.told_at, f.id), ''[]''::jsonb)
                   from public.kept_ask_finds f
                   join public.profiles p on p.id = f.contact_id
                   where f.ask_id = k.id and f.told_at is not null
                     and not private.blocked_either(v_me, f.contact_id)))
               order by k.created_at, k.id), ''[]''::jsonb)
      from public.kept_asks k
      where k.user_id = v_me and k.created_at > now() - private.keep_ttl()),
    ''closed_steps'', (
      select coalesce(jsonb_agg(jsonb_build_object(''kind'', d.kind, ''closed_at'', d.dismissed_at)
                                order by d.dismissed_at, d.kind, d.ref), ''[]''::jsonb)
      from public.step_dismissals d
      where d.user_id = v_me),
    \\1')
    ) as x (fn, pattern, new)
  loop
    v_body := pg_get_functiondef(v_change.fn::regprocedure);
    if regexp_count(v_body, v_change.pattern) <> 1 then
      raise exception 'next step: % does not hold % exactly once', v_change.fn, v_change.pattern;
    end if;
    execute regexp_replace(v_body, v_change.pattern, v_change.new);
  end loop;
end;
$$;

-- ===========================================================================================
-- Grants
-- ===========================================================================================

revoke all on function
  private.keep_ttl(),
  private.step_person(uuid, uuid),
  private.ask_fits(uuid, text[], text),
  private.finds_that_fit(uuid, uuid[]),
  private.asked_lately(uuid, uuid),
  private.told_find_stands(uuid, uuid),
  private.yesterday(text),
  private.check_kept_asks(),
  private.tell_kept_asks()
from public, anon, authenticated, service_role;

revoke all on function
  public.keep_ask(text, text[]),
  public.get_kept_asks(),
  public.drop_ask(uuid),
  public.get_next_step(),
  public.dismiss_step(text, text)
from public, anon, authenticated, service_role;
grant execute on function
  public.keep_ask(text, text[]),
  public.get_kept_asks(),
  public.drop_ask(uuid),
  public.get_next_step(),
  public.dismiss_step(text, text)
to authenticated;
