-- One person as another sees them, blocks, and my own profile.
--
-- 1. Between two people: one thing at a time, and what stands between them.
-- 2. How a person is named in an answer.
-- 3. Blocks.
-- 4. My profile and my choices.

-- ===========================================================================================
-- 1. Between two people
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

-- Nobody blocks, removes, meets or deletes any of these pairs until the transaction ends. Always
-- in one order, and always before a request row is locked. False when one of them is gone.
create function private.hold_pairs(p_a uuid[], p_b uuid[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair record;
begin
  for v_pair in
    select distinct least(x.a, x.b) as low, greatest(x.a, x.b) as high
    from unnest(p_a, p_b) as x (a, b)
    order by 1, 2
  loop
    if not private.lock_pair(v_pair.low, v_pair.high) then
      return false;
    end if;
  end loop;

  perform 1
  from (select x.a, x.b from unnest(p_a, p_b) as x (a, b)
        union
        select x.b, x.a from unnest(p_a, p_b) as x (a, b)) as p
  join public.connections c on c.user_a = p.a and c.user_b = p.b
  order by c.user_a, c.user_b
  for key share of c;
  return true;
end;
$$;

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

-- ===========================================================================================
-- 2. How a person is named
-- ===========================================================================================
-- After a block each of the two sees the other as they were at that moment (private.block_views), so
-- an answer that can name somebody with a block between us takes them from private.person(). A contact
-- never has one: a list of contacts reads profiles itself.

-- {id, first_name, avatar, wears} as the signed-in caller may see them: the way to name a person in
-- any answer. Runs inside the security definer functions.
create or replace function private.person(p_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id,
           'first_name', coalesce(v.first_name, p.first_name),
           'avatar', coalesce(v.avatar, p.avatar),
           'wears', coalesce(v.wears, p.wears))
  from public.profiles p
  left join private.block_views v on v.viewer_id = (select auth.uid()) and v.person_id = p.id
  where p.id = p_id;
$$;

-- As a list shows them to p_me: null once their account is gone, or while I block them.
create function private.person_for(p_me uuid, p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.person(p_id)
  where not exists (select 1 from public.blocks b where b.blocker_id = p_me and b.blocked_id = p_id);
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
           'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar, 'wears', p.wears,
           'bio', p.bio, 'tags', to_jsonb(p.tags), 'connected_at', c.created_at)
  from public.connections c
  join public.profiles p on p.id = c.user_b
  where c.user_a = p_me and c.user_b = p_other and c.kind = 'met';
$$;

-- ===========================================================================================
-- 3. Blocks
-- ===========================================================================================

-- What p_viewer sees of p_person from p_since on. Kept as it is when there is one already: the
-- second of two blocks must not show what the first one hides.
create function private.freeze_view(p_viewer uuid, p_person uuid, p_since timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.block_views (viewer_id, person_id, first_name, avatar, wears, since, read_at)
  select p_viewer, p.id, p.first_name, p.avatar, p.wears, p_since, (
           select coalesce(jsonb_object_agg(them.conversation_id::text, least(them.read_at, p_since)), '{}')
           from public.conversation_members me
           join public.conversation_members them
             on them.conversation_id = me.conversation_id and them.user_id = p.id
           where me.user_id = p_viewer and them.read_at is not null)
  from public.profiles p
  where p.id = p_person
  on conflict (viewer_id, person_id) do nothing;
$$;

create function private.blocks_freeze_views()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.freeze_view(new.blocker_id, new.blocked_id, new.created_at);
  perform private.freeze_view(new.blocked_id, new.blocker_id, new.created_at);
  return null;
end;
$$;

create function private.blocks_thaw_views()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two people who unblock each other at the same moment: the second one ends it.
  perform pg_advisory_xact_lock(hashtextextended(
    'meshfolk:thaw:' || least(old.blocker_id, old.blocked_id)::text
                     || ':' || greatest(old.blocker_id, old.blocked_id)::text, 0));
  if private.blocked_either(old.blocker_id, old.blocked_id) then
    return null;
  end if;
  delete from private.block_views v
   where (v.viewer_id = old.blocker_id and v.person_id = old.blocked_id)
      or (v.viewer_id = old.blocked_id and v.person_id = old.blocker_id);
  -- A name that changed meanwhile goes into the lines that waited for this (private.lines_naming).
  update public.messages m
     set body = p.first_name || l.rest
    from public.profiles p
    cross join lateral private.lines_naming(p.id) as l
   where p.id in (old.blocker_id, old.blocked_id)
     and m.id = l.message_id
     and m.body <> p.first_name || l.rest;
  return null;
end;
$$;

create trigger blocks_freeze_views
  after insert on public.blocks
  for each row execute function private.blocks_freeze_views();
create trigger blocks_thaw_views
  after delete on public.blocks
  for each row execute function private.blocks_thaw_views();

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

-- The block itself, without the limit of block_user(). When I block a person who was picked for me and
-- has not answered, their card stays as it is until its time is over: a card that closes at that moment
-- is what nothing but a block does. A yes leads nowhere (respond_to_intro). Somebody who deletes their
-- account at this moment is gone when it goes on, and that is a success, as for anyone who does not
-- exist.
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
    perform private.close_target(v_row.request_id, v_row.target_id, 'blocked', p_me);
  end loop;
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

-- My block ends. Connections are not restored, they need a new scan; messages sent during the block
-- stay hidden for good. block_user() remembers it for 24 hours.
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

-- People I blocked, newest first.
create or replace function public.get_blocked()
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
    select jsonb_agg(private.person(b.blocked_id) || jsonb_build_object('blocked_at', b.created_at)
                     order by b.created_at desc, b.blocked_id)
    from public.blocks b
    where b.blocker_id = v_me
  ), '[]'::jsonb);
end;
$$;

-- ===========================================================================================
-- 4. My profile and my choices
-- ===========================================================================================

-- The thing a new account gets when it does not say. Never "nothing"; another byte of the same hash
-- as private.default_avatar(), so that a face does not always come with the same thing. Nobody else's
-- picture is looked at: when an account is made the server knows of nobody who stands beside it, and
-- the claim of a scanned code says nothing about whose code it was.
create function private.default_wears(p_id uuid)
returns smallint
language sql
immutable
set search_path = ''
as $$ select (1 + get_byte(sha256(uuid_send(p_id)), 1) % 9)::smallint $$;

-- My own profile as the app gets it (MyProfile). One shape for every function that returns it.
create function private.my_profile(p_me uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'first_name', p.first_name, 'bio', p.bio, 'tags', to_jsonb(p.tags),
           'avatar', p.avatar, 'wears', p.wears, 'created_at', p.created_at, 'updated_at', p.updated_at,
           'tour_done_at', p.tour_done_at, 'ai_enabled', p.ai_enabled,
           'adult_confirmed_at', p.adult_confirmed_at)
  from public.profiles p
  where p.id = p_me;
$$;

-- null while onboarding is not finished; `unauthenticated` when the account is gone.
create or replace function public.get_my_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return private.my_profile(private.require_user());
end;
$$;

-- Creates my profile at the end of onboarding, or changes it. A null argument keeps the value; ''
-- clears the sentence and '{}' the tags. A new account gets a face and a thing to wear from its id
-- when it does not say.
--   Both texts are cleaned first. A first name that is not the one I have passes name_ok(); one from
-- before this rule stays until its owner changes it. Another first name also goes into the lines of my
-- group chats that hold it (private.lines_naming), and the 4th change in 30 days is rate_limited:
-- nothing is changed then.
--   p_adult true records the time once; it never moves. false is refused: there is no "no" to record.
--   Builds of version 1 call it without the last three arguments. Two functions of one name would
-- leave such a call open to both, so the old one goes.
drop function public.update_profile(text, text, text[], integer);
create function public.update_profile(
  p_first_name text default null, p_bio text default null, p_tags text[] default null,
  p_avatar integer default null, p_ai_enabled boolean default null, p_adult boolean default null,
  p_wears integer default null)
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
  if p_avatar not between 0 and 7 or p_wears not between 0 and 9 then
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
           wears = coalesce(p_wears::smallint, p.wears),
           ai_enabled = coalesce(p_ai_enabled, p.ai_enabled),
           adult_confirmed_at = coalesce(p.adult_confirmed_at, case when p_adult then now() end),
           updated_at = now()
     where p.id = v_me;
  else
    if v_first_name is null then
      raise exception 'invalid_input';
    end if;
    insert into public.profiles (id, first_name, bio, tags, avatar, wears, ai_enabled, adult_confirmed_at)
    values (v_me, v_first_name, v_bio, coalesce(v_tags, '{}'),
            coalesce(p_avatar::smallint, private.default_avatar(v_me)),
            -- Whoever picked a face with a version that knows no things wears nothing: they would
            -- not know that others see one.
            coalesce(p_wears::smallint, case when p_avatar is null then private.default_wears(v_me) else 0 end),
            p_ai_enabled, case when p_adult then now() end)
    on conflict (id) do nothing;
  end if;

  return private.my_profile(v_me);
end;
$$;

-- set_ai_enabled(on): my AI choice, any time after onboarding. Returns my profile.
create function public.set_ai_enabled(p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if p_on is null then
    raise exception 'invalid_input';
  end if;
  update public.profiles p set ai_enabled = p_on, updated_at = now() where p.id = v_me;
  return private.my_profile(v_me);
end;
$$;

-- The app says which time zone the phone is in: an IANA name ("Europe/Berlin").
create function public.set_time_zone(p_zone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  if p_zone is null or char_length(p_zone) > 64 or p_zone !~ '^[A-Za-z]{2,}([/_+-][A-Za-z0-9]+)*$' then
    raise exception 'invalid_input';
  end if;
  begin
    perform now() at time zone p_zone;
  exception when invalid_parameter_value then
    raise exception 'invalid_input';
  end;
  update public.profiles p set time_zone = p_zone where p.id = v_me and p.time_zone <> p_zone;
end;
$$;

revoke all on function
  private.lock_pair(uuid, uuid),
  private.hold_pairs(uuid[], uuid[]),
  private.person_for(uuid, uuid),
  private.contact_card(uuid, uuid),
  private.freeze_view(uuid, uuid, timestamptz),
  private.blocks_freeze_views(),
  private.blocks_thaw_views(),
  private.knows_of(uuid, uuid),
  private.block_person(uuid, uuid),
  private.default_wears(uuid),
  private.my_profile(uuid),
  public.update_profile(text, text, text[], integer, boolean, boolean, integer),
  public.set_ai_enabled(boolean),
  public.set_time_zone(text)
from public, anon, authenticated, service_role;

grant execute on function
  public.update_profile(text, text, text[], integer, boolean, boolean, integer),
  public.set_ai_enabled(boolean),
  public.set_time_zone(text)
to authenticated;
