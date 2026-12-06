-- Meshfolk schema: tables, constraints, indexes, row level security.
-- Source of truth: mf/meshfolk-handoff.md ("Data model", "Security requirements", "Row level security").
-- Changes from the handoff's draft model are marked "CHANGE:" with the reason.

-- ---------------------------------------------------------------------------
-- Schemas and default privileges
-- ---------------------------------------------------------------------------

-- Helpers live in `private`. PostgREST exposes only `public` and `graphql_public`, so nothing here
-- is callable over the API. RLS policies run helpers as the caller, so `authenticated` needs usage.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Nothing new in `public` is reachable by default. Every grant in these migrations is explicit,
-- and tests/backend asserts the final grants from the catalog.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- PUBLIC's execute on new functions is a global default; it cannot be revoked per schema.
alter default privileges revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Constraint helpers (immutable, used in check constraints)
-- ---------------------------------------------------------------------------

-- A valid tag list: at most 12 tags, no duplicates, each 1 to 30 characters, lowercase,
-- words joined by single hyphens ("angel-investing", "c++", "node.js").
create function private.tags_valid(p_tags text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_tags is not null
     and cardinality(p_tags) <= 12
     and array_position(p_tags, null) is null
     and (select count(distinct t) = count(*) from unnest(p_tags) as t)
     and not exists (
       select 1
       from unnest(p_tags) as t
       where char_length(t) not between 1 and 30
          or t <> lower(t)
          or t !~ '^[[:alnum:]][[:alnum:]+#.]*(-[[:alnum:]+#.]+)*$'
     );
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- CHANGE: no profile row exists until onboarding ends (first_name is typed after sign up).
-- update_profile() inserts it. The app treats "no row" as "needs onboarding".
-- CHANGE: avatar has no column default; update_profile() sets private.default_avatar(id),
-- a stable hash of the id, when the person has not picked one.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null,
  bio text,
  tags text[] not null default '{}',
  avatar smallint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Not blank and no whitespace at either end (any whitespace, not only spaces).
  constraint profiles_first_name_check
    check (char_length(first_name) between 1 and 40 and first_name !~ '^[[:space:]]|[[:space:]]$'),
  constraint profiles_bio_check
    check (bio is null or (char_length(bio) between 1 and 120 and bio !~ '^[[:space:]]|[[:space:]]$')),
  constraint profiles_tags_check check (private.tags_valid(tags)),
  constraint profiles_avatar_check check (avatar between 0 and 7)
);
create index profiles_tags_idx on public.profiles using gin (tags);

-- Two rows per connection, one in each direction, always written in one transaction
-- (enforced at commit by connections_pair_check below).
create table public.connections (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  introduced_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  constraint connections_not_self check (user_a <> user_b),
  constraint connections_kind_check check (kind in ('met', 'introduced')),
  -- A met connection has no introducer. When an introduced pair scans in person the row
  -- becomes met and introduced_by is cleared.
  constraint connections_introducer_check check (kind = 'introduced' or introduced_by is null)
);
create index connections_user_b_idx on public.connections (user_b);
create index connections_introduced_by_idx on public.connections (introduced_by) where introduced_by is not null;

create table public.qr_tokens (
  token_hash text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  constraint qr_tokens_hash_check check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint qr_tokens_lifetime_check
    check (expires_at > created_at and expires_at <= created_at + interval '60 seconds')
);
create index qr_tokens_user_idx on public.qr_tokens (user_id, expires_at);

-- CHANGE: added vouched_at, answered_at, closed_at, closed_by and close_reason.
-- They let get_inbox() show each person only their own actions (the mutual sees "You passed",
-- the target "You ignored") while the others see one "closed" with no reason and no decision
-- time (product rule 8, security requirement 7). updated_at is kept for housekeeping only and
-- is never returned.
create table public.intro_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  mutual_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid references public.profiles (id) on delete cascade,  -- null until the mutual picks
  message text not null,
  tags text[] not null default '{}',
  vouch_note text,
  status text not null default 'pending_vouch',
  close_reason text,
  closed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  vouched_at timestamptz,
  answered_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  -- CHANGE (security review): when the requester sees this request close, if not when it
  -- really closed. Set only when the requester's own block closed it by hitting the target,
  -- whom the requester cannot see yet: the request reads "waiting" to them until this time
  -- (the end of its 7 days, or earlier if a later block would have closed it anyway), so a
  -- block cannot be used to test who the target is. See block_user() and request_items().
  requester_closed_at timestamptz,
  constraint intro_requests_status_check
    check (status in ('pending_vouch', 'pending_acceptance', 'accepted', 'closed')),
  constraint intro_requests_close_reason_check
    check (close_reason is null or close_reason in ('passed', 'ignored', 'blocked')),
  constraint intro_requests_people_check
    check (requester_id <> mutual_id
           and (target_id is null or (target_id <> requester_id and target_id <> mutual_id))),
  -- CHANGE: the handoff gives no limit for the ask or the note. 500 characters each, like a
  -- report note; the note becomes the first chat message, which allows 2,000.
  constraint intro_requests_message_check check (char_length(message) between 1 and 500),
  constraint intro_requests_note_check
    check (vouch_note is null or char_length(vouch_note) between 1 and 500),
  constraint intro_requests_tags_check check (private.tags_valid(tags)),
  -- Which fields exist in each status. A closed request may or may not have a target,
  -- depending on whether it closed before or after the vouch.
  constraint intro_requests_shape_check check (
       (status = 'pending_vouch'
          and target_id is null and vouch_note is null and vouched_at is null
          and answered_at is null and closed_at is null and close_reason is null)
    or (status = 'pending_acceptance'
          and vouch_note is not null and vouched_at is not null
          and answered_at is null and closed_at is null and close_reason is null)
    or (status = 'accepted'
          and vouch_note is not null and vouched_at is not null
          and answered_at is not null and closed_at is null and close_reason is null)
    or (status = 'closed' and closed_at is not null and close_reason is not null)
  ),
  constraint intro_requests_requester_closed_check
    check (requester_closed_at is null or (status = 'closed' and close_reason = 'blocked'))
);
create index intro_requests_requester_idx on public.intro_requests (requester_id, created_at);
create index intro_requests_mutual_idx on public.intro_requests (mutual_id, created_at);
create index intro_requests_target_idx on public.intro_requests (target_id) where target_id is not null;

-- CHANGE: kind ('direct' or 'intro') and, for direct chats, the ordered pair of members with a
-- unique index, so two people opening a chat at the same moment get one conversation.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  request_id uuid unique references public.intro_requests (id) on delete set null,
  direct_low uuid references public.profiles (id) on delete cascade,
  direct_high uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_kind_check check (kind in ('direct', 'intro')),
  constraint conversations_shape_check check (
       (kind = 'direct' and request_id is null
          and direct_low is not null and direct_high is not null and direct_low < direct_high)
    or (kind = 'intro' and direct_low is null and direct_high is null)
  )
);
create unique index conversations_direct_pair_idx
  on public.conversations (direct_low, direct_high) where kind = 'direct';

-- CHANGE: role says who introduced whom in an intro chat ("Intro by Sam", and the header opens
-- the other introduced person). joined_at for ordering. read_at and muted are private to the
-- member: they are not granted for direct reads and reach the app only through get_chat().
create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  read_at timestamptz,
  muted boolean not null default false,
  left_at timestamptz,  -- set once; a member who left cannot rejoin
  -- CHANGE (security review): set by block_user() on the blocker's row of their direct chat
  -- with the blocked person. The chat stays out of the blocker's list until the two are
  -- connected again (private.connections_after_insert clears it). Private like read_at.
  removed_at timestamptz,
  primary key (conversation_id, user_id),
  constraint conversation_members_role_check
    check (role in ('member', 'introducer', 'requester', 'target'))
);
create index conversation_members_user_idx on public.conversation_members (user_id);

-- CHANGE: sender_id defaults to auth.uid() and the app may insert only conversation_id, body and
-- client_id (column grants below), so it cannot forge a sender, a kind or a time.
-- CHANGE: client_id is an optional id the app makes per message, so a message retried from the
-- offline queue is stored once.
create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null default 'text',
  body text not null,
  client_id uuid,
  created_at timestamptz not null default now(),
  constraint messages_kind_check check (kind in ('text', 'intro', 'system')),
  constraint messages_body_check check (char_length(body) between 1 and 2000),
  constraint messages_sender_check check ((kind = 'system') = (sender_id is null))
);
create index messages_conversation_idx on public.messages (conversation_id, id);
create index messages_sender_idx on public.messages (sender_id, created_at);
create unique index messages_client_id_idx on public.messages (sender_id, client_id);

-- Realtime listens here. Rows carry ids and a kind only (security requirement 12).
-- CHANGE: added conversation_id and actor_id. "connected" needs the other person's id so the
-- code owner's phone can show the Connected popup; "intro_accepted" needs the new chat's id.
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  request_id uuid references public.intro_requests (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint notifications_shape_check check (
       (kind = 'connected'
          and actor_id is not null and request_id is null and conversation_id is null)
    or (kind in ('intro_request', 'intro_vouched')
          and request_id is not null and actor_id is null and conversation_id is null)
    or (kind = 'intro_accepted'
          and request_id is not null and conversation_id is not null and actor_id is null)
  )
);
create index notifications_user_idx on public.notifications (user_id, id);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  note text,
  created_at timestamptz not null default now(),
  constraint reports_reason_check check (reason in ('spam', 'harassment', 'impersonation', 'other')),
  constraint reports_note_check check (note is null or char_length(note) between 1 and 500),
  constraint reports_not_self check (reporter_id <> reported_id)
);
create index reports_reporter_idx on public.reports (reporter_id, created_at);

-- CHANGE (new table): first-time tips are stored per account so they do not come back on a
-- second device (design-system/components/Tip/README.md). One row per dismissed tip.
-- References auth.users, not profiles, so it works before onboarding ends.
create table public.tip_dismissals (
  user_id uuid not null references auth.users (id) on delete cascade,
  tip text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, tip),
  constraint tip_dismissals_tip_check check (tip in ('network', 'meet', 'inbox'))
);

-- ---------------------------------------------------------------------------
-- Private tables (security review). In `private`, which the API does not expose, with no
-- grant to any API role: only the security definer functions named below read or write them.
-- ---------------------------------------------------------------------------

-- Messages a member must never see. Written when the message is sent
-- (private.messages_after_insert) for each current member it does not reach: someone with a
-- block either way with the sender, or the other person in a direct chat who is not connected
-- to the sender at that moment. The message stays hidden from them for good, also after an
-- unblock or a new scan. read_at is the member's read_at when the message was sent
-- (private.read_at_seen uses it so "Read" never shows under a message that did not arrive).
create table private.hidden_messages (
  message_id bigint not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz,
  primary key (message_id, user_id)
);
create index hidden_messages_user_idx on private.hidden_messages (user_id);

-- One row per block_user() call, kept 24 hours, for its limit of 10 per rolling 24 hours.
-- Separate from blocks so that unblocking does not give a call back.
create table private.block_calls (
  user_id uuid not null references public.profiles (id) on delete cascade,
  called_at timestamptz not null default now()
);
create index block_calls_user_idx on private.block_calls (user_id, called_at);

-- One row per `ai` Edge Function call that went ahead, kept 1 hour, for its limit of 60 per
-- rolling hour (public.ai_allow_call). References auth.users: tags_from_bio runs during
-- onboarding, before the profile row exists.
create table private.ai_calls (
  user_id uuid not null references auth.users (id) on delete cascade,
  called_at timestamptz not null default now()
);
create index ai_calls_user_idx on private.ai_calls (user_id, called_at);

-- ---------------------------------------------------------------------------
-- Integrity triggers (defence in depth; the functions already follow these rules)
-- ---------------------------------------------------------------------------

-- Both directions of a connection exist, with the same kind and introducer, at commit.
create function private.connections_pair_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (
      select 1 from public.connections c
      where c.user_a = old.user_b and c.user_b = old.user_a
    ) then
      raise exception 'connection rows must be deleted in pairs';
    end if;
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

create constraint trigger connections_pair_check
  after insert or update or delete on public.connections
  deferrable initially deferred
  for each row execute function private.connections_pair_check();

-- A request moves forward one step at a time and never backward (security requirement 2).
-- Who it belongs to and what was asked never change.
create function private.intro_requests_guard()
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
     or (old.target_id is not null and new.target_id is distinct from old.target_id)
     or (old.vouch_note is not null and new.vouch_note is distinct from old.vouch_note)
  then
    raise exception 'intro request fields are immutable';
  end if;

  if new.status is distinct from old.status and not (
       (old.status = 'pending_vouch' and new.status in ('pending_acceptance', 'closed'))
    or (old.status = 'pending_acceptance' and new.status in ('accepted', 'closed'))
  ) then
    raise exception 'intro request status cannot move from % to %', old.status, new.status;
  end if;

  if old.status in ('accepted', 'closed') and new is distinct from old then
    -- Only two changes may touch a finished request: the set-null cascades from a deleted
    -- profile, and block_user() bringing requester_closed_at forward (never back, never off).
    if (new.status, new.target_id, new.vouch_note, new.closed_at, new.answered_at, new.close_reason)
       is not distinct from
       (old.status, old.target_id, old.vouch_note, old.closed_at, old.answered_at, old.close_reason)
       and ((new.closed_by is null and old.closed_by is not null
             and new.requester_closed_at is not distinct from old.requester_closed_at)
         or (new.closed_by is not distinct from old.closed_by
             and new.requester_closed_at < old.requester_closed_at)) then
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

-- left_at is set once and never cleared (a member who left cannot rejoin).
create function private.conversation_members_guard()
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
  return new;
end;
$$;

create trigger conversation_members_guard
  before update on public.conversation_members
  for each row execute function private.conversation_members_guard();

-- ---------------------------------------------------------------------------
-- Grants. Tables are closed to anon. authenticated gets only what the RLS table allows.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- "Only the meshfolk team sees a report." No API role can read or write reports directly,
-- not even service_role (used only inside Edge Functions). Staff read them as `postgres`
-- in Studio or psql, through private.staff_reports (see the functions migration).
revoke all on public.reports from service_role;

-- profiles: read my row. Writes go through update_profile().
grant select (id, first_name, bio, tags, avatar, created_at, updated_at) on public.profiles to authenticated;

-- conversations and members: read rows for conversations I belong to (RLS). read_at and muted
-- are left out on purpose: read_at reaches other members only through get_chat(), which
-- freezes it at the block time between blocked people; muted is nobody else's business.
grant select (id, kind, request_id, created_at) on public.conversations to authenticated;
grant select (conversation_id, user_id, role, joined_at, left_at) on public.conversation_members to authenticated;

-- messages: read in my conversations; insert text only, as myself, while I have not left.
grant select (id, conversation_id, sender_id, kind, body, client_id, created_at) on public.messages to authenticated;
grant insert (conversation_id, body, client_id) on public.messages to authenticated;

-- notifications: read my rows.
grant select (id, user_id, kind, request_id, conversation_id, actor_id, created_at) on public.notifications to authenticated;

-- connections, qr_tokens, intro_requests, blocks, reports, tip_dismissals: no grants.
-- Functions only.

-- ---------------------------------------------------------------------------
-- Row level security on every table
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.connections enable row level security;
alter table public.qr_tokens enable row level security;
alter table public.intro_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.tip_dismissals enable row level security;
-- connections, qr_tokens, intro_requests, blocks, reports and tip_dismissals have RLS on and
-- no policy: every direct read or write returns nothing or fails, even if a grant slips in.
-- The private tables too, and no API role holds any privilege on them.
alter table private.hidden_messages enable row level security;
alter table private.block_calls enable row level security;
alter table private.ai_calls enable row level security;
revoke all on private.hidden_messages, private.block_calls, private.ai_calls
  from public, anon, authenticated, service_role;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));
