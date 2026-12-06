-- Private helpers and the RLS policies that need them.
-- Every function: security definer only where it must read tables the caller cannot,
-- search_path = '' and fully qualified names (security requirement 4).
-- Errors: functions raise one of a few generic codes as the exception message, never details:
--   unauthenticated | needs_profile | invalid_input | rate_limited | not_allowed
-- "not_allowed" is the same for "does not exist", "not yours", "blocked" and "not possible now",
-- so no error reveals whether a person, token, request or block exists (requirement 11).

-- ---------------------------------------------------------------------------
-- Caller
-- ---------------------------------------------------------------------------

-- The caller, from auth.uid() only (security requirement 1).
create function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'unauthenticated';
  end if;
  return v_uid;
end;
$$;

-- The caller, who must have finished onboarding (has a profile row).
create function private.require_profile()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  if not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'needs_profile';
  end if;
  return v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Constants and small helpers
-- ---------------------------------------------------------------------------

-- Open requests read as closed this long after they were asked. Counted from created_at, not
-- from the last step: a deadline that moved when the mutual vouched would let the requester
-- tell from the closing time that a vouch happened.
create function private.request_ttl()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '7 days' $$;

-- Trim every kind of whitespace (btrim() trims only spaces, so " \n\t " would pass as text).
create function private.trim_space(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$ select regexp_replace(p_text, '^[[:space:]]+|[[:space:]]+$', '', 'g') $$;

-- The default monster face: a stable hash of the user id, 0 to 7 (design decision 4).
create function private.default_avatar(p_id uuid)
returns smallint
language sql
immutable
set search_path = ''
as $$ select (get_byte(sha256(uuid_send(p_id)), 0) % 8)::smallint $$;

-- Tags as stored: lowercase, trimmed, spaces and underscores become hyphens, duplicates dropped
-- (first one wins), empty ones dropped. Raises invalid_input if the result breaks a limit.
create function private.normalize_tags(p_tags text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_tags text[];
begin
  if p_tags is null then
    return '{}';
  end if;
  if cardinality(p_tags) > 50 or exists (select 1 from unnest(p_tags) as x where char_length(x) > 200) then
    raise exception 'invalid_input';
  end if;

  select coalesce(array_agg(d.t order by d.first_ord), '{}')
    into v_tags
  from (
    select s.t, min(s.ord) as first_ord
    from (
      select trim(both '-' from regexp_replace(
               regexp_replace(lower(private.trim_space(coalesce(u.x, ''))), '[[:space:]_]+', '-', 'g'),
               '-{2,}', '-', 'g')) as t,
             u.ord
      from unnest(p_tags) with ordinality as u(x, ord)
    ) as s
    where s.t <> ''
    group by s.t
  ) as d;

  if not private.tags_valid(v_tags) then
    raise exception 'invalid_input';
  end if;
  return v_tags;
end;
$$;

-- A person as other people may see them in lists: id, first name, avatar. Null if gone.
create function private.person(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'first_name', p.first_name, 'avatar', p.avatar)
  from public.profiles p
  where p.id = p_id;
$$;

-- ---------------------------------------------------------------------------
-- Relationships
-- ---------------------------------------------------------------------------

create function private.blocked_either(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

-- When a block between two people started (the earlier one if both blocked). Null if none.
create function private.block_started(p_a uuid, p_b uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select min(b.created_at) from public.blocks b
  where (b.blocker_id = p_a and b.blocked_id = p_b)
     or (b.blocker_id = p_b and b.blocked_id = p_a);
$$;

-- 'met', 'introduced' or null.
create function private.connection_kind(p_a uuid, p_b uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.kind from public.connections c where c.user_a = p_a and c.user_b = p_b;
$$;

-- Does what p_sender does now in this conversation (a message, typing, a read receipt) reach
-- p_member? Not if either has blocked the other; and in a direct chat only while the two are
-- connected (a block deletes the connection and an unblock does not bring it back, so after
-- block then unblock nothing reaches the other person until a new scan connects them).
create function private.can_reach(p_conversation uuid, p_sender uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.blocked_either(p_sender, p_member)
     and (private.connection_kind(p_sender, p_member) is not null
          or not exists (
            select 1 from public.conversations c
            where c.id = p_conversation and c.kind = 'direct'
          ));
$$;

-- ---------------------------------------------------------------------------
-- Keyword matching (search works without AI; handoff AI rule 4)
-- ---------------------------------------------------------------------------
-- An ask is cut into English stems with Postgres full text search ("designer" and "designing"
-- become "design", "fundraise" and "fundraising" become "fundrais"), minus filler words that
-- every ask contains. A tag matches when one of its words has the same stem, so
-- "I need help with design" matches "product-design" and "design-systems".
-- Tags passed in explicitly (chips, or tags the AI picked) match by equality.

create function private.filler_lexemes()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select tsvector_to_array(to_tsvector('english'::regconfig,
    'need needs needed help helping someone somebody anyone anybody something anything looking '
    'look find finding know knows knew experience experienced advice person people want wants '
    'get getting good great intro introduce introduction meet like would could hi hello hey '
    'thanks thank please talk connect question'));
$$;

create function private.ask_lexemes(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(l order by l), '{}')
  from unnest(tsvector_to_array(to_tsvector('english'::regconfig, coalesce(left(p_text, 500), '')))) as l
  where not (l = any (private.filler_lexemes()));
$$;

create function private.tag_lexemes(p_tag text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select tsvector_to_array(to_tsvector('english'::regconfig, replace(p_tag, '-', ' ')));
$$;

-- The tags in p_tags that match: equal to a wanted tag, or sharing a stem with the ask.
create function private.tag_hits(p_tags text[], p_wanted text[], p_lexemes text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(u.t order by u.ord), '{}')
  from unnest(p_tags) with ordinality as u(t, ord)
  where u.t = any (p_wanted)
     or (cardinality(p_lexemes) > 0 and private.tag_lexemes(u.t) && p_lexemes);
$$;

-- ---------------------------------------------------------------------------
-- Conversation visibility (used by RLS, so these read auth.uid() themselves)
-- ---------------------------------------------------------------------------

-- Can p_viewer read this message?
--   * p_viewer is (or was) a member, and the message is not newer than when they left.
--   * A message that did not reach p_viewer when it was sent (private.hidden_messages: a block
--     either way with the sender then, or a direct chat while not connected) stays hidden from
--     them for good, also after an unblock or a new scan.
--   * While a block is in force, it hides people from each other in chats without telling
--     anyone: the blocker sees nothing the blocked person sent, even before the block; the
--     blocked person keeps the history. A third member sees both. The sender's own messages
--     always look sent to them.
create function private.message_visible(
  p_viewer uuid, p_message bigint, p_conversation uuid, p_sender uuid, p_created_at timestamptz)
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

create function private.can_read_message(
  p_message bigint, p_conversation uuid, p_sender uuid, p_created_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.message_visible(auth.uid(), p_message, p_conversation, p_sender, p_created_at);
$$;

-- Closeness: the later of when we connected and the last message either of us sent in a
-- conversation we share, counting only messages p_me can see (so a message hidden from me, or
-- sent after I left a group chat, never moves anyone in my list). Orders the Network bloom
-- ("most recent chats and meetings") and is returned as last_active_at.
create function private.last_shared_activity(p_me uuid, p_other uuid)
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
    from public.messages m
    where m.conversation_id = a.conversation_id
      and m.sender_id in (p_me, p_other)
      and private.message_visible(p_me, m.id, m.conversation_id, m.sender_id, m.created_at)
    order by m.id desc
    limit 1
  ) as lm
  where a.user_id = p_me;
$$;

-- Any membership row, including one I left (I may still read up to when I left).
create function private.is_conversation_member(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = auth.uid()
  );
$$;

-- A current member (has not left) may post.
create function private.can_post_message(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id = auth.uid()
      and cm.left_at is null
  );
$$;

-- Realtime Authorization: each member's own private channel in a conversation,
-- "conversation:<conversation uuid>:<user uuid>", where the server sends them "typing" and
-- "read" broadcasts (set_typing, mark_read). Only that user may join it, and only while a
-- current member. Each topic has one listener, so the server decides who hears what.
create function private.can_use_conversation_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_conversation uuid;
  v_user uuid;
begin
  if p_topic is null
     or p_topic !~ ('^conversation:'
                    || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:'
                    || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    return false;
  end if;
  v_conversation := substr(p_topic, 14, 36)::uuid;
  v_user := substr(p_topic, 51, 36)::uuid;
  return v_user = auth.uid()
     and exists (
       select 1 from public.conversation_members cm
       where cm.conversation_id = v_conversation
         and cm.user_id = v_user
         and cm.left_at is null
     );
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS policies that use the helpers
-- ---------------------------------------------------------------------------

create policy conversations_select_member on public.conversations
  for select to authenticated
  using (private.is_conversation_member(id));

create policy conversation_members_select_member on public.conversation_members
  for select to authenticated
  using (private.is_conversation_member(conversation_id));

create policy messages_select_visible on public.messages
  for select to authenticated
  using (private.can_read_message(id, conversation_id, sender_id, created_at));

-- Insert only as myself, only kind 'text', only while I have not left. The column grants
-- already stop the app from setting sender_id, kind or created_at; this holds even if they slip.
create policy messages_insert_own_text on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind = 'text'
    and private.can_post_message(conversation_id)
  );

-- ---------------------------------------------------------------------------
-- Message insert trigger: server time, blank check, 300 messages per hour
-- ---------------------------------------------------------------------------

create function private.messages_before_insert()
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
  end if;

  return new;
end;
$$;

create trigger messages_before_insert
  before insert on public.messages
  for each row execute function private.messages_before_insert();

-- After a message is stored: every current member it does not reach (private.can_reach) gets
-- a private.hidden_messages row, with their read_at at this moment, so the message stays
-- hidden from them for good. The sender sees it stored and sent, with the same response in
-- the same time as any other message, so nothing tells them (product rule 12).
create function private.messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sender_id is not null then
    insert into private.hidden_messages (message_id, user_id, read_at)
    select new.id, cm.user_id, cm.read_at
    from public.conversation_members cm
    where cm.conversation_id = new.conversation_id
      and cm.user_id <> new.sender_id
      and cm.left_at is null
      and not private.can_reach(new.conversation_id, new.sender_id, cm.user_id);
  end if;
  return null;
end;
$$;

create trigger messages_after_insert
  after insert on public.messages
  for each row execute function private.messages_after_insert();
