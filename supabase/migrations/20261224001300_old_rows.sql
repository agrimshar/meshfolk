-- The rows from before version 2: what the new tables and columns say about them. Runs once.
--
-- The order matters. A block freezes the name as it was, so that comes before names are cleaned; the
-- reports that are kept leave out the cleaned names, so they come after. Asks from before are settled
-- in 20261224000200_tables.sql, where the rules for them change. tests/backend/upgrade/ runs all of it
-- on a version 1 database with people in it.

-- The addresses that accounts have proved. Where the address was ever changed, nobody can tell.
insert into private.proven_addresses (user_id, email, how)
select i.user_id, i.email, max(case when i.provider = 'email' then 'mail' else 'provider' end)
from auth.identities i
join auth.users u on u.id = i.user_id
where i.identity_data ->> 'email_verified' = 'true'
  and i.email <> ''
  and (i.provider in ('google', 'apple')
       or (i.provider = 'email' and u.confirmation_sent_at is not null and u.email_change_sent_at is null))
group by 1, 2;

-- How recently two people were in touch.
update public.connections c
   set last_activity_at = greatest(c.created_at, private.newest_shared_message(c.user_a, c.user_b));

-- The first day two people met. How is not known.
insert into public.meetings (user_low, user_high, met_at)
select least(c.user_a, c.user_b), greatest(c.user_a, c.user_b), min(c.created_at)
from public.connections c
where c.kind = 'met'
group by 1, 2;

-- Whom a system line names.
update public.messages m
   set about_id = cm.user_id
  from public.conversation_members cm
 where cm.conversation_id = m.conversation_id
   and m.kind = 'system'
   and ((cm.role = 'introducer' and m.body like '% introduced you. Everyone here can see this chat.')
     or (m.created_at = cm.left_at and m.body like '% left'));

-- Blocks: the name and the picture of today, and the read times as they show today.
do $$
begin
  perform private.freeze_view(x.viewer, x.person, min(x.since))
  from (
    select b.blocker_id as viewer, b.blocked_id as person, b.created_at as since from public.blocks b
    union all
    select b.blocked_id, b.blocker_id, b.created_at from public.blocks b
  ) as x
  group by x.viewer, x.person;
end;
$$;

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
insert into private.kept_reports (report_id, reason, reported_at, email_hash, note, reported_id)
select r.id, r.reason, r.created_at, private.report_email_hash(u.email), private.without_names(r.note, n.names), r.reported_id
from public.reports r
join auth.users u on u.id = r.reported_id
cross join lateral (select array(select p.first_name from public.profiles p
                                 where p.id in (r.reporter_id, r.reported_id)) as names) n
where r.created_at > now() - interval '180 days';
