-- Account deletion (App Review 5.1.1(v), Google Play): a signed-in person deletes their own
-- account from the app.
--
-- What goes is what the schema says: every table hangs off public.profiles, and profiles
-- references auth.users on delete cascade. Deleting the auth.users row removes the person's
-- profile, connections (both rows of each pair), codes, every request they took part in (as
-- requester, mutual or target), their memberships and messages, direct chats with them (with
-- both people's messages), notifications to them and about them, blocks and reports in both
-- directions, tip dismissals and the private rows (hidden messages, block and AI call logs).
-- Supabase Auth's own rows (identities, sessions, refresh tokens) cascade from auth.users too.
-- connections.introduced_by and intro_requests.closed_by are set null; conversations.request_id
-- is set null, so a group chat stays for the people still in it. No soft delete, no grace
-- period, no kept copy.
--
-- One addition to the cascade: system lines that carry the person's first name as text. The
-- server writes two kinds, "Sam introduced you. Everyone here can see this chat." (the first
-- line of a group chat, naming the introducer) and "Priya left" (leave_conversation). Their
-- sender is null, so no foreign key reaches them; delete_account() removes the ones that name
-- the person, so no copy of their name stays in other people's chats. No line is posted in
-- their place: "Priya left" would keep the name.
--
-- Old tokens: an access token stays valid for up to an hour after its account is gone, and
-- PostgREST checks only its signature. private.require_user() now also checks that the
-- account exists, so every function answers `unauthenticated` to such a token (the app then
-- signs out), and get_my_profile() replaces the app's direct read of its profile row, so a
-- deleted person is never taken for one who has not finished onboarding. Direct table reads
-- with such a token return nothing (row level security), and inserts fail.
--
-- Realtime: a deletion is the first thing that deletes rows of messages and notifications.
-- Realtime cannot apply row level security to a DELETE, so it sends the deleted rows' ids to
-- every subscriber of the table, whoever they are (measured on this stack: an unrelated
-- account listening to '*' got the ids of another person's messages and notifications, at
-- the moment of deletion). The app listens to INSERT only, and nothing updates either table,
-- so the publication now carries inserts only.

-- ---------------------------------------------------------------------------
-- The caller must still have an account
-- ---------------------------------------------------------------------------

-- CHANGE: unauthenticated also when auth.uid() names an account that no longer exists (a
-- token issued before delete_account()). security definer, so it can read auth.users from
-- any caller.
create or replace function private.require_user()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from auth.users u where u.id = v_uid) then
    raise exception 'unauthenticated';
  end if;
  return v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- My profile row
-- ---------------------------------------------------------------------------

-- get_my_profile(): my profiles row, or null while onboarding is not finished. Unlike a
-- direct read (row level security returns no row for a deleted account too), it answers
-- unauthenticated when the account is gone, so the app never sends a deleted person to
-- onboarding.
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
             'avatar', p.avatar, 'created_at', p.created_at, 'updated_at', p.updated_at)
    from public.profiles p
    where p.id = v_me
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete my account
-- ---------------------------------------------------------------------------

-- delete_account(): delete the caller's own account and everything the schema hangs off it
-- (see the top of this file). No parameter: nobody can name another account. Works with or
-- without a profile row (a person who stopped during onboarding has an account too).
-- Returns nothing; the app then signs out on this device. Other devices find out at their
-- next call (unauthenticated), or when their session can no longer be refreshed.
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_chats uuid[];
begin
  -- My group chats, to drop any that nobody is left in afterwards.
  select coalesce(array_agg(cm.conversation_id), '{}')
    into v_chats
  from public.conversation_members cm
  join public.conversations c on c.id = cm.conversation_id and c.kind = 'intro'
  where cm.user_id = v_me;

  -- System lines that carry my name. respond_to_intro() posts "<introducer> introduced you."
  -- as the first message of the group chat; leave_conversation() posts "<name> left" in the
  -- same transaction that sets left_at, so its created_at equals my left_at.
  delete from public.messages m
   using public.conversation_members cm
   where cm.user_id = v_me
     and m.conversation_id = cm.conversation_id
     and m.kind = 'system'
     and m.sender_id is null
     and ((cm.role = 'introducer'
           and m.id = (select min(x.id) from public.messages x where x.conversation_id = cm.conversation_id)
           and m.body like '% introduced you. Everyone here can see this chat.')
       or (cm.left_at is not null and m.created_at = cm.left_at and m.body like '% left'));

  delete from auth.users u where u.id = v_me;

  -- A group chat with no member left holds nothing anyone can read.
  delete from public.conversations c
   where c.id = any (v_chats)
     and not exists (select 1 from public.conversation_members cm where cm.conversation_id = c.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Chats with nobody else left
-- ---------------------------------------------------------------------------

-- CHANGE: a group chat in which everyone else deleted their account has no other member row
-- (a member who left keeps theirs). It would draw with no name and no face, so get_chats()
-- leaves it out and get_chat() answers not_allowed, like a direct chat whose other person is
-- gone (that conversation is deleted with them). Otherwise unchanged from
-- 20261205000500_chats_and_safety.sql.
create or replace function public.get_chats()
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
    select jsonb_agg(x.item order by x.sort_at desc, x.id)
    from (
      select
        c.id,
        coalesce(lm.created_at, c.created_at) as sort_at,
        jsonb_build_object(
          'id', c.id,
          'kind', c.kind,
          'created_at', c.created_at,
          'members', (
            select coalesce(jsonb_agg(
                     jsonb_build_object(
                       'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
                       'role', om.role, 'left', om.left_at is not null)
                     order by om.joined_at, p.first_name, p.id), '[]'::jsonb)
            from public.conversation_members om
            join public.profiles p on p.id = om.user_id
            where om.conversation_id = c.id and om.user_id <> v_me),
          'last_message', case when lm.id is null then null else jsonb_build_object(
              'id', lm.id,
              'sender_id', lm.sender_id,
              'sender_first_name', lp.first_name,
              'kind', lm.kind,
              'preview', left(lm.body, 160),
              'created_at', lm.created_at) end,
          'unread', exists (
            select 1 from public.messages m
            where m.conversation_id = c.id
              and m.sender_id is distinct from v_me
              and m.created_at > coalesce(me.read_at, '-infinity'::timestamptz)
              and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)),
          'muted', me.muted
        ) as item
      from public.conversation_members me
      join public.conversations c on c.id = me.conversation_id
      left join lateral (
        select m.id, m.sender_id, m.kind, m.body, m.created_at
        from public.messages m
        where m.conversation_id = c.id
          and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)
        order by m.id desc
        limit 1
      ) as lm on true
      left join public.profiles lp on lp.id = lm.sender_id
      where me.user_id = v_me
        and me.left_at is null
        and me.removed_at is null
        and (c.kind = 'intro' or lm.id is not null)
        and exists (
          select 1 from public.conversation_members om
          where om.conversation_id = c.id and om.user_id <> v_me)
    ) as x
  ), '[]'::jsonb);
end;
$$;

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
                                        then private.read_at_seen(c.id, v_me, om.user_id, om.read_at) end)
                      order by om.joined_at, p.first_name, p.id), '[]'::jsonb)
             from public.conversation_members om
             join public.profiles p on p.id = om.user_id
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

-- ---------------------------------------------------------------------------
-- Realtime: inserts only (see the top of this file)
-- ---------------------------------------------------------------------------

alter publication supabase_realtime set (publish = 'insert');

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.get_my_profile(), public.delete_account()
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_profile(), public.delete_account() to authenticated;
