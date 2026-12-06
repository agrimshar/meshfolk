-- Server functions: introduction requests (Journey 2), the inbox and past requests.
--
-- State machine (security requirement 2). Each step checks the caller's role and the current
-- status, locks the row, and moves one step forward:
--   pending_vouch      --submit_vouch (mutual)-->      pending_acceptance
--   pending_vouch      --pass_on_request (mutual)-->   closed (passed)
--   pending_acceptance --respond_to_intro (target)-->  accepted | closed (ignored)
--   pending_*          --block_user (any two of the three people)--> closed (blocked)
-- An open request older than 7 days (private.request_ttl, counted from created_at) reads as
-- closed and accepts no step. It is not rewritten: every read and every step computes it, so
-- there is no job to run and nothing to miss. private.intro_requests_guard rejects any other move.
-- One case is masked: when the requester's own block closes a request because the person they
-- blocked is the target they cannot see yet, it still reads "waiting" to the requester until
-- requester_closed_at (see block_user and request_items).

-- ---------------------------------------------------------------------------
-- Create
-- ---------------------------------------------------------------------------

-- create_intro_request(mutual, message, tags): ask a met contact for an introduction.
-- The mutual must be my met contact and not blocked either way (else not_allowed, the same as
-- for someone who does not exist). Tags may be empty (an ask from a profile has no search
-- behind it). Notifies the mutual. Returns the request id. At most 20 new requests per hour.
-- The same ask again returns the first one: if I already asked this mutual with the same set
-- of tags (order and case do not matter; two empty sets are the same) and that request still
-- reads "waiting" to me (under 7 days old and not answered or closed), this returns its id and
-- does nothing else: no new row, no second notification, no count against the limit, and the
-- first message stays. The message is not compared, so a resend with edited words is the same
-- ask. "Waiting" covers both steps, before and after the vouch (pending_vouch and
-- pending_acceptance), and a request my own block closed without my seeing it
-- (requester_closed_at still ahead): the answer must never change at a step the requester
-- cannot see, or a re-ask would tell them that Sam vouched, or who the target is. An earlier
-- request that reads accepted, closed or expired does not count: a new one is made.
-- The caller learns nothing new and the mutual sees no change.
create function public.create_intro_request(p_mutual uuid, p_message text, p_tags text[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := private.trim_space(coalesce(p_message, ''));
  v_tags text[];
  v_me uuid;
  v_recent integer;
  v_id uuid;
begin
  if char_length(v_message) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_tags := private.normalize_tags(coalesce(p_tags, '{}'));
  v_me := private.require_profile();

  -- One ask at a time per person, so the duplicate check and the rate limit below see every
  -- earlier ask of mine, even one sent at the same moment (a double tap).
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:requests:' || v_me::text, 0));

  -- Security requirement 3: the mutual must be a met contact. Weak ties cannot vouch onward.
  -- Checked before the duplicate lookup, so no id comes back once the mutual is out of reach.
  if p_mutual is null
     or private.connection_kind(v_me, p_mutual) is distinct from 'met'
     or private.blocked_either(v_me, p_mutual) then
    raise exception 'not_allowed';
  end if;

  -- The same ask again (a double tap, a retry, a resend): my own waiting request, unchanged.
  select r.id into v_id
  from public.intro_requests r
  where r.requester_id = v_me
    and r.mutual_id = p_mutual
    and (r.status in ('pending_vouch', 'pending_acceptance') or now() < r.requester_closed_at)
    and r.created_at > now() - private.request_ttl()
    and r.tags @> v_tags
    and r.tags <@ v_tags
  order by r.created_at, r.id
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  -- Security requirement 10: at most 20 introduction requests per person per rolling hour.
  select count(*) into v_recent
  from public.intro_requests r
  where r.requester_id = v_me and r.created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'rate_limited';
  end if;

  insert into public.intro_requests (requester_id, mutual_id, message, tags)
  values (v_me, p_mutual, v_message, v_tags)
  returning id into v_id;

  insert into public.notifications (user_id, kind, request_id)
  values (p_mutual, 'intro_request', v_id);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Mutual
-- ---------------------------------------------------------------------------

-- Who the mutual may introduce for a request: their met contacts who are not the requester,
-- not connected to the requester in any way, and not blocked either way with the requester or
-- the mutual. Used by get_vouch_candidates() and checked again by submit_vouch().
-- Always true or false, never null: a null here would slip through "if not ...".
create function private.vouch_eligible(p_mutual uuid, p_requester uuid, p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
       p_target is not null
       and p_target <> p_requester
       and p_target <> p_mutual
       and private.connection_kind(p_mutual, p_target) is not distinct from 'met'
       and private.connection_kind(p_requester, p_target) is null
       and not private.blocked_either(p_target, p_requester)
       and not private.blocked_either(p_target, p_mutual),
     false);
$$;

-- get_vouch_candidates(request): mutual only, while the request waits for them.
-- Returns the mutual's own eligible met contacts with the request's tags they carry
-- (matched_tags). If the request has no tags (an ask from a profile), the ask's words are
-- matched instead. Only matching contacts are returned; if none match (no tags and no word
-- hits, or the contacts changed their tags since), every eligible contact is returned with
-- matched_tags = [] so the mutual can still choose (product rule 6: the mutual decides).
-- The requester can never call this (not_allowed), so they never see who was considered.
create function public.get_vouch_candidates(p_request uuid)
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
  select r.requester_id, r.tags,
         case when cardinality(r.tags) = 0 then private.ask_lexemes(r.message) else '{}'::text[] end
    into v_requester, v_tags, v_lexemes
  from public.intro_requests r
  where r.id = p_request
    and r.mutual_id = v_me
    and r.status = 'pending_vouch'
    and r.created_at > now() - private.request_ttl();

  if v_requester is null or private.blocked_either(v_me, v_requester) then
    raise exception 'not_allowed';
  end if;

  return coalesce((
    with eligible as (
      select p.id, p.first_name, p.avatar, p.tags,
             private.tag_hits(p.tags, v_tags, v_lexemes) as hits,
             greatest(c.created_at, private.last_shared_activity(v_me, p.id)) as last_active_at
      from public.connections c
      join public.profiles p on p.id = c.user_b
      where c.user_a = v_me
        and c.kind = 'met'
        and private.vouch_eligible(v_me, v_requester, c.user_b)
    ),
    chosen as (
      select e.* from eligible e
      where cardinality(e.hits) > 0
         or not exists (select 1 from eligible x where cardinality(x.hits) > 0)
      order by cardinality(e.hits) desc, e.last_active_at desc, e.id
      limit 50
    )
    select jsonb_agg(
             jsonb_build_object(
               'id', ch.id, 'first_name', ch.first_name, 'avatar', ch.avatar,
               'tags', to_jsonb(ch.tags), 'matched_tags', to_jsonb(ch.hits))
             order by cardinality(ch.hits) desc, ch.last_active_at desc, ch.id)
    from chosen ch
  ), '[]'::jsonb);
end;
$$;

-- submit_vouch(request, target, note): mutual only, from pending_vouch, within 7 days.
-- The target must pass private.vouch_eligible. Sets the target and note, moves to
-- pending_acceptance and notifies the target. Every failed check is the same not_allowed.
create function public.submit_vouch(p_request uuid, p_target uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.trim_space(coalesce(p_note, ''));
  v_me uuid;
  v_requester uuid;
begin
  if char_length(v_note) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  select r.requester_id into v_requester
  from public.intro_requests r
  where r.id = p_request
    and r.mutual_id = v_me
    and r.status = 'pending_vouch'
    and r.created_at > now() - private.request_ttl()
  for update;

  if v_requester is null
     or private.connection_kind(v_requester, v_me) is distinct from 'met'
     or private.blocked_either(v_me, v_requester)
     or not private.vouch_eligible(v_me, v_requester, p_target) then
    raise exception 'not_allowed';
  end if;

  update public.intro_requests r
     set status = 'pending_acceptance',
         target_id = p_target,
         vouch_note = v_note,
         vouched_at = now()
   where r.id = p_request;

  insert into public.notifications (user_id, kind, request_id)
  values (p_target, 'intro_vouched', p_request);
end;
$$;

-- pass_on_request(request): mutual only, from pending_vouch, within 7 days. Closes it.
-- Nobody is notified; the requester sees "Closed" at once, exactly as for an ignore, a block or
-- an expiry.
create function public.pass_on_request(p_request uuid)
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
     and r.created_at > now() - private.request_ttl();

  if not found then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Target
-- ---------------------------------------------------------------------------

-- respond_to_intro(request, accept): target only, from pending_acceptance, within 7 days.
-- Accept: writes both introduced rows (introduced_by = the mutual; an existing met connection
-- is kept), creates the three person chat, posts the system line and the vouch note as the
-- first message (kind 'intro', sent by the mutual), moves to accepted, notifies the requester
-- and the mutual with the chat id. Returns { conversation_id }.
-- Ignore: closes it. Nobody is notified. Returns { conversation_id: null }.
create function public.respond_to_intro(p_request uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
  v_req public.intro_requests%rowtype;
  v_conversation uuid;
  v_mutual_name text;
begin
  if p_accept is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  select r.* into v_req
  from public.intro_requests r
  where r.id = p_request
    and r.target_id = v_me
    and r.status = 'pending_acceptance'
    and r.created_at > now() - private.request_ttl()
  for update;

  if v_req.id is null then
    raise exception 'not_allowed';
  end if;

  if not p_accept then
    update public.intro_requests r
       set status = 'closed',
           close_reason = 'ignored',
           closed_by = v_me,
           closed_at = now(),
           answered_at = now()
     where r.id = p_request;
    return jsonb_build_object('conversation_id', null);
  end if;

  -- A block between any two of the three ends every path (security requirement 3).
  -- block_user() already closes such requests; this guards the race.
  if private.blocked_either(v_req.requester_id, v_req.mutual_id)
     or private.blocked_either(v_req.requester_id, v_me)
     or private.blocked_either(v_req.mutual_id, v_me) then
    raise exception 'not_allowed';
  end if;

  insert into public.connections (user_a, user_b, kind, introduced_by)
  values (v_req.requester_id, v_me, 'introduced', v_req.mutual_id),
         (v_me, v_req.requester_id, 'introduced', v_req.mutual_id)
  on conflict (user_a, user_b) do nothing;

  insert into public.conversations (kind, request_id)
  values ('intro', p_request)
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation, v_req.requester_id, 'requester'),
         (v_conversation, v_req.mutual_id, 'introducer'),
         (v_conversation, v_me, 'target');

  select p.first_name into v_mutual_name from public.profiles p where p.id = v_req.mutual_id;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conversation, null, 'system',
          v_mutual_name || ' introduced you. Everyone here can see this chat.');
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conversation, v_req.mutual_id, 'intro', v_req.vouch_note);

  update public.intro_requests r
     set status = 'accepted',
         answered_at = now()
   where r.id = p_request;

  insert into public.notifications (user_id, kind, request_id, conversation_id)
  values (v_req.requester_id, 'intro_accepted', p_request, v_conversation),
         (v_req.mutual_id, 'intro_accepted', p_request, v_conversation);

  return jsonb_build_object('conversation_id', v_conversation);
end;
$$;

-- ---------------------------------------------------------------------------
-- Inbox and past requests
-- ---------------------------------------------------------------------------

-- Every request p_viewer is part of, masked for their role (security requirements 6 and 7).
--
-- status as the viewer sees it: needs_answer | waiting | accepted | closed
--   While open (pending and less than 7 days old):
--     requester: waiting.
--     mutual:    needs_answer before vouching, waiting after.
--     target:    needs_answer (a target only sees a request once it is vouched).
--   accepted: accepted, for all three.
--   Anything else: closed, for all three, from the moment it closed. The handoff says "Status
--     becomes closed", and the Ignore popup says "Agrim and Sam will only see that the request
--     closed". A pass, an ignore, a block and an expiry give the same item: one status, no
--     reason, no decision time (product rule 8, requirement 7).
--   Except for the requester when requester_closed_at is set (their own block hit the target
--     they cannot see): to them it stays open, so "waiting", until requester_closed_at, and
--     then reads closed exactly like an expiry at that time. Nothing the requester can read
--     (status, order, Inbox or Past, the same-ask answer) shows the real close.
-- outcome: the viewer's own action only: vouched | passed | ignored | null.
-- target is hidden from the requester until accepted; the mutual sees it after vouching.
-- vouch_note is hidden from the requester until accepted.
-- The only times in the item are asked_at (requester, mutual) and vouched_at (mutual, target).
-- Nobody gets the time anyone decided.
-- Returned beside the item, never to the client:
--   done_at: when it really finished (answered, closed, or expired at day 7); null while open.
--            get_inbox keeps a finished request for 7 days after done_at, then it is in
--            get_past_requests.
--   sort_at: the one time this viewer may see: vouched_at for the target, asked_at otherwise.
-- Requests involving someone the viewer blocked are left out of the viewer's lists.
create function private.request_items(p_viewer uuid)
returns table (item jsonb, done_at timestamptz, needs_answer boolean, sort_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select r.id, r.requester_id, r.mutual_id, r.target_id, r.message, r.tags, r.vouch_note,
           r.status, r.close_reason, r.closed_by, r.created_at, r.vouched_at, r.answered_at,
           r.closed_at,
           case when r.requester_id = p_viewer then 'requester'
                when r.mutual_id = p_viewer then 'mutual'
                else 'target' end as role,
           r.created_at + private.request_ttl() as expires_at,
           -- The requester's masked close: see requester_closed_at on the table.
           case when r.requester_id = p_viewer then r.requester_closed_at end as masked_until,
           (r.status in ('pending_vouch', 'pending_acceptance')
              and now() < r.created_at + private.request_ttl())
             or (r.requester_id = p_viewer and coalesce(now() < r.requester_closed_at, false)) as is_open
    from public.intro_requests r
    where r.requester_id = p_viewer or r.mutual_id = p_viewer or r.target_id = p_viewer
  ),
  viewed as (
    select b.*,
      case
        when b.status = 'accepted' then 'accepted'
        when not b.is_open then 'closed'
        when b.role = 'mutual' and b.status = 'pending_vouch' then 'needs_answer'
        when b.role = 'target' and b.status = 'pending_acceptance' then 'needs_answer'
        else 'waiting'
      end as v_status,
      -- A block can close a request that had already expired: it finished at the expiry.
      -- A masked close finishes, for the requester, at requester_closed_at.
      case
        when b.status = 'accepted' then b.answered_at
        when b.is_open then null
        when b.masked_until is not null then b.masked_until
        else least(coalesce(b.closed_at, b.expires_at), b.expires_at)
      end as v_done_at,
      (b.role = 'requester' and b.status = 'accepted')
        or (b.role = 'mutual' and b.vouched_at is not null)
        or b.role = 'target' as show_target
    from base b
  )
  select
    jsonb_build_object(
      'id', v.id,
      'role', v.role,
      'status', v.v_status,
      'outcome', case
                   when v.role = 'mutual' and v.closed_by = p_viewer and v.close_reason = 'passed' then 'passed'
                   when v.role = 'mutual' and v.vouched_at is not null then 'vouched'
                   when v.role = 'target' and v.closed_by = p_viewer and v.close_reason = 'ignored' then 'ignored'
                 end,
      'requester', private.person(v.requester_id),
      'mutual', private.person(v.mutual_id),
      'target', case when v.show_target then private.person(v.target_id) end,
      'message', v.message,
      'tags', to_jsonb(v.tags),
      'vouch_note', case when v.role <> 'requester' or v.v_status = 'accepted' then v.vouch_note end,
      'asked_at', case when v.role <> 'target' then v.created_at end,
      'vouched_at', case when v.role <> 'requester' then v.vouched_at end,
      'conversation_id', case when v.v_status = 'accepted' then (
          select c.id from public.conversations c
          join public.conversation_members cm
            on cm.conversation_id = c.id and cm.user_id = p_viewer and cm.left_at is null
          where c.request_id = v.id) end
    ),
    v.v_done_at,
    v.v_status = 'needs_answer',
    case when v.role = 'target' then v.vouched_at else v.created_at end
  from viewed v
  where not exists (
    select 1 from public.blocks bl
    where bl.blocker_id = p_viewer
      and (bl.blocked_id in (v.requester_id, v.mutual_id)
           or (v.show_target and bl.blocked_id = v.target_id))
  );
$$;

-- get_inbox(): my requests, every role, masked as described on private.request_items.
-- Open ones, and finished ones for 7 days after they finished. Needs-answer first, then by the
-- time I may see (sort_at), newest first.
create function public.get_inbox()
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
    select jsonb_agg(i.item order by i.needs_answer desc, i.sort_at desc, i.item ->> 'id')
    from private.request_items(v_me) i
    where i.done_at is null or i.done_at > now() - private.request_ttl()
  ), '[]'::jsonb);
end;
$$;

-- get_past_requests(): requests that finished more than 7 days ago, masked the same way.
-- By the time I may see (sort_at), newest first, at most 200.
create function public.get_past_requests()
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
    select jsonb_agg(x.item order by x.sort_at desc, x.item ->> 'id')
    from (
      select i.item, i.sort_at
      from private.request_items(v_me) i
      where i.done_at <= now() - private.request_ttl()
      order by i.sort_at desc, i.item ->> 'id'
      limit 200
    ) as x
  ), '[]'::jsonb);
end;
$$;
