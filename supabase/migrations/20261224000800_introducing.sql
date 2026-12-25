-- Introduce two people, thank the one who did, the story of a connection, and the reminder of the last
-- day to answer.
--
-- What each of the three reads, from the day of the introduction, a yes from both and their own
-- answer alone:
--   the introducer   waiting until both said yes or day 7. Never that one of them did.
--   each of the two  needs_answer until they answer or day 7, then waiting until day 7 (closed
--                    after their own no). Before it opens: the introducer and the words written to
--                    them. Nothing says that there is somebody they know, blocked or cannot reach.
-- An introduction that can never open (a block, a suspension, a removal, a no) reads the same for
-- everyone else until day 7. Only what the reader did shows at once: their own no, and their own
-- block of the introducer, which hides it. An introducer who deletes their account takes it along.

-- ===========================================================================================
-- 1. An introduction opens
-- ===========================================================================================

-- For both paths: someone I was asked to introduce said yes (respond_to_intro), or two people I
-- introduced myself both said yes (answer_introduction).
--   Connects the two and opens the group chat of the three: the system line, then what the
-- introducer wrote. Returns the chat. Two people who are connected already just get the chat; if
-- one of them had removed the other, they have each other again. A met row is never touched.
--   The caller holds the three pairs (private.hold_pairs) and has checked that nobody blocked
-- anybody. private.lines_naming() finds the system line by its wording. The roles are the ones
-- that every app build knows: p_first counts as the one who asked, p_second as the one picked.
create function private.open_introduction(
  p_introducer uuid, p_first uuid, p_second uuid, p_notes text[], p_request uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation uuid;
begin
  insert into public.connections (user_a, user_b, kind, introduced_by, created_at)
  select c.user_b, c.user_a, c.kind, c.introduced_by, c.created_at
  from public.connections c
  where (c.user_a = p_first and c.user_b = p_second) or (c.user_a = p_second and c.user_b = p_first)
  on conflict (user_a, user_b) do nothing;
  if not private.connected_either(p_first, p_second) then
    insert into public.connections (user_a, user_b, kind, introduced_by)
    values (p_first, p_second, 'introduced', p_introducer),
           (p_second, p_first, 'introduced', p_introducer)
    on conflict (user_a, user_b) do nothing;
  end if;

  insert into public.conversations (kind, request_id)
  values ('intro', p_request)
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation, p_first, 'requester'),
         (v_conversation, p_introducer, 'introducer'),
         (v_conversation, p_second, 'target');

  insert into public.messages (conversation_id, sender_id, kind, body)
  select v_conversation, null, 'system', p.first_name || ' introduced you. Everyone here can see this chat.'
  from public.profiles p
  where p.id = p_introducer;
  insert into public.messages (conversation_id, sender_id, kind, body)
  select v_conversation, p_introducer, 'intro', n.note
  from unnest(p_notes) with ordinality as n (note, ord)
  order by n.ord;

  return v_conversation;
end;
$$;

-- ===========================================================================================
-- 2. Introduce two people
-- ===========================================================================================

-- An introduction that waits for p_user's answer, as far as they know.
create function private.introduction_waits_for(p_user uuid, p_introduction uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.introduction_sides s
    join public.introductions i on i.id = s.introduction_id
    where s.introduction_id = p_introduction
      and s.person_id = p_user
      and s.delivered
      and s.answer is null
      and now() < i.created_at + private.request_ttl()
      and not private.blocked_either(p_user, i.introducer_id)
      and not private.is_suspended(i.introducer_id));
$$;

-- Introduce two people I have met, with a line for each (1 to 500 characters). Returns the id. The
-- same pair with the same lines again within the 7 days (a double tap, or a retry that comes when
-- both have said yes already) answers with its id; with other lines, while it waits: ask_open. The
-- limits are those of an ask: 5 waiting, 10 in 24 hours.
--   What I am told is about my own list and my own words: someone I have not met is not_allowed, a
-- line that names the other person, and not its reader too, is names_the_other. Everything else is taken, and reads like
-- silence when it goes nowhere: someone who removed me, a pair with a block between them. Two
-- people who know each other are asked like any other two.
create function public.introduce_two(p_a uuid, p_b uuid, p_note_a text, p_note_b text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note_a text := private.trim_space(coalesce(p_note_a, ''));
  v_note_b text := private.trim_space(coalesce(p_note_b, ''));
  v_me uuid;
  v_id uuid;
  v_same boolean;
  v_limited boolean;
begin
  if char_length(v_note_a) not between 1 and 500
     or char_length(v_note_b) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();
  if p_a = p_b then
    raise exception 'invalid_input';
  end if;
  if p_a is null or p_b is null or v_me in (p_a, p_b) then
    raise exception 'not_allowed';
  end if;

  -- One at a time per person, so the checks below see every earlier introduction of mine.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:introductions:' || v_me::text, 0));
  v_limited := not exists (select 1 from private.ask_limit_exempt e where e.user_id = v_me);

  select i.id, (a.note, b.note) = (v_note_a, v_note_b) into v_id, v_same
  from public.introductions i
  join public.introduction_sides a on a.introduction_id = i.id and a.person_id = p_a
  join public.introduction_sides b on b.introduction_id = i.id and b.person_id = p_b
  where i.introducer_id = v_me
    and i.created_at > now() - private.request_ttl()
    and (i.opened_at is null or (a.note, b.note) = (v_note_a, v_note_b))
  order by (a.note, b.note) = (v_note_a, v_note_b) desc, i.created_at
  limit 1;
  if v_same then
    return v_id;
  elsif v_id is not null and v_limited then
    raise exception 'ask_open';
  end if;

  -- The pair of the two as well: a block between them comes before this or after it.
  if not private.hold_pairs(array[v_me, v_me, p_a], array[p_a, p_b, p_b]) then
    raise exception 'not_allowed';
  end if;
  if (select count(*) from public.connections c
      where c.user_a = v_me and c.user_b in (p_a, p_b) and c.kind = 'met'
        and not private.blocked_either(v_me, c.user_b)) <> 2 then
    raise exception 'not_allowed';
  end if;

  if v_limited then
    if (select count(*) from public.introductions i
        where i.introducer_id = v_me
          and i.opened_at is null
          and i.created_at > now() - private.request_ttl()) >= 5 then
      raise exception 'ask_open_limit';
    end if;
    if (select count(*) from public.introductions i
        where i.introducer_id = v_me
          and i.created_at > now() - interval '24 hours') >= 10 then
      raise exception 'ask_daily_limit';
    end if;
  end if;

  -- Only now: the answer would otherwise spell out the name of somebody I have not met.
  if exists (select 1 from public.profiles a, public.profiles b
             where a.id = p_a and b.id = p_b
               and (private.names_person(v_note_a, b.first_name, a.first_name)
                    or private.names_person(v_note_b, a.first_name, b.first_name))) then
    raise exception 'names_the_other';
  end if;

  insert into public.introductions (introducer_id, ended_at)
  values (v_me, case when private.blocked_either(p_a, p_b) then now() end)
  returning id into v_id;

  -- Nobody has more than 6 introductions to answer at a time, and 3 from one person. One more is
  -- not put to them, and nobody hears of that. What they cannot see, because they blocked whoever
  -- made it, takes no place: they could never answer it.
  insert into public.introduction_sides (introduction_id, person_id, side, note, delivered)
  select v_id, x.person, x.side, x.note,
         private.met_both(v_me, x.person) and w.waiting < 6 and w.from_me < 3
  from (values (p_a, 1, v_note_a), (p_b, 2, v_note_b)) as x (person, side, note)
  cross join lateral (
    select count(*) as waiting, count(*) filter (where i.introducer_id = v_me) as from_me
    from public.introduction_sides s
    join public.introductions i on i.id = s.introduction_id
    where s.person_id = x.person
      and s.delivered
      and s.answer is null
      and s.created_at > now() - private.request_ttl()
      and not exists (select 1 from public.blocks k
                      where k.blocker_id = x.person and k.blocked_id = i.introducer_id)
  ) as w;

  insert into public.notifications (user_id, kind, introduction_id)
  select s.person_id, 'intro_offer', v_id
  from public.introduction_sides s
  where s.introduction_id = v_id and s.delivered
  order by s.side;

  return v_id;
end;
$$;

-- Yes or no to an introduction, until day 7. A no tells nobody. The second yes opens it, unless
-- somebody is blocked, suspended or removed: then it reads as if the other had not answered.
-- Returns { status, conversation_id }: opened, waiting or closed. The same answer again (a retry)
-- answers with how it stands. After day 7: not_allowed with the hint too_late, as for an ask.
create function public.answer_introduction(p_id uuid, p_yes boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_introducer uuid;
  v_other uuid;
  v_row record;
  v_theirs boolean;
  v_conversation uuid;
begin
  if p_yes is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  select i.introducer_id into v_introducer
  from public.introduction_sides s
  join public.introductions i on i.id = s.introduction_id
  where s.introduction_id = p_id
    and s.person_id = v_me
    and s.delivered
    and not exists (select 1 from public.blocks b
                    where b.blocker_id = v_me and b.blocked_id = i.introducer_id);
  if v_introducer is null then
    raise exception 'not_allowed';
  end if;

  -- Before the row, as everywhere. Somebody who is gone or going holds nothing up: the checks
  -- below no longer find them.
  if p_yes then
    select s.person_id into v_other
    from public.introduction_sides s
    where s.introduction_id = p_id and s.person_id <> v_me;
    if v_other is null then
      perform private.hold_pairs(array[v_introducer], array[v_me]);
    else
      perform private.hold_pairs(array[v_introducer, v_introducer, v_me], array[v_me, v_other, v_other]);
    end if;
  end if;

  perform 1 from public.introductions i where i.id = p_id for update;
  select i.created_at, i.opened_at, i.ended_at, i.conversation_id, s.answer into v_row
  from public.introductions i
  join public.introduction_sides s on s.introduction_id = i.id and s.person_id = v_me
  where i.id = p_id;
  if not found or v_row.answer <> p_yes then
    raise exception 'not_allowed';
  end if;

  if v_row.answer is null then
    if now() >= v_row.created_at + private.request_ttl() then
      raise exception 'not_allowed' using hint = 'too_late';
    end if;
    update public.introduction_sides s
       set answer = p_yes, answered_at = now()
     where s.introduction_id = p_id and s.person_id = v_me;

    select s.answer into v_theirs
    from public.introduction_sides s
    where s.introduction_id = p_id and s.person_id = v_other;

    if v_theirs
       and v_row.ended_at is null
       and private.met_both(v_introducer, v_me)
       and private.met_both(v_introducer, v_other)
       and not private.blocked_either(v_introducer, v_me)
       and not private.blocked_either(v_introducer, v_other)
       and not private.blocked_either(v_me, v_other) then
      select private.open_introduction(v_introducer, a.person_id, b.person_id,
               case when a.note = b.note then array[a.note] else array[a.note, b.note] end)
        into v_conversation
      from public.introduction_sides a
      join public.introduction_sides b on b.introduction_id = a.introduction_id and b.side = 2
      where a.introduction_id = p_id and a.side = 1;

      update public.introductions i
         set opened_at = now(), conversation_id = v_conversation
       where i.id = p_id;
      insert into public.notifications (user_id, kind, introduction_id, conversation_id)
      values (v_introducer, 'intro_opened', p_id, v_conversation),
             (v_other, 'intro_opened', p_id, v_conversation);
      return jsonb_build_object('status', 'opened', 'conversation_id', v_conversation);
    elsif v_theirs is not null or not p_yes then
      update public.introductions i set ended_at = now() where i.id = p_id and i.ended_at is null;
    end if;
  end if;

  return jsonb_build_object(
    'status', case
                when v_row.opened_at is not null then 'opened'
                when p_yes and now() < v_row.created_at + private.request_ttl() then 'waiting'
                else 'closed'
              end,
    'conversation_id', private.chat_i_am_in(v_me, v_row.conversation_id));
end;
$$;

-- A block between any two of the three ends an open introduction for good, also when it is lifted
-- later. Nobody is told, and nothing they read changes.
create function private.blocks_end_introductions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  perform private.lock_pair(new.blocker_id, new.blocked_id);
  v_ids := array(
    select i.id
    from public.introductions i
    where i.opened_at is null
      and i.ended_at is null
      and i.created_at > now() - private.request_ttl()
      and i.id in (select s.introduction_id from public.introduction_sides s
                   where s.person_id in (new.blocker_id, new.blocked_id)
                     and s.created_at > now() - private.request_ttl())
      and (select count(*) from public.introduction_sides s
           where s.introduction_id = i.id and s.person_id in (new.blocker_id, new.blocked_id))
          + (i.introducer_id in (new.blocker_id, new.blocked_id))::integer = 2
    order by i.id
    for update of i);
  update public.introductions i
     set ended_at = now()
   where i.id = any (v_ids) and i.opened_at is null and i.ended_at is null;
  return null;
end;
$$;

create trigger blocks_end_introductions
  after insert on public.blocks
  for each row execute function private.blocks_end_introductions();

-- This group chat, while p_me is in it.
create function private.chat_i_am_in(p_me uuid, p_conversation uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.conversation_id
  from public.conversation_members cm
  where cm.conversation_id = p_conversation and cm.user_id = p_me and cm.left_at is null;
$$;

-- The Inbox beside get_inbox(), which keeps its shape for older app builds: every introduction
-- that waits, and finished ones for 7 days. What needs my answer first, then waiting, opened,
-- closed; newest first in each group.
--   My own (role introducer): people, with my line to each. `person` is null once their account is
-- gone, or when I blocked them. Put to me (role introduced): note, and `other` once it opened.
create function public.get_inbox_introductions()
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
    with mine as (
      select i.id, 'introducer' as role, i.introducer_id, i.created_at, i.opened_at, i.conversation_id,
             null::boolean as answer, null::timestamptz as answered_at, null::text as note, null::jsonb as other,
             jsonb_agg(jsonb_build_object('person', private.person_for(v_me, s.person_id), 'note', s.note)
                       order by g.side) as people,
             bool_or(private.person_for(v_me, s.person_id) is not null) as shown
      from public.introductions i
      cross join generate_series(1, 2) as g (side)
      left join public.introduction_sides s on s.introduction_id = i.id and s.side = g.side
      where i.introducer_id = v_me
        and i.created_at > now() - 2 * private.request_ttl()
      group by i.id
    ),
    offered as (
      select i.id, 'introduced', i.introducer_id, i.created_at, i.opened_at, i.conversation_id,
             s.answer, s.answered_at, s.note, private.person_for(v_me, o.person_id), null::jsonb,
             -- Once it opened, somebody I blocked since is left out with it, as in get_inbox().
             private.person_for(v_me, i.introducer_id) is not null
               and (o.person_id is null or private.person_for(v_me, o.person_id) is not null)
      from public.introduction_sides s
      join public.introductions i on i.id = s.introduction_id
      left join public.introduction_sides o
        on o.introduction_id = i.id and o.person_id <> v_me and i.opened_at is not null
      where s.person_id = v_me
        and s.delivered
        and s.created_at > now() - 2 * private.request_ttl()
    ),
    -- A yes, my own no, or day 7. Nothing here may depend on ended_at.
    item as (
      select x.id, x.role, x.introducer_id, x.created_at, x.opened_at, x.conversation_id, x.answer,
             x.answered_at, x.note, x.other, x.people, x.created_at + private.request_ttl() as closes_at,
             case
               when x.opened_at is not null then 'opened'
               when x.answer is false or now() >= x.created_at + private.request_ttl() then 'closed'
               when x.answer or x.role = 'introducer' then 'waiting'
               else 'needs_answer'
             end as status
      from (table mine union all table offered) as x
      where x.shown
    )
    select jsonb_agg(
             jsonb_build_object(
               'id', t.id,
               'role', t.role,
               'status', t.status,
               'introducer', private.person(t.introducer_id),
               'people', t.people,
               'note', t.note,
               'other', t.other,
               'answer', case t.answer when true then 'yes' when false then 'no' end,
               'made_at', t.created_at,
               'closes_at', t.closes_at,
               'opened_at', t.opened_at,
               'conversation_id', private.chat_i_am_in(v_me, t.conversation_id))
             order by array_position(array['needs_answer', 'waiting', 'opened', 'closed'], t.status),
                      coalesce(t.opened_at, t.created_at) desc, t.id)
    from item t
    where t.status in ('needs_answer', 'waiting')
       or least(t.opened_at, t.closes_at, case when t.answer is false then t.answered_at end)
            > now() - private.request_ttl()
  ), '[]'::jsonb);
end;
$$;

-- { introductions, threads }: for me alone.
--   introductions: from both paths, newest first, at most 200: `people` (the one who asked and the
-- one I picked, or the two in the order I named them; null as in the Inbox), made_at, closes_at,
-- opened_at, status waiting, opened or closed, the group chat while I am in it, and the thanks I got. It is
-- built from the day and a yes alone. What the two do later (a block, a removal, a chat they
-- left) changes nothing here, because that would tell me.
--   threads: pairs that a thread joins in my network picture: the 6 newest that opened, both
-- people still in my own network.
create function public.get_introductions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  return (
    with made as materialized (
      select r.id::text || ':' || t.pick as id, r.requester_id as first, t.target_id as second,
             t.created_at as made_at, r.created_at + private.request_ttl() as closes_at,
             case when t.status = 'accepted' then t.answered_at end as opened_at, t.conversation_id
      from public.intro_requests r
      join public.intro_targets t on t.request_id = r.id
      where r.mutual_id = v_me
      union all
      select i.id::text, a.person_id, b.person_id, i.created_at, i.created_at + private.request_ttl(),
             i.opened_at, i.conversation_id
      from public.introductions i
      left join public.introduction_sides a on a.introduction_id = i.id and a.side = 1
      left join public.introduction_sides b on b.introduction_id = i.id and b.side = 2
      where i.introducer_id = v_me
    ),
    listed as (
      select m.id, m.made_at, m.closes_at, m.opened_at, m.conversation_id, p.first, p.second
      from made m
      cross join lateral (
        select private.person_for(v_me, m.first) as first, private.person_for(v_me, m.second) as second offset 0
      ) as p
      where p.first is not null or p.second is not null
      order by m.made_at desc, m.id
      limit 200
    ),
    pairs as (
      select least(m.first, m.second) as a, greatest(m.first, m.second) as b, max(m.opened_at) as opened_at
      from made m
      join public.connections f on f.user_a = v_me and f.user_b = m.first
      join public.connections s on s.user_a = v_me and s.user_b = m.second
      where m.opened_at is not null
        and not private.blocked_either(v_me, m.first)
        and not private.blocked_either(v_me, m.second)
      group by 1, 2
      order by 3 desc, 1, 2
      limit 6
    )
    select jsonb_build_object(
      'introductions', (
        select coalesce(jsonb_agg(
                 jsonb_build_object(
                   'id', l.id,
                   'people', jsonb_build_array(l.first, l.second),
                   'made_at', l.made_at,
                   'closes_at', l.closes_at,
                   'opened_at', l.opened_at,
                   'status', case
                               when l.opened_at is not null then 'opened'
                               when now() < l.closes_at then 'waiting'
                               else 'closed'
                             end,
                   'conversation_id', private.chat_i_am_in(v_me, l.conversation_id),
                   'thanks', (
                     select coalesce(jsonb_agg(
                              jsonb_build_object('person', private.person(x.sender_id), 'body', x.body, 'sent_at', x.created_at)
                              order by x.id), '[]'::jsonb)
                     from public.introduction_thanks k
                     join public.messages x on x.id = k.message_id
                     where k.conversation_id = l.conversation_id
                       and private.message_visible(v_me, x.id, x.conversation_id, x.sender_id, x.created_at)))
                 order by l.made_at desc, l.id), '[]'::jsonb)
        from listed l),
      'threads', (
        select coalesce(jsonb_agg(jsonb_build_object('a', t.a, 'b', t.b) order by t.opened_at desc, t.a, t.b), '[]'::jsonb)
        from pairs t))
  );
end;
$$;

-- ===========================================================================================
-- 3. Thank the one who did
-- ===========================================================================================

-- Who introduced p_me in this group chat. Null when I was not introduced there, or when they are gone.
create function private.introducer_of(p_me uuid, p_conversation uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.user_id
  from public.conversations c
  join public.conversation_members me
    on me.conversation_id = c.id and me.user_id = p_me and me.role in ('requester', 'target')
  join public.conversation_members i on i.conversation_id = c.id and i.role = 'introducer'
  where c.id = p_conversation and c.kind = 'intro';
$$;

-- Thank whoever introduced me in this group chat, whenever I like, once: an ordinary message (1 to
-- 2000 characters) in our own chat. Returns that chat. The same words again (a retry) send
-- nothing. The introducer has to be in my network, and no block may stand between us.
create function public.thank_introducer(p_conversation uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := private.trim_space(coalesce(p_body, ''));
  v_me uuid;
  v_introducer uuid;
  v_message bigint;
  v_chat uuid;
begin
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();
  v_introducer := private.introducer_of(v_me, p_conversation);
  if v_introducer is null or not private.hold_pairs(array[v_me], array[v_introducer]) then
    raise exception 'not_allowed';
  end if;
  if private.blocked_either(v_me, v_introducer)
     or not exists (select 1 from public.connections c where c.user_a = v_me and c.user_b = v_introducer) then
    raise exception 'not_allowed';
  end if;

  insert into public.introduction_thanks (conversation_id, user_id)
  values (p_conversation, v_me)
  on conflict (conversation_id, user_id) do nothing;
  select k.message_id into v_message
  from public.introduction_thanks k
  where k.conversation_id = p_conversation and k.user_id = v_me
  for update;

  v_chat := public.open_direct_chat(v_introducer);
  if v_message is not null then
    if not exists (select 1 from public.messages m where m.id = v_message and m.body = v_body) then
      raise exception 'not_allowed';
    end if;
    return jsonb_build_object('conversation_id', v_chat);
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_chat, v_me, 'text', v_body)
  returning id into v_message;
  update public.introduction_thanks k
     set message_id = v_message
   where k.conversation_id = p_conversation and k.user_id = v_me;
  return jsonb_build_object('conversation_id', v_chat);
end;
$$;

-- "Not now": I am not asked about this introduction again. I can still say thank you. Repeatable.
create function public.dismiss_thanks(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if private.introducer_of(v_me, p_conversation) is null then
    raise exception 'not_allowed';
  end if;
  insert into public.introduction_thanks (conversation_id, user_id)
  values (p_conversation, v_me)
  on conflict (conversation_id, user_id) do nothing;
end;
$$;

-- The introductions I can still say thank you for, newest first, at most 50.
--   ask_now: time to ask me, once: it opened 7 to 30 days ago, the two of us have both written
-- since (in the group chat or our own, as far as I can see it), I do not block them, and I have not
-- said "Not now". After an ask only the one who asked is asked.
create function public.get_open_thanks()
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
    with open as (
      select c.id, c.created_at, me.role, i.user_id as introducer, o.user_id as other, k.user_id is not null as dismissed
      from public.conversation_members me
      join public.conversations c on c.id = me.conversation_id and c.kind = 'intro'
      join public.conversation_members i on i.conversation_id = c.id and i.role = 'introducer'
      join public.connections mine on mine.user_a = v_me and mine.user_b = i.user_id
      left join public.conversation_members o
        on o.conversation_id = c.id and o.role in ('requester', 'target') and o.user_id <> v_me
      left join public.introduction_thanks k on k.conversation_id = c.id and k.user_id = v_me
      where me.user_id = v_me
        and me.role in ('requester', 'target')
        and k.message_id is null
        and not private.blocked_either(v_me, i.user_id)
      order by c.created_at desc, c.id
      limit 50
    )
    select jsonb_agg(
             jsonb_build_object(
               'conversation_id', t.id,
               'introducer', private.person(t.introducer),
               'other', private.person_for(v_me, t.other),
               'opened_at', t.created_at,
               'ask_now', case
                 when t.dismissed
                   or private.person_for(v_me, t.other) is null
                   or t.created_at not between now() - interval '30 days' and now() - interval '7 days'
                   or not (t.role = 'requester'
                           or exists (select 1 from public.introductions n where n.conversation_id = t.id))
                   then false
                 -- One message of each is enough, so a long talk costs no more than a short one.
                 else not exists (
                   select 1
                   from (values (v_me), (t.other)) as w (person)
                   where not exists (
                     select 1
                     from public.messages m
                     where m.conversation_id in (t.id, private.direct_chat(v_me, t.other))
                       and m.sender_id = w.person
                       and m.kind = 'text'
                       and m.created_at >= t.created_at
                       and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)))
               end)
             order by t.created_at desc, t.id)
    from open t
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- 4. The story of a connection
-- ===========================================================================================

-- Every introduction p_me was one of the two in, from both paths: who made it, who was on the other
-- side, and when. get_story() reads only this, so a new way of introducing people is one more branch
-- here and nothing there.
create function private.introductions(p_me uuid)
returns table (introducer uuid, other uuid, at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- I asked, and they said yes.
  select r.mutual_id, t.target_id, t.answered_at
  from public.intro_requests r
  join public.intro_targets t on t.request_id = r.id and t.status = 'accepted'
  where r.requester_id = p_me
  union all
  -- They asked, and I said yes.
  select r.mutual_id, r.requester_id, t.answered_at
  from public.intro_targets t
  join public.intro_requests r on r.id = t.request_id
  where t.target_id = p_me and t.status = 'accepted'
  union all
  -- Someone introduced the two of us, and we both said yes.
  select i.introducer_id, o.person_id, i.opened_at
  from public.introduction_sides s
  join public.introductions i on i.id = s.introduction_id and i.opened_at is not null
  join public.introduction_sides o on o.introduction_id = i.id and o.person_id <> p_me
  where s.person_id = p_me;
$$;

-- get_story(contact): the dated facts of this connection, oldest first: [{ kind, at, person, how }].
--   introduced_by  someone introduced us: person made the introduction.
--   met, met_again the days we met. how: 'scan', 'bump' or 'link', null for what was not written down
--                  then. A link opened from far away connects too, so that is no meeting in person.
--   introduced_me  the contact introduced me to someone: person is who that was.
-- Only facts the contact knows too. A person is named only while they are in my own network.
-- After a removal or a block either way, or when their account is gone, introduced_by stays
-- without the name, and introduced_me, which says nothing without it, is left out.
-- Not in my network: not_allowed.
create function public.get_story(p_contact uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_kind text;
  v_since timestamptz;
begin
  select c.kind, c.created_at into v_kind, v_since
  from public.connections c
  where c.user_a = v_me and c.user_b = p_contact
    and not private.blocked_either(v_me, p_contact);
  if v_kind is null then
    raise exception 'not_allowed';
  end if;

  return (
    with facts as (
      select 'introduced_by' as kind, i.at, i.introducer as person, null::text as how
      from private.introductions(v_me) i
      where i.other = p_contact
      union all
      select 'introduced_me', i.at, i.other, null
      from private.introductions(v_me) i
      join public.connections c on c.user_a = v_me and c.user_b = i.other
      where i.introducer = p_contact
      union all
      select case when row_number() over (order by m.met_at) = 1 then 'met' else 'met_again' end,
             m.met_at, null, m.how
      from public.meetings m
      where m.user_low = least(v_me, p_contact) and m.user_high = greatest(v_me, p_contact)
    ),
    -- How we got connected is always told, also when who introduced us deleted their account and
    -- the request went with it.
    told as (
      select f.kind, f.at, f.person, f.how from facts f
      union all
      select b.kind, v_since, null, null
      from (values (case v_kind when 'met' then 'met' else 'introduced_by' end)) as b (kind)
      where not exists (select 1 from facts f where f.kind = b.kind)
    )
    select jsonb_agg(
             jsonb_build_object(
               'kind', t.kind,
               'at', t.at,
               'person', case when c.user_b is not null then private.person(c.user_b) end,
               'how', t.how)
             order by t.at, t.kind, t.person)
    from told t
    left join public.connections c on c.user_a = v_me and c.user_b = t.person
  );
end;
$$;

-- ===========================================================================================
-- 5. One reminder, for an ask and for an introduction
-- ===========================================================================================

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

-- Once per ask or introduction, to the person who can still answer it, in the last 24 hours of
-- their own time and between 9 and 20 where they are. Never to the asker or the introducer, and not
-- while reminders are off or paused.
create function private.send_answer_reminders()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, request_id, introduction_id)
  select h.user_id, 'answer_reminder', h.request_id, h.introduction_id
  from (
    select r.mutual_id as user_id, r.id as request_id, null::uuid as introduction_id
    from public.intro_requests r
    where r.status = 'pending_vouch'
      and r.created_at > now() - private.answer_ttl()
      and r.created_at <= now() - private.answer_ttl() + interval '24 hours'
    union all
    select t.target_id, r.id, null
    from public.intro_requests r
    join public.intro_targets t on t.request_id = r.id and t.status = 'pending'
    where r.created_at > now() - private.request_ttl()
      and r.created_at <= now() - private.request_ttl() + interval '24 hours'
    union all
    select s.person_id, null, i.id
    from public.introductions i
    join public.introduction_sides s on s.introduction_id = i.id
    where i.created_at > now() - private.request_ttl()
      and i.created_at <= now() - private.request_ttl() + interval '24 hours'
      and private.introduction_waits_for(s.person_id, i.id)
  ) h
  join public.profiles p on p.id = h.user_id
  left join private.notification_settings s on s.user_id = h.user_id
  where coalesce(s.reminders, true)
    and (s.paused_until is null or s.paused_until <= now())
    and not private.is_suspended(h.user_id)
    and private.local_hour(p.time_zone) between 9 and 19
  on conflict do nothing;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-answer-reminders', '4-59/15 * * * *', 'select private.send_answer_reminders()');
  end if;
end;
$$;

revoke all on function
  private.open_introduction(uuid, uuid, uuid, text[], uuid),
  private.introduction_waits_for(uuid, uuid),
  public.introduce_two(uuid, uuid, text, text),
  public.answer_introduction(uuid, boolean),
  private.blocks_end_introductions(),
  private.chat_i_am_in(uuid, uuid),
  public.get_inbox_introductions(),
  public.get_introductions(),
  private.introducer_of(uuid, uuid),
  public.thank_introducer(uuid, text),
  public.dismiss_thanks(uuid),
  public.get_open_thanks(),
  private.introductions(uuid),
  public.get_story(uuid),
  private.local_hour(text),
  private.send_answer_reminders()
from public, anon, authenticated, service_role;

grant execute on function
  public.introduce_two(uuid, uuid, text, text),
  public.answer_introduction(uuid, boolean),
  public.get_inbox_introductions(),
  public.get_introductions(),
  public.thank_introducer(uuid, text),
  public.dismiss_thanks(uuid),
  public.get_open_thanks(),
  public.get_story(uuid)
to authenticated;
