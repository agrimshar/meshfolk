-- Server functions: chats, blocks, reports.

-- ---------------------------------------------------------------------------
-- Chats
-- ---------------------------------------------------------------------------

-- open_direct_chat(contact): my two person chat with a contact (met or introduced), created
-- if missing. not_allowed if we are not connected or either has blocked the other.
-- Returns the conversation id.
create function public.open_direct_chat(p_contact uuid)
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
     or private.connection_kind(v_me, p_contact) is null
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

-- get_chats(): the Inbox Chats list. My conversations that I have not left, newest activity
-- first. Direct chats show only once they have a message; intro chats always show.
-- A direct chat with someone I blocked is removed from my list (handoff: "Remove the blocked
-- person from shared direct chats for me"; conversation_members.removed_at). Unblocking does
-- not bring it back: like the connection, it comes back only with a new scan (or an accepted
-- introduction) between us, and then shows its history from before the block plus what is
-- sent after we connected again; nothing sent in between ever reaches me. The blocked person
-- still sees the chat, unchanged.
-- Each item: id, kind, created_at, members (everyone but me: id, first_name, avatar, role,
-- left), last_message (id, sender_id, sender_first_name, kind, preview (first 160
-- characters), created_at, or null), unread (a message from someone else after my read_at),
-- muted. Messages hidden from me (private.message_visible) are never the last message and
-- never unread.
create function public.get_chats()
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
    ) as x
  ), '[]'::jsonb);
end;
$$;

-- The read time of p_member as p_viewer may see it in a chat (get_chat), or null.
--   * Between two people with a block either way it stays where it was when the block
--     started, so the blocked person never sees "Read" under a message the blocker never got.
--   * If my newest messages did not reach p_member (private.hidden_messages), it never passes
--     the first of them: it shows p_member's read time from when that message was sent, a
--     real earlier read time. So "Read" never shows under a message that did not arrive, also
--     after an unblock or a new scan, and the value never lines up with my own messages.
create function private.read_at_seen(
  p_conversation uuid, p_viewer uuid, p_member uuid, p_read_at timestamptz)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  with frozen as (
    select case when p_read_at is not null
                then least(p_read_at, private.block_started(p_viewer, p_member)) end as read_at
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
           when u.created_at is not null and f.read_at >= u.created_at
             then case when u.read_at < u.created_at then u.read_at end
           else f.read_at
         end
  from frozen f
  left join first_unreached u on true;
$$;

-- get_chat(conversation): what the chat screen needs besides the messages.
-- Any member, including one who left (they may still read up to when they left).
-- Returns id, kind, created_at, me (role, read_at, muted, left_at) and members (everyone but
-- me: id, first_name, avatar, role, joined_at, left_at, read_at). Roles say who introduced
-- whom: introducer, requester, target ("member" in a direct chat).
-- Other members' read_at as private.read_at_seen gives it.
-- After I leave, nothing that happens later reaches me: other members' read_at is null (a
-- read time capped at my leaving would still jump to that cap when someone opens the chat
-- later), a member's left_at shows only if they left before me, and nobody who joined later
-- is listed.
-- The app shows "Read 12:41" under my newest message when a member's read_at is at or after
-- that message's created_at.
create function public.get_chat(p_conversation uuid)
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
  where c.id = p_conversation;

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

-- mark_read(conversation): set my read_at to now. Current members only.
-- Then a "read" broadcast tells the other members' open chat screens to refetch get_chat().
-- The server sends it to each member on their own private topic,
-- conversation:<conversation id>:<member id> (private.can_use_conversation_topic), and only
-- to current members that what I do reaches (private.can_reach): a member who left, even one
-- still subscribed, and anyone with a block either way with me hear nothing. The payload
-- holds the conversation id only; the read time comes from get_chat().
create function public.mark_read(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  update public.conversation_members cm
     set read_at = now()
   where cm.conversation_id = p_conversation
     and cm.user_id = v_me
     and cm.left_at is null;

  if not found then
    raise exception 'not_allowed';
  end if;

  perform realtime.send(
            jsonb_build_object('conversation_id', p_conversation),
            'read',
            'conversation:' || p_conversation::text || ':' || cm.user_id::text,
            true)
     from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id <> v_me
      and cm.left_at is null
      and private.can_reach(p_conversation, v_me, cm.user_id);
end;
$$;

-- set_typing(conversation, typing): a current member starts (true) or stops (false) typing.
-- The server sends {user_id, typing} as a "typing" broadcast to each other current member
-- that what I do reaches (private.can_reach), on their own private topic, like mark_read().
-- user_id comes from auth.uid(), so nobody can type as someone else; a member who left and
-- anyone with a block either way with me never get it. The app throttles to one call every
-- 2 seconds while typing and the receiving side drops a typer after a few seconds of silence.
create function public.set_typing(p_conversation uuid, p_typing boolean)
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

  perform realtime.send(
            jsonb_build_object('user_id', v_me, 'typing', p_typing),
            'typing',
            'conversation:' || p_conversation::text || ':' || cm.user_id::text,
            true)
     from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id <> v_me
      and cm.left_at is null
      and private.can_reach(p_conversation, v_me, cm.user_id);
end;
$$;

-- set_muted(conversation, muted): mute or unmute a chat for me. Current members only.
create function public.set_muted(p_conversation uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid;
begin
  if p_muted is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  update public.conversation_members cm
     set muted = p_muted
   where cm.conversation_id = p_conversation
     and cm.user_id = v_me
     and cm.left_at is null;

  if not found then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- leave_conversation(conversation): leave an intro (group) chat for good. Sets my left_at and
-- posts "<first name> left" as a system line. Direct chats cannot be left (the design offers
-- Leave only in the group chat menu, and a left direct chat could never be reopened).
create function public.leave_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_name text;
begin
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

  select p.first_name into v_name from public.profiles p where p.id = v_me;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (p_conversation, null, 'system', v_name || ' left');
end;
$$;

-- ---------------------------------------------------------------------------
-- Blocks and reports (product rule 12: silent; requirement 12: no notifications)
-- ---------------------------------------------------------------------------

-- block_user(user): block someone, silently. Inserts the block, deletes both connection rows,
-- closes every open request that has both of us in it (any roles), and from then on:
-- search, network, profile, direct chat, QR redeem, requests and vouch candidates skip the
-- pair both ways; my direct chat with them leaves my list (removed_at, see get_chats); in
-- shared chats each stops seeing what the other sends (private.hidden_messages, for good) and
-- I also stop seeing their older messages while the block lasts.
-- They are never notified. Blocking someone who does not exist does nothing and looks the
-- same as success. Blocking myself: not_allowed.
-- At most 10 calls per person per rolling 24 hours (then rate_limited), counted in
-- private.block_calls before anything else, so a call on someone who does not exist counts
-- too, and unblocking gives nothing back. Every block changes what I see of other people
-- (second hop counts, requests); the limit keeps block then unblock from being used to test
-- many ids.
create function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_recent integer;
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

  -- Only requests that are still open. An expired request already reads closed; writing it
  -- now would give it a new closing time and pull it back into the other person's Inbox.
  -- If I am the requester and they are the target, whom I cannot see before they accept, the
  -- close is masked for me: it reads "waiting" to me until the end of its 7 days
  -- (requester_closed_at). Otherwise blocking a guessed id would show me who the target is.
  -- The mutual and the target see it closed now, as for any block.
  update public.intro_requests r
     set status = 'closed',
         close_reason = 'blocked',
         closed_by = v_me,
         closed_at = now(),
         requester_closed_at = case when r.requester_id = v_me and r.target_id = p_user
                                    then r.created_at + private.request_ttl() end
   where r.status in ('pending_vouch', 'pending_acceptance')
     and r.created_at > now() - private.request_ttl()
     and v_me in (r.requester_id, r.mutual_id, r.target_id)
     and p_user in (r.requester_id, r.mutual_id, r.target_id);

  -- A masked request then closes for the requester at the first later block that would have
  -- closed it had it still been open: one between the requester and the mutual, or between
  -- the mutual and the target, either way. Without this, "block the target, block the mutual,
  -- unblock the mutual" would read waiting, where the same steps on anyone else read closed.
  -- A block between the target and the requester changes nothing (it would not have closed a
  -- request with some other target either).
  update public.intro_requests r
     set requester_closed_at = now()
   where r.status = 'closed'
     and r.requester_closed_at > now()
     and (v_me, p_user) in ((r.requester_id, r.mutual_id), (r.mutual_id, r.requester_id),
                            (r.mutual_id, r.target_id), (r.target_id, r.mutual_id));
end;
$$;

-- unblock_user(user): remove my block. Connections are not restored; they need a new scan.
-- Nothing else comes back: messages sent during the block stay hidden for good, and my direct
-- chat with them stays out of my list until a new scan (see get_chats).
create function public.unblock_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  delete from public.blocks b
   where b.blocker_id = v_me and b.blocked_id = p_user;
end;
$$;

-- A new connection (a scan, or an accepted introduction) brings back the direct chat that a
-- block removed from either person's list. Connection rows are written in pairs, so each row
-- clears the removed_at of its user_a.
create function private.connections_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversation_members cm
     set removed_at = null
    from public.conversations c
   where c.kind = 'direct'
     and c.direct_low = least(new.user_a, new.user_b)
     and c.direct_high = greatest(new.user_a, new.user_b)
     and cm.conversation_id = c.id
     and cm.user_id = new.user_a
     and cm.removed_at is not null;
  return null;
end;
$$;

create trigger connections_after_insert
  after insert on public.connections
  for each row execute function private.connections_after_insert();

-- get_blocked(): people I blocked (id, first_name, avatar, blocked_at), newest first.
create function public.get_blocked()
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
             jsonb_build_object('id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
                                'blocked_at', b.created_at)
             order by b.created_at desc, p.id)
    from public.blocks b
    join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = v_me
  ), '[]'::jsonb);
end;
$$;

-- report_user(user, reason, note): send a report to the meshfolk team. reason is one of
-- spam, harassment, impersonation, other; note is optional, at most 500 characters.
-- At most 20 per hour. Reporting someone who does not exist looks the same as success.
-- Nobody can read reports from the app; "Also block" is a separate block_user() call.
create function public.report_user(p_user uuid, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(private.trim_space(coalesce(p_note, '')), '');
  v_me uuid;
  v_recent integer;
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'impersonation', 'other')
     or (v_note is not null and char_length(v_note) > 500) then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();
  if p_user is null or p_user = v_me then
    raise exception 'not_allowed';
  end if;

  -- Security requirement 10: at most 20 reports per person per rolling hour.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:reports:' || v_me::text, 0));
  select count(*) into v_recent
  from public.reports r
  where r.reporter_id = v_me and r.created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'rate_limited';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_user) then
    return;
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note)
  values (v_me, p_user, p_reason, v_note);
end;
$$;

-- Staff only: reports with names, for the meshfolk team in Studio or psql (as postgres).
-- Lives in `private`, which the API does not expose, and is granted to nobody.
create view private.staff_reports
with (security_invoker = true)
as
  select r.id, r.created_at, r.reason, r.note,
         r.reporter_id, rp.first_name as reporter_first_name,
         r.reported_id, dp.first_name as reported_first_name
  from public.reports r
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.profiles dp on dp.id = r.reported_id;
revoke all on private.staff_reports from public, anon, authenticated, service_role;
