-- Server functions: profile, QR codes, network, search, tips.
-- All are security definer, search_path = '', named columns only, caller from auth.uid().
-- Grants are set at the end of the last functions migration (20261205000600_grants.sql).

-- ---------------------------------------------------------------------------
-- Profile
-- ---------------------------------------------------------------------------

-- update_profile(first_name, bio, tags, avatar): create or update my row.
-- A null argument keeps the current value. To clear the bio pass ''. To clear tags pass '{}'.
-- The first call (end of onboarding) must give a first name; the avatar defaults to a stable
-- hash of my id. Returns my profile.
create function public.update_profile(
  p_first_name text default null,
  p_bio text default null,
  p_tags text[] default null,
  p_avatar integer default null
)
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
  v_exists boolean;
  v_row jsonb;
begin
  -- Validate input before touching anything.
  if p_first_name is not null then
    v_first_name := regexp_replace(private.trim_space(p_first_name), '[[:space:]]+', ' ', 'g');
    if char_length(v_first_name) not between 1 and 40 then
      raise exception 'invalid_input';
    end if;
  end if;
  if p_bio is not null then
    v_bio := nullif(regexp_replace(private.trim_space(p_bio), '[[:space:]]+', ' ', 'g'), '');
    if v_bio is not null and char_length(v_bio) > 120 then
      raise exception 'invalid_input';
    end if;
  end if;
  if p_tags is not null then
    v_tags := private.normalize_tags(p_tags);
  end if;
  if p_avatar is not null and p_avatar not between 0 and 7 then
    raise exception 'invalid_input';
  end if;

  select true into v_exists from public.profiles p where p.id = v_me for update;

  if v_exists then
    update public.profiles p
       set first_name = coalesce(v_first_name, p.first_name),
           bio = case when p_bio is null then p.bio else v_bio end,
           tags = coalesce(v_tags, p.tags),
           avatar = coalesce(p_avatar::smallint, p.avatar),
           updated_at = now()
     where p.id = v_me;
  else
    if v_first_name is null then
      raise exception 'invalid_input';
    end if;
    insert into public.profiles (id, first_name, bio, tags, avatar)
    values (v_me, v_first_name, v_bio, coalesce(v_tags, '{}'),
            coalesce(p_avatar::smallint, private.default_avatar(v_me)))
    on conflict (id) do nothing;
  end if;

  select jsonb_build_object(
           'id', p.id, 'first_name', p.first_name, 'bio', p.bio, 'tags', to_jsonb(p.tags),
           'avatar', p.avatar, 'created_at', p.created_at, 'updated_at', p.updated_at)
    into v_row
  from public.profiles p
  where p.id = v_me;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- QR codes (product rules 1 and 2, security requirement 8)
-- ---------------------------------------------------------------------------

-- create_qr_token(): a fresh code for my Meet screen. 32 random bytes, base64url, valid for
-- 60 seconds and once. Only the SHA-256 hash is stored; the raw token is returned once.
create function public.create_qr_token()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_token text;
  v_expires timestamptz := now() + interval '60 seconds';
  v_live integer;
begin
  -- Housekeeping: my used and long-expired codes are useless; drop them.
  delete from public.qr_tokens t
   where t.user_id = v_me
     and (t.redeemed_at is not null or t.expires_at < now() - interval '1 minute');

  -- Not in the handoff: at most 10 live codes per person. Two or three devices refreshing every
  -- minute stay far below it; a loop calling this cannot fill the table.
  select count(*) into v_live
  from public.qr_tokens t
  where t.user_id = v_me and t.redeemed_at is null and t.expires_at > now();
  if v_live >= 10 then
    raise exception 'rate_limited';
  end if;

  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');

  insert into public.qr_tokens (token_hash, user_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_me, v_expires);

  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

-- redeem_qr_token(token): I scanned someone's code. Rejects expired, used and own codes, and
-- codes between blocked people, all with the same not_allowed. A rejected code is not used up.
-- One atomic update marks it used; then both met rows are written (an introduced pair becomes
-- met) and both people are notified, all in this transaction.
-- Returns the person I connected with (first name, avatar, sentence, tags) for the Connected
-- popup. The code's owner learns it from a "connected" notification carrying my id.
create function public.redeem_qr_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_owner uuid;
  v_connected_at timestamptz;
  v_contact jsonb;
begin
  if p_token is null or char_length(p_token) not between 16 and 128 then
    raise exception 'not_allowed';
  end if;

  update public.qr_tokens t
     set redeemed_at = now()
   where t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and t.redeemed_at is null
     and t.expires_at > now()
     and t.user_id <> v_me
     and not private.blocked_either(t.user_id, v_me)
  returning t.user_id into v_owner;

  if v_owner is null then
    raise exception 'not_allowed';
  end if;

  insert into public.connections as c (user_a, user_b, kind, introduced_by)
  values (v_me, v_owner, 'met', null), (v_owner, v_me, 'met', null)
  on conflict (user_a, user_b) do update
    set kind = 'met',
        introduced_by = null,
        -- "Met in person, <date>" is the first scan; an introduced pair meets now.
        created_at = case when c.kind = 'introduced' then now() else c.created_at end;

  insert into public.notifications (user_id, kind, actor_id)
  values (v_owner, 'connected', v_me), (v_me, 'connected', v_owner);

  select c.created_at into v_connected_at
  from public.connections c where c.user_a = v_me and c.user_b = v_owner;

  select jsonb_build_object(
           'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar,
           'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', v_connected_at)
    into v_contact
  from public.profiles p where p.id = v_owner;

  return v_contact;
end;
$$;

-- ---------------------------------------------------------------------------
-- Network and profiles (product rules 3, 5, 11)
-- ---------------------------------------------------------------------------

-- get_network(): everyone I am connected to, and nobody else. Met contacts first, ordered by
-- closeness (closeness_rank 1 is closest; the bloom draws ranks 1 to 8 as petals), then
-- introduced contacts (closeness_rank null, never petals). No bio, no counts, no second hop.
create function public.get_network()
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
             jsonb_build_object(
               'id', n.id,
               'first_name', n.first_name,
               'avatar', n.avatar,
               'tags', to_jsonb(n.tags),
               'kind', n.kind,
               'connected_at', n.connected_at,
               'introduced_by_name', n.introduced_by_name,
               'last_active_at', n.last_active_at,
               'closeness_rank', n.closeness_rank)
             order by (n.kind = 'met') desc, n.closeness_rank, n.connected_at desc, n.id)
    from (
      select x.*,
             case when x.kind = 'met' then
               row_number() over (partition by x.kind order by x.last_active_at desc, x.first_name, x.id)
             end as closeness_rank
      from (
        select p.id, p.first_name, p.avatar, p.tags, c.kind,
               c.created_at as connected_at,
               ip.first_name as introduced_by_name,
               greatest(c.created_at, private.last_shared_activity(v_me, p.id)) as last_active_at
        from public.connections c
        join public.profiles p on p.id = c.user_b
        left join public.profiles ip on ip.id = c.introduced_by
        where c.user_a = v_me
          and not private.blocked_either(v_me, c.user_b)
      ) as x
    ) as n
  ), '[]'::jsonb);
end;
$$;

-- get_profile(contact): one of my contacts. Met: first name, avatar, tags, sentence, met date.
-- Introduced: first name, avatar, tags, who introduced us and our group chat; never the
-- sentence (rule 3). Anyone else, or anyone blocked either way: not_allowed.
create function public.get_profile(p_contact uuid)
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
           'id', p.id,
           'first_name', p.first_name,
           'avatar', p.avatar,
           'tags', to_jsonb(p.tags),
           'kind', c.kind,
           'connected_at', c.created_at,
           'bio', case when c.kind = 'met' then p.bio end,
           'introduced_by_name', case when c.kind = 'introduced' then ip.first_name end,
           'intro_conversation_id', case when c.kind = 'introduced' then (
              select conv.id
              from public.conversations conv
              join public.conversation_members a
                on a.conversation_id = conv.id and a.user_id = v_me and a.left_at is null
              join public.conversation_members b
                on b.conversation_id = conv.id and b.user_id = p.id
              where conv.kind = 'intro'
              order by conv.created_at desc
              limit 1) end)
    into v_result
  from public.connections c
  join public.profiles p on p.id = c.user_b
  left join public.profiles ip on ip.id = c.introduced_by
  where c.user_a = v_me
    and c.user_b = p_contact
    and not private.blocked_either(v_me, p_contact);

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Search (product rules 4, 5, 6, 11)
-- ---------------------------------------------------------------------------

-- search_network(tags, text): who can help with an ask, with or without AI.
--   tags: tags to match exactly (chips the AI picked); may be empty.
--   text: the ask as typed; its words are matched to tags by English stem (see ask_lexemes).
-- Returns:
--   tags:    the tags the ask matched that exist among the people below (the chips).
--   direct:  my contacts (met and introduced) who match, by name, with their tags.
--   through: for each met contact, how many of THEIR met contacts match, as a count only.
--            Second hop paths are met on both hops; they skip me, anyone I am already
--            connected to in any way, and anyone blocked either way with me.
create function public.search_network(p_tags text[] default '{}', p_text text default '')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_wanted text[];
  v_lexemes text[];
  v_direct jsonb;
  v_through jsonb;
  v_tags jsonb;
begin
  if p_text is not null and char_length(p_text) > 500 then
    raise exception 'invalid_input';
  end if;
  v_wanted := private.normalize_tags(coalesce(p_tags, '{}'));
  v_lexemes := private.ask_lexemes(p_text);

  if cardinality(v_wanted) = 0 and cardinality(v_lexemes) = 0 then
    return jsonb_build_object('tags', '[]'::jsonb, 'direct', '[]'::jsonb, 'through', '[]'::jsonb);
  end if;

  with direct as (
    select p.id, p.first_name, p.avatar, p.tags, c.kind,
           ip.first_name as introduced_by_name,
           greatest(c.created_at, private.last_shared_activity(v_me, p.id)) as last_active_at,
           private.tag_hits(p.tags, v_wanted, v_lexemes) as hits
    from public.connections c
    join public.profiles p on p.id = c.user_b
    left join public.profiles ip on ip.id = c.introduced_by
    where c.user_a = v_me
      and not private.blocked_either(v_me, c.user_b)
  ),
  second as (
    select c1.user_b as mutual_id, c2.user_b as person_id,
           private.tag_hits(p.tags, v_wanted, v_lexemes) as hits
    from public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.kind = 'met'
    join public.profiles p on p.id = c2.user_b
    where c1.user_a = v_me
      and c1.kind = 'met'
      and c2.user_b <> v_me
      and not private.blocked_either(v_me, c1.user_b)
      and not private.blocked_either(v_me, c2.user_b)
      and not exists (
        select 1 from public.connections mine
        where mine.user_a = v_me and mine.user_b = c2.user_b
      )
  ),
  direct_hits as (
    select d.id, d.first_name, d.avatar, d.tags, d.kind, d.introduced_by_name, d.last_active_at, d.hits
    from direct d
    where cardinality(d.hits) > 0
    order by cardinality(d.hits) desc, (d.kind = 'met') desc, d.last_active_at desc, d.id
    limit 50
  ),
  through_counts as (
    select g.mutual_id, count(distinct g.person_id) as n
    from second g
    where cardinality(g.hits) > 0
    group by g.mutual_id
  ),
  matched_tags as (
    select distinct unnest(d.hits) as tag from direct d
    union
    select distinct unnest(g.hits) from second g
  )
  select
    (select coalesce(jsonb_agg(mt.tag order by mt.tag), '[]'::jsonb) from matched_tags mt),
    (select coalesce(jsonb_agg(
              jsonb_build_object(
                'id', d.id, 'first_name', d.first_name, 'avatar', d.avatar,
                'tags', to_jsonb(d.tags), 'kind', d.kind,
                'introduced_by_name', d.introduced_by_name,
                'matched_tags', to_jsonb(d.hits))
              order by cardinality(d.hits) desc, (d.kind = 'met') desc, d.last_active_at desc, d.id),
            '[]'::jsonb)
       from direct_hits d),
    (select coalesce(jsonb_agg(
              jsonb_build_object('mutual', private.person(tc.mutual_id), 'count', tc.n)
              order by tc.n desc, mp.first_name, tc.mutual_id),
            '[]'::jsonb)
       from (select t.mutual_id, t.n from through_counts t order by t.n desc, t.mutual_id limit 20) tc
       join public.profiles mp on mp.id = tc.mutual_id)
    into v_tags, v_direct, v_through;

  return jsonb_build_object('tags', v_tags, 'direct', v_direct, 'through', v_through);
end;
$$;

-- ai_network_tags(user): every tag held by someone within two hops of the user (direct
-- contacts, and met-of-met people), for the `ai` Edge Function's tags_from_ask.
-- This is the one function the app cannot call: execute is granted to service_role only, so
-- the client never receives the list, only the subset the AI matched. It takes a user id
-- because its caller is the Edge Function (service role), which takes that id from the
-- caller's verified JWT; it never says who the database caller is.
create function public.ai_network_tags(p_user uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select c.user_b as id
    from public.connections c
    where c.user_a = p_user
      and not private.blocked_either(p_user, c.user_b)
    union
    select c2.user_b
    from public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.kind = 'met'
    where c1.user_a = p_user
      and c1.kind = 'met'
      and c2.user_b <> p_user
      and not private.blocked_either(p_user, c1.user_b)
      and not private.blocked_either(p_user, c2.user_b)
  )
  select coalesce((array_agg(distinct t.tag order by t.tag))[1:500], '{}')
  from people pe
  join public.profiles p on p.id = pe.id
  cross join lateral unnest(p.tags) as t(tag);
$$;

-- ai_allow_call(user, action): the `ai` Edge Function asks this before every model call.
-- true: the call may go ahead, and is counted. false: answer "unavailable", not counted.
-- At most 60 calls per person per rolling hour, over all actions (private.ai_calls).
-- Every action needs a profile row except tags_from_bio, which onboarding calls before the
-- profile exists (step 3 suggests tags from the sentence; the profile is written on Finish).
-- Service role only, like ai_network_tags, and for the same reason: the id comes from the
-- caller's verified JWT inside the Edge Function.
create function public.ai_allow_call(p_user uuid, p_action text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  if p_user is null
     or not exists (select 1 from auth.users u where u.id = p_user)
     or (p_action is distinct from 'tags_from_bio'
         and not exists (select 1 from public.profiles p where p.id = p_user)) then
    return false;
  end if;

  -- One call at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:ai:' || p_user::text, 0));
  delete from private.ai_calls a
   where a.user_id = p_user and a.called_at <= now() - interval '1 hour';
  select count(*) into v_recent from private.ai_calls a where a.user_id = p_user;
  if v_recent >= 60 then
    return false;
  end if;
  insert into private.ai_calls (user_id) values (p_user);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- First-time tips (stored per account)
-- ---------------------------------------------------------------------------

-- get_tips(): the tips I have dismissed, from 'network', 'meet', 'inbox'.
create function public.get_tips()
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  return coalesce((
    select array_agg(d.tip order by d.tip)
    from public.tip_dismissals d
    where d.user_id = v_me
  ), '{}');
end;
$$;

-- dismiss_tips(tips): "Got it" passes one tip, "Skip all" passes all three. Returns the
-- dismissed set. Unknown tips: invalid_input.
create function public.dismiss_tips(p_tips text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_tips is null or cardinality(p_tips) not between 1 and 3
     or exists (select 1 from unnest(p_tips) as t where t is null or t not in ('network', 'meet', 'inbox')) then
    raise exception 'invalid_input';
  end if;

  insert into public.tip_dismissals (user_id, tip)
  select distinct v_me, t from unnest(p_tips) as t
  on conflict (user_id, tip) do nothing;

  return coalesce((
    select array_agg(d.tip order by d.tip)
    from public.tip_dismissals d
    where d.user_id = v_me
  ), '{}');
end;
$$;
