-- Who is calling, who is suspended, and how an account goes.
--
-- 1. Sessions     a token stops working in the database the moment its session is signed out.
-- 2. Suspension   for staff. New error code: account_suspended. It outlives the account.
-- 3. An address nobody proved: when its owner arrives with Google or Apple, whoever signed up with it
--    before is out and the account starts empty (triggers on auth.identities, auth.users).
-- 4. Deleting an account.
--
-- Staff means Studio's SQL editor or psql as postgres. No API role can run or read any of it:
--   select private.suspend_user('<user id>', 'why', now() + interval '7 days', 'who');
--   select private.unsuspend_user('<user id>');
--   select private.unsuspend_address('address@example.com');  -- the account is gone
--   select private.mark_proven('address@example.com');        -- a tester you know: never emptied
--   select private.give_back('address@example.com');          -- it was: name and connections back
-- Reports: 20261224001200_reports.sql.

-- ===========================================================================================
-- 1. Sessions
-- ===========================================================================================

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
alter policy meshfolk_conversation_channel_read on realtime.messages
  using (realtime.messages.extension = 'broadcast'
         and (select private.live_uid()) is not null
         and private.can_use_conversation_topic((select realtime.topic())));
-- Sending raises instead, so the app gets the code.
alter policy messages_insert_own_text on public.messages
  with check (sender_id = (select private.require_user())
              and kind = 'text'
              and private.can_post_message(conversation_id));

-- For a function that needs a profile there is private.require_profile(), which calls require_user().

-- ===========================================================================================
-- 2. Suspension
-- ===========================================================================================

-- An address as a keyed hash, for suspensions and for the reports that are kept. "a+1@b.c" is a@b.c,
-- and Gmail reads past dots, so the same mailbox is the same person.
create function private.report_email_hash(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(convert_to(
           case when m.part[2] in ('gmail.com', 'googlemail.com')
                then replace(m.part[1], '.', '') || '@gmail.com'
                else coalesce(m.part[1] || '@' || m.part[2], a.address) end, 'UTF8'), k.key, 'sha256'), 'hex')
  from private.report_key k
  cross join lateral (select lower(btrim(p_email)) as address) a
  cross join lateral (select regexp_match(a.address, '^([^+]+)(?:\+.*)?@([^@]+)$') as part) m;
$$;

-- The id at Google or Apple, under the same key.
create function private.provider_hash(p_provider text, p_subject text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(convert_to(p_provider || ':' || p_subject, 'UTF8'), k.key, 'sha256'), 'hex')
  from private.report_key k;
$$;

-- The ways into this account. p_all: with the address it has now, proven or not.
create function private.ways_of(p_user uuid, p_all boolean)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select private.report_email_hash(a.email) from private.proven_addresses a where a.user_id = p_user
  union
  select private.provider_hash(i.provider, i.provider_id)
  from auth.identities i where i.user_id = p_user and i.provider in ('google', 'apple')
  union
  select private.report_email_hash(u.email) from auth.users u where p_all and u.id = p_user and u.email <> '';
$$;

-- Keeps the ways into a suspended account. An address that nobody proved counts at the moment of
-- the decision only: later, the person could move their account onto the address of somebody else.
create function private.keep_ways(p_user uuid, p_all boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.suspended_ways as w (way, case_id, reason, until, created_by)
  select x.way, s.case_id, s.reason, s.until, s.created_by
  from private.suspensions s
  cross join lateral private.ways_of(p_user, p_all) as x (way)
  where s.user_id = p_user and (s.until is null or s.until > now())
  on conflict (way) do update
    set case_id = excluded.case_id, reason = excluded.reason, until = excluded.until,
        created_at = now(), created_by = excluded.created_by
    -- Of two decisions the longer one stands.
    where w.case_id = excluded.case_id
       or coalesce(excluded.until, 'infinity') > coalesce(w.until, 'infinity');
$$;

-- What a suspension ends: open asks, codes, asks by link, bumps.
create function private.close_all_of(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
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
    select t.request_id
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.target_id = p_user
      and t.status = 'pending'
      and r.created_at > now() - private.request_ttl()
  loop
    perform private.close_target(v_row.request_id, p_user, 'blocked', p_user);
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

-- Staff only. Suspends the account and its ways in, or changes the reason and the end of a suspension
-- that stands, for everything that belongs to the case. What was open with this person ends the way a
-- block ends it, so nobody can tell the difference: their asks and introductions close, their codes
-- and bumps stop, an ask by link looks unanswered.
create function private.suspend_user(
  p_user uuid, p_reason text, p_until timestamptz default null, p_by text default session_user)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case uuid;
  v_standing boolean;
begin
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'no account with id %', p_user;
  end if;
  if p_until <= now() then
    raise exception 'p_until is in the past';
  end if;

  select s.case_id into v_case
  from private.suspensions s
  where s.user_id = p_user and (s.until is null or s.until > now());
  v_standing := found;
  v_case := coalesce(v_case, gen_random_uuid());

  insert into private.suspensions as s (user_id, reason, until, created_by, case_id)
  values (p_user, p_reason, p_until, p_by, v_case)
  on conflict (user_id) do update
    set reason = excluded.reason, until = excluded.until, created_by = excluded.created_by,
        case_id = excluded.case_id, created_at = now();
  update private.suspensions s
     set reason = p_reason, until = p_until, created_by = p_by
   where s.case_id = v_case and s.user_id <> p_user;
  update private.suspended_ways w
     set reason = p_reason, until = p_until, created_by = p_by
   where w.case_id = v_case;
  perform private.keep_ways(p_user, not v_standing);

  perform private.close_all_of(p_user);
end;
$$;

-- Staff only. Lifts the decision: this account, any other account of the same person, and every way
-- in. What suspend_user() closed stays closed.
create function private.unsuspend_user(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with lifted as (
    delete from private.suspensions s
     where s.case_id = (select o.case_id from private.suspensions o where o.user_id = p_user)
    returning s.case_id)
  delete from private.suspended_ways w where w.case_id in (select l.case_id from lifted l);
$$;

-- The same by address, for somebody whose account is gone.
create function private.unsuspend_address(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case uuid := (select w.case_id from private.suspended_ways w where w.way = private.report_email_hash(p_email));
begin
  if v_case is null then
    raise exception 'nothing is suspended for %', p_email;
  end if;
  delete from private.suspensions s where s.case_id = v_case;
  delete from private.suspended_ways w where w.case_id = v_case;
end;
$$;

-- Something was proven for this account: is it one that is suspended? Then so is the account.
create function private.recall_suspension(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_way private.suspended_ways;
begin
  select w.way, w.case_id, w.reason, w.until, w.created_at, w.created_by into v_way
  from private.suspended_ways w
  where w.way in (select x.way from private.ways_of(p_user, false) as x (way))
    and (w.until is null or w.until > now())
  order by w.until desc nulls first
  limit 1;
  if found then
    insert into private.suspensions as s (user_id, reason, until, created_by, case_id)
    values (p_user, v_way.reason, v_way.until, v_way.created_by, v_way.case_id)
    on conflict (user_id) do update
      set reason = excluded.reason, until = excluded.until, created_by = excluded.created_by,
          case_id = excluded.case_id, created_at = now()
      where coalesce(excluded.until, 'infinity') > coalesce(s.until, 'infinity');
    if found then
      perform private.close_all_of(p_user);
      raise log 'meshfolk: account % belongs to a suspended person', p_user;
    end if;
  end if;
  -- And what they prove while they are suspended is a way in as well.
  perform private.keep_ways(p_user, false);
end;
$$;

-- A suspension that has ended leaves nothing behind.
create function private.purge_suspended_ways()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.suspended_ways w where w.until <= now();
$$;

-- ===========================================================================================
-- 3. An address nobody proved
-- ===========================================================================================
-- While e-mail confirmations are off, anyone can sign up with somebody else's address and a
-- password. When the owner of the address then continues with Google or Apple, Supabase Auth adds
-- that identity to the account it finds, and the first person keeps a way in.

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

-- An address of this account is proven, and how (private.proven_addresses). A better proof takes the
-- place of a code. If the address is a way in that is suspended, so is the account now.
create function private.prove_address(p_user uuid, p_email text, p_how text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.proven_addresses as a (user_id, email, how)
  values (p_user, lower(p_email), p_how)
  on conflict (user_id, email) do update
    set how = excluded.how, proven_at = now()
    where a.how = 'code' and excluded.how <> 'code';
  perform private.recall_suspension(p_user);
end;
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
--     address starts at onboarding. Nobody can tell a stranger from the owner who once chose a
--     password, so the name and the connections are kept for give_back().
-- Ways in: the password, the other identities, sessions, tokens, second factors. Any failure here
-- fails that sign-in: better no session than one shared with a stranger.
--   A suspension of the account stays, also when it is emptied: else "Continue with Google" with the
-- same address would give a suspended person a clean account. Somebody whose address a suspended
-- person had taken reads "suspended" too and writes to us; staff lift it for that address
-- (unsuspend_address), and the ways of the person before stay suspended.
--   The id at Google or Apple counts for a suspension, also when the provider does not vouch for an
-- address.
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
  v_case uuid;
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
    else
      perform private.recall_suspension(v_uid);
    end if;
    return null;
  end if;

  -- Another address than the account's: Auth never links that by itself. A signed-in person did.
  if v_address is null
     or (v_address is distinct from v_user.email
         and not exists (select 1 from auth.identities i
                         where i.user_id = v_uid and i.id <> new.id and i.email = v_address)) then
    perform private.recall_suspension(v_uid);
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
    insert into private.handovers (user_id, profile, connections, report_ids)
    values (
      v_uid,
      (select to_jsonb(p) from public.profiles p where p.id = v_uid),
      (select jsonb_agg(to_jsonb(c)) from public.connections c where v_uid in (c.user_a, c.user_b)),
      array(select k.report_id from private.kept_reports k where k.reported_id = v_uid))
    on conflict (user_id) do update
      set at = excluded.at, profile = excluded.profile, connections = excluded.connections,
          report_ids = excluded.report_ids;
    -- A case of its own for this account and this address.
    update private.suspensions s set case_id = gen_random_uuid()
     where s.user_id = v_uid
    returning s.case_id into v_case;
    update private.suspended_ways w set case_id = v_case
     where v_case is not null and w.way = private.report_email_hash(v_address);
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
      and c.conrelid not in ('auth.identities'::regclass, 'private.handovers'::regclass,
                             'private.suspensions'::regclass, 'public.profiles'::regclass)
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
       set email_hash = null, reported_id = null
     where k.reported_id = v_uid;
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
-- back the name, sentence and tags (unless they have made a new profile) and the connections, and the
-- reports are about this account again. Chats and requests are gone. Returns how many people they are
-- connected with again.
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

  update private.kept_reports k
     set email_hash = private.report_email_hash(p_email), reported_id = v_kept.user_id
   where k.report_id = any (v_kept.report_ids);
  return v_rows / 2;
end;
$$;

-- What give_back() needs is gone after its 30 days.
create function private.purge_handovers()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.handovers h where h.at <= now() - interval '30 days';
$$;

-- ===========================================================================================
-- 4. Deleting an account
-- ===========================================================================================

-- The system lines that carry a person's first name, and what follows it there: what a new name
-- goes into (update_profile), and what goes with the account (erase_person; about_id takes any
-- line that is not in this list). Left out: a line that somebody this person blocked still reads.
-- It keeps the old name, or it would hand the new one to the person it is kept from.
create function private.lines_naming(p_user uuid)
returns table (message_id bigint, rest text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, w.rest
  from public.messages m
  join (values (' introduced you. Everyone here can see this chat.'), (' left')) as w (rest)
    on right(m.body, char_length(w.rest)) = w.rest
  where m.about_id = p_user
    and not exists (
      select 1
      from public.blocks b
      join public.conversation_members cm
        on cm.conversation_id = m.conversation_id and cm.user_id = b.blocked_id
      where b.blocker_id = p_user and b.created_at > m.created_at);
$$;

-- Everything a person put into meshfolk, and the lines in chats that carry their name. The account
-- itself (auth.users) stays: delete_account() deletes it, provider_identity_added() hands it over.
-- Whoever locks the row in auth.users does it before this call.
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

  -- Whoever stays in one: "read" makes an open chat ask get_chat() again, which knows who is left.
  -- Without it, a message to a chat that is empty by now read "Sent" for up to a minute.
  perform private.send_to_topic('conversation:' || cm.conversation_id::text || ':' || cm.user_id::text, 'read',
                                jsonb_build_object('conversation_id', cm.conversation_id))
     from public.conversation_members cm
    where cm.conversation_id = any (v_chats) and cm.left_at is null;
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
-- Every night, and grants
-- ===========================================================================================

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-handovers', '23 3 * * *', 'select private.purge_handovers()');
    perform cron.schedule('meshfolk-suspended-ways', '29 3 * * *', 'select private.purge_suspended_ways()');
  end if;
end;
$$;

revoke all on function
  private.is_suspended(uuid),
  private.session_uid(),
  private.live_uid(),
  private.report_email_hash(text),
  private.provider_hash(text, text),
  private.ways_of(uuid, boolean),
  private.keep_ways(uuid, boolean),
  private.close_all_of(uuid),
  private.suspend_user(uuid, text, timestamptz, text),
  private.unsuspend_user(uuid),
  private.unsuspend_address(text),
  private.recall_suspension(uuid),
  private.purge_suspended_ways(),
  private.prove_address(uuid, text, text),
  private.address_answered(),
  private.mark_proven(text),
  private.provider_identity_added(),
  private.provider_identity_metadata(),
  private.hold_after_handover(),
  private.profiles_session_stands(),
  private.give_back(text),
  private.purge_handovers(),
  private.lines_naming(uuid),
  private.erase_person(uuid)
from public, anon, authenticated, service_role;

-- The policies run these as the signed-in caller; each speaks only about the caller.
grant execute on function private.live_uid(), private.require_user() to authenticated;
