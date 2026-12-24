-- People and safety: names, suspensions, reports, blocks.
--
-- 1. Names. Characters that never show, or that turn the text around, leave a first name and the
--    sentence before they are stored. A new first name is letters (name_ok) and none of our words.
-- 2. Suspension. It outlives the account: what the person signs in with is kept as a keyed hash,
--    and the suspension is back as soon as one of these is proven again.
-- 3. Reports. A report about a person takes along what they wrote to the reporter. The copy kept
--    for 180 days holds the words and the note, without the two names. Staff read
--    private.open_reports, and can be told that a report came.
-- 4. Blocks. Only people I have no tie to count towards the 10 a day. Somebody picked for me whom
--    I block sees nothing, and reads an ask that is over if they say yes.
-- 5. report_link_ask(): report, and block, the person behind an ask through my code.
-- 6. The rows from before.
-- 7. Grants.

-- ===========================================================================================
-- 1. Names and the sentence
-- ===========================================================================================

-- Takes out what never shows (controls, zero-width characters, fillers) and what changes the
-- direction of the text around it; every run of spaces, of any kind, becomes one space. A joiner
-- (U+200C, U+200D) stays between two visible characters, where Persian, Hindi and emoji need it,
-- and so do the hidden letters behind a black flag (they make it the flag of Wales).
create function private.clean_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(p_text,
    '[\u0001-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF0-\uFFFB]|(?<!\U0001F3F4[\U000E0020-\U000E007F]{0,6})[\U000E0000-\U000E0FFF]', '', 'g'),
    '[[:space:]\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\u3000]', ' ', 'g'),
    '(?<![^ ])[\u200C\u200D]+|(?<=[\u200C\u200D])[\u200C\u200D]+|[\u200C\u200D]+(?= |$)', '', 'g'),
    ' +', ' ', 'g'), ' ');
$$;

-- For a name also: no variation selectors, and a joiner only inside a script that has a use for
-- it. "Sam" with one in the middle would be a second Sam that nobody can tell apart.
create function private.clean_name(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select private.clean_text(regexp_replace(regexp_replace(p_text,
    '[\uFE00-\uFE0F\U000E0000-\U000E0FFF]', '', 'g'),
    '(?<![\u200C\u200D\u0600-\u109F\u1780-\u18AF\uA840-\uABFF\U00010A00-\U00011FFF])[\u200C\u200D]+|[\u200C\u200D]+(?![\u200C\u200D\u0600-\u109F\u1780-\u18AF\uA840-\uABFF\U00010A00-\U00011FFF])', '', 'g'));
$$;

-- Severity 0: words that only a first name may not hold. A name stands in a question on a
-- stranger's phone ("... scanned your code"), with nothing around it that says who wrote it.
-- "meshfolk" itself is in name_ok(), because it may not be part of a longer word either.
alter table private.blocked_terms drop constraint blocked_terms_severity_check;
alter table private.blocked_terms add constraint blocked_terms_severity_check check (severity in (0, 1, 2));
alter table private.blocked_terms drop constraint blocked_terms_kind_check;
alter table private.blocked_terms add constraint blocked_terms_kind_check
  check (kind in ('slur', 'minors', 'threat', 'abuse', 'reserved'));

insert into private.blocked_terms (term, kind, severity) values
  ('support', 'reserved', 0), ('admin', 'reserved', 0), ('administrator', 'reserved', 0),
  ('official', 'reserved', 0), ('team', 'reserved', 0), ('staff', 'reserved', 0),
  ('moderator', 'reserved', 0), ('helpdesk', 'reserved', 0), ('help desk', 'reserved', 0),
  ('customer service', 'reserved', 0),
  ('kys', 'threat', 0), ('kill yourself', 'threat', 0), ('kill you', 'threat', 0),
  ('kill your', 'threat', 0), ('kill her', 'threat', 0), ('kill him', 'threat', 0),
  ('where you live', 'threat', 0), ('i will find you', 'threat', 0), ('suicide', 'threat', 0),
  ('rape', 'threat', 0), ('rapist', 'threat', 0),
  ('fuck', 'abuse', 0), ('fucker', 'abuse', 0), ('fucking', 'abuse', 0), ('motherfucker', 'abuse', 0),
  ('shit', 'abuse', 0), ('bitch', 'abuse', 0), ('whore', 'abuse', 0), ('slut', 'abuse', 0),
  ('cunt', 'abuse', 0), ('asshole', 'abuse', 0), ('penis', 'abuse', 0), ('vagina', 'abuse', 0),
  ('pussy', 'abuse', 0), ('dildo', 'abuse', 0), ('porn', 'abuse', 0), ('porno', 'abuse', 0),
  ('nudes', 'abuse', 0), ('sex', 'abuse', 0), ('pedophile', 'abuse', 0), ('paedophile', 'abuse', 0)
on conflict (term) do nothing;

-- May this be a new first name? It has been through clean_name(). 1 to 40 characters: letters of
-- any script with their marks, spaces, hyphens, apostrophes, full stops, and the signs that stand
-- for one of these in Hebrew, Catalan, Japanese and Tibetan. No digit, @, + or /. At most five
-- words, and no pile of marks that runs into the line above. The collation says what a letter is:
-- with the database's own, a C library may count the digits of other scripts as letters.
-- The app says the same before it asks: nameProblem() in src/features/profile/model.ts.
create function private.name_ok(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text collate "unicode" := p_name;
begin
  return coalesce(
    char_length(p_name) between 1 and 40
    and v_name ~ ('^[[:alpha:]\u200C\u200D .''\u2018\u2019\u05F3\u2010\u05BE\u00B7\u30FB\u0F0B' || private.tag_marks() || '-]+$')
    and v_name ~ '[[:alpha:]]'
    and p_name !~ ('^[' || private.tag_marks() || ']|[' || private.tag_marks() || ']{5}')
    and p_name !~ '(?:[^ ]+ ){5}'
    and replace(array_to_string(private.text_readings(p_name), '|'), ' ', '') !~ 'm+e+s+h+f+o+l+k'
    and not private.has_blocked_term(p_name, 0),
    false);
end;
$$;

-- As before, plus: both texts are cleaned first, and a first name that is not the one I have
-- passes name_ok(). A name from before this rule stays until its owner changes it.
create or replace function public.update_profile(
  p_first_name text default null, p_bio text default null, p_tags text[] default null,
  p_avatar integer default null, p_ai_enabled boolean default null, p_adult boolean default null)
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
  v_was text;
  v_here boolean;
begin
  -- Validate input before touching anything. (Cleaning a text of a million signs takes minutes.)
  if char_length(p_first_name) > 1000 or char_length(p_bio) > 1000 then
    raise exception 'invalid_input';
  end if;
  if p_first_name is not null then
    v_first_name := private.clean_name(p_first_name);
    if char_length(v_first_name) not between 1 and 40 then
      raise exception 'invalid_input';
    end if;
  end if;
  if p_bio is not null then
    v_bio := nullif(private.clean_text(p_bio), '');
    if char_length(v_bio) > 120 or (v_bio is null and private.trim_space(p_bio) <> '') then
      raise exception 'invalid_input';
    end if;
  end if;
  if p_tags is not null then
    v_tags := private.normalize_tags(p_tags);
  end if;
  if p_avatar is not null and p_avatar not between 0 and 7 then
    raise exception 'invalid_input';
  end if;
  if p_adult is false then
    raise exception 'invalid_input';
  end if;

  select p.first_name into v_was from public.profiles p where p.id = v_me for update;
  v_here := found;

  if v_first_name is not null and v_first_name is distinct from v_was then
    -- One way to write each letter: "Ａｎｎａ" and "𝐀𝐧𝐧𝐚" are Anna.
    v_first_name := private.clean_name(normalize(translate(v_first_name, '´`', ''''''), nfkc));
    if char_length(v_first_name) not between 1 and 40 then
      raise exception 'invalid_input';
    end if;
    -- (text_not_allowed, not invalid_input: the builds that are out say the right thing for it.)
    if not private.name_ok(v_first_name) then
      raise exception 'text_not_allowed';
    end if;
  end if;

  if v_here then
    if v_first_name <> v_was then
      delete from private.name_changes n
       where n.user_id = v_me and n.changed_at <= now() - interval '30 days';
      if (select count(*) from private.name_changes n where n.user_id = v_me) >= 3 then
        raise exception 'rate_limited';
      end if;
      insert into private.name_changes (user_id) values (v_me);
      update public.messages m
         set body = v_first_name || l.rest
        from private.lines_naming(v_me) l
       where m.id = l.message_id;
    end if;
    update public.profiles p
       set first_name = coalesce(v_first_name, p.first_name),
           bio = case when p_bio is null then p.bio else v_bio end,
           tags = coalesce(v_tags, p.tags),
           avatar = coalesce(p_avatar::smallint, p.avatar),
           ai_enabled = coalesce(p_ai_enabled, p.ai_enabled),
           adult_confirmed_at = coalesce(p.adult_confirmed_at, case when p_adult then now() end),
           updated_at = now()
     where p.id = v_me;
  else
    if v_first_name is null then
      raise exception 'invalid_input';
    end if;
    insert into public.profiles (id, first_name, bio, tags, avatar, ai_enabled, adult_confirmed_at)
    values (v_me, v_first_name, v_bio, coalesce(v_tags, '{}'),
            coalesce(p_avatar::smallint, private.default_avatar(v_me)),
            p_ai_enabled, case when p_adult then now() end)
    on conflict (id) do nothing;
  end if;

  return private.my_profile(v_me);
end;
$$;

-- ===========================================================================================
-- 2. A suspension outlives the account
-- ===========================================================================================

-- What a suspended person can sign in with, as keyed hashes: their addresses (report_email_hash)
-- and the id Google or Apple gave them (provider_hash). Deleting the account leaves these rows.
--
-- They act on proof only: when an address is proven (prove_address) or Google or Apple brings the
-- id. A sign-up that has not answered its mail is an ordinary account. If it were not, anybody
-- could type somebody's address and read from the answer that this person was suspended.
--
-- A case is one decision of staff: every account and every way that is suspended by it, so that
-- lifting it lifts all of it.
alter table private.suspensions add column case_id uuid not null default gen_random_uuid();
create index suspensions_case_idx on private.suspensions (case_id);

create table private.suspended_ways (
  way text primary key,
  case_id uuid not null,
  reason text not null,
  until timestamptz,
  created_at timestamptz not null default now(),
  created_by text not null default session_user
);
create index suspended_ways_case_idx on private.suspended_ways (case_id);
alter table private.suspended_ways enable row level security;
revoke all on private.suspended_ways from public, anon, authenticated, service_role;

-- As before, plus: "a+1@b.c" is a@b.c, and Gmail reads past dots, so the same mailbox is the
-- same person.
create or replace function private.report_email_hash(p_email text)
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

-- What a suspension ends: open asks, codes, asks by link, bumps. Taken from suspend_user() as it was.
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
    perform private.close_target(v_row.request_id, p_user, 'blocked', p_user, null);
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

-- As before, plus the ways. A second call about somebody who is suspended changes the decision
-- (its reason, its end) for everything that belongs to it.
create or replace function private.suspend_user(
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

-- Lifts the decision: this account, any other account of the same person, and every way in.
create or replace function private.unsuspend_user(p_user uuid)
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

-- As before, then recall_suspension().
create or replace function private.prove_address(p_user uuid, p_email text, p_how text)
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

-- What a suspension held is no longer handed out and given back: it stays with the account.
alter table private.handovers drop column suspension;

-- As before, except:
-- * A suspension of the account stays, also when the account is emptied. Before, "Continue with
--   Google" with the same address gave a suspended person a clean account. Somebody whose address
--   a suspended person had taken reads "suspended" too and writes to us; staff lift it for that
--   address (unsuspend_address), and the ways of the person before stay suspended.
-- * The id at Google or Apple counts, also when the provider does not vouch for an address.
create or replace function private.provider_identity_added()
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

-- As before, without the suspension, and the reports are about this account again.
create or replace function private.give_back(p_email text)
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

-- ===========================================================================================
-- 3. Reports
-- ===========================================================================================

-- The copy that is kept 180 days gets the reporter's note, and staff can say that it is done.
-- reported_id points to the account while there is one (the reporter may delete theirs first).
alter table private.kept_reports
  add column note text,
  add column handled_at timestamptz,
  add column reported_id uuid references auth.users (id) on delete set null;
create index kept_reports_reported_idx on private.kept_reports (reported_id) where reported_id is not null;

-- A text without the first names of these people, for the copy that is kept.
create function private.without_names(p_text text, p_names text[])
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_text text := p_text;
  v_name text;
begin
  -- Scripts that put no space between words: the name wherever it stands.
  foreach v_name in array p_names loop
    if v_name ~ '[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]' and char_length(v_name) > 1 then
      v_text := replace(v_text, v_name, '(name)');
    end if;
  end loop;
  -- The others word by word, as names_person() knows them: "will" is a word, "Will" is Will.
  return (
    select string_agg(
             case when w.word ~ '[[:alpha:]]' and exists (
                         select 1 from unnest(p_names) as n (name)
                         where n.name !~ '[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]'
                           and private.names_person(w.word, n.name))
                  then '(name)' else w.word end, '' order by w.ord)
    from (select m.run[1] as word, m.ord
          from regexp_matches(v_text,
                 '([[:alnum:]''’' || private.tag_marks() || ']+|[^[:alnum:]''’' || private.tag_marks() || ']+)', 'g')
               with ordinality as m (run, ord)) w);
end;
$$;

-- What this person wrote to me outside a chat in the last 30 days, the newest first: an ask, a
-- note that introduces somebody to me, and their sentence if I can see their page. Only what I
-- was shown myself.
create function private.words_to_me(p_me uuid, p_user uuid, out body text, out sent_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select string_agg(w.line, E'\n' order by w.at desc), max(w.at)
  from (
    select x.line, x.at
    from (
      select 'An ask: ' || r.message as line, r.created_at as at
      from public.intro_requests r
      where r.requester_id = p_user
        and (r.mutual_id = p_me
             or exists (select 1 from public.intro_targets t
                        where t.request_id = r.id and t.target_id = p_me and t.status <> 'held'))
      union all
      select 'A note: ' || t.vouch_note, t.created_at
      from public.intro_targets t
      join public.intro_requests r on r.id = t.request_id
      where t.target_id = p_me and t.status <> 'held' and r.mutual_id = p_user
      union all
      select 'An introduction: ' || s.note, s.created_at
      from public.introduction_sides s
      join public.introductions i on i.id = s.introduction_id
      where s.person_id = p_me and s.delivered and i.introducer_id = p_user
      union all
      select 'Their sentence: ' || p.bio, p.updated_at
      from public.profiles p
      join public.connections c on c.user_a = p_me and c.user_b = p.id and c.kind = 'met'
      where p.id = p_user and p.bio is not null
    ) x
    where x.at > now() - interval '30 days' or x.line like 'Their sentence: %'
    order by x.at desc
    limit 5
  ) w;
$$;

-- As before, plus: a report about a person carries what they wrote to me, copied by the server.
create or replace function private.add_report(
  p_me uuid, p_user uuid, p_reason text, p_note text, p_message bigint default null,
  p_message_body text default null, p_message_sent_at timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:reports:' || p_me::text, 0));
  select count(*) into v_recent
  from public.reports r
  where r.reporter_id = p_me and r.created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'rate_limited';
  end if;

  -- The lock: somebody who is deleting their account at this moment is gone when this goes on.
  perform 1 from public.profiles p where p.id = p_user for key share;
  if not found then
    return;
  end if;

  if p_message is null then
    select w.body, w.sent_at into p_message_body, p_message_sent_at
    from private.words_to_me(p_me, p_user) w;
  end if;
  insert into public.reports
    (reporter_id, reported_id, reason, note, message_id, message_body, message_sent_at)
  values (p_me, p_user, p_reason, p_note, p_message, p_message_body, p_message_sent_at);
end;
$$;

-- Tells the owner that a report came: its number and its reason, nothing about anybody. The Vault
-- secret `report_alert_url` is the address of a chat webhook (Slack reads `text`, Discord
-- `content`). Without the secret nothing is sent, and no report ever fails because of this.
create function private.report_alert(p_report bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_line text := format('Report %s: %s', p_report, replace(p_reason, '_', ' '));
begin
  if to_regclass('net.http_request_queue') is null or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'report_alert_url';
  if coalesce(v_url, '') = '' then
    return;
  end if;
  perform net.http_post(url := v_url, body := jsonb_build_object('text', v_line, 'content', v_line));
exception when others then
  raise log 'meshfolk: report alert failed (%)', sqlstate;
end;
$$;

-- As before, plus the note and the account, the texts without the two names, and the alert.
create or replace function private.keep_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_names text[] := array(select p.first_name from public.profiles p where p.id in (new.reporter_id, new.reported_id));
begin
  insert into private.kept_reports
    (report_id, reason, reported_at, email_hash, message_body, message_sent_at, note, reported_id)
  values (
    new.id, new.reason, new.created_at,
    (select private.report_email_hash(u.email) from auth.users u where u.id = new.reported_id),
    private.without_names(new.message_body, v_names), new.message_sent_at,
    private.without_names(new.note, v_names), new.reported_id);
  perform private.purge_kept_reports();
  perform private.report_alert(new.id, new.reason);
  return null;
end;
$$;

-- Staff only, in Studio or psql: what waits for an answer. Harm to a child and threats first, then
-- the oldest. It still holds a report when one of the two has deleted their account.
--   select * from private.open_reports;
--   select private.suspend_reported(12, 'threats');                       -- for good
--   select private.suspend_reported(12, 'spam', now() + interval '7 days');
--   update private.kept_reports set handled_at = now() where report_id = 12;   -- nothing to do
create view private.open_reports
with (security_invoker = true)
as
  select k.report_id as report, k.reason, k.reported_at,
         k.note, k.message_body as words, k.message_sent_at as words_sent_at,
         case when k.reported_id is not null then 'there'
              when h.user_id is not null then 'emptied when the owner of the address came'
              else 'deleted' end as account,
         a.id as reported_id, p.first_name as reported_first_name,
         a.id is not null and private.is_suspended(a.id) as suspended,
         (select count(*) from private.kept_reports e
          where e.report_id <> k.report_id
            and (e.reported_id = k.reported_id or e.email_hash = k.email_hash)) as other_reports
  from private.kept_reports k
  left join private.handovers h on k.reported_id is null and k.report_id = any (h.report_ids)
  cross join lateral (select coalesce(k.reported_id, h.user_id) as id) a
  left join public.profiles p on p.id = a.id
  where k.handled_at is null
  order by case k.reason when 'child_safety' then 0 when 'threats' then 1 else 2 end, k.reported_at, k.report_id;

-- Suspends whoever a report is about, by its number, and marks it done. Also when they deleted the
-- account in the meantime: then the address it had is suspended, wherever it is proven again.
create function private.suspend_reported(
  p_report bigint, p_reason text, p_until timestamptz default null, p_by text default session_user)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_hash text;
begin
  select coalesce(k.reported_id, h.user_id), k.email_hash into v_user, v_hash
  from private.kept_reports k
  left join private.handovers h on k.report_id = any (h.report_ids)
  where k.report_id = p_report;
  if v_user is not null then
    perform private.suspend_user(v_user, p_reason, p_until, p_by);
  elsif v_hash is null then
    raise exception 'report % leads to nobody', p_report;
  else
    if p_until <= now() then
      raise exception 'p_until is in the past';
    end if;
    insert into private.suspended_ways as w (way, case_id, reason, until, created_by)
    values (v_hash, gen_random_uuid(), p_reason, p_until, p_by)
    on conflict (way) do update
      set reason = excluded.reason, until = excluded.until, created_by = excluded.created_by;
    -- They may be back already.
    perform private.recall_suspension(a.user_id)
    from private.proven_addresses a
    where private.report_email_hash(a.email) = v_hash;
  end if;
  update private.kept_reports k set handled_at = now() where k.report_id = p_report;
end;
$$;

-- As before, plus the note.
drop function private.reports_about(text);
create function private.reports_about(p_email text)
returns table (report_id bigint, reason text, reported_at timestamptz, note text, message_body text,
               message_sent_at timestamptz, handled_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select k.report_id, k.reason, k.reported_at, k.note, k.message_body, k.message_sent_at, k.handled_at
  from private.kept_reports k
  where k.email_hash = private.report_email_hash(p_email)
    and k.reported_at > now() - interval '180 days'
  order by k.reported_at desc;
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

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    perform cron.schedule('meshfolk-suspended-ways', '29 3 * * *', 'select private.purge_suspended_ways()');
  end if;
end;
$$;

-- ===========================================================================================
-- 4. Blocks
-- ===========================================================================================

-- Whom I unblocked: blocking them again within 24 hours counts like blocking a stranger.
alter table private.block_calls
  add column unblocked_id uuid references public.profiles (id) on delete cascade;
create index block_calls_unblocked_idx on private.block_calls (unblocked_id) where unblocked_id is not null;

-- Do I know that this person has to do with me? They are in my network, share a chat with me, or
-- stand on an ask or an introduction that names them to me. Whatever is hidden from me (somebody
-- picked for me who has not said yes, a pick that never arrived, the owner of a code I opened, an
-- ask by link, which shows no id) is not a tie: the limit would give it away.
create function private.knows_of(p_me uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.connections c where c.user_a = p_me and c.user_b = p_user)
      or exists (select 1 from public.conversation_members a
                 join public.conversation_members b on b.conversation_id = a.conversation_id
                 where a.user_id = p_me and b.user_id = p_user)
      or exists (select 1 from public.intro_requests r
                 where (r.requester_id = p_me and r.mutual_id = p_user)
                    or (r.requester_id = p_user and r.mutual_id = p_me))
      or exists (select 1 from public.intro_targets t
                 join public.intro_requests r on r.id = t.request_id
                 where (t.target_id = p_me and t.status <> 'held' and p_user in (r.requester_id, r.mutual_id))
                    or (t.target_id = p_user and r.mutual_id = p_me))
      or exists (select 1 from public.introductions i
                 join public.introduction_sides s on s.introduction_id = i.id
                 where (i.introducer_id = p_me and s.person_id = p_user)
                    or (i.introducer_id = p_user and s.person_id = p_me and s.delivered));
$$;

-- The block itself: block_user() as it was, without the limit, and without the two things that
-- told somebody. When I block a person who was picked for me and has not answered, their card
-- stays as it is until its time is over. It used to close at that moment, which nothing but a
-- block does. A yes leads nowhere (respond_to_intro, below).
create function private.block_person(p_me uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if not private.lock_pair(p_me, p_user) then
    return;
  end if;

  insert into public.blocks (blocker_id, blocked_id)
  values (p_me, p_user)
  on conflict (blocker_id, blocked_id) do nothing;

  delete from public.connections c
   where (c.user_a = p_me and c.user_b = p_user)
      or (c.user_a = p_user and c.user_b = p_me);

  update public.conversation_members cm
     set removed_at = now()
    from public.conversations c
   where c.kind = 'direct'
     and c.direct_low = least(p_me, p_user)
     and c.direct_high = greatest(p_me, p_user)
     and cm.conversation_id = c.id
     and cm.user_id = p_me;

  -- Requests: only open ones (inside their 7 days). One that is over already reads closed;
  -- writing it now would give it a new closing time.

  -- 1. A block between the requester and the mutual ends the request: it closes if still
  --    open, and every introduction in it still waiting closes.
  for v_row in
    select r.id
    from public.intro_requests r
    where r.status in ('pending_vouch', 'vouched', 'accepted')
      and r.created_at > now() - private.request_ttl()
      and (p_me, p_user) in ((r.requester_id, r.mutual_id), (r.mutual_id, r.requester_id))
  loop
    perform private.close_request(v_row.id, 'blocked', p_me);
  end loop;

  -- 2. A block between a target and the mutual, or by a target of the requester, ends that
  --    introduction only.
  for v_row in
    select t.request_id, t.target_id
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.status = 'pending'
      and r.created_at > now() - private.request_ttl()
      and (p_me, p_user) in ((r.mutual_id, t.target_id), (t.target_id, r.mutual_id),
                             (t.target_id, r.requester_id))
  loop
    perform private.close_target(v_row.request_id, v_row.target_id, 'blocked', p_me, null);
  end loop;
end;
$$;

-- As before, but a yes to somebody who blocked me since closes my card and tells me so, all of it
-- exactly as when they had stopped waiting a moment ago. (Before, block_user() had closed it. Only
-- refused, the card would go on asking for an answer that never works, as nothing else does.)
-- An exception would take the closing back, so the refusal is written out as the answer.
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
begin
  if p_accept is null then
    raise exception 'invalid_input';
  end if;
  v_me := private.require_profile();

  select r.requester_id, r.mutual_id into v_requester, v_mutual
  from public.intro_targets t
  join public.intro_requests r on r.id = t.request_id
  where t.request_id = p_request and t.target_id = v_me and t.status <> 'held';
  if v_requester is null
     or (p_accept and not private.hold_pairs(array[v_requester, v_requester, v_mutual],
                                             array[v_mutual, v_me, v_me])) then
    raise exception 'not_allowed';
  end if;

  -- The request row is locked so two targets who answer at once come one after the other.
  perform 1
  from public.intro_requests r
  where r.id = p_request
    and r.status in ('vouched', 'accepted')
    and now() < r.created_at + private.request_ttl()
  for update;
  if found then
    select t.vouch_note into v_note
    from public.intro_targets t
    where t.request_id = p_request and t.target_id = v_me and t.status = 'pending'
    for update;
  end if;
  if v_note is null then
    perform private.refuse_answer(v_me, p_request);
  end if;

  if not p_accept then
    perform private.close_target(p_request, v_me, 'ignored', v_me, null);
    return jsonb_build_object('conversation_id', null);
  end if;

  -- A block between any two of the three ends every path (security requirement 3).
  if private.blocked_either(v_requester, v_mutual)
     or private.blocked_either(v_requester, v_me)
     or private.blocked_either(v_mutual, v_me) then
    perform private.close_target(p_request, v_me, 'blocked', null, null);
    perform set_config('response.status', '400', true);
    return jsonb_build_object('code', 'P0001', 'message', 'not_allowed', 'hint', 'too_late', 'details', null);
  end if;

  v_conversation := private.open_introduction(v_mutual, v_requester, v_me, array[v_note], p_request);

  update public.intro_targets t
     set status = 'accepted', answered_at = now(), conversation_id = v_conversation
   where t.request_id = p_request and t.target_id = v_me;
  update public.intro_requests r
     set status = 'accepted', closed_at = now()
   where r.id = p_request and r.status = 'vouched';

  insert into public.notifications (user_id, kind, request_id, conversation_id)
  values (v_requester, 'intro_accepted', p_request, v_conversation),
         (v_mutual, 'intro_opened', p_request, v_conversation);

  return jsonb_build_object('conversation_id', v_conversation);
end;
$$;

-- The limit stops guessing ids: 10 strangers per 24 hours. Repeating a block that stands, and
-- blocking somebody I know of, is free, so nobody runs out of blocks in a group that turns on them.
create or replace function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if p_user is null or p_user = v_me then
    raise exception 'not_allowed';
  end if;

  -- One call at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:blocks:' || v_me::text, 0));
  delete from private.block_calls bc
   where bc.user_id = v_me and bc.called_at <= now() - interval '24 hours';
  if not exists (select 1 from public.blocks b where b.blocker_id = v_me and b.blocked_id = p_user)
     and (not private.knows_of(v_me, p_user)
          or exists (select 1 from private.block_calls bc where bc.user_id = v_me and bc.unblocked_id = p_user)) then
    if (select count(*) from private.block_calls bc where bc.user_id = v_me and bc.unblocked_id is null) >= 10 then
      raise exception 'rate_limited';
    end if;
    insert into private.block_calls (user_id) values (v_me);
  end if;

  perform private.block_person(v_me, p_user);
end;
$$;

-- As before, and block_user() remembers it for 24 hours.
create or replace function public.unblock_user(p_user uuid)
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
  if found then
    delete from private.block_calls bc where bc.user_id = v_me and bc.unblocked_id = p_user;
    insert into private.block_calls (user_id, unblocked_id) values (v_me, p_user);
  end if;
end;
$$;

-- ===========================================================================================
-- 5. Report an ask through my code
-- ===========================================================================================

-- "Sam scanned your code": p_id is the id from get_link_asks(), which names no person, so the
-- server finds them. Also after I answered the ask. p_block blocks them as well, outside the
-- limit of block_user(): they came to me. Counts with the other reports (20 an hour).
create function public.report_link_ask(p_id uuid, p_reason text, p_note text default null, p_block boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.report_note(p_reason, p_note);
  v_me uuid := private.require_profile();
  v_asker uuid := (select l.asked_by from public.link_claims l
                   where l.id = p_id and l.owner_id = v_me and l.state <> 'held');
begin
  if v_asker is null then
    raise exception 'not_allowed';
  end if;
  perform private.add_report(v_me, v_asker, p_reason, v_note);
  if p_block then
    perform private.block_person(v_me, v_asker);
  end if;
end;
$$;

-- ===========================================================================================
-- 6. The rows from before
-- ===========================================================================================

-- Names and sentences: only cleaned. A name that name_ok() would refuse stays as it is, and the
-- text filter is not asked again about a text it has seen.
alter table public.profiles disable trigger profiles_check_labels, disable trigger profiles_check_text;
create temporary table cleaned as
  select p.id, coalesce(nullif(private.clean_name(p.first_name), ''), 'Someone') as first_name,
         nullif(private.clean_text(p.bio), '') as bio
  from public.profiles p;
delete from cleaned n using public.profiles p
 where p.id = n.id and p.first_name = n.first_name and p.bio is not distinct from n.bio;
update public.messages m
   set body = n.first_name || l.rest
  from cleaned n
  cross join lateral private.lines_naming(n.id) l
 where m.id = l.message_id and m.body <> n.first_name || l.rest;
update public.profiles p
   set first_name = n.first_name, bio = n.bio, updated_at = now()
  from cleaned n
 where p.id = n.id;
alter table public.profiles enable trigger profiles_check_labels, enable trigger profiles_check_text;
drop table cleaned;

-- Reports whose two people are still there.
update private.kept_reports k
   set reported_id = r.reported_id,
       email_hash = (select private.report_email_hash(u.email) from auth.users u where u.id = r.reported_id),
       note = private.without_names(r.note, n.names),
       message_body = private.without_names(k.message_body, n.names)
  from public.reports r
  cross join lateral (select array(select p.first_name from public.profiles p
                                   where p.id in (r.reporter_id, r.reported_id)) as names) n
 where r.id = k.report_id;

-- Everybody who is suspended now.
do $$
begin
  perform private.keep_ways(s.user_id, true) from private.suspensions s;
end;
$$;

-- ===========================================================================================
-- 7. Grants
-- ===========================================================================================

revoke all on private.open_reports from public, anon, authenticated, service_role;

revoke all on function
  private.clean_text(text),
  private.clean_name(text),
  private.name_ok(text),
  private.provider_hash(text, text),
  private.ways_of(uuid, boolean),
  private.keep_ways(uuid, boolean),
  private.close_all_of(uuid),
  private.unsuspend_address(text),
  private.recall_suspension(uuid),
  private.without_names(text, text[]),
  private.words_to_me(uuid, uuid),
  private.report_alert(bigint, text),
  private.suspend_reported(bigint, text, timestamptz, text),
  private.reports_about(text),
  private.purge_suspended_ways(),
  private.knows_of(uuid, uuid),
  private.block_person(uuid, uuid),
  public.report_link_ask(uuid, text, text, boolean)
from public, anon, authenticated, service_role;

grant execute on function public.report_link_ask(uuid, text, text, boolean) to authenticated;
