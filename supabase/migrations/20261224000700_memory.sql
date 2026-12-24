-- Remember people: one private line about each person, the days two people met, and their story.
--
-- 1. connection_notes, set_note()       my own line about a contact. Only I can read it.
-- 2. meetings, connect_in_person(), redeem_qr_token()
--                                       the days two people met; scanning someone I know records one.
-- 3. get_story()                        the dated facts two people share.
-- 4. My line where I read about people: get_profile, get_network, get_vouch_candidates and
--    export_my_data.
--
-- Written in full here: redeem_qr_token, connect_in_person (it takes how they met now) and
-- get_profile. In six functions that other migrations own, only the words that change are
-- replaced, in whatever the function is by now, and the migration stops when it cannot find them:
-- answer_link_ask, bump_confirm, bump_view, get_network, get_vouch_candidates, export_my_data.

-- ===========================================================================================
-- 1. One private line
-- ===========================================================================================

-- "Where did you meet, and what did you talk about?" owner_id wrote it about contact_id.
-- Functions only: RLS on, no policy, no grant, not even for the service role. No trigger, no
-- notification and no word filter reads it, and no error may carry it.
--   It hangs on the owner's own connection row, so it goes with that row: a removal by the owner,
-- a removal both ways, a block, or either account. An introduced contact who becomes met keeps
-- the row, and with it the line.
create table public.connection_notes (
  owner_id uuid not null,
  contact_id uuid not null,
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, contact_id),
  constraint connection_notes_connection_fkey foreign key (owner_id, contact_id)
    references public.connections (user_a, user_b) on delete cascade,
  constraint connection_notes_body_check check (char_length(body) between 1 and 280)
);
-- The planner keeps sample values of every column, also after their rows are gone. Not of this one.
alter table public.connection_notes alter column body set statistics 0;

alter table public.connection_notes enable row level security;
revoke all on public.connection_notes from public, anon, authenticated, service_role;

-- set_note(contact, text): my line about someone in my network, up to 280 characters. Spaces and
-- line breaks become one space, as in my own sentence. Empty or null deletes it. Returns the line
-- as it is kept now, or null. Someone who is not in my network: not_allowed. Too long:
-- invalid_input, before the table is touched, because a failed check would write the line to the
-- server's log.
create function public.set_note(p_contact uuid, p_body text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_body text := nullif(regexp_replace(private.trim_space(coalesce(p_body, '')), '[[:space:]]+', ' ', 'g'), '');
begin
  -- Held until the end, so a removal or a block at the same moment takes the line with it.
  perform 1 from public.connections c
   where c.user_a = v_me and c.user_b = p_contact
     for key share;
  if not found then
    raise exception 'not_allowed';
  end if;
  if char_length(v_body) > 280 then
    raise exception 'invalid_input';
  end if;

  if v_body is null then
    delete from public.connection_notes k where k.owner_id = v_me and k.contact_id = p_contact;
  else
    insert into public.connection_notes as k (owner_id, contact_id, body)
    values (v_me, p_contact, v_body)
    on conflict (owner_id, contact_id) do update
      set body = excluded.body, updated_at = excluded.updated_at;
  end if;
  return v_body;
end;
$$;

-- ===========================================================================================
-- 2. The days two people met
-- ===========================================================================================

-- One row for each time a pair met, the first time included. Both people know every one of them.
-- how: null for a first meeting from before this table, which did not say.
--   Kept for as long as one of the two still has the other in their network.
create table public.meetings (
  user_low uuid not null references public.profiles (id) on delete cascade,
  user_high uuid not null references public.profiles (id) on delete cascade,
  met_at timestamptz not null default now(),
  how text,
  primary key (user_low, user_high, met_at),
  constraint meetings_pair_check check (user_low < user_high),
  constraint meetings_how_check check (how in ('scan', 'bump', 'link'))
);
create index meetings_user_high_idx on public.meetings (user_high);

alter table public.meetings enable row level security;
revoke all on public.meetings from public, anon, authenticated, service_role;

insert into public.meetings (user_low, user_high, met_at)
select least(c.user_a, c.user_b), greatest(c.user_a, c.user_b), min(c.created_at)
from public.connections c
where c.kind = 'met'
group by 1, 2;

-- Of two removals at the same moment the later one sees the earlier: a removal, a block and a
-- meeting all hold the pair (private.lock_pair) before they touch its rows.
create function private.connections_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.meetings m
   where m.user_low = least(old.user_a, old.user_b)
     and m.user_high = greatest(old.user_a, old.user_b)
     and not exists (select 1 from public.connections c
                     where c.user_a = old.user_b and c.user_b = old.user_a);
  return null;
end;
$$;

create trigger connections_after_delete
  after delete on public.connections
  for each row execute function private.connections_after_delete();

-- met_again  to the other person when someone they know met them again (actor_id). Never pushed:
--            it has no row in private.push_kinds. Added to the rule that stands, whatever it is.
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
       or (kind = ''met_again''
             and actor_id is not null and request_id is null and conversation_id is null))',
    v_rule);
end;
$$;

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

-- Two people met in person: the one place that connects them, for a scan, a bump and a yes to a
-- link (p_how: 'scan', 'bump', 'link'). Records the meeting, at most one in 12 hours for a pair.
-- A yes to a link that comes after the two connected some other way is no meeting.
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

-- Redeem a scanned code. Atomic: one UPDATE marks it redeemed, so only one phone wins. Unknown,
-- expired, used, own or blocked codes all answer the same not_allowed.
-- Returns the contact's fields (build 1 reads them alone) with outcome, met_again and
-- last_met_at beside them.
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
     and not private.blocked_either(t.user_id, v_me)
  returning t.user_id into v_owner;

  if v_owner is null then
    raise exception 'not_allowed';
  end if;

  v_pair := private.connect_in_person(v_me, v_owner, 'scan');
  return (v_pair -> 'a_sees') || (v_pair - 'a_sees' - 'b_sees');
end;
$$;

-- ===========================================================================================
-- 3. Your story
-- ===========================================================================================

-- Every introduction that opened with p_me on one side of it: who made it, who was on the other
-- side, and when. One branch for each way of introducing people. get_story() reads only this, so
-- a new way is one more branch here and nothing there.
create function private.introductions(p_me uuid)
returns table (introducer uuid, other uuid, at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- I asked, and they said yes.
  select r.mutual_id, t.target_id, t.answered_at
  from public.intro_requests r
  join public.intro_targets t on t.request_id = r.id and t.status = 'accepted'
  where r.requester_id = p_me
  union all
  -- They asked, and I said yes.
  select r.mutual_id, r.requester_id, t.answered_at
  from public.intro_targets t
  join public.intro_requests r on r.id = t.request_id
  where t.target_id = p_me and t.status = 'accepted';
$$;

-- get_story(contact): the dated facts of this connection, oldest first: [{ kind, at, person }].
--   introduced_by  someone introduced us: person made the introduction.
--   met, met_again the days we met. person is null.
--   introduced_me  the contact introduced me to someone: person is who that was.
-- Only facts the contact knows too. A person is named only while they are in my own network.
-- After a removal or a block either way, or when their account is gone, introduced_by stays
-- without the name, and introduced_me, which says nothing without it, is left out.
-- Not in my network: not_allowed.
create function public.get_story(p_contact uuid)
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
      select 'introduced_by' as kind, i.at, i.introducer as person
      from private.introductions(v_me) i
      where i.other = p_contact
      union all
      select 'introduced_me', i.at, i.other
      from private.introductions(v_me) i
      join public.connections c on c.user_a = v_me and c.user_b = i.other
      where i.introducer = p_contact
      union all
      select case when row_number() over (order by m.met_at) = 1 then 'met' else 'met_again' end,
             m.met_at, null
      from public.meetings m
      where m.user_low = least(v_me, p_contact) and m.user_high = greatest(v_me, p_contact)
    ),
    -- How we got connected is always told, also when who introduced us deleted their account and
    -- the request went with it.
    told as (
      select f.kind, f.at, f.person from facts f
      union all
      select b.kind, v_since, null
      from (values (case v_kind when 'met' then 'met' else 'introduced_by' end)) as b (kind)
      where not exists (select 1 from facts f where f.kind = b.kind)
    )
    select jsonb_agg(
             jsonb_build_object(
               'kind', t.kind,
               'at', t.at,
               'person', case when c.user_b is not null then private.person(c.user_b) end)
             order by t.at, t.kind, t.person)
    from told t
    left join public.connections c on c.user_a = v_me and c.user_b = t.person
  );
end;
$$;

-- ===========================================================================================
-- 4. My line where I read about people, and how two people met
-- ===========================================================================================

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

-- The small changes in functions that other migrations own: a pattern that is there exactly once,
-- and what takes its place.
do $$
declare
  v_change record;
  v_body text;
  v_note constant text := E',\n               ''note'', (select k.body from public.connection_notes k\n'
    || E'                        where k.owner_id = v_me and k.contact_id = \\2.id)';
begin
  for v_change in
    select x.fn, x.pattern, x.new
    from (values
      -- How they met.
      ('public.answer_link_ask(uuid, boolean)',
       '(private\.connect_in_person\([^()]*)\)', '\1, ''link'')'),
      ('public.bump_confirm(uuid, boolean)',
       '(private\.connect_in_person\([^()]*)\)', '\1, ''bump'')'),
      -- A bump between two people who know each other says what a scan says.
      ('private.bump_view(uuid, uuid)',
       '(jsonb_build_object\(''outcome'', v_pair\.outcome, ''contact'', v_contact\))',
       '\1' || E'\n        || private.met_again(v_pair.outcome, p_me, v_pair.other, v_pair.made_at)'),
      -- My line beside the person.
      ('public.get_network()', '(''closeness_rank'', (\w+)\.closeness_rank)', '\1' || v_note),
      ('public.get_vouch_candidates(uuid)', '(''matched_tags'', to_jsonb\((\w+)\.hits\))', '\1' || v_note),
      -- What I wrote about a contact and the days we met, beside the contact.
      ('public.export_my_data()',
       '(''introduced_by'', ip\.first_name)\)',
       '\1,
                 ''note'', (
                   select jsonb_build_object(''text'', k.body, ''written_at'', k.updated_at)
                   from public.connection_notes k
                   where k.owner_id = v_me and k.contact_id = c.user_b),
                 ''meetings'', (
                   select coalesce(jsonb_agg(jsonb_build_object(''met_at'', m.met_at, ''how'', m.how)
                                             order by m.met_at), ''[]''::jsonb)
                   from public.meetings m
                   where m.user_low = least(v_me, c.user_b) and m.user_high = greatest(v_me, c.user_b)))')
    ) as x (fn, pattern, new)
  loop
    v_body := pg_get_functiondef(v_change.fn::regprocedure);
    if regexp_count(v_body, v_change.pattern) <> 1 then
      raise exception 'memory: % does not hold % exactly once', v_change.fn, v_change.pattern;
    end if;
    execute regexp_replace(v_body, v_change.pattern, v_change.new);
  end loop;
end;
$$;

revoke all on function
  public.set_note(uuid, text),
  public.get_story(uuid),
  private.connect_in_person(uuid, uuid, text),
  private.connections_after_delete(),
  private.met_again(text, uuid, uuid, timestamptz),
  private.introductions(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.set_note(uuid, text),
  public.get_story(uuid)
to authenticated;
