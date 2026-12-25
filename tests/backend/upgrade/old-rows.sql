-- A version 1 database with people in it, as the hosted project holds them: the rows that version 2
-- finds when its migrations (20261224*) arrive. Written for the schema after 20261206000200.
--
-- Every table that a later migration changes has rows here, in every state that version 1 could write.
-- When a new migration adds a column or a rule to an older table, add the row that it could break on.
--
-- meshfolk.old_now is the moment "now" of these rows (default: now). Triggers are off while they are
-- written, because version 1 set the times itself; checks and foreign keys are on.

create function pg_temp.id(n integer) returns uuid language sql immutable strict
  as $$ select format('00000000-0000-4000-8000-%s', lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.ago(i text) returns timestamptz language sql stable
  as $$ select coalesce(nullif(current_setting('meshfolk.old_now', true), '')::timestamptz, now()) - i::interval $$;

alter table public.profiles disable trigger user;
alter table public.connections disable trigger user;
alter table public.intro_requests disable trigger user;
alter table public.intro_targets disable trigger user;
alter table public.messages disable trigger user;

-- ===========================================================================================
-- Accounts. n is the number in every id below.
-- ===========================================================================================
--   1 Ada    knows everyone                      7 Gus    a name that the new rule refuses
--   2 Ben    signed up with Google               8 -      signed up, no profile yet
--   3 Cleo   signed up with Apple                9 Ivy    blocked somebody she had introduced
--   4 Dan    never proved the address           10 Jon
--   5 Eve    changed the address since          11 Kim    signs in with a password, then with Google too
--   6 Fay    a name with signs nobody sees      12 Lou

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        confirmation_sent_at, email_change_sent_at, last_sign_in_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.id(p.n), 'authenticated', 'authenticated', p.email,
       case when p.n in (2, 3) then '' else 'a hash that no password has' end,
       pg_temp.ago('60 days'),
       case when p.n in (1, 5, 9) then pg_temp.ago('60 days') end,
       case when p.n = 5 then pg_temp.ago('20 days') end,
       pg_temp.ago('1 day'),
       jsonb_build_object('provider', p.provider, 'providers', to_jsonb(p.providers)),
       jsonb_build_object('email_verified', true),
       pg_temp.ago('60 days'), pg_temp.ago('1 day'), '', '', '', ''
from (values
  (1, 'old.ada@meshfolk.test', 'email', '{email}'::text[]),
  (2, 'old.ben@gmail.test', 'google', '{google}'),
  (3, 'x7k2@privaterelay.apple.test', 'apple', '{apple}'),
  (4, 'old.dan@meshfolk.test', 'email', '{email}'),
  (5, 'old.eve.new@meshfolk.test', 'email', '{email}'),
  (6, 'old.fay@meshfolk.test', 'email', '{email}'),
  (7, 'old.gus@meshfolk.test', 'email', '{email}'),
  (8, 'old.half@meshfolk.test', 'email', '{email}'),
  (9, 'old.ivy@meshfolk.test', 'email', '{email}'),
  (10, 'old.jon@meshfolk.test', 'email', '{email}'),
  (11, 'old.kim@gmail.test', 'email', '{email,google}'),
  (12, 'old.lou@meshfolk.test', 'email', '{email}')
) as p(n, email, provider, providers);

insert into auth.identities (id, user_id, provider, provider_id, identity_data, last_sign_in_at, created_at, updated_at)
select pg_temp.id(1000 + i.n * 10 + case i.provider when 'email' then 0 else 1 end), u.id, i.provider,
       coalesce(i.sub, u.id::text),
       jsonb_build_object('sub', coalesce(i.sub, u.id::text), 'email', u.email, 'email_verified', i.said),
       pg_temp.ago('1 day'), pg_temp.ago('60 days'), pg_temp.ago('60 days')
from (values
  (1, 'email', null, true), (2, 'google', '108200000000000000002', true),
  (3, 'apple', '000333.0a1b2c.0303', true), (4, 'email', null, false), (5, 'email', null, true),
  (6, 'email', null, false), (7, 'email', null, false), (8, 'email', null, false), (9, 'email', null, true),
  (10, 'email', null, false), (11, 'email', null, false), (11, 'google', '108200000000000000011', true),
  (12, 'email', null, false)
) as i(n, provider, sub, said)
join auth.users u on u.id = pg_temp.id(i.n);

-- One phone each, signed in.
insert into auth.sessions (id, user_id, created_at, updated_at, aal)
select pg_temp.id(2000 + n), pg_temp.id(n), pg_temp.ago('30 days'), pg_temp.ago('1 day'), 'aal1'
from generate_series(1, 12) n;

insert into public.profiles (id, first_name, bio, tags, avatar, created_at, updated_at, tour_done_at)
select pg_temp.id(p.n), p.name, p.bio, p.tags, p.n % 8, pg_temp.ago('60 days'), pg_temp.ago('10 days'),
       case when p.n % 2 = 1 then pg_temp.ago('59 days') end
from (values
  (1, 'Ada', 'Knows a lot of people', '{design,coffee}'::text[]),
  (2, 'Ben', null, '{climbing}'),
  (3, 'Cleo', E'Two lines\nin one sentence', '{c++,co-op,дизайн}'),
  (4, 'Dan', 'Bakes bread', '{}'),
  (5, 'Eve', E'\u200B', '{running}'),
  (6, E'Fa\u200By\u00A0Ann', E'Reads  a\u202E lot', '{reading,design}'),
  (7, 'meshfolk support', 'Not really', '{chess}'),
  (9, E'Ivy\u2060', null, '{gardens}'),
  (10, 'Jon', 'Plays the cello', '{cello,design}'),
  (11, 'Kim', null, '{chess,cello}'),
  (12, E'Ｌｏｕ', 'Wide letters stay as they are', '{coffee}')
) as p(n, name, bio, tags);

insert into public.tip_dismissals (user_id, tip, dismissed_at)
values (pg_temp.id(1), 'network', pg_temp.ago('59 days')), (pg_temp.id(1), 'meet', pg_temp.ago('59 days')),
       (pg_temp.id(1), 'inbox', pg_temp.ago('58 days')), (pg_temp.id(4), 'network', pg_temp.ago('40 days'));

-- ===========================================================================================
-- Connections: both ways, one way, introduced, and introduced by somebody who is gone
-- ===========================================================================================

insert into public.connections (user_a, user_b, kind, introduced_by, created_at)
select pg_temp.id(x.a), pg_temp.id(x.b), c.kind, pg_temp.id(c.by), pg_temp.ago(c.since)
from (values
  (1, 2, 'met', null, '50 days', true), (1, 3, 'met', null, '49 days', true), (1, 4, 'met', null, '48 days', true),
  (1, 5, 'met', null, '47 days', true), (1, 6, 'met', null, '46 days', true), (1, 7, 'met', null, '45 days', true),
  (1, 9, 'met', null, '44 days', true), (1, 10, 'met', null, '43 days', true), (1, 11, 'met', null, '42 days', true),
  (1, 12, 'met', null, '41 days', true),
  (2, 4, 'met', null, '30 days', false),            -- Dan removed Ben
  (4, 10, 'met', null, '29 days', true),
  (2, 3, 'introduced', 1, '20 days', true),
  (3, 10, 'introduced', 1, '18 days', true),
  (12, 10, 'introduced', 9, '16 days', false),      -- Jon removed Lou
  (6, 7, 'introduced', null, '25 days', true)       -- the introducer deleted the account
) as c(a, b, kind, by, since, both_ways)
cross join lateral (values (c.a, c.b, true), (c.b, c.a, c.both_ways)) as x(a, b, there)
where x.there;

-- ===========================================================================================
-- Asks, in every state that version 1 knew
-- ===========================================================================================

insert into public.intro_requests (id, requester_id, mutual_id, message, tags, status, close_reason, closed_by,
                                   created_at, vouched_at, closed_at, updated_at)
select pg_temp.id(3000 + r.n), pg_temp.id(r.asker), pg_temp.id(r.mutual), 'Ask number ' || r.n || ' needs a hand',
       case when r.n % 2 = 0 then '{design}'::text[] else '{}' end, r.status, r.reason, pg_temp.id(r.by),
       pg_temp.ago(r.made), pg_temp.ago(r.vouched), pg_temp.ago(r.closed),
       coalesce(pg_temp.ago(r.closed), pg_temp.ago(r.vouched), pg_temp.ago(r.made))
from (values
  (1, 2, 1, 'pending_vouch', null, null, '1 day', null, null),                    -- waits for Ada
  (2, 3, 1, 'pending_vouch', null, null, '5 days', null, null),                   -- the new clock is over
  (3, 4, 1, 'pending_vouch', null, null, '9 days', null, null),                   -- so was the old one
  (4, 5, 1, 'vouched', null, null, '3 days', '2 days', null),                     -- one can still say yes
  (5, 2, 1, 'accepted', null, null, '21 days', '20 days 12 hours', '20 days'),    -- Ben and Cleo
  (6, 3, 1, 'accepted', null, null, '19 days', '18 days 12 hours', '18 days'),    -- Cleo and Jon, of three
  (7, 6, 1, 'closed', 'passed', 1, '6 days', null, '5 days'),
  (8, 7, 1, 'closed', 'blocked', null, '6 days', '5 days', '4 days'),
  (9, 10, 1, 'closed', 'blocked', 10, '4 days', '3 days', '2 days'),              -- hidden: Jon blocked a pick
  (10, 10, 1, 'closed', 'blocked', 10, '12 days', '11 days', '10 days'),          -- hidden, and that is over
  (11, 11, 1, 'closed', 'removed', 1, '5 days', '4 days', '3 days'),
  (12, 12, 1, 'closed', 'cancelled', 12, '2 days', '1 day', '10 hours'),
  (13, 4, 1, 'closed', 'answered', null, '3 days', '2 days', '1 day'),            -- everyone said no
  (14, 9, 1, 'vouched', null, null, '10 days', '9 days', null),                   -- nobody answered
  (15, 5, 1, 'closed', 'cancelled', null, '30 days', null, '29 days'),
  (16, 11, 9, 'accepted', null, null, '27 days', '26 days 12 hours', '26 days'),  -- the chat is gone
  (17, 12, 9, 'accepted', null, null, '17 days', '16 days 12 hours', '16 days'),  -- Lou and Jon
  (18, 9, 6, 'accepted', null, null, '15 days', '14 days 12 hours', '14 days'),   -- Fay introduced; a block since
  (19, 10, 4, 'closed', 'answered', 10, '4 days', '3 days', '2 days')             -- one no, one hidden block
) as r(n, asker, mutual, status, reason, by, made, vouched, closed);

insert into public.conversations (id, kind, request_id, direct_low, direct_high, created_at)
values
  (pg_temp.id(4001), 'direct', null, pg_temp.id(1), pg_temp.id(2), pg_temp.ago('50 days')),
  (pg_temp.id(4002), 'direct', null, pg_temp.id(1), pg_temp.id(3), pg_temp.ago('49 days')),   -- nothing written
  (pg_temp.id(4003), 'direct', null, pg_temp.id(2), pg_temp.id(5), pg_temp.ago('40 days')),   -- Ben blocked Eve
  (pg_temp.id(4004), 'direct', null, pg_temp.id(2), pg_temp.id(4), pg_temp.ago('30 days')),   -- hidden_before
  (pg_temp.id(4005), 'intro', pg_temp.id(3005), null, null, pg_temp.ago('20 days')),
  (pg_temp.id(4006), 'intro', pg_temp.id(3006), null, null, pg_temp.ago('18 days')),
  (pg_temp.id(4017), 'intro', pg_temp.id(3017), null, null, pg_temp.ago('16 days')),
  (pg_temp.id(4018), 'intro', pg_temp.id(3018), null, null, pg_temp.ago('14 days')),
  (pg_temp.id(4020), 'intro', null, null, null, pg_temp.ago('25 days'));                      -- its ask is gone

insert into public.intro_targets (request_id, target_id, pick, vouch_note, status, conversation_id, close_reason,
                                  closed_by, answered_at, closed_at, requester_closed_at, created_at, updated_at)
select pg_temp.id(3000 + t.r), pg_temp.id(t.target), t.pick, 'You two should talk about number ' || t.r, t.status,
       pg_temp.id(t.chat), t.reason, pg_temp.id(t.by), pg_temp.ago(t.answered), pg_temp.ago(t.closed),
       pg_temp.ago(t.hidden_until), pg_temp.ago(t.made), coalesce(pg_temp.ago(t.closed), pg_temp.ago(t.answered), pg_temp.ago(t.made))
from (values
  (4, 2, 1, 'pending', null, null, null, null, null, null, '2 days'),
  (4, 3, 2, 'closed', null, 'ignored', 3, '1 day', '1 day', null, '2 days'),
  (4, 4, 3, 'closed', null, 'removed', 4, null, '20 hours', null, '2 days'),
  (5, 3, 1, 'accepted', 4005, null, null, '20 days', null, null, '20 days 12 hours'),
  (6, 10, 1, 'accepted', 4006, null, null, '18 days', null, null, '18 days 12 hours'),
  (6, 11, 2, 'closed', null, 'ignored', 11, '18 days 6 hours', '18 days 6 hours', null, '18 days 12 hours'),
  (6, 12, 3, 'pending', null, null, null, null, null, null, '18 days 12 hours'),
  (8, 5, 1, 'closed', null, 'blocked', 5, null, '4 days', null, '5 days'),
  (9, 11, 1, 'closed', null, 'blocked', 10, null, '2 days', '-3 days', '3 days'),
  (10, 12, 1, 'closed', null, 'blocked', 10, null, '10 days', '5 days', '11 days'),
  (11, 12, 1, 'closed', null, 'removed', 12, null, '3 days', null, '4 days'),
  (12, 4, 1, 'closed', null, 'cancelled', 12, null, '10 hours', null, '1 day'),
  (12, 5, 2, 'closed', null, 'ignored', 5, '12 hours', '12 hours', null, '1 day'),
  (13, 5, 1, 'closed', null, 'ignored', 5, '30 hours', '30 hours', null, '2 days'),
  (13, 6, 2, 'closed', null, 'ignored', 6, '1 day', '1 day', null, '2 days'),
  (14, 10, 1, 'pending', null, null, null, null, null, null, '9 days'),
  (16, 10, 1, 'accepted', null, null, null, '26 days', null, null, '26 days 12 hours'),
  (17, 10, 1, 'accepted', 4017, null, null, '16 days', null, null, '16 days 12 hours'),
  (18, 11, 1, 'accepted', 4018, null, null, '14 days', null, null, '14 days 12 hours'),
  (19, 2, 1, 'closed', null, 'ignored', 2, '50 hours', '50 hours', null, '3 days'),
  (19, 12, 2, 'closed', null, 'blocked', 10, null, '2 days', '-3 days', '3 days')
) as t(r, target, pick, status, chat, reason, by, answered, closed, hidden_until, made);

-- ===========================================================================================
-- Chats
-- ===========================================================================================

insert into public.conversation_members (conversation_id, user_id, role, joined_at, read_at, muted, left_at, removed_at, hidden_before)
select pg_temp.id(m.chat), pg_temp.id(m.n), m.role, c.created_at, pg_temp.ago(m.read), m.muted, pg_temp.ago(m.gone),
       pg_temp.ago(m.removed), pg_temp.ago(m.hidden)
from (values
  (4001, 1, 'member', '2 days', false, null, null, null), (4001, 2, 'member', '1 day', true, null, null, null),
  (4002, 1, 'member', null, false, null, null, null), (4002, 3, 'member', null, false, null, null, null),
  (4003, 2, 'member', '12 days', false, null, '10 days', null), (4003, 5, 'member', '9 days', false, null, null, null),
  (4004, 2, 'member', '20 days', false, null, null, '25 days'), (4004, 4, 'member', null, false, null, null, null),
  (4005, 1, 'introducer', '19 days', false, null, null, null), (4005, 2, 'requester', '10 days', false, null, null, null),
  (4005, 3, 'target', '15 days', false, null, null, null),
  (4006, 1, 'introducer', '17 days', false, '16 days', null, null), (4006, 3, 'requester', '15 days', false, null, null, null),
  (4006, 10, 'target', null, false, null, null, null),
  (4017, 9, 'introducer', '15 days', true, null, null, null), (4017, 12, 'requester', '15 days', false, null, null, null),
  (4017, 10, 'target', '15 days', false, null, null, null),
  (4018, 6, 'introducer', '13 days', false, '12 days', null, null), (4018, 9, 'requester', '6 days', false, null, null, null),
  (4018, 11, 'target', '5 days', false, null, null, null),
  (4020, 6, 'requester', '24 days', false, null, null, null), (4020, 7, 'target', '24 days', false, null, null, null)
) as m(chat, n, role, read, muted, gone, removed, hidden)
join public.conversations c on c.id = pg_temp.id(m.chat);

insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
select pg_temp.id(m.chat), pg_temp.id(m.n), m.kind, m.body,
       case when m.kind = 'text' then pg_temp.id(5000 + row_number() over (order by pg_temp.ago(m.at), m.body)::integer) end,
       pg_temp.ago(m.at)
from (values
  (4001, 1, 'text', 'Good to meet you', '49 days'), (4001, 2, 'text', 'You too', '48 days'),
  (4001, 2, 'text', 'Coffee on Monday?', '1 day'),
  (4003, 5, 'text', 'Hi Ben', '39 days'), (4003, 2, 'text', 'Please stop', '11 days'),
  (4003, 5, 'text', 'This one Ben never sees', '9 days'),
  (4004, 2, 'text', 'Before Ben started again', '28 days'), (4004, 4, 'text', 'Bread?', '22 days'),
  (4005, null, 'system', 'Ada introduced you. Everyone here can see this chat.', '20 days'),
  (4005, 1, 'intro', 'You two should talk about number 5', '20 days'), (4005, 3, 'text', 'Hello both', '19 days'),
  (4005, 2, 'text', 'Hello Cleo', '18 days'), (4005, 2, 'text', 'Ben left', '10 days'),
  (4006, null, 'system', 'Ada introduced you. Everyone here can see this chat.', '18 days'),
  (4006, 1, 'intro', 'You two should talk about number 6', '18 days'), (4006, null, 'system', 'Ada left', '16 days'),
  (4006, 10, 'text', 'Still here', '15 days'),
  (4017, null, 'system', E'Ivy\u2060 introduced you. Everyone here can see this chat.', '16 days'),
  (4017, 9, 'intro', 'You two should talk about number 17', '16 days'),
  (4018, null, 'system', E'Fa\u200By\u00A0Ann introduced you. Everyone here can see this chat.', '14 days'),
  (4018, 6, 'intro', 'You two should talk about number 18', '14 days'), (4018, 11, 'text', 'Nice garden', '13 days'),
  (4018, null, 'system', E'Fa\u200By\u00A0Ann left', '12 days'), (4018, 9, 'text', 'Thanks Kim', '8 days'),
  (4018, 11, 'text', 'Ivy does not see this one', '5 days'),
  -- The introducer of this one deleted the account; its first line went with it.
  (4020, 6, 'text', 'Chess tonight?', '24 days')
) as m(chat, n, kind, body, at)
order by pg_temp.ago(m.at), m.body;

-- What a block hid, with the read time the sender saw.
insert into private.hidden_messages (message_id, user_id, read_at)
select m.id, pg_temp.id(h.n), pg_temp.ago(h.read)
from (values ('This one Ben never sees', 2, '12 days'), ('Ivy does not see this one', 9, '6 days')) as h(body, n, read)
join public.messages m on m.body = h.body;

-- ===========================================================================================
-- Blocks, reports, notifications, codes, bumps, counters
-- ===========================================================================================

insert into public.blocks (blocker_id, blocked_id, created_at)
values (pg_temp.id(2), pg_temp.id(5), pg_temp.ago('10 days')),     -- one way, with a chat between them
       (pg_temp.id(9), pg_temp.id(11), pg_temp.ago('6 days')),     -- in a group chat that both are in
       (pg_temp.id(10), pg_temp.id(12), pg_temp.ago('2 days')),
       (pg_temp.id(12), pg_temp.id(10), pg_temp.ago('1 day')),     -- and back
       (pg_temp.id(10), pg_temp.id(11), pg_temp.ago('2 days')),
       (pg_temp.id(7), pg_temp.id(9), pg_temp.ago('3 days'));      -- two who share nothing

insert into public.reports (reporter_id, reported_id, reason, note, created_at)
values (pg_temp.id(2), pg_temp.id(5), 'harassment', 'Eve keeps writing to Ben', pg_temp.ago('10 days')),
       (pg_temp.id(3), pg_temp.id(7), 'impersonation', null, pg_temp.ago('9 days')),
       (pg_temp.id(9), pg_temp.id(6), 'spam', 'Fay again, says Ivy', pg_temp.ago('8 days')),
       (pg_temp.id(10), pg_temp.id(11), 'other', 'Something else', pg_temp.ago('2 days')),
       (pg_temp.id(4), pg_temp.id(5), 'spam', 'Long ago', pg_temp.ago('200 days'));

insert into public.notifications (user_id, kind, request_id, conversation_id, actor_id, created_at)
select pg_temp.id(n.n), n.kind, pg_temp.id(n.r), pg_temp.id(n.chat), pg_temp.id(n.actor), pg_temp.ago(n.at)
from (values
  (1, 'connected', null, null, 2, '50 days'), (2, 'connected', null, null, 1, '120 days'),
  (3, 'upgraded', null, null, 1, '49 days'), (4, 'already_connected', null, null, 1, '30 days'),
  (1, 'intro_request', 3001, null, null, '1 day'), (2, 'intro_vouched', 3004, null, null, '2 days'),
  (1, 'intro_closed', 3012, null, null, '10 hours'), (2, 'intro_accepted', 3005, 4005, null, '20 days')
) as n(n, kind, r, chat, actor, at)
order by pg_temp.ago(n.at);

insert into public.qr_tokens (token_hash, user_id, created_at, expires_at, redeemed_at)
values (encode(sha256('one'), 'hex'), pg_temp.id(1), pg_temp.ago('10 seconds'), pg_temp.ago('-50 seconds'), null),
       (encode(sha256('two'), 'hex'), pg_temp.id(1), pg_temp.ago('5 minutes'), pg_temp.ago('4 minutes'), pg_temp.ago('4 minutes 30 seconds')),
       (encode(sha256('three'), 'hex'), pg_temp.id(4), pg_temp.ago('2 hours'), pg_temp.ago('119 minutes'), null);

insert into public.bumps (user_id, at, state, matched_with, outcome)
values (pg_temp.id(1), pg_temp.ago('1 minute'), 'open', null, null),
       (pg_temp.id(2), pg_temp.ago('2 minutes'), 'matched', pg_temp.id(4), 'connected'),
       (pg_temp.id(4), pg_temp.ago('2 minutes'), 'matched', pg_temp.id(2), 'already');

insert into private.block_calls (user_id, called_at)
values (pg_temp.id(2), pg_temp.ago('10 days')), (pg_temp.id(10), pg_temp.ago('30 minutes'));
insert into private.ai_calls (user_id, called_at)
values (pg_temp.id(1), pg_temp.ago('30 minutes')), (pg_temp.id(1), pg_temp.ago('3 hours')),
       (pg_temp.id(8), pg_temp.ago('10 minutes'));
insert into private.ask_limit_exempt (user_id, created_at) values (pg_temp.id(1), pg_temp.ago('5 days'));

alter table public.profiles enable trigger user;
alter table public.connections enable trigger user;
alter table public.intro_requests enable trigger user;
alter table public.intro_targets enable trigger user;
alter table public.messages enable trigger user;
