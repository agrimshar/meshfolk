-- Private live updates.
--
-- New messages and notifications used to arrive through Postgres Changes on public channels.
-- Now triggers send them to private topics that only their owner can join, both tables leave
-- the supabase_realtime publication, and Realtime's "Allow public access" can be switched off.
--
-- The topic of a signed-in device is "user:<user id>:<session id>". One per session, not one
-- per person: Realtime checks a topic when it is joined and then lets it run for as long as the
-- token does, so on a shared topic a lost phone would go on hearing messages for up to an hour
-- after "sign out everywhere". A session that is gone here gets nothing.
--
-- A later live event is one more trigger that calls private.send_live(), and a handler in
-- src/lib/realtime/.

-- Sends one event to a person: every device they are signed in on (the ten used last), and none
-- while they are suspended. The caller decides that this person may know. Never raises: the app
-- also catches up by itself.
create function private.send_live(p_user uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
as $$
declare
  v_topic text;
begin
  if private.is_suspended(p_user) then
    return;
  end if;
  for v_topic in
    select 'user:' || s.user_id::text || ':' || s.id::text
    from auth.sessions s
    where s.user_id = p_user
      and (s.not_after is null or s.not_after > now())
    order by coalesce(s.refreshed_at at time zone 'UTC', s.created_at) desc
    limit 10
  loop
    perform realtime.send(p_payload, p_event, v_topic, true);
    -- realtime.send() stores a row, and Realtime reads it from the write-ahead log, where it
    -- stays readable after this delete. Without the delete, a copy of every message would live
    -- on for three days, also after "Delete account".
    begin
      delete from realtime.messages m
       where m.topic = v_topic
         and m.extension = 'broadcast'
         and m.private
         and m.inserted_at >= now() at time zone 'UTC';
    exception when others then
      raise log 'meshfolk live: a copy of % stays (%)', p_event, sqlstate;
    end;
  end loop;
exception when others then
  raise log 'meshfolk live: % skipped (%)', p_event, sqlstate;
end;
$$;

-- A new message, to every current member who may read it. A hidden or blocked message sends
-- nothing, so not even its time shows. Runs after messages_after_insert (triggers fire in the
-- order of their names), which is what hides it.
create function private.live_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
begin
  perform private.send_live(cm.user_id, 'message', jsonb_build_object(
            'id', new.id,
            'conversation_id', new.conversation_id,
            'sender_id', new.sender_id,
            'kind', new.kind,
            'body', new.body,
            'client_id', new.client_id,
            'created_at', new.created_at))
     from public.conversation_members cm
    where cm.conversation_id = new.conversation_id
      and cm.left_at is null
      and private.message_visible(cm.user_id, new.id, new.conversation_id, new.sender_id, new.created_at);
  return null;
exception when others then
  raise log 'meshfolk live: message skipped (%)', sqlstate;
  return null;
end;
$$;

-- A new notification, to its owner: ids and a kind.
create function private.live_on_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
begin
  perform private.send_live(new.user_id, 'notification', jsonb_build_object(
    'id', new.id,
    'user_id', new.user_id,
    'kind', new.kind,
    'request_id', new.request_id,
    'conversation_id', new.conversation_id,
    'actor_id', new.actor_id,
    'created_at', new.created_at));
  return null;
exception when others then
  raise log 'meshfolk live: notification skipped (%)', sqlstate;
  return null;
end;
$$;

revoke all on function
  private.send_live(uuid, text, jsonb),
  private.live_on_message(),
  private.live_on_notification()
from public, anon, authenticated, service_role;

create trigger messages_live
  after insert on public.messages
  for each row execute function private.live_on_message();
create trigger notifications_live
  after insert on public.notifications
  for each row execute function private.live_on_notification();

-- Only that session may join its topic. There is no insert policy, so only the server speaks.
create policy meshfolk_own_channel_read on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) =
        'user:' || (select private.live_uid())::text || ':' || (select auth.jwt() ->> 'session_id')
  );

-- Nothing is published any more. The publication itself belongs to Supabase and stays.
alter publication supabase_realtime drop table public.messages, public.notifications;
