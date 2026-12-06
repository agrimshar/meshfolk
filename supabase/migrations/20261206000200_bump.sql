-- Bump: two phones bumped together connect the two people, like a scan of a live code.
--
-- Each phone that feels a bump calls bump_connect(). The server pairs two calls from two
-- different people that arrive within 1.5 seconds of each other and writes the same `met`
-- connection a scan writes (private.connect_in_person, the pair-writing part of
-- redeem_qr_token). The first call of a pair answers `waiting`; that phone then asks
-- bump_status() what became of its bump.
--
-- Additive only: one table and new functions. No existing table, function, grant or
-- publication changes. redeem_qr_token() and delete_account() stay as they are.

-- ===========================================================================================
-- 1. The table
-- ===========================================================================================

-- One row per bump call, kept 10 minutes (bump_connect() deletes older rows). Functions only:
-- RLS on, no policy, no grant to any API role, not in the Realtime publication.
--   at: when the call reached the server (now() of its transaction). Never a client time.
--   matched_with, outcome: set when a match lands. The row stores no name, sentence, tags or
--   face: bump_status() builds the card when it is read. So delete_account() has nothing to
--   clean here, and both foreign keys cascade: deleting either person removes the row.
create table public.bumps (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  state text not null default 'open',
  matched_with uuid references public.profiles (id) on delete cascade,
  outcome text,
  constraint bumps_state_check check (state in ('open', 'matched')),
  constraint bumps_shape_check check (
       (state = 'open' and matched_with is null and outcome is null)
    or (state = 'matched' and matched_with is not null and matched_with <> user_id
          and outcome in ('connected', 'upgraded', 'reconnected', 'already'))
  )
);
create index bumps_at_idx on public.bumps (at);
create index bumps_user_at_idx on public.bumps (user_id, at);
create index bumps_matched_with_idx on public.bumps (matched_with) where matched_with is not null;

alter table public.bumps enable row level security;
revoke all on public.bumps from anon, authenticated;

-- ===========================================================================================
-- 2. private.connect_in_person: the pair-writing part of redeem_qr_token
-- ===========================================================================================

-- p_a: the person whose call made the match (redeem's scanner, v_me). p_b: the person who was
-- waiting (redeem's code owner, v_owner). Same outcome rule, same rows, same `created_at` rule
-- and the same notifications as a scan, except `already`: a bump writes no notification then.
-- (A scan tells the code's owner `already_connected` because the owner gets no reply and the
-- app replaces their code; in a bump both phones get the outcome from a function reply and no
-- code was used.)
-- Returns { outcome, a_sees: <card of b>, b_sees: <card of a> }. A card has the six fields of
-- redeem's contact; connected_at is the viewer's own connections row.
create function private.connect_in_person(p_a uuid, p_b uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_met integer;
  v_introduced integer;
  v_outcome text;
  v_since timestamptz;
begin
  if p_a is null or p_b is null or p_a = p_b or private.blocked_either(p_a, p_b) then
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

  if v_outcome <> 'already' then
    -- "Met in person, <date>": the first meeting; an introduced pair meets now; a pair that
    -- one of them removed one way keeps the date of the row that was left.
    insert into public.connections as c (user_a, user_b, kind, introduced_by, created_at)
    values (p_a, p_b, 'met', null, case when v_outcome = 'reconnected' then v_since else now() end),
           (p_b, p_a, 'met', null, case when v_outcome = 'reconnected' then v_since else now() end)
    on conflict (user_a, user_b) do update
      set kind = 'met',
          introduced_by = null,
          created_at = excluded.created_at;

    insert into public.notifications (user_id, kind, actor_id)
    values (p_b, case when v_outcome = 'upgraded' then 'upgraded' else 'connected' end, p_a),
           (p_a, case when v_outcome = 'upgraded' then 'upgraded' else 'connected' end, p_b);
  end if;

  return jsonb_build_object(
    'outcome', v_outcome,
    'a_sees', (
      select jsonb_build_object(
               'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
               'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', c.created_at)
      from public.profiles p
      left join public.connections c on c.user_a = p_a and c.user_b = p.id
      where p.id = p_b),
    'b_sees', (
      select jsonb_build_object(
               'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
               'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', c.created_at)
      from public.profiles p
      left join public.connections c on c.user_a = p_b and c.user_b = p.id
      where p.id = p_a)
  );
end;
$$;

-- ===========================================================================================
-- 3. public.bump_connect(): my phone felt a bump
-- ===========================================================================================

-- The caller comes from the session only. Pairs this call with the closest open bump of
-- another person that arrived within 1.5 seconds, never a blocked pair (silently: the caller
-- just waits). At most 60 calls in 10 minutes (then rate_limited).
--   Time: v_at is now(), the start of this call's transaction, so it is the arrival time and
--   does not grow while the call waits for the lock. The lock makes every bump call run one
--   after the other, and the lock is held until commit; each statement after the lock sees
--   the rows of every call that held it before (read committed). So of two calls that arrive
--   together the second always sees the first one's row, whichever gets the lock first.
--   A second jolt from the same phone within 1.5 seconds of a bump that already matched
--   (one fist bump can shake a phone twice) answers that match again and writes no new row,
--   so bump_status() keeps showing it.
create function public.bump_connect()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_at timestamptz := now();
  v_other_id bigint;
  v_other uuid;
  v_outcome text;
  v_pair jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:bump', 0));

  if (select count(*) from public.bumps b
       where b.user_id = v_me and b.at > v_at - interval '10 minutes') >= 60 then
    raise exception 'rate_limited';
  end if;

  delete from public.bumps b where b.at < v_at - interval '10 minutes';

  -- The same bump felt twice: answer the match it already made.
  select b.matched_with, b.outcome into v_other, v_outcome
  from public.bumps b
  where b.user_id = v_me and b.state = 'matched'
    and b.at >= v_at - interval '1.5 seconds'
    and not private.blocked_either(b.matched_with, v_me)
  order by b.at desc, b.id desc
  limit 1;

  if v_other is not null then
    return jsonb_build_object(
      'outcome', v_outcome,
      'contact', (
        select jsonb_build_object(
                 'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
                 'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', c.created_at)
        from public.profiles p
        left join public.connections c on c.user_a = v_me and c.user_b = p.id
        where p.id = v_other));
  end if;

  select b.id, b.user_id into v_other_id, v_other
  from public.bumps b
  where b.state = 'open'
    and b.user_id <> v_me
    and b.at between v_at - interval '1.5 seconds' and v_at + interval '1.5 seconds'
    and not private.blocked_either(b.user_id, v_me)
  order by abs(extract(epoch from (b.at - v_at))), b.id
  limit 1;

  if v_other is null then
    insert into public.bumps (user_id, at) values (v_me, v_at);
    return jsonb_build_object('outcome', 'waiting');
  end if;

  v_pair := private.connect_in_person(v_me, v_other);
  v_outcome := v_pair ->> 'outcome';

  update public.bumps b
     set state = 'matched', matched_with = v_me, outcome = v_outcome
   where b.id = v_other_id;

  insert into public.bumps (user_id, at, state, matched_with, outcome)
  values (v_me, v_at, 'matched', v_other, v_outcome);

  return jsonb_build_object('outcome', v_outcome, 'contact', v_pair -> 'a_sees');
end;
$$;

-- ===========================================================================================
-- 4. public.bump_status(): what became of my last bump
-- ===========================================================================================

-- My latest bump of the last 10 seconds. Matched: { outcome, contact } with the card of the
-- other person as I see them now. Otherwise, or when one of us has blocked the other since:
-- { outcome: 'waiting' }. Only ever reads the caller's own rows.
create function public.bump_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_state text;
  v_other uuid;
  v_outcome text;
begin
  select b.state, b.matched_with, b.outcome into v_state, v_other, v_outcome
  from public.bumps b
  where b.user_id = v_me and b.at > now() - interval '10 seconds'
  order by b.at desc, b.id desc
  limit 1;

  if v_state is distinct from 'matched' or private.blocked_either(v_other, v_me) then
    return jsonb_build_object('outcome', 'waiting');
  end if;

  return jsonb_build_object(
    'outcome', v_outcome,
    'contact', (
      select jsonb_build_object(
               'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
               'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', c.created_at)
      from public.profiles p
      left join public.connections c on c.user_a = v_me and c.user_b = p.id
      where p.id = v_other));
end;
$$;

-- ===========================================================================================
-- 5. Grants (security requirement 5): the two API functions to signed-in users only; the
--    helper to nobody.
-- ===========================================================================================

revoke all on function private.connect_in_person(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.bump_connect() from public, anon, authenticated, service_role;
revoke all on function public.bump_status() from public, anon, authenticated, service_role;

grant execute on function
  public.bump_connect(),
  public.bump_status()
to authenticated;
