-- Asking and meeting, after the review: what a search, a code, a bump and a closed ask may say.
--
-- 1. Search       120 an hour and 500 a day for each person, and the first 12 words of a text that
--                 mean something. Whoever blocked me counts like anyone else I have not met.
-- 2. Topics       get_ask_topics() names nothing any more. Version 1 still calls it.
-- 3. A code       claim_qr_token() takes one for 3 minutes. Neither a link nor a scan tells a block
--                 from a code that is used up.
-- 4. A bump       with more than two phones in the same moment, `waiting` says so. Only a proposal
--                 that I left without an answer counts towards my cool-off.
-- 5. Asking       the 12 hours before I can ask the same person again end with a yes.
-- 6. Inbox        what needs my answer: whatever closes first, first.
-- 7. Next step    a new last kind, ask_closed.
-- 8. Story        how the two of us met: scan, bump or link.
--
-- Written in full from what they were. No function changes its name, its arguments, or a field that
-- it had.

-- ===========================================================================================
-- 1. Search
-- ===========================================================================================

-- How many searches a person made in the hour and in the day that began with the first of them: two
-- numbers, never what they searched for or when.
create table private.search_counts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hour_from timestamptz not null default now(),
  hour_searches integer not null default 1,
  day_from timestamptz not null default now(),
  day_searches integer not null default 1
);
alter table private.search_counts enable row level security;
revoke all on private.search_counts from public, anon, authenticated, service_role;

-- Counts one search, or raises rate_limited. Without a limit, a few hundred searches list the hidden
-- tags of single people whom the caller has not met: a count for one word at a time, and for two.
-- The limit makes that slow, not impossible: 12 words and 12 tags a search, about 1,200 words an hour.
create function private.count_search(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.search_counts as c (user_id) values (p_user)
  on conflict (user_id) do update
    set hour_from = case when c.hour_from > now() - interval '1 hour' then c.hour_from else now() end,
        hour_searches = case when c.hour_from > now() - interval '1 hour' then c.hour_searches + 1 else 1 end,
        day_from = case when c.day_from > now() - interval '1 day' then c.day_from else now() end,
        day_searches = case when c.day_from > now() - interval '1 day' then c.day_searches + 1 else 1 end
    where not (c.hour_from > now() - interval '1 hour' and c.hour_searches >= 120)
      and not (c.day_from > now() - interval '1 day' and c.day_searches >= 500);
  if not found then
    raise exception 'rate_limited';
  end if;
end;
$$;

-- The word stems that a search looks for: the first 12 of the text that are no filler. The whole of a
-- compound ("angel-investing") is left out, because its parts are what tags are matched by.
create function private.search_lexemes(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(w.lexeme), '{}')
  from (
    select t.lexeme
    from unnest(to_tsvector('english'::regconfig, coalesce(left(p_text, 500), ''))) as t (lexeme, positions, weights)
    where position('-' in t.lexeme) = 0 and t.lexeme <> all (private.filler_lexemes())
    order by t.positions[1], t.lexeme
    limit 12
  ) as w;
$$;

-- The rules of the second hop, in one place.
--   connectors  whom p_user may ask: met, both rows there, no block, neither suspended
--   left_out    who never counts as "someone they know": p_user, everyone p_user is connected
--               with in either direction, whoever p_user blocked, suspended
-- A connector's contact counts when that connection is met with both rows there.
--   Someone who blocked p_user is not left out: else a count that drops would tell a block from a
-- removal. If they are picked for p_user, the introduction is held and closes like any other.
create or replace function private.reach(p_user uuid, out connectors uuid[], out left_out uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  with suspended as materialized (
    select s.user_id from private.suspensions s where s.until is null or s.until > now()
  )
  select
    array(
      select c.user_b
      from public.connections c
      join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
      where c.user_a = p_user and c.kind = 'met'
        and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = c.user_b)
        and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = p_user)
        and not exists (select 1 from suspended s where s.user_id in (c.user_a, c.user_b))),
    array(
      select p_user
      union select c.user_b from public.connections c where c.user_a = p_user
      union select c.user_a from public.connections c where c.user_b = p_user
      union select b.blocked_id from public.blocks b where b.blocker_id = p_user
      union select s.user_id from suspended s);
$$;

-- Who fits an ask, for search and for the daily check of kept asks: matched by tag, and by the
-- word stems of the text (private.search_lexemes()).
--   direct   [{ id, tags, suspended }]  contacts of p_user, best first. tags: which ones fit.
--            A suspended contact is listed as ever, so that nobody can tell; the daily check
--            leaves them out.
--   through  [{ id, people }]  connectors, closest first, with how many people p_user has not
--            met can help. Closest, not most: else every ask goes to the same generous few.
--   tags     [tag]  the tags that fit, to be named: what a contact holds, and what at least two of
--            the people p_user has not met hold. A tag that one of them alone holds is counted and
--            never named: it could point at a person (as public.ai_network_tags()).
-- Works in steps, each on the answer of the one before: every person is looked at once, and
-- every tag, however many ways lead to them.
create or replace function private.find_help(p_user uuid, p_tags text[], p_text text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
set jit = off
as $$
declare
  v_wanted text[] := private.normalize_tags(coalesce(p_tags, '{}'));
  v_lexemes text[] := private.search_lexemes(p_text);
  v_connectors uuid[];
  v_left_out uuid[];
  v_contacts uuid[];
  v_people uuid[];
  v_fits text[];
  v_helpers uuid[];
  v_direct jsonb;
  v_through jsonb;
  v_tags jsonb;
begin
  if cardinality(v_wanted) = 0 and cardinality(v_lexemes) = 0 then
    return jsonb_build_object('direct', '[]'::jsonb, 'through', '[]'::jsonb, 'tags', '[]'::jsonb);
  end if;

  select r.connectors, r.left_out into v_connectors, v_left_out from private.reach(p_user) r;

  v_contacts := array(
    select c.user_b
    from public.connections c
    where c.user_a = p_user
      and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = c.user_b)
      and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = p_user));

  v_people := array(
    select distinct c.user_b
    from public.connections c
    where c.user_a = any (v_connectors) and c.kind = 'met' and c.user_b <> all (v_left_out));

  v_fits := array(
    select t.tag
    from (
      select distinct u.tag
      from public.profiles p
      cross join lateral unnest(p.tags) as u(tag)
      where p.id = any (v_contacts || v_people)
    ) as t
    where t.tag = any (v_wanted)
       or (cardinality(v_lexemes) > 0 and private.tag_lexemes(t.tag) && v_lexemes));

  v_helpers := array(
    select p.id from public.profiles p where p.id = any (v_people) and p.tags && v_fits);

  with pair as materialized (
    select c.user_a as connector, c.user_b as person
    from public.connections c
    join public.connections r on r.user_a = c.user_b and r.user_b = c.user_a and r.kind = 'met'
    where c.user_a = any (v_connectors) and c.user_b = any (v_helpers) and c.kind = 'met'
  ),
  direct as materialized (
    select c.user_b as id, c.kind, c.last_activity_at,
           array(select u.tag from unnest(p.tags) with ordinality as u(tag, ord)
                 where u.tag = any (v_fits) order by u.ord) as tags,
           exists (select 1 from private.suspensions s
                   where s.user_id = c.user_b and (s.until is null or s.until > now())) as suspended
    from public.connections c
    join public.profiles p on p.id = c.user_b
    where c.user_a = p_user and c.user_b = any (v_contacts) and p.tags && v_fits
  )
  select
    (select coalesce(jsonb_agg(
              jsonb_build_object('id', d.id, 'tags', to_jsonb(d.tags), 'suspended', d.suspended)
              order by cardinality(d.tags) desc, (d.kind = 'met') desc, d.last_activity_at desc, d.id),
            '[]'::jsonb)
       from direct d),
    (select coalesce(jsonb_agg(
              jsonb_build_object('id', g.connector, 'people', g.people)
              order by c.last_activity_at desc, p.first_name, p.id),
            '[]'::jsonb)
       from (select pair.connector, count(*) as people from pair group by pair.connector) g
       join public.connections c on c.user_a = p_user and c.user_b = g.connector
       join public.profiles p on p.id = g.connector),
    (select coalesce(jsonb_agg(f.tag order by f.tag), '[]'::jsonb)
       from (
         select u.tag from direct d cross join lateral unnest(d.tags) as u(tag)
         union
         (select u.tag
          from public.profiles p
          cross join lateral unnest(p.tags) as u(tag)
          where p.id = any (array(select pair.person from pair)) and u.tag = any (v_fits)
          group by u.tag
          having count(*) >= 2)
       ) as f)
    into v_direct, v_through, v_tags;

  return jsonb_build_object('direct', v_direct, 'through', v_through, 'tags', v_tags);
end;
$$;

-- My network by tags, text or both: contacts by name (50 at most), and per connector (20 at most) how
-- many people behind them can help. At most 120 searches an hour and 500 a day (then rate_limited).
-- Volatile, because it counts.
create or replace function public.search_network(p_tags text[] default '{}', p_text text default '')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_found jsonb;
begin
  if p_text is not null and char_length(p_text) > 500 then
    raise exception 'invalid_input';
  end if;
  perform private.count_search(v_me);
  v_found := private.find_help(v_me, p_tags, p_text);

  return jsonb_build_object(
    'tags', v_found -> 'tags',
    'direct', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
                 'tags', to_jsonb(p.tags), 'kind', c.kind,
                 'introduced_by_name', ip.first_name,
                 'matched_tags', d.item -> 'tags')
               order by d.ord), '[]'::jsonb)
      from jsonb_array_elements(v_found -> 'direct') with ordinality as d(item, ord)
      join public.connections c on c.user_a = v_me and c.user_b = (d.item ->> 'id')::uuid
      join public.profiles p on p.id = c.user_b
      left join public.profiles ip on ip.id = c.introduced_by
      where d.ord <= 50),
    'through', (
      select coalesce(jsonb_agg(
               jsonb_build_object('mutual', private.person((t.item ->> 'id')::uuid), 'count', t.item -> 'people')
               order by t.ord), '[]'::jsonb)
      from jsonb_array_elements(v_found -> 'through') with ordinality as t(item, ord)
      where t.ord <= 20));
end;
$$;

-- ===========================================================================================
-- 2. Topics, and two helpers that nothing calls
-- ===========================================================================================

-- Always []. It named what the people behind a connection share, so its answer moved with a single
-- one of them. Version 1 asks for it and shows nothing for an empty list. The same for every p_mutual.
create or replace function public.get_ask_topics(p_mutual uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_profile();
  return '[]'::jsonb;
end;
$$;

drop function private.connection_kind(uuid, uuid);
drop function private.last_shared_activity(uuid, uuid);

-- ===========================================================================================
-- 3. A code, opened as a link or scanned
-- ===========================================================================================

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
create or replace function public.claim_qr_token(p_token text)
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

-- redeem_qr_token(token): I scanned a code in the app, which connects us at once.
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
-- 4. Bump
-- ===========================================================================================

-- Who bumped again while the proposal was open. Null for one that ended with a no.
alter table public.bump_pairs
  add column dropped_by uuid,
  add constraint bump_pairs_dropped_check
    check (dropped_by is null or (state = 'ended' and dropped_by in (user_a, user_b)));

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

-- What p_me may see of a proposal now: { outcome: 'confirm', pair_id, sign: { scene, number } } while
-- it is open, { outcome, contact, ... } once both said yes, else { outcome: 'waiting' } without a
-- reason (private.bump_crowd() may add one that is about nobody).
create or replace function private.bump_view(p_me uuid, p_pair uuid)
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

-- bump_confirm(pair, yes): my answer to a proposal. The second yes connects us, a no ends it for both.
create or replace function public.bump_confirm(p_pair uuid, p_yes boolean)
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

-- ===========================================================================================
-- 5. Asking: the 12 hours end with a yes
-- ===========================================================================================

-- Between two asks to the same person are 12 hours, unless the earlier one got a yes: an introduction,
-- or "I can help". The one who asked sees both at once, so the wait told them nothing. After any other
-- ending the wait stays whole: that it stopped early would say that the ask has ended.
create or replace function public.create_intro_request(p_mutual uuid, p_message text, p_tags text[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := private.trim_space(coalesce(p_message, ''));
  v_tags text[];
  v_me uuid;
  v_id uuid;
  v_limited boolean;
begin
  if char_length(v_message) not between 1 and 500 then
    raise exception 'invalid_input';
  end if;
  v_tags := private.normalize_tags(coalesce(p_tags, '{}'));
  v_me := private.require_profile();

  -- One ask at a time per person, so the checks below see every earlier ask of mine.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:requests:' || v_me::text, 0));

  select o.id into v_id
  from private.open_asks(v_me) o
  where o.mutual_id = p_mutual
    and o.message = v_message
    and o.tags @> v_tags
    and o.tags <@ v_tags
  order by o.created_at, o.id
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  v_limited := not exists (select 1 from private.ask_limit_exempt e where e.user_id = v_me);
  if v_limited then
    if exists (select 1 from private.open_asks(v_me) o where o.mutual_id = p_mutual) then
      raise exception 'ask_open';
    end if;

    if exists (
      select 1 from public.intro_requests r
      where r.requester_id = v_me and r.mutual_id = p_mutual
        and r.status not in ('accepted', 'helped')
        and r.created_at > now() - interval '12 hours'
    ) then
      raise exception 'ask_cooldown';
    end if;
  end if;

  -- Security requirement 3 and F20: the mutual must be met, both ways, and not blocked. Before the
  -- limits on all my asks, so those never answer for a mutual out of reach.
  if p_mutual is null
     or p_mutual = v_me
     or not private.hold_pairs(array[v_me], array[p_mutual]) then
    raise exception 'not_allowed';
  end if;
  -- Its own statement: it has to see a block or a removal that the lock waited for.
  if not private.met_both(v_me, p_mutual) or private.blocked_either(v_me, p_mutual) then
    raise exception 'not_allowed';
  end if;

  if v_limited then
    if (select count(*) from private.open_asks(v_me)) >= 5 then
      raise exception 'ask_open_limit';
    end if;

    if (select count(*) from public.intro_requests r
        where r.requester_id = v_me
          and r.created_at > now() - interval '24 hours') >= 10 then
      raise exception 'ask_daily_limit';
    end if;
  end if;

  insert into public.intro_requests (requester_id, mutual_id, message, tags)
  values (v_me, p_mutual, v_message, v_tags)
  returning id into v_id;

  insert into public.notifications (user_id, kind, request_id)
  values (p_mutual, 'intro_request', v_id);

  return v_id;
end;
$$;

create or replace function public.get_ask_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_open integer;
  v_daily integer;
  v_free timestamptz;
  v_mutuals jsonb;
begin
  select count(*) into v_open from private.open_asks(v_me);

  select count(*) into v_daily
  from public.intro_requests r
  where r.requester_id = v_me and r.created_at > now() - interval '24 hours';

  if v_daily >= 10 then
    select min(x.created_at) + interval '24 hours' into v_free
    from (select r.created_at from public.intro_requests r
          where r.requester_id = v_me and r.created_at > now() - interval '24 hours'
          order by r.created_at desc
          limit 10) x;
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object('mutual_id', m.mutual_id, 'open_request_id', m.open_id,
                              'cooldown_until', m.cooldown_until)
           order by m.mutual_id), '[]'::jsonb)
    into v_mutuals
  from (
    select r.mutual_id,
           (array_agg(o.id order by o.created_at desc) filter (where o.id is not null))[1] as open_id,
           case when max(r.created_at) filter (where r.status not in ('accepted', 'helped')) > now() - interval '12 hours'
                then max(r.created_at) filter (where r.status not in ('accepted', 'helped')) + interval '12 hours'
           end as cooldown_until
    from public.intro_requests r
    left join private.open_asks(v_me) o on o.id = r.id
    where r.requester_id = v_me
      and r.created_at > now() - private.request_ttl()
    group by r.mutual_id
  ) m
  where m.open_id is not null or m.cooldown_until is not null;

  return jsonb_build_object(
    'open_count', v_open,
    'open_limit', 5,
    'daily_count', v_daily,
    'daily_limit', 10,
    'daily_free_at', v_free,
    'mutuals', v_mutuals);
end;
$$;

-- ===========================================================================================
-- 6. Inbox: what closes first, first
-- ===========================================================================================

-- The requests that are open, and those that ended within 7 days. First what needs my answer, by when
-- it closes (an ask after 4 days, an introduction after 7); then waiting, accepted and closed ones,
-- each by the newest.
create or replace function public.get_inbox()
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
    select jsonb_agg(i.item order by
             i.group_rank,
             case when i.needs_answer then (i.item ->> 'answer_by')::timestamptz end,
             i.activity_at desc, i.sort_at desc, i.item ->> 'id')
    from private.request_items(v_me) i
    where i.done_at is null or i.done_at > now() - private.request_ttl()
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- 7. The next step: my ask has closed
-- ===========================================================================================

alter table public.step_dismissals
  drop constraint step_dismissals_kind_check,
  add constraint step_dismissals_kind_check check (
    kind in ('link_ask', 'answer_ask', 'answer_offer', 'opened', 'ask_found', 'met', 'thanks', 'ask_closed'));

-- My asks that closed without a yes in the last 14 days. An ask closes 7 days after it was sent, to the
-- minute, whatever ended it and whenever: nothing here reads how, by whom, or what the person asked did
-- since. Only what I did myself counts: I stopped waiting, or I blocked them.
create function private.closed_asks(p_user uuid)
returns table (id uuid, message text, tags text[], created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.message, r.tags, r.created_at
  from public.intro_requests r
  where r.requester_id = p_user
    and r.status not in ('accepted', 'helped')
    and r.cancelled_at is null
    and r.created_at <= now() - private.request_ttl()
    and r.created_at > now() - private.request_ttl() - interval '14 days'
    and not exists (
      select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = r.mutual_id);
$$;

-- The one thing worth doing now, or null. In this order:
--   link_ask, answer_ask and answer_offer (the soonest deadline first), opened, ask_found, met, thanks,
--   ask_closed: my ask closed, so the app offers to keep it (keep_ask()). Until I keep those words, ask
--               anybody again or close the card. My own words, and nobody's name.
-- ask_closed is last: a build that does not know it shows nothing, and must miss nothing by that.
--   An introduction made for me (answer_offer) stands as long as it does in my Inbox, also when the one
-- who asked has blocked me since: a card that goes would say so.
create or replace function public.get_next_step()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_step jsonb;
  v_finds uuid[];
  v_find record;
  v_asks uuid[] := '{}';
  v_fits jsonb := '{}';
  v_day record;
  v_written uuid[];
begin
  select jsonb_build_object(
           'kind', 'link_ask', 'ref', a.item ->> 'id',
           'person', jsonb_build_object('first_name', a.item -> 'first_name', 'avatar', a.item -> 'avatar'))
    into v_step
  from jsonb_array_elements(public.get_link_asks()) as a (item)
  where not exists (
    select 1 from public.step_dismissals d
    where d.user_id = v_me and d.kind = 'link_ask' and d.ref = a.item ->> 'id')
  order by (a.item ->> 'asked_at')::timestamptz, a.item ->> 'id'
  limit 1;
  if v_step is not null then return v_step; end if;

  select jsonb_build_object('kind', w.kind, 'ref', w.id, 'request_id', w.request_id, 'person', p.person)
    into v_step
  from (
    select 'answer_ask' as kind, r.id, r.requester_id as person_id, r.id as request_id,
           r.created_at + private.answer_ttl() as answer_by
    from public.intro_requests r
    where r.mutual_id = v_me and r.status = 'pending_vouch' and r.created_at > now() - private.answer_ttl()
    union all
    select 'answer_offer', r.id, r.mutual_id, r.id, r.created_at + private.request_ttl()
    from public.intro_targets t
    join public.intro_requests r on r.id = t.request_id
    where t.target_id = v_me and t.status = 'pending' and r.created_at > now() - private.request_ttl()
    union all
    select 'answer_offer', i.id, i.introducer_id, null, i.created_at + private.request_ttl()
    from public.introduction_sides s
    join public.introductions i on i.id = s.introduction_id
    where s.person_id = v_me and s.answer is null and s.created_at > now() - private.request_ttl()
      and private.introduction_waits_for(v_me, i.id)
  ) as w
  cross join lateral (select private.step_person(v_me, w.person_id) as person) as p
  where p.person is not null
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = w.kind and d.ref = w.id::text)
  order by w.answer_by, w.id
  limit 1;
  if v_step is not null then return v_step; end if;

  select jsonb_build_object(
           'kind', 'opened', 'ref', c.id, 'conversation_id', c.id, 'person', p.person,
           'other', private.step_person(v_me, private.introducer_of(v_me, c.id)))
    into v_step
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id and c.kind = 'intro'
  join public.conversation_members o
    on o.conversation_id = c.id and o.user_id <> v_me and o.role in ('requester', 'target') and o.left_at is null
  cross join lateral (select private.step_person(v_me, o.user_id) as person) as p
  where me.user_id = v_me
    and me.role in ('requester', 'target')
    and me.left_at is null
    and me.removed_at is null
    and c.created_at > now() - interval '14 days'
    and p.person is not null
    and not exists (
      select 1 from public.messages m
      where m.conversation_id in (c.id, private.direct_chat(v_me, o.user_id))
        and m.sender_id = v_me and m.kind = 'text' and m.created_at >= c.created_at)
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = 'opened' and d.ref = c.id::text)
  order by c.created_at desc, c.id
  limit 1;
  if v_step is not null then return v_step; end if;

  v_finds := array(
    select f.id
    from public.kept_ask_finds f
    where f.owner_id = v_me
      and f.told_at > now() - interval '14 days'
      -- As private.step_person(), without looking up a name: there can be thousands of these.
      and exists (select 1 from public.connections c where c.user_a = v_me and c.user_b = f.contact_id)
      and not private.blocked_either(v_me, f.contact_id)
      and not private.is_suspended(f.contact_id)
      and not private.asked_lately(v_me, f.contact_id)
      and not exists (
        select 1 from public.intro_requests r
        where r.requester_id = v_me and r.mutual_id = f.contact_id and r.created_at >= f.told_at)
      and not exists (
        select 1 from public.messages m
        where m.conversation_id = private.direct_chat(v_me, f.contact_id)
          and m.sender_id = v_me and m.kind = 'text' and m.created_at >= f.told_at)
      and not exists (
        select 1 from public.step_dismissals d
        where d.user_id = v_me and d.kind = 'ask_found' and d.ref = f.id::text));
  -- The latest one that still holds. Searching is the slow part: each ask once, and only until then.
  for v_find in
    select f.id, f.ask_id, f.contact_id from public.kept_ask_finds f
    where f.id = any (v_finds)
    order by f.told_at desc, f.id
  loop
    if v_find.ask_id <> all (v_asks) then
      v_asks := v_asks || v_find.ask_id;
      v_fits := v_fits || (
        select coalesce(jsonb_object_agg(h.id, h.direct), '{}'::jsonb)
        from private.finds_that_fit(v_me, array(
          select f.id from public.kept_ask_finds f
          where f.id = any (v_finds) and f.ask_id = v_find.ask_id)) h);
    end if;
    if v_fits ? v_find.id::text then
      return jsonb_build_object(
        'kind', 'ask_found', 'ref', v_find.id, 'ask_id', v_find.ask_id,
        'direct', v_fits -> v_find.id::text, 'person', private.step_person(v_me, v_find.contact_id));
    end if;
  end loop;

  select y.day, y.starts_at, y.ends_at into v_day
  from public.profiles p cross join lateral private.yesterday(p.time_zone) y
  where p.id = v_me;
  if not exists (
    select 1 from public.step_dismissals d
    where d.user_id = v_me and d.kind = 'met' and d.ref = to_char(v_day.day::timestamp, 'YYYY-MM-DD')) then
    -- Everyone in a chat I have written in since.
    v_written := array(
      select distinct cm.user_id
      from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id <> v_me
      where m.sender_id = v_me and m.created_at >= v_day.starts_at and m.kind = 'text');
    select jsonb_build_object(
             'kind', 'met', 'ref', to_char(v_day.day::timestamp, 'YYYY-MM-DD'),
             'people', jsonb_agg(q.person order by q.created_at, q.user_b))
      into v_step
    from (
      select c.created_at, c.user_b, p.person
      from public.connections c
      cross join lateral (select private.step_person(v_me, c.user_b) as person) as p
      where c.user_a = v_me and c.kind = 'met'
        and c.created_at >= v_day.starts_at and c.created_at < v_day.ends_at
        and c.user_b <> all (v_written)
        and p.person is not null
        and not exists (
          select 1 from public.connection_notes k where k.owner_id = v_me and k.contact_id = c.user_b)
      order by c.created_at, c.user_b
      limit 100
    ) as q
    having count(*) > 0;
    if v_step is not null then return v_step; end if;
  end if;

  select jsonb_build_object(
           'kind', 'thanks', 'ref', t.item ->> 'conversation_id',
           'conversation_id', t.item ->> 'conversation_id', 'person', p.introducer, 'other', p.other)
    into v_step
  from jsonb_array_elements(public.get_open_thanks()) with ordinality as t (item, ord)
  cross join lateral (
    select private.step_person(v_me, (t.item -> 'introducer' ->> 'id')::uuid) as introducer,
           private.step_person(v_me, (t.item -> 'other' ->> 'id')::uuid) as other
  ) as p
  where (t.item ->> 'ask_now')::boolean
    and p.introducer is not null
    and p.other is not null
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = 'thanks' and d.ref = t.item ->> 'conversation_id')
  order by t.ord
  limit 1;
  if v_step is not null then return v_step; end if;

  select jsonb_build_object('kind', 'ask_closed', 'ref', c.id, 'message', c.message, 'tags', to_jsonb(c.tags))
    into v_step
  from private.closed_asks(v_me) c
  where not exists (
      select 1 from public.intro_requests r
      where r.requester_id = v_me and r.created_at >= c.created_at + private.request_ttl())
    and not exists (select 1 from public.kept_asks k where k.user_id = v_me and k.message = c.message)
    and not exists (
      select 1 from public.step_dismissals d
      where d.user_id = v_me and d.kind = 'ask_closed' and d.ref = c.id::text)
  order by c.created_at desc, c.id
  limit 1;
  return v_step;
end;
$$;

-- Closes a step for good. Silent for a ref that is not mine; invalid_input for a kind or a form it does
-- not know.
create or replace function public.dismiss_step(p_kind text, p_ref text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_id uuid;
  v_day date;
  v_refs text[];
begin
  if p_kind = 'met' and p_ref ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(p_ref, 'date') then
    v_day := p_ref::date;
  elsif p_kind in ('link_ask', 'answer_ask', 'answer_offer', 'opened', 'ask_found', 'thanks', 'ask_closed')
        and p_ref ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    v_id := p_ref::uuid;
  else
    raise exception 'invalid_input';
  end if;

  v_refs := case p_kind
    when 'met' then array(select p_ref where v_day between current_date - 3 and current_date + 1)
    when 'link_ask' then array(
      select l.id::text from public.link_claims l where l.id = v_id and l.owner_id = v_me)
    when 'answer_ask' then array(
      select r.id::text from public.intro_requests r where r.id = v_id and r.mutual_id = v_me)
    when 'answer_offer' then array(
      select t.request_id::text from public.intro_targets t
      where t.request_id = v_id and t.target_id = v_me and t.status <> 'held'
      union all
      select s.introduction_id::text from public.introduction_sides s
      where s.introduction_id = v_id and s.person_id = v_me and s.delivered)
    -- Everything I was told about them so far: the same card would follow otherwise.
    when 'ask_found' then array(
      select o.id::text
      from public.kept_ask_finds f
      join public.kept_ask_finds o
        on o.owner_id = f.owner_id and o.contact_id = f.contact_id and o.told_at <= f.told_at
      where f.id = v_id and f.owner_id = v_me)
    -- And the ones before it: one card is enough for a quiet month.
    when 'ask_closed' then array(
      select o.id::text
      from private.closed_asks(v_me) c
      join private.closed_asks(v_me) o on o.created_at <= c.created_at
      where c.id = v_id)
    -- Also when whoever introduced us has deleted their account.
    when 'opened' then array(
      select c.id::text
      from public.conversations c
      join public.conversation_members me on me.conversation_id = c.id
      where c.id = v_id and c.kind = 'intro' and me.user_id = v_me and me.role in ('requester', 'target'))
    else array(select v_id::text where private.introducer_of(v_me, v_id) is not null)
  end;

  insert into public.step_dismissals (user_id, kind, ref)
  select v_me, p_kind, r.ref from unnest(v_refs) as r (ref)
  on conflict (user_id, kind, ref) do nothing;

  -- The thank-you has a "Not now" of its own: closed here is closed there.
  if p_kind = 'thanks' and cardinality(v_refs) > 0 then
    perform public.dismiss_thanks(v_id);
  end if;
end;
$$;

-- ===========================================================================================
-- 8. The story: how we met
-- ===========================================================================================

-- The dated facts that we share, oldest first. how: 'scan', 'bump' or 'link' for a day that we met,
-- null for the rest and for what was not written down then. A link opened from far away connects too,
-- so that one is no meeting in person.
create or replace function public.get_story(p_contact uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_kind text;
  v_since timestamptz;
begin
  select c.kind, c.created_at into v_kind, v_since
  from public.connections c
  where c.user_a = v_me and c.user_b = p_contact
    and not private.blocked_either(v_me, p_contact);
  if v_kind is null then
    raise exception 'not_allowed';
  end if;

  return (
    with facts as (
      select 'introduced_by' as kind, i.at, i.introducer as person, null::text as how
      from private.introductions(v_me) i
      where i.other = p_contact
      union all
      select 'introduced_me', i.at, i.other, null
      from private.introductions(v_me) i
      join public.connections c on c.user_a = v_me and c.user_b = i.other
      where i.introducer = p_contact
      union all
      select case when row_number() over (order by m.met_at) = 1 then 'met' else 'met_again' end,
             m.met_at, null, m.how
      from public.meetings m
      where m.user_low = least(v_me, p_contact) and m.user_high = greatest(v_me, p_contact)
    ),
    -- How we got connected is always told, also when who introduced us deleted their account and
    -- the request went with it.
    told as (
      select f.kind, f.at, f.person, f.how from facts f
      union all
      select b.kind, v_since, null, null
      from (values (case v_kind when 'met' then 'met' else 'introduced_by' end)) as b (kind)
      where not exists (select 1 from facts f where f.kind = b.kind)
    )
    select jsonb_agg(
             jsonb_build_object(
               'kind', t.kind,
               'at', t.at,
               'person', case when c.user_b is not null then private.person(c.user_b) end,
               'how', t.how)
             order by t.at, t.kind, t.person)
    from told t
    left join public.connections c on c.user_a = v_me and c.user_b = t.person
  );
end;
$$;

-- ===========================================================================================
-- Grants: what is new is for the functions above alone. What was replaced keeps its own.
-- ===========================================================================================

revoke all on function
  private.count_search(uuid), private.search_lexemes(text), private.bump_crowd(uuid), private.closed_asks(uuid)
from public, anon, authenticated, service_role;
