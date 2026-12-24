-- Account safety.
--
-- 1. Sessions: a token stops working in the database the moment its session is signed out
--    (private.session_uid, live_uid, require_user, and every policy).
-- 2. Suspension: private.suspensions, for staff. New error code: account_suspended.
-- 3. An address nobody proved: when its owner arrives with Google or Apple, whoever signed up
--    with it before is out and the account starts empty (triggers on auth.identities, auth.users).
-- 4. Reports outlive the accounts: private.kept_reports, 180 days, for staff.
--
-- Staff means Studio's SQL editor or psql as postgres. No API role can run or read any of it:
--   select private.suspend_user('<user id>', 'why', now() + interval '7 days', 'who');
--   select private.unsuspend_user('<user id>');
--   select * from private.reports_about('address@example.com');
--   select private.mark_proven('address@example.com');  -- a tester you know: never emptied
--   select private.give_back('address@example.com');    -- it was: name and connections back

-- ===========================================================================================
-- 1. Sessions and 2. suspension: who is calling
-- ===========================================================================================

-- One row per suspended account. until null: until staff lift it. Goes with the account.
create table private.suspensions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null,
  until timestamptz,
  created_at timestamptz not null default now(),
  created_by text not null default session_user,
  constraint suspensions_reason_check check (char_length(reason) between 1 and 500)
);
alter table private.suspensions enable row level security;
revoke all on private.suspensions from public, anon, authenticated, service_role;

create function private.is_suspended(p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from private.suspensions s
    where s.user_id = p_user and (s.until is null or s.until > now()));
end;
$$;

-- The caller, if the session their token came from still stands; null otherwise. An access token
-- is good for an hour, but signing out, signing out everywhere and deleting the account delete
-- the session at once. auth.sessions cascades from auth.users, so a session is also proof that
-- the account exists. Suspended people count: only delete_account() asks this way.
create function private.session_uid()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (
    select s.user_id
    from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid
      and s.user_id = auth.uid()
      and (s.not_after is null or s.not_after > now()));
end;
$$;

-- For policies: the caller, or null when signed out or suspended. Never raises, because Realtime
-- runs the policies for every subscriber of a row in one go.
create function private.live_uid()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.session_uid();
begin
  return case when v_uid is not null and not private.is_suspended(v_uid) then v_uid end;
end;
$$;

-- For functions: the caller, or `unauthenticated` (no session) or `account_suspended`.
-- One statement, because every call of the API runs it.
create or replace function private.require_user()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_suspended boolean;
begin
  select s.user_id,
         exists (select 1 from private.suspensions x
                 where x.user_id = s.user_id and (x.until is null or x.until > now()))
    into v_uid, v_suspended
  from auth.sessions s
  where s.id = (auth.jwt() ->> 'session_id')::uuid
    and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > now());

  if v_uid is null then
    raise exception 'unauthenticated';
  end if;
  if v_suspended then
    raise exception 'account_suspended';
  end if;
  return v_uid;
end;
$$;

-- The tables the app reads directly, and Realtime, follow the same rule. (select ...) runs it
-- once per statement, not once per row.
alter policy profiles_select_own on public.profiles
  using (id = (select private.live_uid()));
alter policy notifications_select_own on public.notifications
  using (user_id = (select private.live_uid()));
alter policy conversations_select_member on public.conversations
  using ((select private.live_uid()) is not null and private.is_conversation_member(id));
alter policy conversation_members_select_member on public.conversation_members
  using ((select private.live_uid()) is not null and private.is_conversation_member(conversation_id));
alter policy messages_select_visible on public.messages
  using ((select private.live_uid()) is not null
         and private.can_read_message(id, conversation_id, sender_id, created_at));
alter policy meshfolk_conversation_channel_read on realtime.messages
  using (realtime.messages.extension = 'broadcast'
         and (select private.live_uid()) is not null
         and private.can_use_conversation_topic((select realtime.topic())));
-- Sending raises instead, so the app gets the code.
alter policy messages_insert_own_text on public.messages
  with check (sender_id = (select private.require_user())
              and kind = 'text'
              and private.can_post_message(conversation_id));

-- Two people who met and can introduce each other. False when either is suspended, which takes
-- them out of second-hop counts, topics, candidates, asking and can_introduce, in both
-- directions. Their contacts keep them in the list, and nothing says why.
create or replace function private.met_both(p_a uuid, p_b uuid)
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
  )
  and not exists (
    select 1 from private.suspensions s
    where s.user_id in (p_a, p_b) and (s.until is null or s.until > now())
  );
$$;

-- Staff only. Suspends, or changes the reason and the end of a suspension that stands. What was
-- open with this person ends the way a block ends it, so nobody can tell the difference: their
-- asks and introductions close, their codes and bumps stop, an ask by link looks unanswered.
create function private.suspend_user(
  p_user uuid,
  p_reason text,
  p_until timestamptz default null,
  p_by text default session_user
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'no account with id %', p_user;
  end if;
  if p_until <= now() then
    raise exception 'p_until is in the past';
  end if;

  insert into private.suspensions as s (user_id, reason, until, created_by)
  values (p_user, p_reason, p_until, p_by)
  on conflict (user_id) do update
    set reason = excluded.reason, until = excluded.until, created_by = excluded.created_by,
        created_at = now();

  -- As in block_user(): only requests still inside their time.
  for v_row in
    select r.id
    from public.intro_requests r
    where p_user in (r.requester_id, r.mutual_id)
      and r.status in ('pending_vouch', 'vouched', 'accepted')
      and r.created_at > now() - private.request_ttl()
  loop
    perform private.close_request(v_row.id, 'blocked', p_user);
  end loop;
  -- The person who asked must not learn who was picked, so it reads as waiting to them.
  for v_row in
    select t.request_id, r.created_at
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.target_id = p_user
      and t.status = 'pending'
      and r.created_at > now() - private.request_ttl()
  loop
    perform private.close_target(
      v_row.request_id, p_user, 'blocked', p_user, v_row.created_at + private.request_ttl());
  end loop;

  delete from public.qr_tokens q where q.user_id = p_user;
  delete from public.link_claims l where l.owner_id = p_user and l.state = 'held';
  update public.link_claims l
     set state = 'closed'
   where l.state = 'asked' and p_user in (l.owner_id, l.asked_by);
  update public.bump_pairs b
     set state = 'ended'
   where b.state = 'open' and p_user in (b.user_a, b.user_b);
  delete from public.bumps b where b.user_id = p_user;
end;
$$;

-- Staff only. What suspend_user() closed stays closed.
create function private.unsuspend_user(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.suspensions s where s.user_id = p_user;
$$;

-- ===========================================================================================
-- Emptying an account: shared by delete_account() and section 3
-- ===========================================================================================

-- The system lines in group chats that carry a person's first name, and what follows it there:
-- "<introducer> introduced you. ..." is the first message of the chat, and leave_conversation()
-- posts "<name> left" in the transaction that sets left_at, so its created_at equals their left_at.
create function private.lines_naming(p_user uuid)
returns table (message_id bigint, rest text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, w.rest
  from public.conversation_members cm
  join public.messages m on m.conversation_id = cm.conversation_id and m.kind = 'system' and m.sender_id is null
  cross join lateral (
    select ' introduced you. Everyone here can see this chat.'
    where cm.role = 'introducer'
      and m.id = (select min(x.id) from public.messages x where x.conversation_id = cm.conversation_id)
    union all
    select ' left' where m.created_at = cm.left_at) as w (rest)
  where cm.user_id = p_user and m.body like '%' || w.rest;
$$;

-- Everything a person put into meshfolk, and the lines in chats that carry their name. The
-- account itself (auth.users) stays. Whoever locks the row in auth.users does it before this call.
create function private.erase_person(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chats uuid[];
begin
  -- One at a time: two people who know each other share rows (connections, chats, notifications),
  -- and two deletions that take them in a different order wait for each other for ever.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:erase', 0));
  -- What somebody writes about them at this moment comes first, so that it goes too: an
  -- introduction that opens posts a line with their name.
  perform 1 from public.profiles p where p.id = p_user for update;

  -- Their group chats, to drop any that nobody is left in afterwards.
  select coalesce(array_agg(cm.conversation_id), '{}')
    into v_chats
  from public.conversation_members cm
  join public.conversations c on c.id = cm.conversation_id and c.kind = 'intro'
  where cm.user_id = p_user;

  delete from public.messages m
   using private.lines_naming(p_user) l
   where m.id = l.message_id;

  delete from public.profiles p where p.id = p_user;

  -- A group chat with no member left holds nothing anyone can read.
  delete from public.conversations c
   where c.id = any (v_chats)
     and not exists (select 1 from public.conversation_members cm where cm.conversation_id = c.id);
end;
$$;

-- delete_account(): deletes the caller. A suspended person may still leave.
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.session_uid();
begin
  if v_me is null then
    raise exception 'unauthenticated';
  end if;
  -- First, as in a hand-over (section 3), and for a second phone that deletes the same account.
  perform 1 from auth.users u where u.id = v_me for update;
  perform private.erase_person(v_me);
  delete from auth.users u where u.id = v_me;
end;
$$;

-- ===========================================================================================
-- 3. An address nobody proved
-- ===========================================================================================
-- While e-mail confirmations are off, anyone can sign up with somebody else's address and a
-- password. When the owner of the address then continues with Google or Apple, Supabase Auth adds
-- that identity to the account it finds, and the first person keeps a way in.

-- The addresses each account has proved, and how. Our own record, because Auth keeps none that
-- lasts: a new password empties confirmation_sent_at, and with confirmations off a change of
-- address counts as verified when only the OLD mailbox answered. So an address that came with such
-- a change is not in here.
--   mail      the mail of the sign-up was answered, or a change of address in both mailboxes
--   provider  Google or Apple said so
--   staff     mark_proven()
--   code      a later mail was answered (forgotten password, magic link). The owner of the address
--             has been in, but the password may still be somebody else's.
create table private.proven_addresses (
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  how text not null,
  proven_at timestamptz not null default now(),
  primary key (user_id, email),
  constraint proven_addresses_how_check check (how in ('mail', 'provider', 'staff', 'code'))
);

-- Accounts whose ways in were closed. at: nothing that was already on its way may still change
-- them (hold_after_handover). The rest: what an account held before it was emptied, for
-- give_back(), 30 days.
create table private.handovers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default clock_timestamp(),
  profile jsonb,
  connections jsonb,
  suspension jsonb,
  report_ids bigint[] not null default '{}'
);

alter table private.proven_addresses enable row level security;
alter table private.handovers enable row level security;
revoke all on private.proven_addresses, private.handovers from public, anon, authenticated, service_role;

-- What the functions below need on Auth's tables. If a project lacks it, the migration stops
-- here, and not somebody's sign-in later.
do $$
begin
  if not (has_table_privilege('auth.users', 'update') and has_table_privilege('auth.identities', 'delete')
          and has_table_privilege('auth.sessions', 'update') and has_table_privilege('auth.sessions', 'delete')
          and has_table_privilege('auth.refresh_tokens', 'delete') and has_table_privilege('auth.flow_state', 'delete')
          and has_table_privilege('auth.one_time_tokens', 'delete') and has_table_privilege('auth.mfa_factors', 'delete')) then
    raise exception 'this role may not change the tables in auth';
  end if;
end;
$$;

create function private.prove_address(p_user uuid, p_email text, p_how text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.proven_addresses as a (user_id, email, how)
  values (p_user, lower(p_email), p_how)
  on conflict (user_id, email) do update
    set how = excluded.how, proven_at = now()
    where a.how = 'code' and excluded.how <> 'code';
$$;

-- The three places where Auth takes an answer from a mailbox.
create function private.address_answered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'identities' then
    perform private.prove_address(new.user_id, new.email, 'mail');
  elsif new.email is distinct from old.email then
    perform private.prove_address(new.id, new.email, 'mail');
  else
    perform private.prove_address(new.id, new.email, 'code');
  end if;
  return null;
end;
$$;

-- The mail of a sign-up or an invitation. (A change of address changes the address as well.)
create trigger meshfolk_sign_up_answered
  after update of identity_data on auth.identities
  for each row when (new.provider = 'email' and new.email = old.email
                     and new.identity_data ->> 'email_verified' = 'true'
                     and old.identity_data ->> 'email_verified' is distinct from 'true')
  execute function private.address_answered();

-- A forgotten password or a magic link. A new password empties recovery_sent_at as well.
create trigger meshfolk_code_answered
  after update of recovery_token on auth.users
  for each row when (old.recovery_token <> '' and new.recovery_token = '' and new.email <> ''
                     and new.recovery_sent_at = old.recovery_sent_at)
  execute function private.address_answered();

-- A change of address. Status 1: one mailbox had answered before, so this is the other one.
create trigger meshfolk_change_answered
  after update of email on auth.users
  for each row when (new.email = old.email_change and old.email_change_confirm_status = 1)
  execute function private.address_answered();

-- Accounts from before today. Where the address was ever changed, nobody can tell.
insert into private.proven_addresses (user_id, email, how)
select i.user_id, i.email, max(case when i.provider = 'email' then 'mail' else 'provider' end)
from auth.identities i
join auth.users u on u.id = i.user_id
where i.identity_data ->> 'email_verified' = 'true'
  and i.email <> ''
  and (i.provider in ('google', 'apple')
       or (i.provider = 'email' and u.confirmation_sent_at is not null and u.email_change_sent_at is null))
group by 1, 2;

-- Staff only: "I know this person, the address is theirs." Google and Apple then leave the
-- account as it is. For testers who signed up while confirmations were off.
create function private.mark_proven(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select u.id from auth.users u where u.email = lower(btrim(p_email)) and not u.is_sso_user);
begin
  if v_user is null then
    raise exception 'no account with address %', p_email;
  end if;
  perform private.prove_address(v_user, btrim(p_email), 'staff');
end;
$$;

-- A Google or Apple identity was added.
--   proven before (mail, provider, staff): nothing changes.
--   code: every other way in is closed; what the account holds stays.
--   not proven: every other way in is closed, and the account is emptied, so the owner of the
--     address starts at onboarding. A suspension goes too: it was about whoever was here before.
--     Nobody can tell a stranger from the owner who once chose a password, so the name and the
--     connections are kept for give_back().
-- Ways in: the password, the other identities, sessions, tokens, second factors. Any failure here
-- fails that sign-in: better no session than one shared with a stranger.
create function private.provider_identity_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := new.user_id;
  v_address text := lower(new.identity_data ->> 'email');
  v_vouched boolean := coalesce(new.identity_data ->> 'email_verified' = 'true' and v_address <> '', false);
  v_user record;
  v_how text;
  v_empty boolean;
  v_link record;
begin
  -- The lock and the empty password come before the sessions go: a password sign-in that is under
  -- way takes the same lock and compares the password again, so it cannot slip in after.
  select lower(u.email) as email, u.encrypted_password into v_user
  from auth.users u
  where u.id = v_uid
  for update;

  -- A new person: nothing was here before.
  if coalesce(v_user.encrypted_password, '') = ''
     and not exists (select 1 from auth.identities i where i.user_id = v_uid and i.id <> new.id) then
    if v_vouched then
      perform private.prove_address(v_uid, v_address, 'provider');
    end if;
    return null;
  end if;

  -- Another address than the account's: Auth never links that by itself. A signed-in person did.
  if v_address is null
     or (v_address is distinct from v_user.email
         and not exists (select 1 from auth.identities i
                         where i.user_id = v_uid and i.id <> new.id and i.email = v_address)) then
    return null;
  end if;

  -- With confirmations off, Auth also links an address the provider does not vouch for.
  if not v_vouched then
    raise exception 'provider did not confirm the address';
  end if;

  select a.how into v_how
  from private.proven_addresses a
  where a.user_id = v_uid and a.email = v_address;

  -- An older Google or Apple identity may hold this address since its last sign-in only.
  if v_how in ('mail', 'provider', 'staff')
     or exists (select 1 from auth.identities i
                where i.user_id = v_uid and i.id <> new.id and i.email = v_address
                  and i.provider in ('google', 'apple')
                  and i.identity_data ->> 'email_verified' = 'true') then
    perform private.prove_address(v_uid, v_address, 'provider');
    return null;
  end if;
  v_empty := v_how is distinct from 'code';

  update auth.users u
     set email = v_address,
         encrypted_password = '',
         confirmation_token = '', confirmation_sent_at = null,
         recovery_token = '', recovery_sent_at = null,
         email_change = '', email_change_token_new = '', email_change_token_current = '',
         email_change_confirm_status = 0, email_change_sent_at = null,
         phone = null, phone_confirmed_at = null,
         phone_change = '', phone_change_token = '', phone_change_sent_at = null,
         reauthentication_token = '', reauthentication_sent_at = null,
         updated_at = now()
   where u.id = v_uid;

  delete from auth.identities i where i.user_id = v_uid and i.id <> new.id;

  if v_empty then
    insert into private.handovers (user_id, profile, connections, suspension, report_ids)
    values (
      v_uid,
      (select to_jsonb(p) from public.profiles p where p.id = v_uid),
      (select jsonb_agg(to_jsonb(c)) from public.connections c where v_uid in (c.user_a, c.user_b)),
      (select to_jsonb(s) from private.suspensions s where s.user_id = v_uid),
      array(select r.id from public.reports r where r.reported_id = v_uid))
    on conflict (user_id) do update
      set at = excluded.at, profile = excluded.profile, connections = excluded.connections,
          suspension = excluded.suspension, report_ids = excluded.report_ids;
  else
    insert into private.handovers (user_id) values (v_uid)
    on conflict (user_id) do update set at = excluded.at;
  end if;

  -- Every row that deleting the account would delete, read from the foreign keys, so a table that
  -- Auth or meshfolk adds later is covered: first Auth's own (sessions with their refresh tokens,
  -- one-time tokens, second factors, passkeys), then, for an account that is emptied, ours. The
  -- sessions go before the profile: see profiles_session_stands().
  for v_link in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid = c.conrelid
    join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and c.confdeltype = 'c'
      and c.conrelid not in ('auth.identities'::regclass, 'private.handovers'::regclass, 'public.profiles'::regclass)
      and (v_empty or t.relnamespace = 'auth'::regnamespace)
    order by t.relnamespace <> 'auth'::regnamespace
  loop
    execute format('delete from %s where %I = $1', v_link.tbl, v_link.col) using v_uid;
  end loop;
  -- These two name the user without a foreign key.
  delete from auth.refresh_tokens t where t.user_id = v_uid::text;
  -- (linking_target_id, a link to another provider that was started: newer versions of Auth only.)
  delete from auth.flow_state f
   where f.user_id = v_uid or to_jsonb(f) ->> 'linking_target_id' = v_uid::text;

  if v_empty then
    -- A report about whoever held the account until now says nothing about the address's owner.
    update private.kept_reports k
       set email_hash = null
     where k.report_id in (select r.id from public.reports r where r.reported_id = v_uid);
    perform private.erase_person(v_uid);
  end if;

  perform private.prove_address(v_uid, v_address, 'provider');
  perform private.purge_handovers();
  -- For provider_identity_metadata(), in this transaction only.
  perform set_config('meshfolk.handed_over', v_uid::text, true);
  raise log 'meshfolk: account % was handed over to its % sign-in (emptied: %)', v_uid, new.provider, v_empty;
  return null;
end;
$$;

create trigger meshfolk_provider_identity_added
  after insert on auth.identities
  for each row when (new.provider in ('google', 'apple'))
  execute function private.provider_identity_added();

-- After linking, Auth writes the account's old user_metadata back with the provider's merged in.
-- On an account that was just handed over only the provider's part stays (the app prefills the
-- first name from it).
create function private.provider_identity_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_user_meta_data := coalesce(
    (select i.identity_data from auth.identities i where i.user_id = new.id limit 1), '{}'::jsonb);
  return new;
end;
$$;

create trigger meshfolk_provider_identity_metadata
  before update of raw_user_meta_data on auth.users
  for each row when (current_setting('meshfolk.handed_over', true) = new.id::text)
  execute function private.provider_identity_metadata();

-- Auth checks a session first and writes later. A request that was under way while the account was
-- handed over (a new password, a change of address) waits for that transaction and would then
-- write into the owner's account, so for a minute nobody can.
create function private.hold_after_handover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.handovers h
             where h.user_id = new.id and h.at > clock_timestamp() - interval '1 minute') then
    raise exception 'this account has just been handed over';
  end if;
  return new;
end;
$$;

create trigger meshfolk_hold_after_handover
  before update of encrypted_password, email, email_change, phone, phone_change on auth.users
  for each row when (new.email is distinct from old.email
                     or (new.encrypted_password <> '' and new.encrypted_password is distinct from old.encrypted_password)
                     or (new.email_change <> '' and new.email_change is distinct from old.email_change)
                     or (new.phone <> '' and new.phone is distinct from old.phone)
                     or (new.phone_change <> '' and new.phone_change is distinct from old.phone_change))
  execute function private.hold_after_handover();

-- The same for our own functions: update_profile() of somebody who was just signed out must not
-- put a profile on the emptied account. The first lock waits for a hand-over that is under way;
-- the user before the session, as everywhere here, so the two never wait for each other.
create function private.profiles_session_stands()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform 1 from auth.users u where u.id = new.id for key share;
    perform 1 from auth.sessions s
     where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = new.id
     for key share;
    if not found then
      raise exception 'unauthenticated';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_session_stands
  before insert on public.profiles
  for each row execute function private.profiles_session_stands();

-- Staff only, for 30 days: "I had an account, and after Continue with Google it was empty." Puts
-- back the name, sentence and tags (unless they have made a new profile), the connections, and a
-- suspension and reports if there were any. Chats and requests are gone. Returns how many people
-- they are connected with again.
create function private.give_back(p_email text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kept private.handovers;
  v_rows integer;
begin
  delete from private.handovers h
   using auth.users u
   where u.id = h.user_id and u.email = lower(btrim(p_email)) and h.profile is not null
  returning h.* into v_kept;
  if v_kept.user_id is null then
    raise exception 'nothing is kept for %', p_email;
  end if;

  insert into public.profiles
  select (jsonb_populate_record(null::public.profiles, v_kept.profile)).*
  on conflict (id) do nothing;

  insert into public.connections
  select (jsonb_populate_record(c, jsonb_build_object('introduced_by',
           (select i.id from public.profiles i where i.id = c.introduced_by)))).*
  from jsonb_populate_recordset(null::public.connections, v_kept.connections) c
  where exists (select 1 from public.profiles p where p.id = c.user_a)
    and exists (select 1 from public.profiles p where p.id = c.user_b)
    and not private.blocked_either(c.user_a, c.user_b)
  on conflict do nothing;
  get diagnostics v_rows = row_count;

  insert into private.suspensions
  select (jsonb_populate_record(null::private.suspensions, v_kept.suspension)).*
  where v_kept.suspension is not null
  on conflict do nothing;
  update private.kept_reports k
     set email_hash = private.report_email_hash(p_email)
   where k.report_id = any (v_kept.report_ids);
  return v_rows / 2;
end;
$$;

create function private.purge_handovers()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.handovers h where h.at <= now() - interval '30 days';
$$;

-- ===========================================================================================
-- 4. Reports outlive the accounts
-- ===========================================================================================
-- public.reports goes when either person deletes their account. This copy does not. It names
-- nobody: no ids, no names, no note, not who reported. email_hash is a keyed hash of the
-- reported account's address when the report was made; staff who have an address can ask whether
-- it was reported before (reports_about), and nobody can read an address out of it.

-- One row: the key of that hash. Never leaves the database.
create table private.report_key (
  only_row boolean primary key default true check (only_row),
  key bytea not null default extensions.gen_random_bytes(32)
);
insert into private.report_key default values;

create table private.kept_reports (
  report_id bigint primary key,
  reason text not null,
  reported_at timestamptz not null,
  email_hash text,
  message_body text,
  message_sent_at timestamptz
);
create index kept_reports_email_idx on private.kept_reports (email_hash);
create index kept_reports_reported_at_idx on private.kept_reports (reported_at);

alter table private.report_key enable row level security;
alter table private.kept_reports enable row level security;
revoke all on private.report_key, private.kept_reports from public, anon, authenticated, service_role;

create function private.report_email_hash(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(convert_to(lower(btrim(p_email)), 'UTF8'), k.key, 'sha256'), 'hex')
  from private.report_key k;
$$;

-- 180 days from the report. Runs every day (below) and with every new report.
create function private.purge_kept_reports()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.kept_reports k where k.reported_at <= now() - interval '180 days';
$$;

-- message_body and message_sent_at come with a report of a message (a later migration adds the
-- columns), so they are read by name from the whole row.
create function private.keep_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
begin
  insert into private.kept_reports
    (report_id, reason, reported_at, email_hash, message_body, message_sent_at)
  values (
    new.id, new.reason, new.created_at,
    (select private.report_email_hash(u.email) from auth.users u where u.id = new.reported_id),
    v_row ->> 'message_body', (v_row ->> 'message_sent_at')::timestamptz);
  perform private.purge_kept_reports();
  return null;
end;
$$;

create trigger reports_keep
  after insert on public.reports
  for each row execute function private.keep_report();

-- Staff only: what was reported about an address in the last 180 days, account gone or not.
create function private.reports_about(p_email text)
returns table (report_id bigint, reason text, reported_at timestamptz, message_body text, message_sent_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select k.report_id, k.reason, k.reported_at, k.message_body, k.message_sent_at
  from private.kept_reports k
  where k.email_hash = private.report_email_hash(p_email)
    and k.reported_at > now() - interval '180 days'
  order by k.reported_at desc;
$$;

-- Reports made before today.
insert into private.kept_reports (report_id, reason, reported_at, email_hash)
select r.id, r.reason, r.created_at, private.report_email_hash(u.email)
from public.reports r
join auth.users u on u.id = r.reported_id
where r.created_at > now() - interval '180 days';

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-kept-reports', '17 3 * * *', 'select private.purge_kept_reports()');
    perform cron.schedule('meshfolk-handovers', '23 3 * * *', 'select private.purge_handovers()');
  end if;
end;
$$;

-- ===========================================================================================
-- Grants
-- ===========================================================================================

revoke all on function
  private.is_suspended(uuid),
  private.session_uid(),
  private.live_uid(),
  private.require_user(),
  private.met_both(uuid, uuid),
  private.suspend_user(uuid, text, timestamptz, text),
  private.unsuspend_user(uuid),
  private.lines_naming(uuid),
  private.erase_person(uuid),
  private.provider_identity_added(),
  private.provider_identity_metadata(),
  private.prove_address(uuid, text, text),
  private.address_answered(),
  private.mark_proven(text),
  private.hold_after_handover(),
  private.profiles_session_stands(),
  private.give_back(text),
  private.purge_handovers(),
  private.report_email_hash(text),
  private.purge_kept_reports(),
  private.keep_report(),
  private.reports_about(text)
from public, anon, authenticated, service_role;

-- The policies run these two as the signed-in caller; each speaks only about the caller.
grant execute on function private.live_uid(), private.require_user() to authenticated;
