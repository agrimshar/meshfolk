-- Something to wear: a second small mark beside the eight monsters, so that two people in one
-- network rarely look the same.
--
-- 1. profiles.wears   0 is nothing, 1 to 9 is a thing drawn over the monster (the list and the
--                     drawings are the app's: assets/monsters/wears.ts). Its own column, because
--                     version 1 reads avatar as 0 to 7. Whoever is here already wears nothing until
--                     they pick something.
-- 2. My own           update_profile() takes p_wears; a new account gets a thing from its id, as it
--                     gets its face.
-- 3. Others           wherever an answer holds avatar it now holds wears. After a block both stay as
--                     they were at that moment (private.block_views): a new thing says that somebody
--                     is still here.
--
-- Written in full from what they were. No function loses a field or an argument.

-- ===========================================================================================
-- 1. The columns
-- ===========================================================================================

alter table public.profiles
  add column wears smallint not null default 0 check (wears between 0 and 9);

-- Who was blocked before today wore nothing at that moment: nobody did.
alter table private.block_views
  add column wears smallint not null default 0;

-- ===========================================================================================
-- 2. My own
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

create or replace function private.my_profile(p_me uuid)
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

-- With one more argument it is another function to Postgres, and two of the same name would leave a
-- call without p_wears open to both.
drop function public.update_profile(text, text, text[], integer, boolean, boolean);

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

create or replace function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
begin
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:export:' || v_me::text, 0));
  delete from private.export_calls e
   where e.user_id = v_me and e.called_at <= now() - interval '24 hours';
  if (select count(*) from private.export_calls e where e.user_id = v_me) >= 5 then
    raise exception 'rate_limited';
  end if;
  insert into private.export_calls (user_id) values (v_me);

  return jsonb_build_object(
    'exported_at', now(),
    'profile', (
      select jsonb_build_object(
               'email', u.email, 'first_name', p.first_name, 'sentence', p.bio,
               'tags', to_jsonb(p.tags), 'avatar', p.avatar, 'wears', p.wears,
               'joined_at', p.created_at,
               'updated_at', p.updated_at, 'adult_confirmed_at', p.adult_confirmed_at)
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.id = v_me),
    -- As get_network() shows them to me.
    'connections', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'first_name', p.first_name, 'kind', c.kind, 'connected_at', c.created_at,
                 'introduced_by', ip.first_name,
                 'note', (
                   select jsonb_build_object('text', k.body, 'written_at', k.updated_at)
                   from public.connection_notes k
                   where k.owner_id = v_me and k.contact_id = c.user_b),
                 'meetings', (
                   select coalesce(jsonb_agg(jsonb_build_object('met_at', m.met_at, 'how', m.how)
                                             order by m.met_at), '[]'::jsonb)
                   from public.meetings m
                   where m.user_low = least(v_me, c.user_b) and m.user_high = greatest(v_me, c.user_b)))
               order by c.created_at, p.id), '[]'::jsonb)
      from public.connections c
      join public.profiles p on p.id = c.user_b
      left join public.profiles ip on ip.id = c.introduced_by
      where c.user_a = v_me and not private.blocked_either(v_me, c.user_b)),
    -- My asks through a code I opened as a link, as my_link_ask() shows the latest: a name comes
    -- with the yes.
    'link_asks', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'asked_at', l.asked_at, 'status', a.ask ->> 'status',
                 'first_name', a.ask -> 'contact' ->> 'first_name')
               order by l.asked_at, l.id), '[]'::jsonb)
      from public.link_claims l
      cross join lateral (select private.link_ask_view(v_me, l.owner_id, l.state, l.asked_at) as ask) a
      where l.asked_by = v_me and l.asked_at > now() - interval '7 days'),
    -- The status and the introduced person come from request_items(), which masks both for the
    -- requester. It leaves out people I blocked myself; my own words to them are still here.
    'asks', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'asked', p.first_name, 'message', r.message, 'tags', to_jsonb(r.tags),
                 'asked_at', r.created_at,
                 'status', coalesce(i.item ->> 'status',
                                    case when r.status in ('accepted', 'helped') then 'accepted' else 'closed' end),
                 'helped', r.status = 'helped',
                 'introduced_to', i.item -> 'target' ->> 'first_name')
               order by r.created_at, r.id), '[]'::jsonb)
      from public.intro_requests r
      join public.profiles p on p.id = r.mutual_id
      left join private.request_items(v_me) i
        on i.item ->> 'id' = r.id::text and i.item ->> 'role' = 'requester'
      where r.requester_id = v_me),
    'vouches', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'for', rp.first_name, 'to', tp.first_name, 'note', t.vouch_note,
                 'vouched_at', t.created_at)
               order by t.created_at, t.pick), '[]'::jsonb)
      from public.intro_targets t
      join public.intro_requests r on r.id = t.request_id
      join public.profiles rp on rp.id = r.requester_id
      join public.profiles tp on tp.id = t.target_id
      where r.mutual_id = v_me),
    'introductions', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'people', (
                   select coalesce(jsonb_agg(jsonb_build_object('first_name', p.first_name, 'note', s.note)
                                             order by s.side), '[]'::jsonb)
                   from public.introduction_sides s
                   join public.profiles p on p.id = s.person_id
                   where s.introduction_id = i.id),
                 'made_at', i.created_at,
                 'status', case
                             when i.opened_at is not null then 'opened'
                             when now() < i.created_at + private.request_ttl() then 'waiting'
                             else 'closed'
                           end)
               order by i.created_at, i.id), '[]'::jsonb)
      from public.introductions i
      where i.introducer_id = v_me),
    'introduced', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'by', p.first_name, 'offered_at', i.created_at,
                 'answer', case s.answer when true then 'yes' when false then 'no' end,
                 'answered_at', s.answered_at,
                 'introduced_to', (
                   select op.first_name
                   from public.introduction_sides o
                   join public.profiles op on op.id = o.person_id
                   where o.introduction_id = i.id and o.person_id <> v_me and i.opened_at is not null))
               order by i.created_at, i.id), '[]'::jsonb)
      from public.introduction_sides s
      join public.introductions i on i.id = s.introduction_id
      join public.profiles p on p.id = i.introducer_id
      where s.person_id = v_me and s.delivered),
    'kept_asks', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'message', k.message, 'tags', to_jsonb(k.tags), 'kept_at', k.created_at,
                 'closes_at', k.created_at + private.keep_ttl(),
                 'found', (
                   select coalesce(jsonb_agg(jsonb_build_object('first_name', p.first_name, 'told_at', f.told_at)
                                             order by f.told_at, f.id), '[]'::jsonb)
                   from public.kept_ask_finds f
                   join public.profiles p on p.id = f.contact_id
                   where f.ask_id = k.id and f.told_at is not null
                     and not private.blocked_either(v_me, f.contact_id)))
               order by k.created_at, k.id), '[]'::jsonb)
      from public.kept_asks k
      where k.user_id = v_me and k.created_at > now() - private.keep_ttl()),
    'closed_steps', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'closed_at', d.dismissed_at)
                                order by d.dismissed_at, d.kind, d.ref), '[]'::jsonb)
      from public.step_dismissals d
      where d.user_id = v_me),
    'messages', (
      select coalesce(jsonb_agg(
               jsonb_build_object('chat_with', n.names, 'body', m.body, 'sent_at', m.created_at)
               order by m.id), '[]'::jsonb)
      from public.messages m
      join (select cm.conversation_id, private.chat_names(v_me, cm.conversation_id) as names
            from public.conversation_members cm
            where cm.user_id = v_me) n on n.conversation_id = m.conversation_id
      where m.sender_id = v_me and m.kind = 'text'),
    'blocked', (
      select coalesce(jsonb_agg(
               jsonb_build_object('first_name', p.first_name, 'blocked_at', b.created_at)
               order by b.created_at, p.id), '[]'::jsonb)
      from public.blocks b
      join public.profiles p on p.id = b.blocked_id
      where b.blocker_id = v_me),
    'settings', (
      select jsonb_build_object(
               'ai_enabled', p.ai_enabled,
               'tour_done_at', p.tour_done_at,
               'time_zone', p.time_zone,
               'notifications', public.get_notification_settings(),
               'muted_chats', (
                 select coalesce(jsonb_agg(private.chat_names(v_me, cm.conversation_id)
                                           order by cm.joined_at, cm.conversation_id), '[]'::jsonb)
                 from public.conversation_members cm
                 where cm.user_id = v_me and cm.muted and cm.left_at is null))
      from public.profiles p
      where p.id = v_me)
  );
end;
$$;

-- ===========================================================================================
-- 3. Others
-- ===========================================================================================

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

create or replace function private.freeze_view(p_viewer uuid, p_person uuid, p_since timestamptz)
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

create or replace function private.contact_card(p_me uuid, p_other uuid)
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

create or replace function public.get_network()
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
               'wears', n.wears,
               'tags', to_jsonb(n.tags),
               'kind', n.kind,
               'connected_at', n.connected_at,
               'introduced_by_name', n.introduced_by_name,
               'last_active_at', n.last_active_at,
               'closeness_rank', n.closeness_rank,
               'note', (select k.body from public.connection_notes k
                        where k.owner_id = v_me and k.contact_id = n.id))
             order by (n.kind = 'met') desc, n.closeness_rank, n.connected_at desc, n.id)
    from (
      select p.id, p.first_name, p.avatar, p.wears, p.tags, c.kind,
             c.created_at as connected_at,
             ip.first_name as introduced_by_name,
             c.last_activity_at as last_active_at,
             case when c.kind = 'met' then
               row_number() over (partition by c.kind order by c.last_activity_at desc, p.first_name, p.id)
             end as closeness_rank
      from public.connections c
      join public.profiles p on p.id = c.user_b
      left join public.profiles ip on ip.id = c.introduced_by
      where c.user_a = v_me
        and not exists (select 1 from public.blocks b where b.blocker_id = v_me and b.blocked_id = c.user_b)
        and not exists (select 1 from public.blocks b where b.blocker_id = c.user_b and b.blocked_id = v_me)
    ) as n
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_profile(p_contact uuid)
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
           'wears', p.wears,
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
              limit 1) end,
           'can_introduce', private.met_both(v_me, p.id),
           'note', k.body)
    into v_result
  from public.connections c
  join public.profiles p on p.id = c.user_b
  left join public.profiles ip on ip.id = c.introduced_by
  left join public.connection_notes k on k.owner_id = v_me and k.contact_id = c.user_b
  where c.user_a = v_me
    and c.user_b = p_contact
    and not private.blocked_either(v_me, p_contact);

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

create or replace function public.search_network(p_tags text[] default '{}', p_text text default '')
returns jsonb
language plpgsql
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
                 'id', p.id, 'first_name', p.first_name, 'avatar', p.avatar, 'wears', p.wears,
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

create or replace function public.get_vouch_candidates(p_request uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_requester uuid;
  v_tags text[];
  v_lexemes text[];
begin
  select r.requester_id, r.tags, private.ask_lexemes(r.message)
    into v_requester, v_tags, v_lexemes
  from public.intro_requests r
  where r.id = p_request
    and r.mutual_id = v_me
    and (r.status = 'pending_vouch' or r.vouched_at is not null)
    and now() < r.created_at + private.answer_ttl()
    and (select count(*) from public.intro_targets t where t.request_id = r.id) < 3
    and not exists (select 1 from public.blocks b
                    where b.blocker_id = v_me and b.blocked_id = r.requester_id);
  if v_requester is null then
    perform private.refuse_answer(v_me, p_request, true);
  end if;

  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', x.id, 'first_name', x.first_name, 'avatar', x.avatar, 'wears', x.wears,
               'tags', to_jsonb(x.tags), 'matched_tags', to_jsonb(x.hits),
               'match', cardinality(x.hits) > 0, 'note', x.note)
             order by x.exact desc, cardinality(x.hits) desc, x.last_activity_at desc, x.id)
    from (
      select p.id, p.first_name, p.avatar, p.wears, p.tags, c.last_activity_at, k.body as note,
             private.tag_hits(p.tags, v_tags, v_lexemes) as hits,
             (select count(*) from unnest(p.tags) as u(tag) where u.tag = any (v_tags)) as exact
      from public.connections c
      join public.profiles p on p.id = c.user_b
      left join public.connection_notes k on k.owner_id = c.user_a and k.contact_id = c.user_b
      where c.user_a = v_me
        and c.kind = 'met'
        and c.user_b <> v_requester
        and not private.blocked_either(v_me, c.user_b)
        and not exists (select 1 from public.intro_targets t
                        where t.request_id = p_request and t.target_id = c.user_b)
    ) as x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_link_asks()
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
           'person', jsonb_build_object('first_name', a.item -> 'first_name', 'avatar', a.item -> 'avatar',
                                        'wears', a.item -> 'wears'))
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

create or replace function public.get_chats(p_before timestamptz default null, p_limit integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_silent uuid[];
  v_since timestamptz[];
begin
  if p_limit not between 1 and 100 then
    raise exception 'invalid_input';
  end if;

  -- Whose messages, and lines about whom, a block hides from me, and from when: all of them when
  -- the block is mine.
  select array_agg(b.id), array_agg(b.since) into v_silent, v_since
  from (
    select x.id, min(x.since) as since
    from (
      select b.blocked_id as id, '-infinity'::timestamptz as since from public.blocks b where b.blocker_id = v_me
      union all
      select b.blocker_id, b.created_at from public.blocks b where b.blocked_id = v_me
    ) as x
    group by x.id
  ) as b;

  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', x.id,
               'kind', x.kind,
               'created_at', x.created_at,
               'members', (
                 select coalesce(jsonb_agg(
                          jsonb_build_object(
                            'id', p.id, 'first_name', n.first_name,
                            'avatar', coalesce(v.avatar, p.avatar), 'wears', coalesce(v.wears, p.wears),
                            'role', om.role,
                            'left', coalesce(om.left_at <= coalesce(v.since, 'infinity'), false))
                          order by om.joined_at, n.first_name, p.id), '[]'::jsonb)
                 from public.conversation_members om
                 join public.profiles p on p.id = om.user_id
                 left join private.block_views v on v.viewer_id = v_me and v.person_id = p.id
                 cross join lateral (select coalesce(v.first_name, p.first_name) as first_name) as n
                 where om.conversation_id = x.id and om.user_id <> v_me),
               'last_message', case when x.last_id is null then null else jsonb_build_object(
                   'id', x.last_id,
                   'sender_id', x.last_sender,
                   'sender_first_name', private.person(x.last_sender) ->> 'first_name',
                   'kind', x.last_kind,
                   'preview', left(x.last_body, 160),
                   'created_at', x.last_at) end,
               'unread', exists (
                 select 1
                 from (
                   select y.id, y.conversation_id, y.sender_id, y.created_at
                   from public.messages y
                   where y.conversation_id = x.id
                     -- My ask, copied into our chat by "I can help", is news to me although it
                     -- stands in my name.
                     and (y.sender_id is distinct from v_me or (y.kind = 'intro' and x.kind = 'direct'))
                     and y.created_at > x.unread_from
                     and (y.created_at < v_since[array_position(v_silent, coalesce(y.sender_id, y.about_id))]) is not false
                     and not exists (select 1 from private.hidden_messages h
                                     where h.message_id = y.id and h.user_id = v_me offset 0)
                   offset 0
                 ) as m
                 where private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)),
               'muted', x.muted)
             order by x.sort_at desc, x.id)
    from (
      select c.id, c.kind, c.created_at, me.muted,
             greatest(me.read_at, me.hidden_before, '-infinity'::timestamptz) as unread_from,
             lm.id as last_id, lm.sender_id as last_sender, lm.kind as last_kind,
             lm.body as last_body, lm.created_at as last_at,
             coalesce(lm.created_at, c.created_at) as sort_at
      from public.conversation_members me
      join public.conversations c on c.id = me.conversation_id
      left join lateral (
        select m.id, m.sender_id, m.kind, m.body, m.created_at
        from (
          select y.id, y.conversation_id, y.sender_id, y.kind, y.body, y.created_at
          from public.messages y
          where y.conversation_id = c.id
            and (y.created_at < v_since[array_position(v_silent, coalesce(y.sender_id, y.about_id))]) is not false
            and not exists (select 1 from private.hidden_messages h
                            where h.message_id = y.id and h.user_id = v_me offset 0)
          -- "offset 0" keeps this a step of its own: the messages come newest first, and the
          -- checks below stop at the first that passes. In one step with them (or with a second
          -- "order by" outside) the planner may check every message of the chat, then sort.
          order by y.id desc
          offset 0
        ) as m
        where m.created_at > coalesce(me.hidden_before, '-infinity'::timestamptz)
          and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at)
        limit 1
      ) as lm on true
      where me.user_id = v_me
        and me.left_at is null
        and me.removed_at is null
        and (c.kind = 'intro' or lm.id is not null)
        and (p_before is null or coalesce(lm.created_at, c.created_at) < p_before)
        and exists (
          select 1 from public.conversation_members om
          where om.conversation_id = c.id and om.user_id <> v_me)
      order by sort_at desc
      fetch first (coalesce(p_limit, 2147483647)) rows with ties
    ) as x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_chat(p_conversation uuid)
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
           'id', c.id,
           'kind', c.kind,
           'created_at', c.created_at,
           'can_send', me.left_at is null
                       and (c.kind = 'intro' or private.can_send_direct(c.id, v_me)),
           'me', jsonb_build_object(
                   'role', me.role, 'read_at', me.read_at,
                   'muted', me.muted, 'left_at', me.left_at),
           'members', (
             select coalesce(jsonb_agg(
                      jsonb_build_object(
                        'id', om.user_id,
                        'first_name', s.person ->> 'first_name',
                        'avatar', s.person -> 'avatar',
                        'wears', s.person -> 'wears',
                        'role', om.role,
                        'joined_at', om.joined_at,
                        -- Not what came after I left, nor after a block between us.
                        'left_at', case when om.left_at <= least(me.left_at, v.since, 'infinity')
                                        then om.left_at end,
                        'read_at', case when me.left_at is null
                                        then private.read_at_seen(c.id, v_me, om.user_id, om.read_at) end,
                        'kind', mc.kind,
                        'introduced_by_name', case when mc.kind = 'introduced'
                                                   then private.person(mc.introduced_by) ->> 'first_name' end)
                      order by om.joined_at, s.person ->> 'first_name', om.user_id), '[]'::jsonb)
             from public.conversation_members om
             cross join lateral (select private.person(om.user_id) as person) as s
             left join private.block_views v on v.viewer_id = v_me and v.person_id = om.user_id
             left join public.connections mc on mc.user_a = v_me and mc.user_b = om.user_id
             where om.conversation_id = c.id
               and om.user_id <> v_me
               and (me.left_at is null or om.joined_at <= me.left_at)))
    into v_result
  from public.conversations c
  join public.conversation_members me on me.conversation_id = c.id and me.user_id = v_me
  where c.id = p_conversation
    and exists (
      select 1 from public.conversation_members om
      where om.conversation_id = c.id and om.user_id <> v_me);

  if v_result is null then
    raise exception 'not_allowed';
  end if;
  return v_result;
end;
$$;

-- ===========================================================================================
-- 4. Who may call
-- ===========================================================================================

revoke all on function
  private.default_wears(uuid),
  public.update_profile(text, text, text[], integer, boolean, boolean, integer)
from public, anon, authenticated, service_role;

grant execute on function
  public.update_profile(text, text, text[], integer, boolean, boolean, integer)
to authenticated;
