-- Connecting is honest: a link and a bump no longer connect two people by themselves.
--
--   In-app scan   redeem_qr_token(), unchanged: it connects at once.
--   Link          /c/<token> opened outside the scanner uses the code up and becomes a claim
--                 (claim_qr_token), which a newcomer has 30 minutes to sign up with. Asking with
--                 it (ask_to_connect) tells the code's owner, who has 24 hours to say yes
--                 (get_link_asks, answer_link_ask).
--   Bump          Two calls close in time are only a proposal. Both phones show the same
--                 picture and number, and both people say yes (bump_confirm).
--
-- Every yes ends in private.connect_in_person(), which stays as it is. Its callers are now
-- answer_link_ask() and bump_confirm(); bump_connect() no longer calls it.
--
-- Connecting, asking, answering and blocking happen one at a time between the same two people
-- (private.lock_pair), however close together the calls arrive.

-- ===========================================================================================
-- 1. Notification kinds
-- ===========================================================================================

--   code_held  to a code's owner: a link used up the code on your screen, fetch a new one.
--   link_ask   to a code's owner: someone who opened your code as a link asks to connect.
-- Neither carries an id: nobody says who it was, get_link_asks() does.
--   link_yes   to the asker (actor_id: the owner), beside `connected` or `upgraded`, when the yes
--              came more than a minute after the ask. The one of them that is pushed.
-- The rule is added to the one that stands, whatever it is by now, so no other kind is lost.
do $$
declare
  v_rule text;
begin
  select pg_get_expr(c.conbin, c.conrelid) into strict v_rule
  from pg_constraint c
  where c.conrelid = 'public.notifications'::regclass and c.conname = 'notifications_shape_check';

  alter table public.notifications drop constraint notifications_shape_check;
  execute format(
    'alter table public.notifications add constraint notifications_shape_check check (
       %s
       or (kind in (''code_held'', ''link_ask'')
             and actor_id is null and request_id is null and conversation_id is null)
       or (kind = ''link_yes''
             and actor_id is not null and request_id is null and conversation_id is null))',
    v_rule);
end;
$$;

-- ===========================================================================================
-- 2. Two people: one thing at a time, and what I may see of someone I have met
-- ===========================================================================================

-- Whatever connects, asks, answers or blocks between two people waits here for its turn, so it
-- sees what the one before it did: a yes and a block sent at the same moment never leave a
-- blocked pair connected. It also holds both accounts: a deletion that has begun ends first, and
-- a later one waits. False when either of them is gone. Take it before locking a row of
-- link_claims or bump_pairs, or two calls can wait for each other.
create function private.lock_pair(p_a uuid, p_b uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_here integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(
    'meshfolk:pair:' || least(p_a, p_b)::text || ':' || greatest(p_a, p_b)::text, 0));
  perform 1 from public.profiles p where p.id in (p_a, p_b) order by p.id for key share;
  get diagnostics v_here = row_count;
  return v_here = 2;
end;
$$;

-- block_user() waits here too. Somebody who deletes their account at this moment is gone when it
-- goes on, and that is a success, as for anyone who does not exist. (Before, the insert failed
-- with an error that named them.) Changed in place: one line of it.
do $$
declare
  v_body text := pg_get_functiondef('public.block_user(uuid)'::regprocedure);
  v_old constant text := 'if not exists (select 1 from public.profiles p where p.id = p_user) then';
begin
  if (length(v_body) - length(replace(v_body, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'connect safety: block_user does not hold its look for the person exactly once';
  end if;
  execute replace(v_body, v_old, 'if not private.lock_pair(v_me, p_user) then');
end;
$$;

-- The six fields of a scan's contact. Null unless they are in my network as `met`, so it is
-- also null after a block or a removal.
create function private.contact_card(p_me uuid, p_other uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
           'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', c.created_at)
  from public.connections c
  join public.profiles p on p.id = c.user_b
  where c.user_a = p_me and c.user_b = p_other and c.kind = 'met';
$$;

-- ===========================================================================================
-- 3. Links: the table
-- ===========================================================================================

-- One row per code used up by a link. Functions only: RLS on, no policy, no grant.
--   held       claimed, nobody has asked with it yet. Ends at expires_at.
--   asked      asked_by asks owner_id to connect. Ends 24 hours after asked_at.
--   connected  the owner said yes, or the two met some other way within the 24 hours.
--   closed     the owner said no, a block came between them, or a newer ask replaced it. The
--              row does not say which, and the asker reads it as `asked` until the 24 hours end.
-- Kept 7 days after the ask, like a closed request in Inbox; claim_qr_token() deletes the rest.
create table public.link_claims (
  id uuid primary key default gen_random_uuid(),
  claim_hash text not null unique,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  state text not null default 'held',
  asked_by uuid references public.profiles (id) on delete cascade,
  asked_at timestamptz,
  constraint link_claims_hash_check check (claim_hash ~ '^[0-9a-f]{64}$'),
  constraint link_claims_lifetime_check
    check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  constraint link_claims_not_self check (asked_by <> owner_id),
  constraint link_claims_shape_check check (
       (state = 'held' and asked_by is null and asked_at is null)
    or (state in ('asked', 'connected', 'closed') and asked_by is not null and asked_at is not null)
  )
);
create index link_claims_owner_idx on public.link_claims (owner_id, asked_at);
create index link_claims_asked_by_idx on public.link_claims (asked_by, asked_at) where asked_by is not null;
create index link_claims_expires_idx on public.link_claims (expires_at);

alter table public.link_claims enable row level security;
revoke all on public.link_claims from public, anon, authenticated, service_role;

-- A block closes an open ask between the two, for good: unblocking does not bring it back. The
-- lock lets a yes that is under way finish first; block_user() then deletes that connection too.
create function private.blocks_close_link_asks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_pair(new.blocker_id, new.blocked_id);
  update public.link_claims l
     set state = 'closed'
   where l.state = 'asked'
     and ((l.owner_id = new.blocker_id and l.asked_by = new.blocked_id)
       or (l.owner_id = new.blocked_id and l.asked_by = new.blocker_id));
  return null;
end;
$$;

create trigger blocks_close_link_asks
  after insert on public.blocks
  for each row execute function private.blocks_close_link_asks();

-- Two people meet, by a scan, a bump or a yes. A pair with a block between them never does, also
-- when the block came a moment ago. Their asks of the last 24 hours are settled, answered or not:
-- an ask left open would come back to its owner the day one of them removes the other, tell them
-- of the removal and let a yes undo it.
create function private.connections_before_met()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.lock_pair(new.user_a, new.user_b) or private.blocked_either(new.user_a, new.user_b) then
    raise exception 'not_allowed';
  end if;
  update public.link_claims l
     set state = 'connected'
   where l.state in ('asked', 'closed')
     and l.asked_at > now() - interval '24 hours'
     and ((l.owner_id = new.user_a and l.asked_by = new.user_b)
       or (l.owner_id = new.user_b and l.asked_by = new.user_a));
  return new;
end;
$$;

create trigger connections_before_met
  before insert or update of kind on public.connections
  for each row when (new.kind = 'met') execute function private.connections_before_met();

-- ===========================================================================================
-- 4. Links: the functions
-- ===========================================================================================

-- claim_qr_token(token): I opened a live code as a link. Signed out or in: the one function
-- `anon` may call, because a newcomer has no account yet. Uses the code up in one atomic update
-- and returns { claim, expires_at } once: 32 random bytes as hex, good for 30 minutes, of which
-- only the hash is stored. Says nothing about the owner, who gets `code_held`.
-- A used or run-out code, my own code and a blocked owner: the same not_allowed.
-- No limit of its own: every claim costs one live code, and create_qr_token() limits those.
create function public.claim_qr_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- A token from a deleted account answers `unauthenticated`, like everywhere else.
  v_me uuid := case when auth.uid() is not null then private.require_user() end;
  v_hash text;
  v_owner uuid;
  v_claim text;
  v_expires timestamptz := now() + interval '30 minutes';
begin
  if p_token is null or char_length(p_token) not between 16 and 128 then
    raise exception 'not_allowed';
  end if;

  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  -- An owner who is deleting their account right now goes first, and the code with them.
  perform 1
  from public.qr_tokens t
  join public.profiles p on p.id = t.user_id
  where t.token_hash = v_hash
  for key share of p;

  update public.qr_tokens t
     set redeemed_at = now()
   where t.token_hash = v_hash
     and t.redeemed_at is null
     and t.expires_at > now()
     and t.user_id is distinct from v_me
     and not private.blocked_either(t.user_id, v_me)
  returning t.user_id into v_owner;

  if v_owner is null then
    raise exception 'not_allowed';
  end if;

  -- Housekeeping: claims nobody asked with in time, and asks older than 7 days.
  delete from public.link_claims l
   where l.id in (
     select x.id from public.link_claims x
     where x.expires_at <= now()
       and (x.state = 'held' or x.asked_at <= now() - interval '7 days')
     for update skip locked);

  v_claim := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.link_claims (claim_hash, owner_id, expires_at)
  values (encode(sha256(convert_to(v_claim, 'UTF8')), 'hex'), v_owner, v_expires);

  insert into public.notifications (user_id, kind) values (v_owner, 'code_held');

  return jsonb_build_object('claim', v_claim, 'expires_at', v_expires);
end;
$$;

-- ask_to_connect(claim): ask the owner of the code I opened. The claim is mine from then on: a
-- retry answers the same and tells the owner nothing new, and it is not_allowed to anyone else.
-- Returns { status: 'asked' }, or, when we are already connected both ways or by this very ask,
-- { status: 'already', contact }; then nothing is asked and the claim is left as it is.
--   A block either way since the claim, and an ask the owner has answered with no, read `asked`
-- too: my_link_ask() explains when that ends. At most 30 asks per person per rolling 24 hours.
create function public.ask_to_connect(p_claim text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_hash text;
  v_id uuid;
  v_owner uuid;
  v_state text;
  v_contact jsonb;
  v_blocked boolean;
begin
  if p_claim is null or p_claim !~ '^[0-9a-f]{64}$' then
    raise exception 'not_allowed';
  end if;

  v_hash := encode(sha256(convert_to(p_claim, 'UTF8')), 'hex');

  -- One ask at a time per person, so the limit below sees every earlier one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:link:' || v_me::text, 0));

  select l.owner_id into v_owner
  from public.link_claims l
  where l.claim_hash = v_hash and l.owner_id <> v_me;
  if v_owner is null or not private.lock_pair(v_me, v_owner) then
    raise exception 'not_allowed';
  end if;

  select l.id, l.state into v_id, v_state
  from public.link_claims l
  where l.claim_hash = v_hash
    and ((l.state = 'held' and l.expires_at > now())
      or (l.asked_by = v_me and l.asked_at > now() - interval '24 hours'))
  for update;
  if v_id is null then
    raise exception 'not_allowed';
  end if;

  if v_state = 'connected' or private.met_both(v_me, v_owner) then
    v_contact := private.contact_card(v_me, v_owner);
    if v_contact is null then  -- this ask connected us, and that is gone again
      raise exception 'not_allowed';
    end if;
    return jsonb_build_object('status', 'already', 'contact', v_contact);
  end if;

  if v_state <> 'held' then
    return jsonb_build_object('status', 'asked');
  end if;

  if (select count(*) from public.link_claims l
       where l.asked_by = v_me and l.asked_at > now() - interval '24 hours') >= 30 then
    raise exception 'rate_limited';
  end if;

  -- The owner sees me once: this ask replaces an open one of mine to the same person.
  update public.link_claims l
     set state = 'closed'
   where l.asked_by = v_me and l.owner_id = v_owner and l.state = 'asked';

  v_blocked := private.blocked_either(v_me, v_owner);

  update public.link_claims l
     set state = case when v_blocked then 'closed' else 'asked' end,
         asked_by = v_me,
         asked_at = now()
   where l.id = v_id;

  if not v_blocked then
    insert into public.notifications (user_id, kind) values (v_owner, 'link_ask');
  end if;

  return jsonb_build_object('status', 'asked');
end;
$$;

-- get_link_asks(): who asks to connect with me through a link of mine, newest first, at most 20:
-- [{ id, first_name, avatar, asked_at }]. `id` is the ask's, for answer_link_ask(). Nothing else
-- about the person: we are not connected yet. Leaves out anyone I have connected with since.
create function public.get_link_asks()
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
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'id', a.id, 'first_name', a.first_name, 'avatar', a.avatar, 'asked_at', a.asked_at)
               order by a.asked_at desc, a.id),
             '[]'::jsonb)
    from (
      select l.id, p.first_name, p.avatar, l.asked_at
      from public.link_claims l
      join public.profiles p on p.id = l.asked_by
      where l.owner_id = v_me
        and l.state = 'asked'
        and l.asked_at > now() - interval '24 hours'
        and not private.blocked_either(v_me, l.asked_by)
        and not private.met_both(v_me, l.asked_by)
      order by l.asked_at desc, l.id
      limit 20
    ) a
  );
end;
$$;

-- answer_link_ask(id, accept): only the code's owner.
--   Yes: connects us like a scan, returns { outcome, contact }, and both get the usual
--   notification. A yes to an ask that is settled returns { outcome: 'already', contact } while
--   they are in my network.
--   No: returns { outcome: 'closed' }. The asker is told nothing; see my_link_ask().
-- An ask that is over (its 24 hours ended, it was replaced, the person is gone, a block) or
-- that is not mine: the same not_allowed to a yes.
create function public.answer_link_ask(p_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_asker uuid;
  v_state text;
  v_asked_at timestamptz;
  v_contact jsonb;
  v_pair jsonb;
begin
  if p_accept is null then
    raise exception 'invalid_input';
  end if;

  select l.asked_by into v_asker
  from public.link_claims l
  where l.id = p_id and l.owner_id = v_me and l.state <> 'held';
  if v_asker is null or not private.lock_pair(v_me, v_asker) then
    raise exception 'not_allowed';
  end if;

  select l.state, l.asked_at into v_state, v_asked_at
  from public.link_claims l
  where l.id = p_id
  for update;
  if not found then
    raise exception 'not_allowed';
  end if;

  if not p_accept then
    if v_state = 'connected' then
      raise exception 'not_allowed';
    end if;
    update public.link_claims l set state = 'closed' where l.id = p_id;
    return jsonb_build_object('outcome', 'closed');
  end if;

  if v_state = 'connected' then
    v_contact := private.contact_card(v_me, v_asker);
    if v_contact is not null then
      return jsonb_build_object('outcome', 'already', 'contact', v_contact);
    end if;
  end if;

  if v_state <> 'asked'
     or v_asked_at <= now() - interval '24 hours'
     or private.blocked_either(v_me, v_asker) then
    raise exception 'not_allowed';
  end if;

  v_pair := private.connect_in_person(v_me, v_asker);
  update public.link_claims l set state = 'connected' where l.id = p_id;

  -- Within the minute they stand here with the app open, and it shows them what `connected` says.
  if v_asked_at <= now() - interval '1 minute' and v_pair ->> 'outcome' <> 'already' then
    insert into public.notifications (user_id, kind, actor_id) values (v_asker, 'link_yes', v_me);
  end if;

  return jsonb_build_object('outcome', v_pair ->> 'outcome', 'contact', v_pair -> 'a_sees');
end;
$$;

-- What I read about an ask of mine through a link:
--   { status: 'asked', asked_at, closes_at }   closes_at: 24 hours after asked_at.
--   { status: 'connected', asked_at, contact }
--   { status: 'closed', asked_at }
-- `closed` comes at closes_at and not before, whatever ended the ask: a no, a block or silence
-- read the same (product rule 8). Only a connection that was made and is gone again reads
-- `closed` sooner; my network shows that too.
create function private.link_ask_view(p_me uuid, p_owner uuid, p_state text, p_asked_at timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_contact jsonb;
begin
  -- Connected by this ask, or some other way since.
  if p_state = 'connected' or private.met_both(p_me, p_owner) then
    v_contact := private.contact_card(p_me, p_owner);
    if v_contact is not null then
      return jsonb_build_object('status', 'connected', 'asked_at', p_asked_at, 'contact', v_contact);
    end if;
  end if;

  if p_state <> 'connected' and p_asked_at > now() - interval '24 hours' then
    return jsonb_build_object(
      'status', 'asked', 'asked_at', p_asked_at, 'closes_at', p_asked_at + interval '24 hours');
  end if;

  return jsonb_build_object('status', 'closed', 'asked_at', p_asked_at);
end;
$$;

-- my_link_ask(): my latest ask of the last 7 days, or null.
create function public.my_link_ask()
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
    select private.link_ask_view(v_me, l.owner_id, l.state, l.asked_at)
    from public.link_claims l
    where l.asked_by = v_me and l.asked_at > now() - interval '7 days'
    order by l.asked_at desc, l.id
    limit 1);
end;
$$;

-- ===========================================================================================
-- 5. Bump: the tables
-- ===========================================================================================

-- One row per proposal: two bumps close in time, and what the two people said. Functions only.
--   open       waiting for a yes from both, for 30 seconds from made_at. After that it is over,
--              though the row still says open.
--   connected  both said yes; outcome is what connect_in_person() did.
--   ended      someone said no, or bumped again. The row does not say who.
-- Kept 30 minutes, for the cool-off in bump_connect(). Holds ids only, so bump_status() builds
-- the card when it is read and delete_account() has nothing to clean here: both keys cascade.
create table public.bump_pairs (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,  -- bumped first
  user_b uuid not null references public.profiles (id) on delete cascade,  -- whose bump found it
  scene smallint not null,
  number smallint not null,
  made_at timestamptz not null default now(),
  a_yes boolean not null default false,
  b_yes boolean not null default false,
  state text not null default 'open',
  outcome text,
  constraint bump_pairs_not_self check (user_a <> user_b),
  constraint bump_pairs_sign_check check (scene between 0 and 19 and number between 10 and 99),
  -- No connection without both answers, whatever the functions do.
  constraint bump_pairs_shape_check check (
       (state in ('open', 'ended') and outcome is null)
    or (state = 'connected' and a_yes and b_yes and outcome is not null
          and outcome in ('connected', 'upgraded', 'reconnected', 'already'))
  )
);
create index bump_pairs_user_a_idx on public.bump_pairs (user_a, made_at);
create index bump_pairs_user_b_idx on public.bump_pairs (user_b, made_at);
create index bump_pairs_made_at_idx on public.bump_pairs (made_at);

alter table public.bump_pairs enable row level security;
revoke all on public.bump_pairs from public, anon, authenticated, service_role;

-- A bump is now a time and, once it is in a proposal, that proposal. Rows live 10 minutes, so
-- the ones in the old shape are dropped. Their constraints and index go with the columns.
delete from public.bumps;
alter table public.bumps
  drop column state,
  drop column matched_with,
  drop column outcome,
  add column pair_id uuid references public.bump_pairs (id) on delete cascade;
create index bumps_pair_idx on public.bumps (pair_id) where pair_id is not null;

-- ===========================================================================================
-- 6. Bump: the functions
-- ===========================================================================================

-- What one of the two people may see of a proposal:
--   { outcome: 'confirm', pair_id, sign: { scene: 0..19, number: 10..99 } }  it is open
--   { outcome, contact }                                                     both said yes
--   { outcome: 'waiting' }                                                   anything else
-- No name, face or id before both said yes, and never why it is over. If the other person has
-- blocked me, it is over for me. If I have blocked them, it goes on to its 30 seconds and leads
-- to nothing: ending it at once would tell me that the person I blocked is the one I bumped.
create function private.bump_view(p_me uuid, p_pair uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pair record;
  v_contact jsonb;
begin
  select p.state, p.outcome, p.scene, p.number, p.made_at,
         case when p.user_a = p_me then p.user_b else p.user_a end as other
    into v_pair
  from public.bump_pairs p
  where p.id = p_pair and p_me in (p.user_a, p.user_b);

  if v_pair.state = 'connected' then
    v_contact := private.contact_card(p_me, v_pair.other);
    if v_contact is not null then
      return jsonb_build_object('outcome', v_pair.outcome, 'contact', v_contact);
    end if;
  elsif v_pair.state = 'open'
    and v_pair.made_at > now() - interval '30 seconds'
    and not exists (select 1 from public.blocks b
                    where b.blocker_id = v_pair.other and b.blocked_id = p_me)
  then
    return jsonb_build_object(
      'outcome', 'confirm',
      'pair_id', p_pair,
      'sign', jsonb_build_object('scene', v_pair.scene, 'number', v_pair.number));
  end if;

  return jsonb_build_object('outcome', 'waiting');
end;
$$;

-- bump_connect(): my phone felt a bump. Proposes the closest bump of another person that
-- arrived within 1.5 seconds and is still their latest, never a blocked pair (silently: I just
-- wait). Returns { outcome: 'confirm', ... } or { outcome: 'waiting' }; see private.bump_view().
--   Time: v_at is now(), the start of this call's transaction, so it is the arrival time and
--   does not grow while the call waits for a lock. The matching runs one call at a time, and
--   each statement after the lock sees what every earlier call wrote (read committed): of two
--   calls that arrive together, the second always sees the first.
--   Someone who is deleting their account right now is not found.
--   A second jolt within 1.5 seconds (one fist bump can shake a phone twice) answers the same
--   proposal. A later bump is a new try: it ends the open proposal I had, as a no would.
-- Someone who calls in a loop spoils a bump each time they land next to a real one, so:
--   at most 20 calls in 10 minutes, and one bump each that can be found (the latest);
--   after 5 proposals in 30 minutes that did not connect, a cool-off until the first of them
--   is 30 minutes old. It counts for both people, since the server cannot tell who was in the
--   way, and so the same two people get at most 3 of them: nobody alone can push someone else
--   into the cool-off. Both limits answer rate_limited, before the shared lock.
create or replace function public.bump_connect()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_at timestamptz := now();
  v_mine uuid;
  v_view jsonb;
  v_other_id bigint;
  v_other uuid;
  v_bytes bytea;
  v_pick integer;
  v_pair uuid;
begin
  -- One call at a time per person, so the limits see every earlier call.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:bump:' || v_me::text, 0));

  if (select count(*) from public.bumps b
       where b.user_id = v_me and b.at > v_at - interval '10 minutes') >= 20
     or (select count(*) from public.bump_pairs p
          where v_me in (p.user_a, p.user_b)
            and p.made_at > v_at - interval '30 minutes'
            and (p.state = 'ended'
              or (p.state = 'open' and p.made_at <= v_at - interval '30 seconds'))) >= 5 then
    raise exception 'rate_limited';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('meshfolk:bump', 0));

  delete from public.bumps b where b.at < v_at - interval '10 minutes';
  delete from public.bump_pairs p where p.made_at < v_at - interval '30 minutes';

  -- The same bump felt twice.
  select b.pair_id into v_mine
  from public.bumps b
  where b.user_id = v_me and b.pair_id is not null and b.at >= v_at - interval '1.5 seconds'
  order by b.id desc
  limit 1;
  if v_mine is not null then
    v_view := private.bump_view(v_me, v_mine);
    if v_view ->> 'outcome' <> 'waiting' then
      return v_view;
    end if;
  end if;

  update public.bump_pairs p
     set state = 'ended'
   where v_me in (p.user_a, p.user_b) and p.state = 'open';

  select b.id, b.user_id into v_other_id, v_other
  from public.bumps b
  join public.profiles o on o.id = b.user_id
  where b.pair_id is null
    and b.user_id <> v_me
    and b.at between v_at - interval '1.5 seconds' and v_at + interval '1.5 seconds'
    and not exists (select 1 from public.bumps later
                    where later.user_id = b.user_id and later.id > b.id)
    and not private.blocked_either(b.user_id, v_me)
    and (select count(*) from public.bump_pairs p
          where p.state <> 'connected'
            and p.made_at > v_at - interval '30 minutes'
            and ((p.user_a = v_me and p.user_b = b.user_id)
              or (p.user_a = b.user_id and p.user_b = v_me))) < 3
  order by abs(extract(epoch from (b.at - v_at))), b.id
  limit 1
  for key share of o skip locked;

  if v_other is null then
    insert into public.bumps (user_id, at) values (v_me, v_at);
    return jsonb_build_object('outcome', 'waiting');
  end if;

  -- One of 1,800 signs, from the strong random source, and not one that another open proposal
  -- shows right now: two people who were paired wrongly then always see two different signs.
  for v_try in 1..20 loop
    v_bytes := extensions.gen_random_bytes(3);
    v_pick := (get_byte(v_bytes, 0) * 65536 + get_byte(v_bytes, 1) * 256 + get_byte(v_bytes, 2)) % 1800;
    exit when not exists (
      select 1 from public.bump_pairs p
      where p.state = 'open' and p.made_at > v_at - interval '30 seconds'
        and p.scene = v_pick / 90 and p.number = 10 + v_pick % 90);
  end loop;

  insert into public.bump_pairs (user_a, user_b, scene, number, made_at)
  values (v_other, v_me, v_pick / 90, 10 + v_pick % 90, v_at)
  returning id into v_pair;

  update public.bumps b set pair_id = v_pair where b.id = v_other_id;
  insert into public.bumps (user_id, at, pair_id) values (v_me, v_at, v_pair);

  return private.bump_view(v_me, v_pair);
end;
$$;

-- bump_confirm(pair, yes): my answer to "Do you both see this?". The second yes within the 30
-- seconds connects us, once, and returns { outcome, contact }; the first returns the proposal
-- again, and bump_status() (or the `connected` notification) tells that phone the rest. A no
-- ends it for both. Every answer to a proposal that is over, or that is not mine, is what
-- private.bump_view() says of it: the connection if there is one, else `waiting`.
create function public.bump_confirm(p_pair uuid, p_yes boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_pair record;
  v_outcome text;
begin
  if p_yes is null then
    raise exception 'invalid_input';
  end if;

  select p.user_a, p.user_b into v_pair
  from public.bump_pairs p
  where p.id = p_pair and v_me in (p.user_a, p.user_b);
  if not found or not private.lock_pair(v_pair.user_a, v_pair.user_b) then
    return jsonb_build_object('outcome', 'waiting');
  end if;

  -- The row lock makes the two answers run one after the other.
  select p.user_a, p.user_b, p.a_yes or p.user_a = v_me as a_yes, p.b_yes or p.user_b = v_me as b_yes
    into v_pair
  from public.bump_pairs p
  where p.id = p_pair
    and p.state = 'open'
    and p.made_at > now() - interval '30 seconds'
  for update;

  if not found then
    return private.bump_view(v_me, p_pair);
  end if;

  if not p_yes then
    update public.bump_pairs p set state = 'ended' where p.id = p_pair;
    return jsonb_build_object('outcome', 'waiting');
  end if;

  update public.bump_pairs p set a_yes = v_pair.a_yes, b_yes = v_pair.b_yes where p.id = p_pair;

  if v_pair.a_yes and v_pair.b_yes and not private.blocked_either(v_pair.user_a, v_pair.user_b) then
    v_outcome := private.connect_in_person(v_pair.user_a, v_pair.user_b) ->> 'outcome';
    update public.bump_pairs p set state = 'connected', outcome = v_outcome where p.id = p_pair;
  end if;

  return private.bump_view(v_me, p_pair);
end;
$$;

-- bump_status(): what became of my latest bump, if it is less than 60 seconds old: the open
-- proposal, the connection, or `waiting`. Only ever reads the caller's own bumps.
create or replace function public.bump_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_pair uuid;
begin
  select b.pair_id into v_pair
  from public.bumps b
  where b.user_id = v_me and b.at > now() - interval '60 seconds'
  order by b.id desc
  limit 1;

  return private.bump_view(v_me, v_pair);
end;
$$;

-- ===========================================================================================
-- 7. Grants (security requirement 5). claim_qr_token() is the one function `anon` may call.
-- ===========================================================================================

revoke all on function
  private.lock_pair(uuid, uuid),
  private.contact_card(uuid, uuid),
  private.link_ask_view(uuid, uuid, text, timestamptz),
  private.blocks_close_link_asks(),
  private.connections_before_met(),
  private.bump_view(uuid, uuid),
  public.claim_qr_token(text),
  public.ask_to_connect(text),
  public.get_link_asks(),
  public.answer_link_ask(uuid, boolean),
  public.my_link_ask(),
  public.bump_confirm(uuid, boolean)
from public, anon, authenticated, service_role;

grant execute on function public.claim_qr_token(text) to anon, authenticated;

grant execute on function
  public.ask_to_connect(text),
  public.get_link_asks(),
  public.answer_link_ask(uuid, boolean),
  public.my_link_ask(),
  public.bump_confirm(uuid, boolean)
to authenticated;
