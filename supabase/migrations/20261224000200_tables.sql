-- Version 2: what is stored. Every new table and column, with its rules, once.
--
--  1. Accounts: ways in, suspensions, reports
--  2. My profile and my limits
--  3. Two people: connections, my line, meetings, frozen views
--  4. Meeting: links and bumps
--  5. Asking
--  6. Introducing two people
--  7. Kept asks and the next step
--  8. Chats
--  9. Notifications
-- 10. Pushes
-- 11. Who may touch them
--
-- No table here has a policy or a grant: functions are the only way in. The files after this one hold
-- them, by subject; the rows from before get what is new in the last one (old_rows).

-- ===========================================================================================
-- 1. Accounts
-- ===========================================================================================

-- One row per suspended account. until null: until staff lift it. Goes with the account.
-- A case is one decision of staff: every account and every way in that is suspended by it, so that
-- lifting it lifts all of it.
create table private.suspensions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null,
  until timestamptz,
  created_at timestamptz not null default now(),
  created_by text not null default session_user,
  case_id uuid not null default gen_random_uuid(),
  constraint suspensions_reason_check check (char_length(reason) between 1 and 500)
);
create index suspensions_case_idx on private.suspensions (case_id);

-- What a suspended person can sign in with, as keyed hashes: their addresses (report_email_hash)
-- and the id Google or Apple gave them (provider_hash). Deleting the account leaves these rows.
--
-- They act on proof only: when an address is proven (prove_address) or Google or Apple brings the
-- id. A sign-up that has not answered its mail is an ordinary account. If it were not, anybody
-- could type somebody's address and read from the answer that this person was suspended.
create table private.suspended_ways (
  way text primary key,
  case_id uuid not null,
  reason text not null,
  until timestamptz,
  created_at timestamptz not null default now(),
  created_by text not null default session_user
);
create index suspended_ways_case_idx on private.suspended_ways (case_id);

-- The addresses each account has proved, and how. Our own record, because Auth keeps none that
-- lasts: a new password empties confirmation_sent_at, and with confirmations off a change of
-- address counts as verified when only the OLD mailbox answered. So an address that came with such
-- a change is not in here.
--   mail      the mail of the sign-up was answered, or a change of address in both mailboxes
--   provider  Google or Apple said so
--   staff     mark_proven()
--   code      a later mail was answered (forgotten password, magic link). The owner of the address
--             has been in, but the password may still be somebody else's.
create table private.proven_addresses (
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  how text not null,
  proven_at timestamptz not null default now(),
  primary key (user_id, email),
  constraint proven_addresses_how_check check (how in ('mail', 'provider', 'staff', 'code'))
);

-- Accounts whose ways in were closed. at: nothing that was already on its way may still change
-- them (hold_after_handover). The rest: what an account held before it was emptied, for
-- give_back(), 30 days.
create table private.handovers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  at timestamptz not null default clock_timestamp(),
  profile jsonb,
  connections jsonb,
  report_ids bigint[] not null default '{}'
);

-- A report of a message copies it, so staff can read it after its chat is gone; a report of a person
-- copies what they wrote to the reporter.
alter table public.reports
  drop constraint reports_reason_check,
  add constraint reports_reason_check check (reason in (
    'spam', 'harassment', 'impersonation', 'child_safety', 'sexual_content', 'threats', 'other')),
  add column message_id bigint references public.messages (id) on delete set null,
  add column message_body text,
  add column message_sent_at timestamptz,
  add constraint reports_message_check check (
    (message_body is null) = (message_sent_at is null)
    and (message_id is null or message_body is not null));
create index reports_message_idx on public.reports (message_id) where message_id is not null;
create index reports_reported_idx on public.reports (reported_id);

-- One row: the key of every hash of an address here. Never leaves the database.
create table private.report_key (
  only_row boolean primary key default true check (only_row),
  key bytea not null default extensions.gen_random_bytes(32)
);
insert into private.report_key default values;

-- public.reports goes when either person deletes their account. This copy does not, for 180 days. It
-- names nobody: the words and the reporter's note are kept without the two names, and not who
-- reported. email_hash is a keyed hash of the reported account's address when the report was made;
-- staff who have an address can ask whether it was reported before (reports_about), and nobody can
-- read an address out of it. reported_id points to the account while there is one (the reporter may
-- delete theirs first). handled_at: staff say that it is done.
create table private.kept_reports (
  report_id bigint primary key,
  reason text not null,
  reported_at timestamptz not null,
  email_hash text,
  message_body text,
  message_sent_at timestamptz,
  note text,
  handled_at timestamptz,
  reported_id uuid references auth.users (id) on delete set null
);
create index kept_reports_email_idx on private.kept_reports (email_hash);
create index kept_reports_reported_at_idx on private.kept_reports (reported_at);
create index kept_reports_reported_idx on private.kept_reports (reported_id) where reported_id is not null;

-- ===========================================================================================
-- 2. My profile and my limits
-- ===========================================================================================

-- ai_enabled: null until the person chooses; only true lets their sentence, speech, searches and
-- asks reach the AI, also when somebody else's draft needs their ask. First names and tags are
-- outside it: a contact who uses AI sends the names they write to, and tags without names.
-- adult_confirmed_at: when they said they are 18 or older. null: never asked (an older build).
-- time_zone: when it is day for this person. Only their own export shows it.
-- wears: a second small mark beside the eight monsters, so that two people in one network rarely look
-- the same. 0 is nothing, 1 to 9 is a thing drawn over the monster (the list and the drawings are the
-- app's: assets/monsters/wears.ts). Its own column, because version 1 reads avatar as 0 to 7. Whoever
-- is here already wears nothing until they pick something.
-- None of them is granted to an API role, like tour_done_at.
alter table public.profiles
  add column ai_enabled boolean,
  add column adult_confirmed_at timestamptz,
  add column time_zone text not null default 'UTC',
  add column wears smallint not null default 0 check (wears between 0 and 9),
  add constraint profiles_time_zone_check check (char_length(time_zone) between 1 and 64);

-- One row per change of a first name, kept 30 days, for its limit of 3 in that time. People know
-- each other here by a first name and a picture, so neither may change from day to day.
create table private.name_changes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  changed_at timestamptz not null default now()
);
create index name_changes_user_idx on private.name_changes (user_id, changed_at);

-- One row per data download, kept 24 hours, for its limit of 5 per rolling 24 hours.
create table private.export_calls (
  user_id uuid not null references public.profiles (id) on delete cascade,
  called_at timestamptz not null default now()
);
create index export_calls_user_idx on private.export_calls (user_id, called_at);

-- AI calls per UTC day, all accounts together. Holds no user id, so deleting an account does
-- not give its calls back.
create table private.ai_days (
  day date primary key,
  calls integer not null
);

-- How many searches a person made in the hour and in the day that began with the first of them: two
-- numbers, never what they searched for or when.
create table private.search_counts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hour_from timestamptz not null default now(),
  hour_searches integer not null default 1,
  day_from timestamptz not null default now(),
  day_searches integer not null default 1
);

-- Whom I unblocked: blocking them again within 24 hours counts like blocking a stranger.
alter table private.block_calls
  add column unblocked_id uuid references public.profiles (id) on delete cascade;
create index block_calls_unblocked_idx on private.block_calls (unblocked_id) where unblocked_id is not null;

-- ===========================================================================================
-- 3. Two people
-- ===========================================================================================

-- How recently the two were in touch, as user_a sees it: the later of when they connected and the
-- newest message they share (20261224000500_network.sql). The network list reads this and no chat.
alter table public.connections add column last_activity_at timestamptz not null default now();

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

-- From a block on, each of the two sees the other as they were at that moment, everywhere: the
-- name, the picture and what it wears, when they last read a chat, whether they had left it. So a new
-- name never reaches the person it was taken because of, nobody can write through their own name, and
-- to the blocked one the chat looks like any chat in which the other has gone quiet. It ends when no
-- block is left between them. The rows go with either account.
create table private.block_views (
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null references public.profiles (id) on delete cascade,
  first_name text not null,
  avatar smallint not null,
  wears smallint not null default 0,
  -- When the first block between the two began.
  since timestamptz not null,
  -- {conversation id: read_at of person_id at that moment}
  read_at jsonb not null default '{}',
  primary key (viewer_id, person_id)
);
create index block_views_person_idx on private.block_views (person_id);

-- ===========================================================================================
-- 4. Meeting
-- ===========================================================================================

-- One row per code used up by a link.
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

-- One row per proposal: two bumps close in time, and what the two people said.
--   open       waiting for a yes from both, for 30 seconds from made_at. After that it is over,
--              though the row still says open.
--   connected  both said yes; outcome is what connect_in_person() did.
--   ended      someone said no, or bumped again. dropped_by: who bumped again, null for a no.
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
  dropped_by uuid,
  constraint bump_pairs_not_self check (user_a <> user_b),
  constraint bump_pairs_sign_check check (scene between 0 and 19 and number between 10 and 99),
  -- No connection without both answers, whatever the functions do.
  constraint bump_pairs_shape_check check (
       (state in ('open', 'ended') and outcome is null)
    or (state = 'connected' and a_yes and b_yes and outcome is not null
          and outcome in ('connected', 'upgraded', 'reconnected', 'already'))
  ),
  constraint bump_pairs_dropped_check
    check (dropped_by is null or (state = 'ended' and dropped_by in (user_a, user_b)))
);
create index bump_pairs_user_a_idx on public.bump_pairs (user_a, made_at);
create index bump_pairs_user_b_idx on public.bump_pairs (user_b, made_at);
create index bump_pairs_made_at_idx on public.bump_pairs (made_at);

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
-- 5. Asking
-- ===========================================================================================

-- helped: the connector, the person who was asked, helped themselves, before any vouch.
-- cancelled_at: when the asker stopped waiting. closed_at is when the ask really ended, which only
-- its own side may see. Nobody's silence closes an ask any more, so the reason `answered` goes.
alter table public.intro_requests
  add column cancelled_at timestamptz,
  drop constraint intro_requests_status_check,
  drop constraint intro_requests_close_reason_check,
  drop constraint intro_requests_shape_check;

-- Asks from before, here and not in old_rows, because the rules below refuse them as they are: what
-- their asker already read as closed stays closed. requester_closed_at said until when a block of
-- their own was hidden from them; now every ending is hidden until day 7, so the column goes.
alter table public.intro_requests disable trigger intro_requests_guard;
update public.intro_requests r
   set cancelled_at = case when not exists (
                             select 1 from public.intro_targets t
                             where t.request_id = r.id and t.requester_closed_at > now())
                           then r.closed_at end,
       close_reason = case when r.close_reason = 'answered' then 'cancelled' else r.close_reason end
 where r.status = 'closed';
alter table public.intro_requests enable trigger intro_requests_guard;

alter table public.intro_requests
  add constraint intro_requests_status_check
    check (status in ('pending_vouch', 'vouched', 'accepted', 'helped', 'closed')),
  add constraint intro_requests_close_reason_check
    check (close_reason in ('passed', 'blocked', 'removed', 'cancelled')),
  add constraint intro_requests_shape_check check (
       (status = 'pending_vouch' and vouched_at is null and closed_at is null and close_reason is null)
    or (status = 'vouched' and vouched_at is not null and closed_at is null and close_reason is null)
    or (status = 'accepted' and vouched_at is not null and closed_at is not null and close_reason is null)
    or (status = 'helped' and vouched_at is null and closed_at is not null and close_reason is null)
    or (status = 'closed' and closed_at is not null and close_reason is not null)),
  add constraint intro_requests_cancelled_check check (cancelled_at is null or status = 'closed');

-- For the reminders.
create index intro_requests_created_idx on public.intro_requests (created_at);
create index intro_requests_closed_by_idx on public.intro_requests (closed_by) where closed_by is not null;

-- held: picked, never delivered.
alter table public.intro_targets
  drop column requester_closed_at,
  drop constraint intro_targets_status_check,
  drop constraint intro_targets_shape_check,
  add constraint intro_targets_status_check check (status in ('pending', 'accepted', 'held', 'closed')),
  add constraint intro_targets_shape_check check (
       (status in ('pending', 'held') and answered_at is null and closed_at is null and close_reason is null
          and conversation_id is null)
    or (status = 'accepted' and answered_at is not null and closed_at is null and close_reason is null)
    or (status = 'closed' and closed_at is not null and close_reason is not null
          and (answered_at is not null) = (close_reason = 'ignored')));
create index intro_targets_closed_by_idx on public.intro_targets (closed_by) where closed_by is not null;
create index intro_targets_conversation_idx on public.intro_targets (conversation_id) where conversation_id is not null;

-- ===========================================================================================
-- 6. Introducing two people
-- ===========================================================================================

-- One introduction. Its people are in introduction_sides, so that one who deletes their account
-- takes only their own side along: the other two must not notice.
--   ended_at: it can never open any more. Nobody is ever told, and nothing they read depends on it.
create table public.introductions (
  id uuid primary key default gen_random_uuid(),
  introducer_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  ended_at timestamptz,
  conversation_id uuid references public.conversations (id) on delete set null,
  constraint introductions_end_check check (opened_at is null or ended_at is null),
  constraint introductions_chat_check check (conversation_id is null or opened_at is not null)
);
create index introductions_introducer_idx on public.introductions (introducer_id, created_at);
create index introductions_conversation_idx on public.introductions (conversation_id)
  where conversation_id is not null;
-- For the reminders.
create index introductions_created_idx on public.introductions (created_at);

-- note: what the introducer wrote to this person.
-- delivered: false when it was never put to them (they removed the introducer, are suspended, or
-- have enough to answer already). It reads like silence to everyone else.
-- created_at: that of the introduction, here for the index.
create table public.introduction_sides (
  introduction_id uuid not null references public.introductions (id) on delete cascade,
  person_id uuid not null references public.profiles (id) on delete cascade,
  side smallint not null,
  note text not null,
  delivered boolean not null,
  answer boolean,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (introduction_id, person_id),
  constraint introduction_sides_side_key unique (introduction_id, side),
  constraint introduction_sides_side_check check (side in (1, 2)),
  constraint introduction_sides_note_check check (char_length(note) between 1 and 500),
  constraint introduction_sides_answer_check check (
    (answer is null) = (answered_at is null) and (delivered or answer is null))
);
create index introduction_sides_person_idx on public.introduction_sides (person_id, created_at);
create trigger introduction_sides_check_text
  before insert or update of note on public.introduction_sides
  for each row execute function private.check_text('text', 'note');

-- One row for each introduced person and group chat, when there is something to keep: message_id is
-- the thank-you (an ordinary message in their chat with the introducer), or null after "Not now",
-- which says only that this person is not asked again.
create table public.introduction_thanks (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  message_id bigint references public.messages (id) on delete cascade,
  primary key (conversation_id, user_id)
);
create index introduction_thanks_user_idx on public.introduction_thanks (user_id);
create index introduction_thanks_message_idx on public.introduction_thanks (message_id)
  where message_id is not null;

-- ===========================================================================================
-- 7. Kept asks and the next step
-- ===========================================================================================

-- Words I keep for 60 days, seen by me alone.
create table public.kept_asks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  -- When the daily look was last at it.
  checked_at timestamptz not null default now(),
  constraint kept_asks_message_check check (char_length(message) between 1 and 500),
  constraint kept_asks_tags_check check (private.tags_valid(tags))
);
create index kept_asks_user_idx on public.kept_asks (user_id, created_at);
create index kept_asks_created_idx on public.kept_asks (created_at);
create index kept_asks_checked_idx on public.kept_asks (checked_at);
create trigger kept_asks_check_text before insert or update of message on public.kept_asks
  for each row execute function private.check_text('text', 'message');
create trigger kept_asks_check_labels before insert or update of tags on public.kept_asks
  for each row execute function private.check_text('labels', 'tags');

-- A contact who fits a kept ask. It goes with the ask and with my connection to them, so a removal,
-- a block and a deleted account take it along.
create table public.kept_ask_finds (
  id uuid primary key default gen_random_uuid(),
  ask_id uuid not null references public.kept_asks (id) on delete cascade,
  owner_id uuid not null,
  contact_id uuid not null,
  -- Null: they fitted when I kept the ask, so there is nothing to tell.
  due_at timestamptz,
  told_at timestamptz,
  constraint kept_ask_finds_once unique (ask_id, contact_id),
  constraint kept_ask_finds_connection_fkey foreign key (owner_id, contact_id)
    references public.connections (user_a, user_b) on delete cascade,
  constraint kept_ask_finds_told_check check (told_at is null or due_at is not null)
);
create index kept_ask_finds_connection_idx on public.kept_ask_finds (owner_id, contact_id);
create index kept_ask_finds_due_idx on public.kept_ask_finds (owner_id, due_at)
  where told_at is null and due_at is not null;

-- A closed card. The reason stays closed, on every phone; the person can come back in another one.
create table public.step_dismissals (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  -- What the card was about: an id, or a day for the people I met.
  ref text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, kind, ref),
  constraint step_dismissals_kind_check check (
    kind in ('link_ask', 'answer_ask', 'answer_offer', 'opened', 'ask_found', 'met', 'thanks', 'ask_closed')),
  constraint step_dismissals_ref_check check (char_length(ref) between 1 and 36)
);
create index step_dismissals_at_idx on public.step_dismissals (dismissed_at);

-- ===========================================================================================
-- 8. Chats
-- ===========================================================================================

-- A system line has no sender, so a block did not reach it: a blocked person could take a threat
-- as their name and leave the group. Now every line says whom it names. It goes with them (the
-- cascade), and it is hidden like a message from them.
alter table public.messages
  add column about_id uuid references public.profiles (id) on delete cascade,
  add constraint messages_about_check check (about_id is null or kind = 'system');
create index messages_about_idx on public.messages (about_id) where about_id is not null;
-- What is unread, without reading the whole chat.
create index messages_conversation_time_idx on public.messages (conversation_id, created_at);

-- My last "typing" that went out, and whether I have not stopped since. Nobody can read them.
alter table public.conversation_members
  add column typing boolean not null default false,
  add column typing_at timestamptz;

create index conversations_direct_low_idx on public.conversations (direct_low) where direct_low is not null;
create index conversations_direct_high_idx on public.conversations (direct_high) where direct_high is not null;

-- ===========================================================================================
-- 9. Notifications
-- ===========================================================================================

-- Every kind and the ids that it carries. A row holds nothing else; the app has the words. The app
-- cannot read introduction_id: the kind tells it what to load again.
alter table public.notifications
  add column introduction_id uuid references public.introductions (id) on delete cascade,
  drop constraint notifications_shape_check,
  add constraint notifications_shape_check check (
    (kind, actor_id is not null, request_id is not null, conversation_id is not null, introduction_id is not null) in (
      --                    actor  request chat   introduction
      -- We are connected now, or were already; the actor is the other one.
      ('connected',         true,  false,  false, false),
      ('upgraded',          true,  false,  false, false),
      ('already_connected', true,  false,  false, false),
      -- Beside connected or upgraded, to the asker, when the yes to a link came more than a minute
      -- after the ask. The one of them that is pushed.
      ('link_yes',          true,  false,  false, false),
      -- Someone I know met me again.
      ('met_again',         true,  false,  false, false),
      -- A link used up the code on my screen: fetch a new one. And: whoever opened my code as a link
      -- asks to connect. Neither says who it was; get_link_asks() does.
      ('code_held',         false, false,  false, false),
      ('link_ask',          false, false,  false, false),
      -- An ask: to the connector, to a person they picked, to both when it ends, to the asker when it
      -- opens or when the connector helps themselves.
      ('intro_request',     false, true,   false, false),
      ('intro_vouched',     false, true,   false, false),
      ('intro_closed',      false, true,   false, false),
      ('intro_accepted',    false, true,   true,  false),
      ('intro_helped',      false, true,   true,  false),
      -- To each of two people: someone wants to introduce me.
      ('intro_offer',       false, false,  false, true),
      -- To the connector: someone they picked said yes. And, of two people who were introduced: to the
      -- introducer and to the one who said yes first. Whoever says yes last is looking at it.
      ('intro_opened',      false, true,   true,  false),
      ('intro_opened',      false, false,  true,  true),
      -- To whoever still holds the ask or the introduction: one day left.
      ('answer_reminder',   false, true,   false, false),
      ('answer_reminder',   false, false,  false, true),
      -- A kept ask found someone: the actor is that contact.
      ('ask_found',         true,  false,  false, false)
    ));

-- Deleting a row makes Postgres look for the rows that point at it, so every foreign key needs
-- an index that starts with its column (tests/backend/scale.test.ts fails without one). Empty
-- ones are left out of the index.
create index notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;
create index notifications_request_idx on public.notifications (request_id) where request_id is not null;
create index notifications_conversation_idx on public.notifications (conversation_id) where conversation_id is not null;
create index notifications_introduction_idx on public.notifications (introduction_id)
  where introduction_id is not null;
-- One reminder per person and ask or introduction.
create unique index notifications_answer_reminder_idx on public.notifications (request_id, user_id)
  where kind = 'answer_reminder';
create unique index notifications_introduction_reminder_idx on public.notifications (introduction_id, user_id)
  where kind = 'answer_reminder';
-- "At most one a day" looks here.
create index notifications_ask_found_idx on public.notifications (user_id, created_at)
  where kind = 'ask_found';
-- For private.prune_notifications().
create index notifications_created_at_idx on public.notifications (created_at);

-- ===========================================================================================
-- 10. Pushes
-- ===========================================================================================

-- What a push says, where a tap goes (:conversation is replaced by the chat's id), which setting
-- turns it off, and for how many hours it still makes sense: Apple and Google hold it that long
-- for a phone that is off. body_introduced: what it says to one of two who were introduced, where the
-- introducer reads body. No name, tag or message text ever leaves the database this way (product
-- rule 12). Kinds are those of public.notifications, and 'message'. A kind with no row sends nothing.
-- Left out on purpose: connected, upgraded, already_connected and code_held (the app shows the
-- scan itself; link_yes is the one that somebody waits for), met_again, and intro_closed (a closed
-- request is never announced).
create table private.push_kinds (
  kind text primary key,
  setting text not null,
  body text not null,
  path text not null,
  hours integer not null default 72,
  body_introduced text,
  constraint push_kinds_setting_check check (setting in ('introductions', 'messages', 'reminders')),
  constraint push_kinds_body_check check (char_length(body) between 1 and 100),
  constraint push_kinds_body_introduced_check check (char_length(body_introduced) between 1 and 100),
  constraint push_kinds_path_check check (path ~ '^/[a-z]+(/:conversation)?$'),
  constraint push_kinds_hours_check check (hours between 6 and 168)
);

insert into private.push_kinds (kind, setting, body, body_introduced, path, hours) values
  ('intro_request', 'introductions', 'Someone you met asks for your help', null, '/inbox', 72),
  ('intro_vouched', 'introductions', 'Someone you met would like to introduce you', null, '/inbox', 72),
  ('intro_offer', 'introductions', 'Someone you met would like to introduce you', null, '/inbox', 72),
  ('intro_accepted', 'introductions', 'Your introduction is open', null, '/chat/:conversation', 72),
  ('intro_opened', 'introductions', 'Someone said yes to your introduction', 'Your introduction is open', '/chat/:conversation', 72),
  ('intro_helped', 'introductions', 'Someone can help with what you asked', null, '/chat/:conversation', 72),
  ('link_ask', 'introductions', 'Someone scanned your code and wants to connect', null, '/inbox', 24),
  ('link_yes', 'introductions', 'You are connected with someone new', null, '/network', 72),
  ('message', 'messages', 'You have a new message', null, '/chat/:conversation', 72),
  ('answer_reminder', 'reminders', 'Your time to answer is nearly over', null, '/inbox', 12),
  ('ask_found', 'reminders', 'Someone may now be able to help with an ask you kept', null, '/network', 24);

-- One row per phone. The token is the key: it belongs to the last account that registered it, and
-- it goes with the session that did. Signed out here, from elsewhere or everywhere: no more pushes.
create table private.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null,
  registered_at timestamptz not null default now(),
  session_id uuid not null references auth.sessions (id) on delete cascade,
  constraint push_tokens_token_check
    check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,128}\]$'),
  constraint push_tokens_platform_check check (platform in ('ios', 'android'))
);
create index push_tokens_user_idx on private.push_tokens (user_id, registered_at);
create index push_tokens_session_idx on private.push_tokens (session_id);

-- No row means the defaults: everything on, no pause.
create table private.notification_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  introductions boolean not null default true,
  messages boolean not null default true,
  reminders boolean not null default true,
  paused_until timestamptz
);

-- One row per phone and event, until it is sent, no longer allowed, or 6 hours old.
-- next_at: when a worker may take it. A claim moves it 2 minutes on, so a worker that dies gives
-- its rows back; `claim` lets only the worker that holds a row report on it.
create table private.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null references private.push_tokens (token) on delete cascade,
  notification_id bigint references public.notifications (id) on delete cascade,
  message_id bigint references public.messages (id) on delete cascade,
  attempts integer not null default 0,
  claim uuid,
  next_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint push_outbox_event_check check (num_nonnulls(notification_id, message_id) = 1),
  constraint push_outbox_notification_key unique (notification_id, token),
  constraint push_outbox_message_key unique (message_id, token)
);
create index push_outbox_next_idx on private.push_outbox (next_at, id);
create index push_outbox_user_idx on private.push_outbox (user_id);
create index push_outbox_token_idx on private.push_outbox (token);

-- The last message push per person and chat, so a chat pushes once until it is read.
-- sent: a phone's push reached Expo. While false, the row counts only as long as the push waits
-- in the outbox: a push that never went out does not silence the chat.
create table private.push_unread (
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  pushed_at timestamptz not null,
  sent boolean not null default false,
  primary key (user_id, conversation_id)
);
create index push_unread_conversation_idx on private.push_unread (conversation_id);

-- Expo's tickets, until the receipt is read (Expo keeps receipts for 24 hours). A ticket says
-- which phone, never what was sent.
create table private.push_tickets (
  ticket text primary key,
  token text not null references private.push_tokens (token) on delete cascade,
  sent_at timestamptz not null default now(),
  check_at timestamptz not null default now() + interval '15 minutes'
);
create index push_tickets_token_idx on private.push_tickets (token);
create index push_tickets_check_idx on private.push_tickets (check_at);

-- ===========================================================================================
-- 11. Who may touch them: nobody but the functions
-- ===========================================================================================

alter table private.suspensions enable row level security;
alter table private.suspended_ways enable row level security;
alter table private.proven_addresses enable row level security;
alter table private.handovers enable row level security;
alter table private.report_key enable row level security;
alter table private.kept_reports enable row level security;
alter table private.name_changes enable row level security;
alter table private.export_calls enable row level security;
alter table private.ai_days enable row level security;
alter table private.search_counts enable row level security;
alter table public.connection_notes enable row level security;
alter table public.meetings enable row level security;
alter table private.block_views enable row level security;
alter table public.link_claims enable row level security;
alter table public.bump_pairs enable row level security;
alter table public.introductions enable row level security;
alter table public.introduction_sides enable row level security;
alter table public.introduction_thanks enable row level security;
alter table public.kept_asks enable row level security;
alter table public.kept_ask_finds enable row level security;
alter table public.step_dismissals enable row level security;
alter table private.push_kinds enable row level security;
alter table private.push_tokens enable row level security;
alter table private.notification_settings enable row level security;
alter table private.push_outbox enable row level security;
alter table private.push_unread enable row level security;
alter table private.push_tickets enable row level security;
revoke all on
  private.suspensions,
  private.suspended_ways,
  private.proven_addresses,
  private.handovers,
  private.report_key,
  private.kept_reports,
  private.name_changes,
  private.export_calls,
  private.ai_days,
  private.search_counts,
  public.connection_notes,
  public.meetings,
  private.block_views,
  public.link_claims,
  public.bump_pairs,
  public.introductions,
  public.introduction_sides,
  public.introduction_thanks,
  public.kept_asks,
  public.kept_ask_finds,
  public.step_dismissals,
  private.push_kinds,
  private.push_tokens,
  private.notification_settings,
  private.push_outbox,
  private.push_unread,
  private.push_tickets
from public, anon, authenticated, service_role;
