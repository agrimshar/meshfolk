-- Fixes handoff, backend part (F4, F5, F14, F17, F20 to F27). One migration.
--
-- F4 (delete account) needs nothing here: public.delete_account() (20261205000700) already
-- deletes the caller's auth.users row, and every new table below cascades from profiles.
-- F5 and F23's AI actions live in supabase/functions/ai; only ai_allow_call changes here.
--
-- Old app builds: TestFlight build 1 calls submit_vouch(uuid, uuid, text), reads the flat
-- redeem_qr_token result, and calls get_tips/dismiss_tips. All three keep working.
--
-- Order matters: SQL-language functions are checked when created, so each comes after the
-- tables, columns and helpers it reads.

-- ===========================================================================================
-- 1. F20: helpers for "both rows" and "any row"
-- ===========================================================================================

-- Bridging (search, asking, vouching, suggested asks) needs `met` rows in both directions.
-- For a normal connection both rows always exist; a one-way removal leaves one.
create function private.met_both(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.user_b = c1.user_a
    where c1.user_a = p_a and c1.user_b = p_b
      and c1.kind = 'met' and c2.kind = 'met'
  );
$$;

-- A row in either direction, of either kind. Direct chats stay open while one is left.
create function private.connected_either(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connections c
    where (c.user_a = p_a and c.user_b = p_b)
       or (c.user_a = p_b and c.user_b = p_a)
  );
$$;

-- F20: remove_connection(contact, false) deletes the caller's row alone. Rows are still
-- written in pairs (same kind, same introducer); only a delete may leave one row.
create or replace function private.connections_pair_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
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

-- ===========================================================================================
-- 2. F14: Delete chat (hidden_before)
-- ===========================================================================================

-- Set by delete_conversation(): messages at or before it are hidden from this member only.
-- Never granted to an API role, like read_at and removed_at.
alter table public.conversation_members add column hidden_before timestamptz;

-- hidden_before only moves forward: a second delete hides more, never less.
create or replace function private.conversation_members_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.left_at is not null and new.left_at is distinct from old.left_at then
    raise exception 'a member who left cannot rejoin';
  end if;
  if new.conversation_id <> old.conversation_id or new.user_id <> old.user_id
     or new.role <> old.role or new.joined_at <> old.joined_at then
    raise exception 'membership fields are immutable';
  end if;
  if old.hidden_before is not null
     and (new.hidden_before is null or new.hidden_before < old.hidden_before) then
    raise exception 'hidden_before only moves forward';
  end if;
  return new;
end;
$$;

-- One visibility rule for the RLS read policy, Realtime (which applies that policy), the
-- Chats list (last message, unread) and last_shared_activity. F14 adds: nothing at or before
-- my hidden_before.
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
           p_sender is null
        or p_sender = p_viewer
        or not exists (
             select 1 from public.blocks b
             where (b.blocker_id = p_viewer and b.blocked_id = p_sender)
                or (b.blocker_id = p_sender and b.blocked_id = p_viewer and p_created_at >= b.created_at)
           )
         );
$$;

-- F14: "Delete chat". A current member of a direct (two-person) chat only; anything else is
-- not_allowed. Messages stay for the other person. A later message brings the chat back.
create function public.delete_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  update public.conversation_members cm
     set hidden_before = now()
    from public.conversations c
   where c.id = cm.conversation_id
     and c.kind = 'direct'
     and cm.conversation_id = p_conversation
     and cm.user_id = v_me
     and cm.left_at is null;

  if not found then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- ===========================================================================================
-- 3. F20: direct chats need at least one connection row
-- ===========================================================================================

-- I may send in a direct chat while the other member and I have a row in either direction
-- and no block. A block deletes both rows, so a blocked person's send is refused exactly like
-- a send after a both-ways removal: neither can be told from the other.
create function private.can_send_direct(p_conversation uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members om
    where om.conversation_id = p_conversation
      and om.user_id <> p_viewer
      and private.connected_either(p_viewer, om.user_id)
      and not private.blocked_either(p_viewer, om.user_id)
  );
$$;

-- The messages insert policy (messages_insert_own_text) calls this. Intro chats unchanged:
-- any current member. Direct chats: also can_send_direct.
create or replace function private.can_post_message(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members cm
    join public.conversations c on c.id = cm.conversation_id
    where cm.conversation_id = p_conversation
      and cm.user_id = auth.uid()
      and cm.left_at is null
      and (c.kind = 'intro' or private.can_send_direct(c.id, auth.uid()))
  );
$$;

-- Who a message reaches (messages_after_insert, typing, read broadcasts). Direct chats: a row
-- in either direction, so a one-way removal keeps the chat open both ways (F20).
create or replace function private.can_reach(p_conversation uuid, p_sender uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.blocked_either(p_sender, p_member)
     and (private.connected_either(p_sender, p_member)
          or not exists (
            select 1 from public.conversations c
            where c.id = p_conversation and c.kind = 'direct'
          ));
$$;

-- Opening a direct chat: a row in either direction, no block.
create or replace function public.open_direct_chat(p_contact uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_low uuid;
  v_high uuid;
  v_id uuid;
begin
  if p_contact is null
     or p_contact = v_me
     or not private.connected_either(v_me, p_contact)
     or private.blocked_either(v_me, p_contact) then
    raise exception 'not_allowed';
  end if;

  v_low := least(v_me, p_contact);
  v_high := greatest(v_me, p_contact);

  insert into public.conversations (kind, direct_low, direct_high)
  values ('direct', v_low, v_high)
  on conflict (direct_low, direct_high) where kind = 'direct' do nothing
  returning id into v_id;

  if v_id is null then
    select c.id into v_id
    from public.conversations c
    where c.kind = 'direct' and c.direct_low = v_low and c.direct_high = v_high;
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_id, v_me, 'member'), (v_id, p_contact, 'member')
  on conflict (conversation_id, user_id) do nothing;

  return v_id;
end;
$$;

-- The chat screen. New: can_send (F20: the composer gives way to "You're not connected..."),
-- and each member's kind and introducer as I am connected to them (F14: People in this chat).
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
                        'id', p.id,
                        'first_name', p.first_name,
                        'avatar', p.avatar,
                        'role', om.role,
                        'joined_at', om.joined_at,
                        'left_at', case when me.left_at is null or om.left_at <= me.left_at
                                        then om.left_at end,
                        'read_at', case when me.left_at is null
                                        then private.read_at_seen(c.id, v_me, om.user_id, om.read_at) end,
                        'kind', mc.kind,
                        'introduced_by_name', case when mc.kind = 'introduced' then ip.first_name end)
                      order by om.joined_at, p.first_name, p.id), '[]'::jsonb)
             from public.conversation_members om
             join public.profiles p on p.id = om.user_id
             left join public.connections mc on mc.user_a = v_me and mc.user_b = om.user_id
             left join public.profiles ip on ip.id = mc.introduced_by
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

-- ===========================================================================================
-- 4. F17: the guided tour
-- ===========================================================================================

-- When I finished (or skipped) the tour, on any device. Read through get_my_profile() only:
-- not in the profiles column grant.
alter table public.profiles add column tour_done_at timestamptz;

-- Idempotent: the first call sets it, later calls return the same time.
create function public.mark_tour_done()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_at timestamptz;
begin
  update public.profiles p
     set tour_done_at = coalesce(p.tour_done_at, now())
   where p.id = v_me
  returning p.tour_done_at into v_at;
  return v_at;
end;
$$;

create or replace function public.get_my_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  return (
    select jsonb_build_object(
             'id', p.id, 'first_name', p.first_name, 'bio', p.bio, 'tags', to_jsonb(p.tags),
             'avatar', p.avatar, 'created_at', p.created_at, 'updated_at', p.updated_at,
             'tour_done_at', p.tour_done_at)
    from public.profiles p
    where p.id = v_me
  );
end;
$$;

create or replace function public.update_profile(
  p_first_name text default null,
  p_bio text default null,
  p_tags text[] default null,
  p_avatar integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_first_name text;
  v_bio text;
  v_tags text[];
  v_exists boolean;
  v_row jsonb;
begin
  -- Validate input before touching anything.
  if p_first_name is not null then
    v_first_name := regexp_replace(private.trim_space(p_first_name), '[[:space:]]+', ' ', 'g');
    if char_length(v_first_name) not between 1 and 40 then
      raise exception 'invalid_input';
    end if;
  end if;
  if p_bio is not null then
    v_bio := nullif(regexp_replace(private.trim_space(p_bio), '[[:space:]]+', ' ', 'g'), '');
    if v_bio is not null and char_length(v_bio) > 120 then
      raise exception 'invalid_input';
    end if;
  end if;
  if p_tags is not null then
    v_tags := private.normalize_tags(p_tags);
  end if;
  if p_avatar is not null and p_avatar not between 0 and 7 then
    raise exception 'invalid_input';
  end if;

  select true into v_exists from public.profiles p where p.id = v_me for update;

  if v_exists then
    update public.profiles p
       set first_name = coalesce(v_first_name, p.first_name),
           bio = case when p_bio is null then p.bio else v_bio end,
           tags = coalesce(v_tags, p.tags),
           avatar = coalesce(p_avatar::smallint, p.avatar),
           updated_at = now()
     where p.id = v_me;
  else
    if v_first_name is null then
      raise exception 'invalid_input';
    end if;
    insert into public.profiles (id, first_name, bio, tags, avatar)
    values (v_me, v_first_name, v_bio, coalesce(v_tags, '{}'),
            coalesce(p_avatar::smallint, private.default_avatar(v_me)))
    on conflict (id) do nothing;
  end if;

  select jsonb_build_object(
           'id', p.id, 'first_name', p.first_name, 'bio', p.bio, 'tags', to_jsonb(p.tags),
           'avatar', p.avatar, 'created_at', p.created_at, 'updated_at', p.updated_at,
           'tour_done_at', p.tour_done_at)
    into v_row
  from public.profiles p
  where p.id = v_me;
  return v_row;
end;
$$;

-- ===========================================================================================
-- 5. F21 and F22: codes
-- ===========================================================================================

-- Three new notification kinds, ids only like the others:
--   upgraded           F22: to both people when a scan turns an introduced pair into met, so
--                      the code's owner also sees "You've met in person" (the scanner has
--                      the outcome from the call).
--   already_connected  to a code's owner when someone already connected scanned it (F22).
--   intro_closed       F25: to the mutual and the waiting targets when a request ends by a
--                      cancel, a block or a removal, and to a target when someone else ends
--                      their introduction (close_request, close_target). Never to the
--                      requester, never to the person who acted.
alter table public.notifications drop constraint notifications_shape_check;
alter table public.notifications add constraint notifications_shape_check check (
     (kind in ('connected', 'upgraded', 'already_connected')
        and actor_id is not null and request_id is null and conversation_id is null)
  or (kind in ('intro_request', 'intro_vouched', 'intro_closed')
        and request_id is not null and actor_id is null and conversation_id is null)
  or (kind = 'intro_accepted'
        and request_id is not null and conversation_id is not null and actor_id is null)
);

-- F21: one live code per person, 90 new codes per rolling hour.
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
  v_recent integer;
begin
  -- One call at a time per person, so the count below sees every earlier code.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:qr:' || v_me::text, 0));

  -- Housekeeping: a code older than an hour no longer counts for anything.
  delete from public.qr_tokens t
   where t.user_id = v_me and t.created_at <= now() - interval '1 hour';

  -- At most 90 new codes per person per rolling hour. Meet makes at most 60.
  select count(*) into v_recent from public.qr_tokens t where t.user_id = v_me;
  if v_recent >= 90 then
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

-- F22: the scan's outcome, from the rows that exist before it.
--   connected    no row                -> both met rows, both get `connected`
--   upgraded     an introduced row     -> both rows become met, dated now; both get `upgraded`
--   reconnected  one met row (F20)     -> the missing row comes back, with the first date;
--                                         both get `connected`
--   already      both met rows         -> nothing changes; the owner gets `already_connected`
-- The result stays the flat contact (build 1 reads it) plus `outcome`. Blocked, expired, used
-- and own codes still answer not_allowed. Every scan uses the code up.
create or replace function public.redeem_qr_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_owner uuid;
  v_met integer;
  v_introduced integer;
  v_outcome text;
  v_since timestamptz;
  v_connected_at timestamptz;
begin
  if p_token is null or char_length(p_token) not between 16 and 128 then
    raise exception 'not_allowed';
  end if;

  update public.qr_tokens t
     set redeemed_at = now()
   where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and t.redeemed_at is null
     and t.expires_at > now()
     and t.user_id <> v_me
     and not private.blocked_either(t.user_id, v_me)
  returning t.user_id into v_owner;

  if v_owner is null then
    raise exception 'not_allowed';
  end if;

  select count(*) filter (where c.kind = 'met'),
         count(*) filter (where c.kind = 'introduced'),
         min(c.created_at)
    into v_met, v_introduced, v_since
  from public.connections c
  where (c.user_a = v_me and c.user_b = v_owner)
     or (c.user_a = v_owner and c.user_b = v_me);

  v_outcome := case
                 when v_introduced > 0 then 'upgraded'
                 when v_met = 2 then 'already'
                 when v_met = 1 then 'reconnected'
                 else 'connected'
               end;

  if v_outcome = 'already' then
    insert into public.notifications (user_id, kind, actor_id)
    values (v_owner, 'already_connected', v_me);
  else
    -- "Met in person, <date>": the first scan; an introduced pair meets now; a pair that one of
    -- them removed one way keeps the date of the row that was left.
    insert into public.connections as c (user_a, user_b, kind, introduced_by, created_at)
    values (v_me, v_owner, 'met', null, case when v_outcome = 'reconnected' then v_since else now() end),
           (v_owner, v_me, 'met', null, case when v_outcome = 'reconnected' then v_since else now() end)
    on conflict (user_a, user_b) do update
      set kind = 'met',
          introduced_by = null,
          created_at = excluded.created_at;

    insert into public.notifications (user_id, kind, actor_id)
    values (v_owner, case when v_outcome = 'upgraded' then 'upgraded' else 'connected' end, v_me),
           (v_me, case when v_outcome = 'upgraded' then 'upgraded' else 'connected' end, v_owner);
  end if;

  select c.created_at into v_connected_at
  from public.connections c where c.user_a = v_me and c.user_b = v_owner;

  return (
    select jsonb_build_object(
             'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
             'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', v_connected_at,
             'outcome', v_outcome)
    from public.profiles p where p.id = v_owner
  );
end;
$$;

-- ===========================================================================================
-- 6. F26: one row per person vouched to (intro_targets)
-- ===========================================================================================

-- One introduction per person the mutual picked (1 to 3 per request). Each answers on its
-- own. Functions only: RLS on, no policy, no grant to any API role.
--   requester_closed_at: moved here from intro_requests (security review p2). Set only when
--   the requester's own block closed this row: the requester reads it as still waiting until
--   then. See block_user() and request_items().
--   pick: 1 to 3, the order the mutual picked them in. All rows of one vouch share created_at.
create table public.intro_targets (
  request_id uuid not null references public.intro_requests (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  pick smallint not null default 1,
  vouch_note text not null,
  status text not null default 'pending',
  conversation_id uuid references public.conversations (id) on delete set null,
  close_reason text,
  closed_by uuid references public.profiles (id) on delete set null,
  answered_at timestamptz,
  closed_at timestamptz,
  requester_closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (request_id, target_id),
  constraint intro_targets_pick_key unique (request_id, pick),
  constraint intro_targets_pick_check check (pick between 1 and 3),
  constraint intro_targets_status_check check (status in ('pending', 'accepted', 'closed')),
  constraint intro_targets_close_reason_check
    check (close_reason is null or close_reason in ('ignored', 'blocked', 'removed', 'cancelled')),
  -- 500 like the old intro_requests_note_check (the handoff's 280 would refuse notes the app
  -- allows today and notes already stored).
  constraint intro_targets_note_check check (char_length(vouch_note) between 1 and 500),
  constraint intro_targets_shape_check check (
       (status = 'pending'
          and answered_at is null and closed_at is null and close_reason is null
          and conversation_id is null)
    or (status = 'accepted'
          and answered_at is not null and closed_at is null and close_reason is null)
    or (status = 'closed'
          and closed_at is not null and close_reason is not null
          and (answered_at is not null) = (close_reason = 'ignored'))
  ),
  constraint intro_targets_requester_closed_check
    check (requester_closed_at is null or (status = 'closed' and close_reason = 'blocked'))
);
create index intro_targets_target_idx on public.intro_targets (target_id);

alter table public.intro_targets enable row level security;
revoke all on public.intro_targets from anon, authenticated;

-- A request has one chat per person who accepted.
alter table public.conversations drop constraint conversations_request_id_key;
create index conversations_request_idx on public.conversations (request_id) where request_id is not null;

-- Move each request's target, note and answer into intro_targets.
insert into public.intro_targets
  (request_id, target_id, vouch_note, status, conversation_id, close_reason, closed_by,
   answered_at, closed_at, requester_closed_at, created_at, updated_at)
select r.id,
       r.target_id,
       r.vouch_note,
       case r.status when 'pending_acceptance' then 'pending' when 'accepted' then 'accepted' else 'closed' end,
       case when r.status = 'accepted'
            then (select c.id from public.conversations c where c.request_id = r.id) end,
       case when r.status = 'closed' then r.close_reason end,
       case when r.status = 'closed' then r.closed_by end,
       r.answered_at,
       case when r.status = 'closed' then r.closed_at end,
       r.requester_closed_at,
       r.vouched_at,
       r.updated_at
from public.intro_requests r
where r.target_id is not null;

-- Then reshape intro_requests. The guard would refuse the status rename: drop it first.
drop trigger intro_requests_guard on public.intro_requests;
alter table public.intro_requests
  drop constraint intro_requests_status_check,
  drop constraint intro_requests_close_reason_check,
  drop constraint intro_requests_people_check,
  drop constraint intro_requests_note_check,
  drop constraint intro_requests_shape_check,
  drop constraint intro_requests_requester_closed_check;

-- pending_acceptance is now `vouched`. A request-level `ignored` (its one target ignored) is
-- now `answered`: every target answered or ran out. An accepted request is finished at its
-- first accept (F27: closed_at is set at accepted or closed).
update public.intro_requests r
   set status = case r.status when 'pending_acceptance' then 'vouched' else r.status end,
       close_reason = case r.close_reason when 'ignored' then 'answered' else r.close_reason end,
       closed_at = case when r.status = 'accepted' then r.answered_at else r.closed_at end;

alter table public.intro_requests
  drop column target_id,
  drop column vouch_note,
  drop column answered_at,
  drop column requester_closed_at;

alter table public.intro_requests
  add constraint intro_requests_status_check
    check (status in ('pending_vouch', 'vouched', 'accepted', 'closed')),
  -- passed: the mutual passed. blocked, removed, cancelled: a block, a removal (F20) or the
  -- requester (F25) ended it. answered: every target ignored, ran out, or was closed.
  add constraint intro_requests_close_reason_check
    check (close_reason is null or close_reason in ('passed', 'blocked', 'removed', 'cancelled', 'answered')),
  add constraint intro_requests_people_check check (requester_id <> mutual_id),
  add constraint intro_requests_shape_check check (
       (status = 'pending_vouch'
          and vouched_at is null and closed_at is null and close_reason is null)
    or (status = 'vouched'
          and vouched_at is not null and closed_at is null and close_reason is null)
    or (status = 'accepted'
          and vouched_at is not null and closed_at is not null and close_reason is null)
    or (status = 'closed'
          and closed_at is not null and close_reason is not null
          and (close_reason <> 'answered' or vouched_at is not null))
  );

-- The request moves pending_vouch -> vouched -> accepted | closed, or pending_vouch -> closed.
-- A finished request changes only by the closed_by set-null of a deleted profile.
-- updated_at is set on every other change (F27).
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
  then
    raise exception 'intro request fields are immutable';
  end if;

  if new.status is distinct from old.status and not (
       (old.status = 'pending_vouch' and new.status in ('vouched', 'closed'))
    or (old.status = 'vouched' and new.status in ('accepted', 'closed'))
  ) then
    raise exception 'intro request status cannot move from % to %', old.status, new.status;
  end if;

  if old.status in ('accepted', 'closed') and new is distinct from old then
    if (new.status, new.vouched_at, new.closed_at, new.close_reason)
       is not distinct from (old.status, old.vouched_at, old.closed_at, old.close_reason)
       and new.closed_by is null and old.closed_by is not null then
      return new;
    end if;
    raise exception 'a finished intro request cannot change';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger intro_requests_guard
  before update on public.intro_requests
  for each row execute function private.intro_requests_guard();

-- A target row moves pending -> accepted | closed. Finished rows change only by set-null
-- cascades (closed_by, conversation_id) and by requester_closed_at moving earlier.
create function private.intro_targets_guard()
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

  if old.status in ('accepted', 'closed') and new is distinct from old then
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

create trigger intro_targets_guard
  before update on public.intro_targets
  for each row execute function private.intro_targets_guard();

-- ===========================================================================================
-- 7. F25, F26: request helpers
-- ===========================================================================================

-- Open as the requester sees it: waiting and inside its 7 days, or closed only by a masked
-- close of their own that has not reached its time. Used by the ask limits (F24), the
-- duplicate check, get_ask_status and cancel_intro_request, so none of them can tell a
-- masked close from a waiting request.
create function private.open_for_requester(p_request uuid, p_status text, p_created_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select now() < p_created_at + private.request_ttl()
     and (p_status in ('pending_vouch', 'vouched')
          or (p_status = 'closed'
              and exists (select 1 from public.intro_targets t
                          where t.request_id = p_request and t.requester_closed_at > now())));
$$;

-- After a target row changes: any accept makes the request accepted (for good); no row left
-- waiting and none accepted closes it ('answered'). A request with no target rows (the only
-- target deleted their account) is left to run out.
create function private.roll_up_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.intro_requests r
     set status = 'accepted', closed_at = now()
   where r.id = p_request
     and r.status = 'vouched'
     and exists (select 1 from public.intro_targets t
                 where t.request_id = r.id and t.status = 'accepted');

  update public.intro_requests r
     set status = 'closed', close_reason = 'answered', closed_at = now()
   where r.id = p_request
     and r.status = 'vouched'
     and exists (select 1 from public.intro_targets t where t.request_id = r.id)
     and not exists (select 1 from public.intro_targets t
                     where t.request_id = r.id and t.status in ('pending', 'accepted'));
end;
$$;

-- End a whole request (pass is separate): its waiting targets close, and the request closes
-- if it is still open. An accepted request stays accepted; only its waiting targets close.
-- F25 and rule 8: whoever closed it (a cancel, a block, a removal), the same id-only
-- intro_closed goes to the mutual (if the request was still open and they did not close it)
-- and to each waiting target. The requester never gets one: every ending reads the same to
-- them, as before.
create function private.close_request(p_request uuid, p_reason text, p_by uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, request_id)
  select x.user_id, 'intro_closed', p_request
  from (
    select r.mutual_id as user_id
    from public.intro_requests r
    where r.id = p_request and r.status in ('pending_vouch', 'vouched')
    union
    select t.target_id
    from public.intro_targets t
    where t.request_id = p_request and t.status = 'pending'
  ) x
  where x.user_id is distinct from p_by;

  update public.intro_targets t
     set status = 'closed', close_reason = p_reason, closed_by = p_by, closed_at = now()
   where t.request_id = p_request and t.status = 'pending';

  update public.intro_requests r
     set status = 'closed', close_reason = p_reason, closed_by = p_by, closed_at = now()
   where r.id = p_request and r.status in ('pending_vouch', 'vouched');
end;
$$;

-- End one introduction, then roll the request up. p_mask: requester_closed_at (block only).
-- 'ignored' is the target's own answer (answered_at). If someone else ended it, the target
-- gets the same intro_closed as for a cancel, so a block by the requester (whom the target
-- cannot see) reads like any other ending. Nobody else is told: the mutual sees the row
-- close on their next load, with no decision time.
create function private.close_target(
  p_request uuid,
  p_target uuid,
  p_reason text,
  p_by uuid,
  p_mask timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.intro_targets t
     set status = 'closed', close_reason = p_reason, closed_by = p_by, closed_at = now(),
         answered_at = case when p_reason = 'ignored' then now() end,
         requester_closed_at = p_mask
   where t.request_id = p_request and t.target_id = p_target and t.status = 'pending';

  if found and p_target is distinct from p_by then
    insert into public.notifications (user_id, kind, request_id)
    values (p_target, 'intro_closed', p_request);
  end if;

  perform private.roll_up_request(p_request);
end;
$$;

-- ===========================================================================================
-- 8. F20: bridging needs both rows
-- ===========================================================================================

-- A target the mutual may pick: the mutual's met contact in both directions, with no row in
-- either direction to the requester (respond_to_intro writes both introduced rows), and no
-- block with either of them.
create or replace function private.vouch_eligible(p_mutual uuid, p_requester uuid, p_target uuid)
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
       and private.met_both(p_mutual, p_target)
       and not private.connected_either(p_requester, p_target)
       and not private.blocked_either(p_target, p_requester)
       and not private.blocked_either(p_target, p_mutual),
     false);
$$;

-- Second hop: me -> mutual and mutual -> person, each met both ways. A person I have any row
-- with, in either direction, is never a second hop.
create or replace function public.search_network(p_tags text[] default '{}'::text[], p_text text default ''::text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_wanted text[];
  v_lexemes text[];
  v_direct jsonb;
  v_through jsonb;
  v_tags jsonb;
begin
  if p_text is not null and char_length(p_text) > 500 then
    raise exception 'invalid_input';
  end if;
  v_wanted := private.normalize_tags(coalesce(p_tags, '{}'));
  v_lexemes := private.ask_lexemes(p_text);

  if cardinality(v_wanted) = 0 and cardinality(v_lexemes) = 0 then
    return jsonb_build_object('tags', '[]'::jsonb, 'direct', '[]'::jsonb, 'through', '[]'::jsonb);
  end if;

  with direct as (
    select p.id, p.first_name, p.avatar, p.tags, c.kind,
           ip.first_name as introduced_by_name,
           greatest(c.created_at, private.last_shared_activity(v_me, p.id)) as last_active_at,
           private.tag_hits(p.tags, v_wanted, v_lexemes) as hits
    from public.connections c
    join public.profiles p on p.id = c.user_b
    left join public.profiles ip on ip.id = c.introduced_by
    where c.user_a = v_me
      and not private.blocked_either(v_me, c.user_b)
  ),
  second as (
    select c1.user_b as mutual_id, c2.user_b as person_id,
           private.tag_hits(p.tags, v_wanted, v_lexemes) as hits
    from public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.kind = 'met'
    join public.profiles p on p.id = c2.user_b
    where c1.user_a = v_me
      and c1.kind = 'met'
      and c2.user_b <> v_me
      and private.met_both(v_me, c1.user_b)
      and private.met_both(c1.user_b, c2.user_b)
      and not private.blocked_either(v_me, c1.user_b)
      and not private.blocked_either(v_me, c2.user_b)
      and not private.connected_either(v_me, c2.user_b)
  ),
  direct_hits as (
    select d.id, d.first_name, d.avatar, d.tags, d.kind, d.introduced_by_name, d.last_active_at, d.hits
    from direct d
    where cardinality(d.hits) > 0
    order by cardinality(d.hits) desc, (d.kind = 'met') desc, d.last_active_at desc, d.id
    limit 50
  ),
  through_counts as (
    select g.mutual_id, count(distinct g.person_id) as n
    from second g
    where cardinality(g.hits) > 0
    group by g.mutual_id
  ),
  matched_tags as (
    select distinct unnest(d.hits) as tag from direct d
    union
    select distinct unnest(g.hits) from second g
  )
  select
    (select coalesce(jsonb_agg(mt.tag order by mt.tag), '[]'::jsonb) from matched_tags mt),
    (select coalesce(jsonb_agg(
              jsonb_build_object(
                'id', d.id, 'first_name', d.first_name, 'avatar', d.avatar,
                'tags', to_jsonb(d.tags), 'kind', d.kind,
                'introduced_by_name', d.introduced_by_name,
                'matched_tags', to_jsonb(d.hits))
              order by cardinality(d.hits) desc, (d.kind = 'met') desc, d.last_active_at desc, d.id),
            '[]'::jsonb)
       from direct_hits d),
    (select coalesce(jsonb_agg(
              jsonb_build_object('mutual', private.person(tc.mutual_id), 'count', tc.n)
              order by tc.n desc, mp.first_name, tc.mutual_id),
            '[]'::jsonb)
       from (select t.mutual_id, t.n from through_counts t order by t.n desc, t.mutual_id limit 20) tc
       join public.profiles mp on mp.id = tc.mutual_id)
    into v_tags, v_direct, v_through;

  return jsonb_build_object('tags', v_tags, 'direct', v_direct, 'through', v_through);
end;
$$;

-- tags_from_ask's list: my contacts' tags and my second hop's, with the same both-ways rule.
create or replace function public.ai_network_tags(p_user uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select c.user_b as id
    from public.connections c
    where c.user_a = p_user
      and not private.blocked_either(p_user, c.user_b)
    union
    select c2.user_b
    from public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.kind = 'met'
    where c1.user_a = p_user
      and c1.kind = 'met'
      and c2.user_b <> p_user
      and private.met_both(p_user, c1.user_b)
      and private.met_both(c1.user_b, c2.user_b)
      and not private.blocked_either(p_user, c1.user_b)
      and not private.blocked_either(p_user, c2.user_b)
  )
  select coalesce((array_agg(distinct t.tag order by t.tag))[1:500], '{}')
  from people pe
  join public.profiles p on p.id = pe.id
  cross join lateral unnest(p.tags) as t(tag);
$$;

-- The request's mutual, while it waits for them. The requester must still be met both ways.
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
  select r.requester_id, r.tags,
         case when cardinality(r.tags) = 0 then private.ask_lexemes(r.message) else '{}'::text[] end
    into v_requester, v_tags, v_lexemes
  from public.intro_requests r
  where r.id = p_request
    and r.mutual_id = v_me
    and r.status = 'pending_vouch'
    and r.created_at > now() - private.request_ttl();

  if v_requester is null
     or private.blocked_either(v_me, v_requester)
     or not private.met_both(v_requester, v_me) then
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
      select e.id, e.first_name, e.avatar, e.tags, e.hits, e.last_active_at
      from eligible e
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

-- F19/F20: can_introduce is true only while we are met both ways (then I can ask them).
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
           'tags', to_jsonb(p.tags),
           'kind', c.kind,
           'connected_at', c.created_at,
           'bio', case when c.kind = 'met' then p.bio end,
           'introduced_by_name', case when c.kind = 'introduced' then ip.first_name end,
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
           'can_introduce', private.met_both(v_me, p.id))
    into v_result
  from public.connections c
  join public.profiles p on p.id = c.user_b
  left join public.profiles ip on ip.id = c.introduced_by
  where c.user_a = v_me
    and c.user_b = p_contact
    and not private.blocked_either(v_me, p_contact);

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

-- ===========================================================================================
-- 9. F24: limits on asking
-- ===========================================================================================

-- Accounts the asking limits skip. Filled only by tests/backend (helpers/world.ts) on the
-- local stack, so the older tests can ask one mutual many times. Never written on the hosted
-- project; no API role can read or write it.
create table private.ask_limit_exempt (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.ask_limit_exempt enable row level security;
revoke all on private.ask_limit_exempt from public, anon, authenticated, service_role;

-- F24 replaces "20 per hour" with four limits, each with its own code (about the caller's
-- own activity only, so rule 11 holds). Checked after the mutual is found reachable and after
-- the same-ask check, so a retry still returns the open request.
--   ask_open         a request to this mutual is open (as I see it)
--   ask_cooldown     my last request to this mutual was made less than 12 hours ago
--   ask_open_limit   5 open requests in all
--   ask_daily_limit  10 requests made in the last 24 hours
create or replace function public.create_intro_request(p_mutual uuid, p_message text, p_tags text[] default '{}'::text[])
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
begin
  if char_length(v_message) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_tags := private.normalize_tags(coalesce(p_tags, '{}'));
  v_me := private.require_profile();

  -- One ask at a time per person, so the checks below see every earlier ask of mine.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:requests:' || v_me::text, 0));

  -- Security requirement 3 and F20: the mutual must be met, both ways, and not blocked.
  -- Checked first, so nothing below answers for a mutual out of reach.
  if p_mutual is null
     or not private.met_both(v_me, p_mutual)
     or private.blocked_either(v_me, p_mutual) then
    raise exception 'not_allowed';
  end if;

  -- The same ask again (a double tap, a retry): my own open request, unchanged.
  select r.id into v_id
  from public.intro_requests r
  where r.requester_id = v_me
    and r.mutual_id = p_mutual
    and private.open_for_requester(r.id, r.status, r.created_at)
    and r.tags @> v_tags
    and r.tags <@ v_tags
  order by r.created_at, r.id
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  if not exists (select 1 from private.ask_limit_exempt e where e.user_id = v_me) then
    if exists (
      select 1 from public.intro_requests r
      where r.requester_id = v_me and r.mutual_id = p_mutual
        and private.open_for_requester(r.id, r.status, r.created_at)
    ) then
      raise exception 'ask_open';
    end if;

    if exists (
      select 1 from public.intro_requests r
      where r.requester_id = v_me and r.mutual_id = p_mutual
        and r.created_at > now() - interval '12 hours'
    ) then
      raise exception 'ask_cooldown';
    end if;

    if (select count(*) from public.intro_requests r
        where r.requester_id = v_me
          and r.created_at > now() - private.request_ttl()
          and private.open_for_requester(r.id, r.status, r.created_at)) >= 5 then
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

-- What the app needs to draw the limits before they are hit (F24): "Asked", "Ask again at
-- 9:40", and the two lines under a disabled send. My own requests only.
--   mutuals: one entry per mutual with an open request (as I see it) or a cooldown.
--   daily_free_at: when the daily count drops below the limit, if it is at the limit.
create function public.get_ask_status()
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
  select count(*) into v_open
  from public.intro_requests r
  where r.requester_id = v_me
    and r.created_at > now() - private.request_ttl()
    and private.open_for_requester(r.id, r.status, r.created_at);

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
           (array_agg(r.id order by r.created_at desc)
              filter (where private.open_for_requester(r.id, r.status, r.created_at)))[1] as open_id,
           case when max(r.created_at) > now() - interval '12 hours'
                then max(r.created_at) + interval '12 hours' end as cooldown_until
    from public.intro_requests r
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
-- 10. F26: vouch for 1 to 3 people; answer per person; blocks per person
-- ===========================================================================================

-- p_targets: [{"target": uuid, "note": text}], 1 to 3 different people. All or nothing: one
-- that fails the checks refuses the whole call with not_allowed.
create function public.submit_vouch(p_request uuid, p_targets jsonb)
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
  v_i integer;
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
  where r.id = p_request
    and r.mutual_id = v_me
    and r.status = 'pending_vouch'
    and r.created_at > now() - private.request_ttl()
  for update;

  if v_requester is null
     or not private.met_both(v_requester, v_me)
     or private.blocked_either(v_me, v_requester) then
    raise exception 'not_allowed';
  end if;
  for v_i in 1 .. cardinality(v_targets) loop
    if not private.vouch_eligible(v_me, v_requester, v_targets[v_i]) then
      raise exception 'not_allowed';
    end if;
  end loop;

  update public.intro_requests r
     set status = 'vouched', vouched_at = now()
   where r.id = p_request;

  insert into public.intro_targets (request_id, target_id, pick, vouch_note)
  select p_request, x.target, x.pick, x.note
  from unnest(v_targets, v_notes) with ordinality as x(target, note, pick);

  insert into public.notifications (user_id, kind, request_id)
  select x.target, 'intro_vouched', p_request
  from unnest(v_targets) as x(target);
end;
$$;

-- Kept for TestFlight build 1, which vouches for one person. Same rules.
create or replace function public.submit_vouch(p_request uuid, p_target uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.submit_vouch(
    p_request,
    jsonb_build_array(jsonb_build_object('target', p_target, 'note', coalesce(p_note, ''))));
end;
$$;

-- The target answers for their own row only. Accept: introduced rows (unless the two already
-- have one), a three-person chat for this target, the system line and this target's note.
-- Then the request rolls up. Other targets never learn about this one.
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

  -- The request row is locked so two targets answering at once roll up one after the other.
  select r.requester_id, r.mutual_id into v_requester, v_mutual
  from public.intro_requests r
  where r.id = p_request
    and r.status in ('vouched', 'accepted')
    and r.created_at > now() - private.request_ttl()
  for update;

  select t.vouch_note into v_note
  from public.intro_targets t
  where t.request_id = p_request and t.target_id = v_me and t.status = 'pending'
  for update;

  if v_requester is null or v_note is null then
    raise exception 'not_allowed';
  end if;

  if not p_accept then
    perform private.close_target(p_request, v_me, 'ignored', v_me, null);
    return jsonb_build_object('conversation_id', null);
  end if;

  -- A block between any two of the three ends every path (security requirement 3).
  -- block_user() already closes such rows; this guards the race.
  if private.blocked_either(v_requester, v_mutual)
     or private.blocked_either(v_requester, v_me)
     or private.blocked_either(v_mutual, v_me) then
    raise exception 'not_allowed';
  end if;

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
  perform private.roll_up_request(p_request);

  insert into public.notifications (user_id, kind, request_id, conversation_id)
  values (v_requester, 'intro_accepted', p_request, v_conversation),
         (v_mutual, 'intro_accepted', p_request, v_conversation);

  return jsonb_build_object('conversation_id', v_conversation);
end;
$$;

-- Blocks. Unchanged up to the requests; the request part works per target now.
create or replace function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_recent integer;
  v_row record;
begin
  if p_user is null or p_user = v_me then
    raise exception 'not_allowed';
  end if;

  -- One call at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:blocks:' || v_me::text, 0));
  delete from private.block_calls bc
   where bc.user_id = v_me and bc.called_at <= now() - interval '24 hours';
  select count(*) into v_recent from private.block_calls bc where bc.user_id = v_me;
  if v_recent >= 10 then
    raise exception 'rate_limited';
  end if;
  insert into private.block_calls (user_id) values (v_me);

  if not exists (select 1 from public.profiles p where p.id = p_user) then
    return;
  end if;

  insert into public.blocks (blocker_id, blocked_id)
  values (v_me, p_user)
  on conflict (blocker_id, blocked_id) do nothing;

  delete from public.connections c
   where (c.user_a = v_me and c.user_b = p_user)
      or (c.user_a = p_user and c.user_b = v_me);

  update public.conversation_members cm
     set removed_at = now()
    from public.conversations c
   where c.kind = 'direct'
     and c.direct_low = least(v_me, p_user)
     and c.direct_high = greatest(v_me, p_user)
     and cm.conversation_id = c.id
     and cm.user_id = v_me;

  -- Requests: only open ones (inside their 7 days). An expired one already reads closed;
  -- writing it now would give it a new closing time.

  -- 1. A block between the requester and the mutual ends the request: it closes if still
  --    open, and every introduction in it still waiting closes.
  for v_row in
    select r.id
    from public.intro_requests r
    where r.status in ('pending_vouch', 'vouched', 'accepted')
      and r.created_at > now() - private.request_ttl()
      and (v_me, p_user) in ((r.requester_id, r.mutual_id), (r.mutual_id, r.requester_id))
  loop
    perform private.close_request(v_row.id, 'blocked', v_me);
  end loop;

  -- 2. A block between a target and the mutual, or a target and the requester, ends that
  --    introduction only. If I am the requester and they are the target, whom I cannot see
  --    before they accept, the close is masked for me: it reads as waiting to me until the
  --    request's 7 days end (requester_closed_at). Otherwise blocking a guessed id would show
  --    me who was picked. The mutual and the target see it closed now, as for any block.
  for v_row in
    select t.request_id, t.target_id, r.requester_id, r.created_at
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.status = 'pending'
      and r.created_at > now() - private.request_ttl()
      and (v_me, p_user) in ((r.mutual_id, t.target_id), (t.target_id, r.mutual_id),
                             (r.requester_id, t.target_id), (t.target_id, r.requester_id))
  loop
    perform private.close_target(
      v_row.request_id, v_row.target_id, 'blocked', v_me,
      case when v_row.requester_id = v_me and v_row.target_id = p_user
           then v_row.created_at + private.request_ttl() end);
  end loop;

  -- 3. A masked close then ends for the requester at the first later block that would have
  --    closed that introduction had it still been waiting: one between the requester and the
  --    mutual, or between the mutual and that target, either way. A block between the target
  --    and the requester changes nothing (it would not close an introduction to someone else).
  update public.intro_targets t
     set requester_closed_at = now()
    from public.intro_requests r
   where r.id = t.request_id
     and t.requester_closed_at > now()
     and ((v_me, p_user) in ((r.requester_id, r.mutual_id), (r.mutual_id, r.requester_id))
       or (v_me, p_user) in ((r.mutual_id, t.target_id), (t.target_id, r.mutual_id)));
end;
$$;

-- ===========================================================================================
-- 11. F20: remove a connection
-- ===========================================================================================

-- Delete my row; with p_both, theirs too. Not connected either way: not_allowed. No
-- notification in either mode, and the direct chat stays (sending stops once no row is
-- left: can_send_direct). Open requests that went through the two of us lose their bridge
-- and close, as any request closes: "Closed", no reason. This is wider than the handoff's
-- one-way row (which names only "they asked me"): a request left open across a cut bridge
-- would fail later with an error that hints at the removal.
--   They or I asked the other: the whole request.
--   One of us vouched to the other: that introduction only.
-- An introduction between a requester and a target is left alone, so removing someone can
-- never test whether they were picked.
create function public.remove_connection(p_contact uuid, p_both boolean)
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
    perform private.close_target(v_row.request_id, v_row.target_id, 'removed', v_me, null);
  end loop;

  -- A masked close ends for the requester here too, as after a block between the same two.
  update public.intro_targets t
     set requester_closed_at = now()
    from public.intro_requests r
   where r.id = t.request_id
     and t.requester_closed_at > now()
     and ((v_me, p_contact) in ((r.requester_id, r.mutual_id), (r.mutual_id, r.requester_id))
       or (v_me, p_contact) in ((r.mutual_id, t.target_id), (t.target_id, r.mutual_id)));
end;
$$;

-- ===========================================================================================
-- 12. F25: cancel a request
-- ===========================================================================================

-- The requester, while the request reads Waiting to them (open_for_requester; never once any
-- target accepted). The request and its waiting targets close ('cancelled'); close_request()
-- sends the mutual and each waiting target the id-only intro_closed that a block or a
-- removal would send, so their Inbox refreshes and nothing says why. A request that only
-- reads waiting because of my own masked close changes nothing for anyone else: its mask
-- ends now and no notification is written.
create function public.cancel_intro_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_status text;
  v_created timestamptz;
begin
  select r.status, r.created_at into v_status, v_created
  from public.intro_requests r
  where r.id = p_request and r.requester_id = v_me
  for update;

  if v_status is null or not private.open_for_requester(p_request, v_status, v_created) then
    raise exception 'not_allowed';
  end if;

  if v_status in ('pending_vouch', 'vouched') then
    perform private.close_request(p_request, 'cancelled', v_me);
  end if;

  update public.intro_targets t
     set requester_closed_at = now()
   where t.request_id = p_request and t.requester_closed_at > now();
end;
$$;

-- ===========================================================================================
-- 13. F26, F27: Inbox and Past requests
-- ===========================================================================================

-- One row per request I take part in, masked for my role (security requirement 7).
--   item         what the app gets (see InboxRequest in src/lib/api.types.ts). No closing
--                time: a pass, an ignore, a block and an expiry stay the same whole item
--                (rule 8; tests/backend/handoff-checks.test.ts).
--   done_at      when it finished, as I may see it (null while open). Only decides Inbox or
--                Past requests (7 days after it); never returned, never sorted on.
--   needs_answer the mutual before the vouch; a target before they answer
--   group_rank   0 needs my answer, 1 waiting, 2 accepted, 3 closed (F27)
--   activity_at  newest first inside a group, from times I already see: for an accepted
--                row the latest accept (its chat shows that time anyway; for the target, their
--                own accept), else the row's own time (sort_at). Never updated_at or a closing
--                time, which would order closed rows by when someone passed, ignored or
--                blocked.
--   sort_at      the time the row shows: asked_at, or vouched_at for the target
-- Requests with someone I blocked are left out, as before; with several targets, a target I
-- blocked is left out of the list instead.
drop function private.request_items(uuid);

create function private.request_items(p_viewer uuid)
returns table (
  item jsonb,
  done_at timestamptz,
  needs_answer boolean,
  group_rank integer,
  activity_at timestamptz,
  sort_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  -- As the requester. Targets are hidden until they accept; then the latest one who accepted
  -- (and whom I have not blocked) is `target`, with their note and the newest chat.
  with req as (
    select r.id, r.requester_id, r.mutual_id, r.message, r.tags, r.status, r.created_at,
           r.closed_at, r.created_at + private.request_ttl() as expires_at,
           m.mask_until, m.accepted_count, m.last_accept,
           s.target_id as shown_target, s.vouch_note as shown_note
    from public.intro_requests r
    cross join lateral (
      select max(t.requester_closed_at) as mask_until,
             count(*) filter (where t.status = 'accepted') as accepted_count,
             max(t.answered_at) filter (where t.status = 'accepted') as last_accept
      from public.intro_targets t
      where t.request_id = r.id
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
  req_s as (
    select q.id, q.requester_id, q.mutual_id, q.message, q.tags, q.status, q.created_at,
           q.closed_at, q.expires_at, q.mask_until, q.accepted_count, q.last_accept,
           q.shown_target, q.shown_note,
           case
             when q.status = 'accepted' then 'accepted'
             when q.status in ('pending_vouch', 'vouched') and now() < q.expires_at then 'waiting'
             when q.status = 'closed' and q.mask_until > now() then 'waiting'
             else 'closed'
           end as v_status
    from req q
  ),
  req_d as (
    select q.id, q.requester_id, q.mutual_id, q.message, q.tags, q.created_at, q.closed_at,
           q.accepted_count, q.last_accept, q.shown_target, q.shown_note, q.v_status,
           case
             when q.status = 'accepted' then q.closed_at
             when q.v_status = 'waiting' then null
             when q.status in ('pending_vouch', 'vouched') then q.expires_at
             -- A masked close finishes, for me, at requester_closed_at.
             else least(greatest(q.closed_at, coalesce(q.mask_until, q.closed_at)), q.expires_at)
           end as v_done
    from req_s q
  ),
  -- As the mutual. Each person I vouched to, in the order picked, with their own status.
  mut as (
    select r.id, r.requester_id, r.mutual_id, r.message, r.tags, r.status, r.close_reason,
           r.closed_by, r.created_at, r.vouched_at, r.closed_at,
           r.created_at + private.request_ttl() as expires_at,
           m.last_accept
    from public.intro_requests r
    cross join lateral (
      select max(t.answered_at) filter (where t.status = 'accepted') as last_accept
      from public.intro_targets t
      where t.request_id = r.id
    ) m
    where r.mutual_id = p_viewer
  ),
  mut_s as (
    select u.id, u.requester_id, u.mutual_id, u.message, u.tags, u.status, u.close_reason,
           u.closed_by, u.created_at, u.vouched_at, u.closed_at, u.expires_at, u.last_accept,
           case
             when u.status = 'accepted' then 'accepted'
             when now() >= u.expires_at then 'closed'
             when u.status = 'pending_vouch' then 'needs_answer'
             when u.status = 'vouched' then 'waiting'
             else 'closed'
           end as v_status
    from mut u
  ),
  mut_d as (
    select u.id, u.requester_id, u.mutual_id, u.message, u.tags, u.close_reason, u.closed_by,
           u.created_at, u.vouched_at, u.closed_at, u.expires_at, u.last_accept, u.v_status,
           case
             when u.status = 'accepted' then u.closed_at
             when u.v_status in ('needs_answer', 'waiting') then null
             when u.status in ('pending_vouch', 'vouched') then u.expires_at
             else least(u.closed_at, u.expires_at)
           end as v_done
    from mut_s u
  ),
  -- As a target: my own introduction only.
  tgt as (
    select r.id, r.requester_id, r.mutual_id, r.message, r.tags, r.created_at,
           r.created_at + private.request_ttl() as expires_at,
           t.status as t_status, t.close_reason as t_reason, t.closed_by as t_closed_by,
           t.created_at as t_created, t.answered_at, t.closed_at as t_closed, t.vouch_note,
           t.conversation_id
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.target_id = p_viewer
  ),
  tgt_s as (
    select g.id, g.requester_id, g.mutual_id, g.message, g.tags, g.created_at, g.expires_at,
           g.t_status, g.t_reason, g.t_closed_by, g.t_created, g.answered_at, g.t_closed,
           g.vouch_note, g.conversation_id,
           case
             when g.t_status = 'accepted' then 'accepted'
             when g.t_status = 'pending' and now() < g.expires_at then 'needs_answer'
             else 'closed'
           end as v_status
    from tgt g
  ),
  tgt_d as (
    select g.id, g.requester_id, g.mutual_id, g.message, g.tags, g.created_at, g.t_reason,
           g.t_closed_by, g.t_created, g.answered_at, g.vouch_note, g.conversation_id, g.v_status,
           case
             when g.t_status = 'accepted' then g.answered_at
             when g.v_status = 'needs_answer' then null
             when g.t_status = 'pending' then g.expires_at
             else least(g.t_closed, g.expires_at)
           end as v_done
    from tgt_s g
  )
  select
    jsonb_build_object(
      'id', q.id,
      'role', 'requester',
      'status', q.v_status,
      'outcome', null,
      'requester', private.person(q.requester_id),
      'mutual', private.person(q.mutual_id),
      'target', case when q.v_status = 'accepted' then private.person(q.shown_target) end,
      'message', q.message,
      'tags', to_jsonb(q.tags),
      'vouch_note', case when q.v_status = 'accepted' then q.shown_note end,
      'asked_at', q.created_at,
      'vouched_at', null,
      'conversation_id', case when q.v_status = 'accepted' then (
          select c.id from public.conversations c
          join public.conversation_members cm
            on cm.conversation_id = c.id and cm.user_id = p_viewer and cm.left_at is null
          where c.request_id = q.id
          order by c.created_at desc, c.id
          limit 1) end,
      'targets', null),
    q.v_done,
    false,
    case q.v_status when 'waiting' then 1 when 'accepted' then 2 else 3 end,
    case q.v_status
      when 'accepted' then coalesce(q.last_accept, q.closed_at)
      else q.created_at
    end,
    q.created_at
  from req_d q
  where not exists (select 1 from public.blocks bl
                    where bl.blocker_id = p_viewer and bl.blocked_id = q.mutual_id)
    -- Every person who accepted is someone I blocked: the request is left out, as before.
    and not (q.v_status = 'accepted' and q.accepted_count > 0 and q.shown_target is null)

  union all

  select
    jsonb_build_object(
      'id', u.id,
      'role', 'mutual',
      'status', u.v_status,
      'outcome', case
                   when u.closed_by = p_viewer and u.close_reason = 'passed' then 'passed'
                   when u.vouched_at is not null then 'vouched'
                 end,
      'requester', private.person(u.requester_id),
      'mutual', private.person(u.mutual_id),
      'target', (select private.person(t.target_id)
                 from public.intro_targets t
                 where t.request_id = u.id
                   and not exists (select 1 from public.blocks bl
                                   where bl.blocker_id = p_viewer and bl.blocked_id = t.target_id)
                 order by t.pick
                 limit 1),
      'message', u.message,
      'tags', to_jsonb(u.tags),
      'vouch_note', (select t.vouch_note
                     from public.intro_targets t
                     where t.request_id = u.id
                       and not exists (select 1 from public.blocks bl
                                       where bl.blocker_id = p_viewer and bl.blocked_id = t.target_id)
                     order by t.pick
                     limit 1),
      'asked_at', u.created_at,
      'vouched_at', u.vouched_at,
      'conversation_id', case when u.v_status = 'accepted' then (
          select c.id from public.conversations c
          join public.conversation_members cm
            on cm.conversation_id = c.id and cm.user_id = p_viewer and cm.left_at is null
          where c.request_id = u.id
          order by c.created_at desc, c.id
          limit 1) end,
      -- Always an array for the mutual ([] before the vouch); null for the other roles.
      'targets', (
          select coalesce(jsonb_agg(
                   jsonb_build_object(
                     'person', private.person(t.target_id),
                     'status', case
                                 when t.status = 'accepted' then 'accepted'
                                 when t.status = 'pending' and now() < u.expires_at then 'waiting'
                                 else 'closed'
                               end,
                     'note', t.vouch_note,
                     'conversation_id', case when t.status = 'accepted' then (
                         select cm.conversation_id from public.conversation_members cm
                         where cm.conversation_id = t.conversation_id
                           and cm.user_id = p_viewer and cm.left_at is null) end)
                   order by t.pick), '[]'::jsonb)
          from public.intro_targets t
          where t.request_id = u.id
            and not exists (select 1 from public.blocks bl
                            where bl.blocker_id = p_viewer and bl.blocked_id = t.target_id))),
    u.v_done,
    u.v_status = 'needs_answer',
    case u.v_status when 'needs_answer' then 0 when 'waiting' then 1 when 'accepted' then 2 else 3 end,
    case u.v_status
      when 'accepted' then coalesce(u.last_accept, u.closed_at)
      else u.created_at
    end,
    u.created_at
  from mut_d u
  where not exists (select 1 from public.blocks bl
                    where bl.blocker_id = p_viewer and bl.blocked_id = u.requester_id)

  union all

  select
    jsonb_build_object(
      'id', g.id,
      'role', 'target',
      'status', g.v_status,
      'outcome', case when g.t_closed_by = p_viewer and g.t_reason = 'ignored' then 'ignored' end,
      'requester', private.person(g.requester_id),
      'mutual', private.person(g.mutual_id),
      'target', private.person(p_viewer),
      'message', g.message,
      'tags', to_jsonb(g.tags),
      'vouch_note', g.vouch_note,
      'asked_at', null,
      'vouched_at', g.t_created,
      'conversation_id', case when g.v_status = 'accepted' then (
          select cm.conversation_id from public.conversation_members cm
          where cm.conversation_id = g.conversation_id
            and cm.user_id = p_viewer and cm.left_at is null) end,
      'targets', null),
    g.v_done,
    g.v_status = 'needs_answer',
    case g.v_status when 'needs_answer' then 0 when 'accepted' then 2 else 3 end,
    case g.v_status
      when 'accepted' then g.answered_at
      else g.t_created
    end,
    g.t_created
  from tgt_d g
  where not exists (select 1 from public.blocks bl
                    where bl.blocker_id = p_viewer and bl.blocked_id in (g.requester_id, g.mutual_id));
$$;

-- F27: sorted on the server. Grouped (needs my answer, waiting, accepted, closed), then
-- activity_at and sort_at newest first, then id (see request_items).
create or replace function public.get_inbox()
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
    select jsonb_agg(i.item order by i.group_rank, i.activity_at desc, i.sort_at desc, i.item ->> 'id')
    from private.request_items(v_me) i
    where i.done_at is null or i.done_at > now() - private.request_ttl()
  ), '[]'::jsonb);
end;
$$;

-- F27: Past requests, newest first by the time each row shows (sort_at), at most 200. Not by
-- closing time: that order would tell when a pass, an ignore or a block happened.
create or replace function public.get_past_requests()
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

-- ===========================================================================================
-- 14. F23 and F5
-- ===========================================================================================

-- F23: what the people a mutual can introduce me to know, for suggested asks. Tags only (no
-- id, name or count), at most 20, most widely held first. The people: the mutual's met
-- contacts, met both ways, leaving out me, anyone I have a row with (either direction) and
-- anyone blocked either way with me. Fewer than 2 such people: nothing, so one person's tags
-- are never listed alone.
create function public.get_ask_topics(p_mutual uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if p_mutual is null
     or p_mutual = v_me
     or not private.met_both(v_me, p_mutual)
     or private.blocked_either(v_me, p_mutual) then
    raise exception 'not_allowed';
  end if;

  return coalesce((
    with people as (
      select c.user_b as id
      from public.connections c
      where c.user_a = p_mutual
        and c.kind = 'met'
        and c.user_b <> v_me
        and private.met_both(p_mutual, c.user_b)
        and not private.connected_either(v_me, c.user_b)
        and not private.blocked_either(v_me, c.user_b)
    ),
    held as (
      select t.tag, count(*) as holders
      from people pe
      join public.profiles p on p.id = pe.id
      cross join lateral unnest(p.tags) as t(tag)
      group by t.tag
    ),
    top as (
      select h.tag, h.holders
      from held h
      order by h.holders desc, h.tag
      limit 20
    )
    select jsonb_agg(x.tag order by x.holders desc, x.tag)
    from top x
    where (select count(*) from people) >= 2
  ), '[]'::jsonb);
end;
$$;

-- F5: bio_from_speech runs during onboarding, before the profile row exists, like
-- tags_from_bio. Every other action needs a profile.
create or replace function public.ai_allow_call(p_user uuid, p_action text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  if p_user is null
     or not exists (select 1 from auth.users u where u.id = p_user)
     or (p_action is distinct from 'tags_from_bio'
         and p_action is distinct from 'bio_from_speech'
         and not exists (select 1 from public.profiles p where p.id = p_user)) then
    return false;
  end if;

  -- One call at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:ai:' || p_user::text, 0));
  delete from private.ai_calls a
   where a.user_id = p_user and a.called_at <= now() - interval '1 hour';
  select count(*) into v_recent from private.ai_calls a where a.user_id = p_user;
  if v_recent >= 60 then
    return false;
  end if;
  insert into private.ai_calls (user_id) values (p_user);
  return true;
end;
$$;

-- ===========================================================================================
-- 15. Function grants (security requirement 5), from nothing
-- ===========================================================================================

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not exists (
        select 1 from pg_catalog.pg_depend d
        where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.signature);
  end loop;
end;
$$;

-- The app's API: signed-in users only.
grant execute on function
  public.update_profile(text, text, text[], integer),
  public.get_my_profile(),
  public.delete_account(),
  public.mark_tour_done(),
  public.create_qr_token(),
  public.redeem_qr_token(text),
  public.get_network(),
  public.get_profile(uuid),
  public.remove_connection(uuid, boolean),
  public.search_network(text[], text),
  public.get_tips(),
  public.dismiss_tips(text[]),
  public.create_intro_request(uuid, text, text[]),
  public.get_ask_status(),
  public.get_ask_topics(uuid),
  public.cancel_intro_request(uuid),
  public.get_vouch_candidates(uuid),
  public.submit_vouch(uuid, jsonb),
  public.submit_vouch(uuid, uuid, text),
  public.pass_on_request(uuid),
  public.respond_to_intro(uuid, boolean),
  public.get_inbox(),
  public.get_past_requests(),
  public.open_direct_chat(uuid),
  public.get_chats(),
  public.get_chat(uuid),
  public.delete_conversation(uuid),
  public.mark_read(uuid),
  public.set_typing(uuid, boolean),
  public.set_muted(uuid, boolean),
  public.leave_conversation(uuid),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.get_blocked(),
  public.report_user(uuid, text, text)
to authenticated;

-- The `ai` Edge Function only.
grant execute on function
  public.ai_network_tags(uuid),
  public.ai_allow_call(uuid, text)
to service_role;

-- RLS policies and Realtime Authorization run these as the signed-in caller. `private` is not
-- exposed by the API, so they cannot be called directly; each reads auth.uid() itself.
grant execute on function
  private.can_read_message(bigint, uuid, uuid, timestamptz),
  private.is_conversation_member(uuid),
  private.can_post_message(uuid),
  private.can_use_conversation_topic(text)
to authenticated;
