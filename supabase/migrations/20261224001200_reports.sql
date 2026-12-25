-- Reports, for people and for staff, and the download of my own data.
--
-- 1. A report about a person takes along what they wrote to the reporter; one about a message, that
--    message. The copy kept for 180 days (private.kept_reports) holds the words and the note, without
--    the two names.
-- 2. Staff, in Studio's SQL editor or psql as postgres. No API role can read any of it:
--      select * from private.open_reports;
--      select private.suspend_reported(12, 'threats');                       -- for good
--      select private.suspend_reported(12, 'spam', now() + interval '7 days');
--      update private.kept_reports set handled_at = now() where report_id = 12;   -- nothing to do
--      select * from private.reports_about('address@example.com');
-- 3. export_my_data(): a copy of what I put into meshfolk.

-- ===========================================================================================
-- 1. Reporting
-- ===========================================================================================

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

-- One report, of a person or of a message of theirs. Both kinds share the limit of 20 per
-- person per rolling hour (security requirement 10). About a person it carries what they wrote to me,
-- copied by the server.
create function private.add_report(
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

-- The note as stored: trimmed, null when empty. Raises invalid_input for a reason that is not
-- on the list or a note over 500 characters.
create function private.report_note(p_reason text, p_note text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_note text := nullif(private.trim_space(coalesce(p_note, '')), '');
begin
  if p_reason is null
     or p_reason not in ('spam', 'harassment', 'impersonation', 'child_safety', 'sexual_content', 'threats', 'other')
     or (v_note is not null and char_length(v_note) > 500) then
    raise exception 'invalid_input';
  end if;
  return v_note;
end;
$$;

-- report_user(user, reason, note): "Also block" is a separate block_user() call. Reporting someone who
-- does not exist looks the same as success.
create or replace function public.report_user(p_user uuid, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.report_note(p_reason, p_note);
  v_me uuid := private.require_profile();
begin
  if p_user is null or p_user = v_me then
    raise exception 'not_allowed';
  end if;
  perform private.add_report(v_me, p_user, p_reason, v_note);
end;
$$;

-- report_message(message, reason, note): a message I can read now, written by somebody else.
-- Anything else (not mine to read, my own, a system line, gone) is the same not_allowed. The
-- sender is never told. Report before blocking: a block hides the messages from me.
create function public.report_message(p_message bigint, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.report_note(p_reason, p_note);
  v_me uuid := private.require_profile();
  v_sender uuid;
  v_body text;
  v_sent_at timestamptz;
begin
  select m.sender_id, m.body, m.created_at
    into v_sender, v_body, v_sent_at
  from public.messages m
  where m.id = p_message
    and m.sender_id <> v_me
    and private.message_visible(v_me, m.id, m.conversation_id, m.sender_id, m.created_at);
  if v_sender is null then
    raise exception 'not_allowed';
  end if;
  perform private.add_report(v_me, v_sender, p_reason, v_note, p_message, v_body, v_sent_at);
end;
$$;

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
-- 2. What is kept, and staff
-- ===========================================================================================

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

-- 180 days from the report. Runs every day (below) and with every new report.
create function private.purge_kept_reports()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.kept_reports k where k.reported_at <= now() - interval '180 days';
$$;

-- With every report: the copy that is kept, its texts without the two names, and the alert.
create function private.keep_report()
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

create trigger reports_keep
  after insert on public.reports
  for each row execute function private.keep_report();

-- Every report whose two people are still there, with names. The three message columns are null when
-- nothing was copied.
create or replace view private.staff_reports
with (security_invoker = true)
as
  select r.id, r.created_at, r.reason, r.note,
         r.reporter_id, rp.first_name as reporter_first_name,
         r.reported_id, dp.first_name as reported_first_name,
         r.message_id, r.message_body, r.message_sent_at
  from public.reports r
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.profiles dp on dp.id = r.reported_id;

-- What waits for an answer. Harm to a child and threats first, then the oldest. It still holds a
-- report when one of the two has deleted their account.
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
revoke all on private.open_reports from public, anon, authenticated, service_role;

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
  v_case uuid;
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
    -- An address that is suspended already: its decision changes, for every account and every way of
    -- the case, as in suspend_user().
    select w.case_id into v_case
    from private.suspended_ways w
    where w.way = v_hash and (w.until is null or w.until > now());
    v_case := coalesce(v_case, gen_random_uuid());
    insert into private.suspended_ways as w (way, case_id, reason, until, created_by)
    values (v_hash, v_case, p_reason, p_until, p_by)
    on conflict (way) do update set case_id = excluded.case_id;
    update private.suspensions s
       set reason = p_reason, until = p_until, created_by = p_by
     where s.case_id = v_case;
    update private.suspended_ways w
       set reason = p_reason, until = p_until, created_by = p_by
     where w.case_id = v_case;
    -- They may be back already.
    perform private.recall_suspension(a.user_id)
    from private.proven_addresses a
    where private.report_email_hash(a.email) = v_hash;
  end if;
  update private.kept_reports k set handled_at = now() where k.report_id = p_report;
end;
$$;

-- Staff only: what was reported about an address in the last 180 days, account gone or not.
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

do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions e where e.name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('meshfolk-kept-reports', '17 3 * * *', 'select private.purge_kept_reports()');
  end if;
end;
$$;

-- ===========================================================================================
-- 3. My data
-- ===========================================================================================

-- What I put into meshfolk, and the people I met as my own lists show them. First names, as I may see
-- them (private.person), and no ids. Left out because it is not mine to know: who I could have been
-- introduced to or was not, who passed or ignored, blocks and reports about me, and other people's
-- words. A later table that holds what a person wrote for themselves adds its key here.
create function public.export_my_data()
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
                 'introduced_by', private.person(c.introduced_by) ->> 'first_name',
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
                 'asked', private.person(r.mutual_id) ->> 'first_name', 'message', r.message, 'tags', to_jsonb(r.tags),
                 'asked_at', r.created_at,
                 'status', coalesce(i.item ->> 'status',
                                    case when r.status in ('accepted', 'helped') then 'accepted' else 'closed' end),
                 'helped', r.status = 'helped',
                 'introduced_to', i.item -> 'target' ->> 'first_name')
               order by r.created_at, r.id), '[]'::jsonb)
      from public.intro_requests r
      left join private.request_items(v_me) i
        on i.item ->> 'id' = r.id::text and i.item ->> 'role' = 'requester'
      where r.requester_id = v_me),
    'vouches', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'for', private.person(r.requester_id) ->> 'first_name',
                 'to', private.person(t.target_id) ->> 'first_name', 'note', t.vouch_note,
                 'vouched_at', t.created_at)
               order by t.created_at, t.pick), '[]'::jsonb)
      from public.intro_targets t
      join public.intro_requests r on r.id = t.request_id
      where r.mutual_id = v_me),
    'introductions', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'people', (
                   select coalesce(jsonb_agg(jsonb_build_object('first_name', private.person(s.person_id) ->> 'first_name',
                                                                'note', s.note)
                                             order by s.side), '[]'::jsonb)
                   from public.introduction_sides s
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
                 'by', private.person(i.introducer_id) ->> 'first_name', 'offered_at', i.created_at,
                 'answer', case s.answer when true then 'yes' when false then 'no' end,
                 'answered_at', s.answered_at,
                 'introduced_to', (
                   select private.person(o.person_id) ->> 'first_name'
                   from public.introduction_sides o
                   where o.introduction_id = i.id and o.person_id <> v_me and i.opened_at is not null))
               order by i.created_at, i.id), '[]'::jsonb)
      from public.introduction_sides s
      join public.introductions i on i.id = s.introduction_id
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
               jsonb_build_object('first_name', private.person(b.blocked_id) ->> 'first_name',
                                  'blocked_at', b.created_at)
               order by b.created_at, b.blocked_id), '[]'::jsonb)
      from public.blocks b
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

revoke all on function
  private.words_to_me(uuid, uuid),
  private.add_report(uuid, uuid, text, text, bigint, text, timestamptz),
  private.report_note(text, text),
  public.report_message(bigint, text, text),
  public.report_link_ask(uuid, text, text, boolean),
  private.report_alert(bigint, text),
  private.purge_kept_reports(),
  private.keep_report(),
  private.suspend_reported(bigint, text, timestamptz, text),
  private.reports_about(text),
  public.export_my_data()
from public, anon, authenticated, service_role;

grant execute on function
  public.report_message(bigint, text, text),
  public.report_link_ask(uuid, text, text, boolean),
  public.export_my_data()
to authenticated;
