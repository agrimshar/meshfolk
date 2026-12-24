-- Push notifications, server side: phones, settings, the outbox and its worker's functions.
--
-- 1. A trigger on `notifications` and on `messages` puts one row per phone in
--    private.push_outbox and wakes the `push` Edge Function (pg_net). A one-minute pg_cron job
--    wakes it again while something is due.
-- 2. The function claims a batch (push_claim), sends it to Expo and reports back (push_done).
--    15 minutes later it reads Expo's receipts (push_receipts_claim, push_receipts_done).
--
-- Product rule 12: a row holds ids only, and the words are the fixed lines in
-- private.push_kinds. No name, tag or message text ever leaves the database this way.
--
-- A kind added later needs its row in private.push_kinds. A kind with no row sends nothing.

-- ---------------------------------------------------------------------------
-- Tables. All in `private`, closed to every API role: functions only.
-- ---------------------------------------------------------------------------

-- What a push says, where a tap goes (:conversation is replaced by the chat's id), which setting
-- turns it off, and for how many hours it still makes sense: Apple and Google hold it that long
-- for a phone that is off. Kinds are those of public.notifications, and 'message'.
-- Left out on purpose: connected, upgraded, already_connected and code_held (the app shows the
-- scan itself; link_yes is the one that somebody waits for) and intro_closed (a closed request is
-- never announced).
create table private.push_kinds (
  kind text primary key,
  setting text not null,
  body text not null,
  path text not null,
  hours integer not null default 72,
  constraint push_kinds_setting_check check (setting in ('introductions', 'messages', 'reminders')),
  constraint push_kinds_body_check check (char_length(body) between 1 and 100),
  constraint push_kinds_path_check check (path ~ '^/[a-z]+(/:conversation)?$'),
  constraint push_kinds_hours_check check (hours between 6 and 168)
);

insert into private.push_kinds (kind, setting, body, path, hours) values
  ('intro_request', 'introductions', 'Someone asks you for an introduction', '/inbox', 72),
  ('intro_vouched', 'introductions', 'Someone you met would like to introduce you', '/inbox', 72),
  ('intro_accepted', 'introductions', 'An introduction was accepted', '/chat/:conversation', 72),
  ('link_ask', 'introductions', 'Someone scanned your code and wants to connect', '/inbox', 24),
  ('link_yes', 'introductions', 'You are connected with someone new', '/network', 72),
  ('message', 'messages', 'You have a new message', '/chat/:conversation', 72);

-- One row per phone. The token is the key: it belongs to the last account that registered it, and
-- it goes with the session that did. Signed out here, from elsewhere or everywhere: no more pushes.
create table private.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null,
  registered_at timestamptz not null default now(),
  session_id uuid not null references auth.sessions (id) on delete cascade,
  constraint push_tokens_token_check
    check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,128}\]$'),
  constraint push_tokens_platform_check check (platform in ('ios', 'android'))
);
create index push_tokens_user_idx on private.push_tokens (user_id, registered_at);
create index push_tokens_session_idx on private.push_tokens (session_id);

-- No row means the defaults: everything on, no pause.
create table private.notification_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  introductions boolean not null default true,
  messages boolean not null default true,
  reminders boolean not null default true,
  paused_until timestamptz
);

-- One row per phone and event, until it is sent, no longer allowed, or 6 hours old.
-- next_at: when a worker may take it. A claim moves it 2 minutes on, so a worker that dies gives
-- its rows back; `claim` lets only the worker that holds a row report on it.
create table private.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null references private.push_tokens (token) on delete cascade,
  notification_id bigint references public.notifications (id) on delete cascade,
  message_id bigint references public.messages (id) on delete cascade,
  attempts integer not null default 0,
  claim uuid,
  next_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint push_outbox_event_check check (num_nonnulls(notification_id, message_id) = 1),
  constraint push_outbox_notification_key unique (notification_id, token),
  constraint push_outbox_message_key unique (message_id, token)
);
create index push_outbox_next_idx on private.push_outbox (next_at, id);
create index push_outbox_user_idx on private.push_outbox (user_id);
create index push_outbox_token_idx on private.push_outbox (token);

-- The last message push per person and chat, so a chat pushes once until it is read.
-- sent: a phone's push reached Expo. While false, the row counts only as long as the push waits
-- in the outbox: a push that never went out does not silence the chat.
create table private.push_unread (
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  pushed_at timestamptz not null,
  sent boolean not null default false,
  primary key (user_id, conversation_id)
);
create index push_unread_conversation_idx on private.push_unread (conversation_id);

-- Expo's tickets, until the receipt is read (Expo keeps receipts for 24 hours). A ticket says
-- which phone, never what was sent.
create table private.push_tickets (
  ticket text primary key,
  token text not null references private.push_tokens (token) on delete cascade,
  sent_at timestamptz not null default now(),
  check_at timestamptz not null default now() + interval '15 minutes'
);
create index push_tickets_token_idx on private.push_tickets (token);
create index push_tickets_check_idx on private.push_tickets (check_at);

alter table private.push_kinds enable row level security;
alter table private.push_tokens enable row level security;
alter table private.notification_settings enable row level security;
alter table private.push_outbox enable row level security;
alter table private.push_unread enable row level security;
alter table private.push_tickets enable row level security;
revoke all on private.push_kinds, private.push_tokens, private.notification_settings,
              private.push_outbox, private.push_unread, private.push_tickets
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The app's functions
-- ---------------------------------------------------------------------------

-- This phone belongs to me now, whoever had it before, for as long as I stay signed in on it. At
-- most 10 phones a person: the one registered longest ago makes room.
create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if p_token is null
     or p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,128}\]$'
     or p_platform is null
     or p_platform not in ('ios', 'android') then
    raise exception 'invalid_input';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('meshfolk:push_tokens:' || v_me::text, 0));

  insert into private.push_tokens as t (token, user_id, platform, registered_at, session_id)
  values (p_token, v_me, p_platform, now(), (auth.jwt() ->> 'session_id')::uuid)
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        registered_at = excluded.registered_at,
        session_id = excluded.session_id;

  delete from private.push_tokens t
   where t.user_id = v_me
     and t.token not in (
       select k.token from private.push_tokens k
       where k.user_id = v_me
       order by k.registered_at desc, k.token
       limit 10);
end;
$$;

-- No more pushes on this phone, while I stay signed in (signing out does it by itself). Someone
-- else's token, or an unknown one, changes nothing and answers the same.
create function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  delete from private.push_tokens t where t.token = p_token and t.user_id = v_me;
end;
$$;

-- {introductions, messages, reminders, paused_until}. paused_until is null once it has passed.
create function public.get_notification_settings()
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
    select jsonb_build_object(
             'introductions', coalesce(s.introductions, true),
             'messages', coalesce(s.messages, true),
             'reminders', coalesce(s.reminders, true),
             'paused_until', case when s.paused_until > now() then s.paused_until end)
    from (select 1) as one
    left join private.notification_settings s on s.user_id = v_me);
end;
$$;

-- Changes the keys that are given and answers all of them. paused_until is an ISO 8601 time with
-- its offset, at most a year away, or null; a time that has passed ends the break. Nobody else
-- can see a break.
create function public.set_notification_settings(p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_until timestamptz;
begin
  if p_settings is null
     or jsonb_typeof(p_settings) <> 'object'
     or exists (
       select 1 from jsonb_each(p_settings) as e(key, value)
       where case
               when e.key in ('introductions', 'messages', 'reminders') then jsonb_typeof(e.value) <> 'boolean'
               when e.key = 'paused_until' then
                 jsonb_typeof(e.value) <> 'null'
                 and (jsonb_typeof(e.value) <> 'string'
                      or (e.value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$')
               else true
             end) then
    raise exception 'invalid_input';
  end if;

  begin
    v_until := (p_settings ->> 'paused_until')::timestamptz;
  exception when data_exception then
    raise exception 'invalid_input';
  end;
  if v_until > now() + interval '366 days' then
    raise exception 'invalid_input';
  end if;
  if v_until <= now() then
    v_until := null;
  end if;

  insert into private.notification_settings as s (user_id, introductions, messages, reminders, paused_until)
  values (v_me,
          coalesce((p_settings ->> 'introductions')::boolean, true),
          coalesce((p_settings ->> 'messages')::boolean, true),
          coalesce((p_settings ->> 'reminders')::boolean, true),
          v_until)
  on conflict (user_id) do update
    set introductions = coalesce((p_settings ->> 'introductions')::boolean, s.introductions),
        messages = coalesce((p_settings ->> 'messages')::boolean, s.messages),
        reminders = coalesce((p_settings ->> 'reminders')::boolean, s.reminders),
        paused_until = case when p_settings ? 'paused_until' then v_until else s.paused_until end;

  return public.get_notification_settings();
end;
$$;

-- ---------------------------------------------------------------------------
-- What may be pushed
-- ---------------------------------------------------------------------------

-- May this person's phone show this event, right now? Asked when the event happens and again
-- when the push leaves, so what was muted, read, blocked, answered or paused in between stays
-- quiet. Exactly one of p_notification and p_message is given.
create function private.push_allowed(p_user uuid, p_notification bigint, p_message bigint)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_setting text;
  v_from uuid;
begin
  if p_message is not null then
    -- A message a person wrote, in a chat I am in, have not muted and have not read since.
    -- System lines and the introducer's note come with intro_accepted.
    select 'messages', m.sender_id into v_setting, v_from
    from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = p_user
    where m.id = p_message
      and m.sender_id <> p_user
      and m.kind <> 'intro'
      and cm.left_at is null
      and cm.removed_at is null
      and not cm.muted
      and m.created_at > coalesce(cm.read_at, '-infinity'::timestamptz)
      and private.message_visible(p_user, m.id, m.conversation_id, m.sender_id, m.created_at);
  else
    select k.kind, k.setting, n.actor_id into v_kind, v_setting, v_from
    from public.notifications n
    join private.push_kinds k on k.kind = n.kind
    where n.id = p_notification
      and n.user_id = p_user
      and (n.actor_id is null or not private.blocked_either(p_user, n.actor_id))
      and (n.conversation_id is null
           or exists (select 1 from public.conversation_members cm
                      where cm.conversation_id = n.conversation_id and cm.user_id = p_user
                        and cm.left_at is null and not cm.muted
                        and n.created_at > coalesce(cm.read_at, '-infinity'::timestamptz)))
      -- Still waiting for my answer (a block, a cancel or my own answer ends that).
      and case n.kind
            when 'intro_request' then exists (
              select 1 from public.intro_requests r
              where r.id = n.request_id and r.mutual_id = p_user and r.status = 'pending_vouch')
            when 'intro_vouched' then exists (
              select 1 from public.intro_targets t
              where t.request_id = n.request_id and t.target_id = p_user and t.status = 'pending')
            when 'link_yes' then private.met_both(p_user, n.actor_id)
            else true
          end;
    -- Someone still asks: not answered, and not connected some other way since.
    if v_kind = 'link_ask' and not exists (
      select 1 from public.link_claims l
      where l.owner_id = p_user and l.state = 'asked' and l.asked_at > now() - interval '24 hours'
        and not private.met_both(p_user, l.asked_by)) then
      return false;
    end if;
  end if;

  return v_setting is not null
     and not private.is_suspended(p_user)
     and (v_from is null or not private.is_suspended(v_from))
     and not exists (
       select 1 from private.notification_settings s
       where s.user_id = p_user
         and (s.paused_until > now()
              or not case v_setting
                       when 'introductions' then s.introductions
                       when 'messages' then s.messages
                       else s.reminders
                     end));
end;
$$;

-- ---------------------------------------------------------------------------
-- Filling the outbox. A push problem never fails the insert it follows. The short lock_timeout is
-- part of that: a statement_timeout, 8 s for the app's calls, is no exception that can be caught.
-- ---------------------------------------------------------------------------

-- Wakes the `push` function, once per transaction. Vault holds its address (push_url) and the
-- shared secret (push_secret); without them, or without pg_net, this does nothing.
create function private.push_wake()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if current_setting('meshfolk.push_woken', true) = 'yes'
     or to_regclass('net.http_request_queue') is null
     or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;

  select max(s.decrypted_secret) filter (where s.name = 'push_url'),
         max(s.decrypted_secret) filter (where s.name = 'push_secret')
    into v_url, v_secret
  from vault.decrypted_secrets s
  where s.name in ('push_url', 'push_secret');
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
  perform set_config('meshfolk.push_woken', 'yes', true);
exception when others then
  raise log 'meshfolk push: wake failed (%)', sqlstate;
end;
$$;

create function private.push_on_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
as $$
begin
  insert into private.push_outbox (user_id, token, notification_id)
  select t.user_id, t.token, new.id
  from private.push_tokens t
  where t.user_id = new.user_id
    and private.push_allowed(new.user_id, new.id, null);
  if found then
    perform private.push_wake();
  end if;
  return null;
exception when others then
  raise log 'meshfolk push: notification skipped (%)', sqlstate;
  return null;
end;
$$;

create trigger notifications_push
  after insert on public.notifications
  for each row execute function private.push_on_notification();

create function private.push_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
set lock_timeout = '2s'
as $$
declare
  v_users uuid[];
begin
  if new.sender_id is null or new.kind = 'intro' then
    return null;
  end if;

  -- One message of a chat at a time from here, so two people writing at once still make one push.
  -- After 2 s of waiting the message goes on without its push.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:push:' || new.conversation_id::text, 0));

  select coalesce(array_agg(cm.user_id), '{}') into v_users
  from public.conversation_members cm
  where cm.conversation_id = new.conversation_id
    and cm.user_id <> new.sender_id
    and exists (select 1 from private.push_tokens t where t.user_id = cm.user_id)
    and not exists (
      select 1 from private.push_unread u
      where u.user_id = cm.user_id
        and u.conversation_id = cm.conversation_id
        -- Not read since, nor deleted. (greatest() skips nulls.)
        and u.pushed_at > greatest(cm.read_at, cm.hidden_before, '-infinity'::timestamptz)
        and (u.sent
             or exists (
               select 1
               from private.push_outbox o
               join public.messages m on m.id = o.message_id
               where o.user_id = cm.user_id
                 and m.conversation_id = cm.conversation_id
                 and o.created_at > now() - interval '6 hours')))
    and private.push_allowed(cm.user_id, null, new.id);
  if v_users = '{}' then
    return null;
  end if;

  insert into private.push_unread as u (user_id, conversation_id, pushed_at)
  select x.user_id, new.conversation_id, new.created_at
  from unnest(v_users) as x(user_id)
  on conflict (user_id, conversation_id) do update
    set pushed_at = excluded.pushed_at, sent = false;

  insert into private.push_outbox (user_id, token, message_id)
  select t.user_id, t.token, new.id
  from private.push_tokens t
  where t.user_id = any (v_users);
  perform private.push_wake();
  return null;
exception when others then
  raise log 'meshfolk push: message skipped (%)', sqlstate;
  return null;
end;
$$;

-- Runs after messages_after_insert (triggers fire in name order), which marks who must never
-- see the message.
create trigger messages_push
  after insert on public.messages
  for each row execute function private.push_on_message();

-- ---------------------------------------------------------------------------
-- The `push` Edge Function's side (service_role only)
-- ---------------------------------------------------------------------------

create function private.push_expire()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_outbox o
   where o.id in (
     select x.id from private.push_outbox x
     where x.created_at <= now() - interval '6 hours'
     for update skip locked);
$$;

-- Takes up to p_limit (100 at most) pushes that are due. Two workers never get the same one: a
-- row is locked while it is taken, and then not due again for 2 minutes.
-- {"claim": uuid, "more": boolean, "messages": [{"id", "to", "kind", "body", "path", "ttl"}]}
-- ttl: the seconds left of the kind's hours.
create function public.push_claim(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 100);
  v_claim uuid := gen_random_uuid();
  v_due bigint[];
  v_send bigint[];
begin
  perform private.push_expire();

  select coalesce(array_agg(x.id), '{}') into v_due
  from (
    select o.id from private.push_outbox o
    where o.next_at <= now()
    order by o.next_at, o.id
    limit v_limit
    for update skip locked
  ) as x;

  -- The rules again, and the phone must still be this person's, in a session that stands.
  -- A chat's push also speaks for the messages after its own, which were stored without one: when
  -- its own may no longer show (its author was blocked, say), any of those is reason enough, as
  -- long as this is still the chat's last push.
  select coalesce(array_agg(o.id), '{}') into v_send
  from private.push_outbox o
  join private.push_tokens t on t.token = o.token and t.user_id = o.user_id
  join auth.sessions s on s.id = t.session_id and (s.not_after is null or s.not_after > now())
  where o.id = any (v_due)
    and (private.push_allowed(o.user_id, o.notification_id, o.message_id)
         or exists (
           select 1
           from public.messages f
           join private.push_unread u
             on u.user_id = o.user_id and u.conversation_id = f.conversation_id and u.pushed_at = f.created_at
           join public.messages m on m.conversation_id = f.conversation_id and m.id > f.id
           where f.id = o.message_id
             and private.push_allowed(o.user_id, null, m.id)));

  delete from private.push_outbox o where o.id = any (v_due) and o.id <> all (v_send);
  update private.push_outbox o
     set claim = v_claim, attempts = o.attempts + 1, next_at = now() + interval '2 minutes'
   where o.id = any (v_send);

  return jsonb_build_object(
    'claim', v_claim,
    'more', cardinality(v_due) = v_limit,
    'messages', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', o.id, 'to', o.token, 'kind', k.kind, 'body', k.body,
                 'ttl', k.hours * 3600 - floor(extract(epoch from now() - o.created_at))::integer,
                 'path', replace(k.path, ':conversation', coalesce(n.conversation_id::text, m.conversation_id::text, '')))
               order by o.id), '[]'::jsonb)
      from private.push_outbox o
      left join public.notifications n on n.id = o.notification_id
      left join public.messages m on m.id = o.message_id
      join private.push_kinds k on k.kind = coalesce(n.kind, 'message')
      where o.id = any (v_send)));
end;
$$;

-- What became of a claim: [{"id": 1, "outcome": "sent" | "retry" | "drop" | "dead",
--                           "ticket": "..." (sent), "wait": seconds (retry, optional)}]
-- retry waits 30 s, then doubles up to 30 minutes, and never less than Expo's own "wait".
-- dead (DeviceNotRegistered) deletes the phone, and with it everything waiting for it, unless the
-- app registered it again after the claim.
create function public.push_done(p_claim uuid, p_results jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  -- The phones, in one order, then their rows. Signing out takes them the same way, and so does
  -- another worker: the other way round two of them could wait for each other, and Postgres would
  -- end one, usually the sign-out.
  perform 1
  from private.push_tokens t
  where t.token in (
    select o.token
    from jsonb_to_recordset(p_results) as x(id bigint)
    join private.push_outbox o on o.id = x.id and o.claim = p_claim)
  order by t.token
  for no key update of t;

  for r in
    select o.id, o.user_id, o.token, o.message_id, o.attempts, o.next_at - interval '2 minutes' as claimed_at,
           x.outcome, x.ticket, x.wait
    from jsonb_to_recordset(p_results) as x(id bigint, outcome text, ticket text, wait integer)
    join private.push_outbox o on o.id = x.id and o.claim = p_claim
    order by o.id
    for update of o
  loop
    if r.outcome = 'retry' then
      update private.push_outbox o
         set claim = null,
             next_at = now() + greatest(
               least(30 * 2 ^ least(r.attempts - 1, 10), 1800) * (0.8 + 0.4 * random()),
               least(coalesce(r.wait, 0), 3600)) * interval '1 second'
       where o.id = r.id;
      continue;
    end if;

    if r.outcome = 'dead' then
      delete from private.push_tokens t where t.token = r.token and t.registered_at <= r.claimed_at;
    elsif r.outcome = 'sent' then
      insert into private.push_tickets (ticket, token)
      select r.ticket, t.token from private.push_tokens t
      where t.token = r.token and r.ticket is not null
      on conflict (ticket) do nothing;
      update private.push_unread u
         set sent = true
        from public.messages m
       where m.id = r.message_id
         and u.user_id = r.user_id
         and u.conversation_id = m.conversation_id
         and u.pushed_at = m.created_at;
    end if;
    delete from private.push_outbox o where o.id = r.id;
  end loop;
end;
$$;

-- Tickets whose receipt is due: sent 15 minutes ago or more, asked again every 15 minutes, given
-- up after 24 hours. ["ticket", ...]
create function public.push_receipts_claim(p_limit integer default 300)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tickets text[];
begin
  delete from private.push_tickets k where k.sent_at <= now() - interval '24 hours';

  select coalesce(array_agg(x.ticket), '{}') into v_tickets
  from (
    select k.ticket from private.push_tickets k
    where k.check_at <= now()
    order by k.check_at
    limit least(greatest(coalesce(p_limit, 300), 1), 1000)
    for update skip locked
  ) as x;

  update private.push_tickets k set check_at = now() + interval '15 minutes' where k.ticket = any (v_tickets);
  return to_jsonb(v_tickets);
end;
$$;

-- p_done: the receipt is read. p_dead: it said DeviceNotRegistered, so the phone goes, unless
-- the app registered it again after that push.
create function public.push_receipts_done(p_done text[], p_dead text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.push_tokens t
   using private.push_tickets k
   where k.ticket = any (p_dead) and t.token = k.token and t.registered_at <= k.sent_at;
  delete from private.push_tickets k where k.ticket = any (p_done) or k.ticket = any (p_dead);
end;
$$;

-- Every minute: the back-off, the receipts, and anything a lost call left behind. Calls the
-- function only when something is due.
create function private.push_sweep()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.push_expire();
  if exists (select 1 from private.push_outbox o where o.next_at <= now())
     or exists (select 1 from private.push_tickets k where k.check_at <= now()) then
    perform private.push_wake();
  end if;

  -- pg_cron logs every run and never cleans up. Keep this job's last day.
  if extract(minute from now()) = 0 then
    delete from cron.job_run_details d
     using cron.job j
     where j.jobid = d.jobid and j.jobname = 'meshfolk-push' and d.start_time < now() - interval '1 day';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function
  public.register_push_token(text, text),
  public.unregister_push_token(text),
  public.get_notification_settings(),
  public.set_notification_settings(jsonb),
  public.push_claim(integer),
  public.push_done(uuid, jsonb),
  public.push_receipts_claim(integer),
  public.push_receipts_done(text[], text[]),
  private.push_allowed(uuid, bigint, bigint),
  private.push_wake(),
  private.push_on_notification(),
  private.push_on_message(),
  private.push_expire(),
  private.push_sweep()
from public, anon, authenticated, service_role;

grant execute on function
  public.register_push_token(text, text),
  public.unregister_push_token(text),
  public.get_notification_settings(),
  public.set_notification_settings(jsonb)
to authenticated;

grant execute on function
  public.push_claim(integer),
  public.push_done(uuid, jsonb),
  public.push_receipts_claim(integer),
  public.push_receipts_done(text[], text[])
to service_role;

-- ---------------------------------------------------------------------------
-- Extensions and the one-minute job (both ship with Supabase, hosted and local)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-push', '* * * * *', 'select private.push_sweep()');
  end if;
end;
$$;
