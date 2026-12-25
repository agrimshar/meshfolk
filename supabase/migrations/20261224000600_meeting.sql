-- Two people meet: a scan, a link, a bump.
--
--   In-app scan   redeem_qr_token() connects at once.
--   Link          /c/<token> opened outside the scanner uses the code up and becomes a claim
--                 (claim_qr_token), which a newcomer has 30 minutes to sign up with. Asking with
--                 it (ask_to_connect) tells the code's owner, who has 24 hours to say yes
--                 (get_link_asks, answer_link_ask).
--   Bump          Two calls close in time are only a proposal. Both phones show the same
--                 picture and number, and both people say yes (bump_confirm).
--
-- Every yes ends in private.connect_in_person(). Connecting, asking, answering and blocking happen one
-- at a time between the same two people (private.lock_pair), however close together the calls arrive.

-- ===========================================================================================
-- 1. The one place that connects two people
-- ===========================================================================================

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

-- What an `already` says besides the person. met_again: this call recorded a new meeting, so the
-- newest one is from p_since or later ('infinity': it recorded none). last_met_at: the meeting before the newest one, so a second scan on the same
-- day names the same date; null when there was only one. Any other outcome: false and null.
create function private.met_again(p_outcome text, p_a uuid, p_b uuid, p_since timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'met_again', p_outcome = 'already' and coalesce(max(x.met_at) >= p_since, false),
           'last_met_at', case when p_outcome = 'already' then (array_agg(x.met_at order by x.met_at desc))[2] end)
  from (
    select m.met_at from public.meetings m
    where m.user_low = least(p_a, p_b) and m.user_high = greatest(p_a, p_b)
    order by m.met_at desc
    limit 2) as x;
$$;

-- Two people met in person: for a scan, a bump and a yes to a link (p_how: 'scan', 'bump', 'link').
-- Records the meeting, at most one in 12 hours for a pair. A yes to a link that comes after the two
-- connected some other way is no meeting.
--   Outcomes, from the rows that were there:
--     connected    none. Both get `connected`.
--     upgraded     an introduction. Both get `upgraded`.
--     reconnected  one of the two rows: one of them had removed the other. Both get `connected`,
--                  and the connection keeps its first date.
--     already      both. No connection changes. The one who is not calling gets `met_again` when
--                  this is a new meeting, else `already_connected` when their code was scanned.
-- Returns { outcome, met_again, last_met_at, a_sees, b_sees }: see private.met_again(); a_sees and
-- b_sees are the card each one gets of the other.
drop function private.connect_in_person(uuid, uuid);
create function private.connect_in_person(p_a uuid, p_b uuid, p_how text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := case when auth.uid() = p_b then p_b else p_a end;
  v_other uuid := case when auth.uid() = p_b then p_a else p_b end;
  v_met integer;
  v_introduced integer;
  v_since timestamptz;
  v_outcome text;
  v_new boolean;
begin
  if p_a is null or p_b is null or p_a = p_b or not private.lock_pair(p_a, p_b) then
    raise exception 'not_allowed';
  end if;
  -- Its own statement: it has to see a block that the lock waited for.
  if private.blocked_either(p_a, p_b) then
    raise exception 'not_allowed';
  end if;

  select count(*) filter (where c.kind = 'met'),
         count(*) filter (where c.kind = 'introduced'),
         min(c.created_at)
    into v_met, v_introduced, v_since
  from public.connections c
  where (c.user_a = p_a and c.user_b = p_b)
     or (c.user_a = p_b and c.user_b = p_a);

  v_outcome := case
                 when v_introduced > 0 then 'upgraded'
                 when v_met = 2 then 'already'
                 when v_met = 1 then 'reconnected'
                 else 'connected'
               end;

  if v_outcome = 'connected' then
    -- A first meeting starts from nothing, should a row ever have stayed behind.
    delete from public.meetings m
     where m.user_low = least(p_a, p_b) and m.user_high = greatest(p_a, p_b);
  end if;
  insert into public.meetings (user_low, user_high, how)
  select least(p_a, p_b), greatest(p_a, p_b), p_how
  where not (v_outcome = 'already' and p_how = 'link')
    and not exists (
      select 1 from public.meetings m
      where m.user_low = least(p_a, p_b) and m.user_high = greatest(p_a, p_b)
        and m.met_at > now() - interval '12 hours');
  v_new := found;

  if v_outcome <> 'already' then
    -- "Met in person, <date>": the first meeting; an introduced pair meets now.
    insert into public.connections as c (user_a, user_b, kind, introduced_by, created_at)
    values (p_a, p_b, 'met', null, case when v_outcome = 'reconnected' then v_since else now() end),
           (p_b, p_a, 'met', null, case when v_outcome = 'reconnected' then v_since else now() end)
    on conflict (user_a, user_b) do update
      set kind = 'met',
          introduced_by = null,
          created_at = excluded.created_at;

    insert into public.notifications (user_id, kind, actor_id)
    values (v_other, case when v_outcome = 'upgraded' then 'upgraded' else 'connected' end, v_caller),
           (v_caller, case when v_outcome = 'upgraded' then 'upgraded' else 'connected' end, v_other);
  elsif v_new then
    insert into public.notifications (user_id, kind, actor_id) values (v_other, 'met_again', v_caller);
  elsif p_how = 'scan' then
    insert into public.notifications (user_id, kind, actor_id) values (v_other, 'already_connected', v_caller);
  end if;

  return jsonb_build_object(
           'outcome', v_outcome,
           'a_sees', private.contact_card(p_a, p_b),
           'b_sees', private.contact_card(p_b, p_a))
         -- Not now() alone: of two phones that scan each other, the one that waited may have begun first.
         || private.met_again(v_outcome, p_a, p_b, case when v_new then now() else 'infinity' end);
end;
$$;

-- ===========================================================================================
-- 2. My code
-- ===========================================================================================

-- A fresh code for my Meet screen: 32 random bytes, base64url, valid for 60 seconds and once. Only the
-- SHA-256 hash is stored. One live code per person. The hourly limit counts codes nobody used: each
-- scan of a host's code calls for a new one, and counting those locked a host out after about 30
-- people. All codes together still have a ceiling, one every six seconds, because a used code costs a
-- caller nothing (claim_qr_token() needs no account).
create or replace function public.create_qr_token()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_token text;
  v_expires timestamptz := now() + interval '60 seconds';
  v_unused integer;
  v_all integer;
begin
  -- One call at a time per person, so the count below sees every earlier code.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:qr:' || v_me::text, 0));

  -- Housekeeping: a code older than an hour no longer counts for anything.
  delete from public.qr_tokens t
   where t.user_id = v_me and t.created_at <= now() - interval '1 hour';

  -- Per person and rolling hour: 90 codes that nobody used (Meet makes at most 60), 600 in all.
  select count(*) filter (where t.redeemed_at is null), count(*)
    into v_unused, v_all
  from public.qr_tokens t where t.user_id = v_me;
  if v_unused >= 90 or v_all >= 600 then
    raise exception 'rate_limited';
  end if;

  -- One live code per person: my other unused codes stop working within 5 seconds. The grace
  -- covers the switch on screen (the app fetches the next code 3 seconds before the current
  -- one ends, and shows it at the end), so the code on screen always works.
  update public.qr_tokens t
     set expires_at = now() + interval '5 seconds'
   where t.user_id = v_me
     and t.redeemed_at is null
     and t.expires_at > now() + interval '5 seconds';

  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');

  insert into public.qr_tokens (token_hash, user_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_me, v_expires);

  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

-- redeem_qr_token(token): I scanned a code in the app, which connects us at once. Atomic: one UPDATE
-- marks it redeemed, so only one phone wins. Unknown, expired, used, own and blocked codes all answer
-- the same not_allowed. Returns the contact's fields (build 1 reads them alone) with outcome,
-- met_again and last_met_at beside them.
--   With a block between us the code is used up all the same, and its owner's screen moves on
-- (`code_held`, as for a link). Left unused, one code would tell: refused here, and good as a link or
-- for whoever stands next to me. To be kept, that has to be an answer and no exception, so every
-- refusal of a code is one and the same: HTTP 400 with what `raise exception 'not_allowed'` sends.
create or replace function public.redeem_qr_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_hash text;
  v_owner uuid;
  v_pair jsonb;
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
     and t.user_id <> v_me
  returning t.user_id into v_owner;

  if v_owner is null or private.blocked_either(v_owner, v_me) then
    insert into public.notifications (user_id, kind) select v_owner, 'code_held' where v_owner is not null;
    perform set_config('response.status', '400', true);
    return jsonb_build_object('code', 'P0001', 'message', 'not_allowed', 'details', null, 'hint', null);
  end if;

  v_pair := private.connect_in_person(v_me, v_owner, 'scan');
  return (v_pair -> 'a_sees') || (v_pair - 'a_sees' - 'b_sees');
end;
$$;

-- ===========================================================================================
-- 3. Links
-- ===========================================================================================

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

-- claim_qr_token(token): I opened a code as a link. Signed out or in: the one function `anon` may
-- call, because a newcomer has no account yet. Uses the code up in one atomic update and returns
-- { claim, expires_at } once: 32 random bytes as hex, good for 30 minutes, of which only the hash is
-- stored. Says nothing about the owner, who gets `code_held`.
--   A code counts for 3 minutes from when it was made, also after a newer one took its place: over a
-- weak signal the page takes that long to start. A claim connects nobody, and the owner still says
-- yes. The in-app scanner, which connects at once, keeps to expires_at (redeem_qr_token()).
--   A used or older code, and my own: the same not_allowed. A blocked owner is no reason to refuse:
-- the same link would work signed out, and the difference would tell. ask_to_connect() swallows
-- what comes after.
-- No limit of its own: every claim costs one code, and create_qr_token() limits those.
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
     and t.created_at > now() - interval '3 minutes'
     and t.user_id is distinct from v_me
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
-- [{ id, first_name, avatar, wears, asked_at }]. `id` is the ask's, for answer_link_ask(). Nothing
-- else about the person: we are not connected yet. Leaves out anyone I have connected with since.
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
                 'id', a.id, 'first_name', a.first_name, 'avatar', a.avatar, 'wears', a.wears,
                 'asked_at', a.asked_at)
               order by a.asked_at desc, a.id),
             '[]'::jsonb)
    from (
      select l.id, p.first_name, p.avatar, p.wears, l.asked_at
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

  v_pair := private.connect_in_person(v_me, v_asker, 'link');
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
-- 4. Bump
-- ===========================================================================================

-- {"unclear": true} when at least two other people bumped within 1.5 seconds of my last bump, else {}.
-- It goes with every `waiting`: if nothing comes of the bump, the phones may have been mixed up, and
-- scanning the code is surer than another try. It counts everybody, also whoever blocked me: who was
-- in the crowd would tell.
create function private.bump_crowd(p_me uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(distinct o.user_id) >= 2 then jsonb_build_object('unclear', true) else '{}'::jsonb end
  from (
    select b.at from public.bumps b
    where b.user_id = p_me and b.at > now() - interval '60 seconds'
    order by b.id desc
    limit 1
  ) as mine
  join public.bumps o
    on o.user_id <> p_me and o.at between mine.at - interval '1.5 seconds' and mine.at + interval '1.5 seconds';
$$;

-- What one of the two people may see of a proposal:
--   { outcome: 'confirm', pair_id, sign: { scene: 0..19, number: 10..99 } }  it is open
--   { outcome, contact, met_again, last_met_at }                             both said yes
--   { outcome: 'waiting' }                                                   anything else
-- No name, face or id before both said yes, and never why it is over (private.bump_crowd() may add a
-- reason that is about nobody). If the other person has blocked me, it is over for me. If I have
-- blocked them, it goes on to its 30 seconds and leads to nothing: ending it at once would tell me
-- that the person I blocked is the one I bumped.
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
      return jsonb_build_object('outcome', v_pair.outcome, 'contact', v_contact)
        || private.met_again(v_pair.outcome, p_me, v_pair.other, v_pair.made_at);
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

  return jsonb_build_object('outcome', 'waiting') || private.bump_crowd(p_me);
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
--   after 5 proposals in 30 minutes that I left without an answer, a cool-off until the first of
--   them is 30 minutes old. Left: I bumped again while it was open, or let its 30 seconds run out. A
--   no counts for neither of the two (it is the right answer to a stranger's bump), and what the
--   other one does never counts for me. The same two people get at most 3 proposals that come to
--   nothing.
--   Both limits answer rate_limited, before the shared lock.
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
            and not case when p.user_a = v_me then p.a_yes else p.b_yes end
            and (p.dropped_by = v_me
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

  -- One that ran out stays open: it counts for whoever did not answer.
  update public.bump_pairs p
     set state = 'ended', dropped_by = v_me
   where v_me in (p.user_a, p.user_b) and p.state = 'open' and p.made_at > v_at - interval '30 seconds';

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
    return private.bump_view(v_me, null);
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
    return private.bump_view(v_me, null);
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
    return private.bump_view(v_me, p_pair);
  end if;

  update public.bump_pairs p set a_yes = v_pair.a_yes, b_yes = v_pair.b_yes where p.id = p_pair;

  if v_pair.a_yes and v_pair.b_yes and not private.blocked_either(v_pair.user_a, v_pair.user_b) then
    v_outcome := private.connect_in_person(v_pair.user_a, v_pair.user_b, 'bump') ->> 'outcome';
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
-- Grants. claim_qr_token() is the one function `anon` may call.
-- ===========================================================================================

revoke all on function
  private.connections_before_met(),
  private.met_again(text, uuid, uuid, timestamptz),
  private.connect_in_person(uuid, uuid, text),
  private.blocks_close_link_asks(),
  public.claim_qr_token(text),
  public.ask_to_connect(text),
  public.get_link_asks(),
  public.answer_link_ask(uuid, boolean),
  private.link_ask_view(uuid, uuid, text, timestamptz),
  public.my_link_ask(),
  private.bump_crowd(uuid),
  private.bump_view(uuid, uuid),
  public.bump_confirm(uuid, boolean)
from public, anon, authenticated, service_role;

grant execute on function
  public.claim_qr_token(text)
to anon, authenticated;

grant execute on function
  public.ask_to_connect(text),
  public.get_link_asks(),
  public.answer_link_ask(uuid, boolean),
  public.my_link_ask(),
  public.bump_confirm(uuid, boolean)
to authenticated;
