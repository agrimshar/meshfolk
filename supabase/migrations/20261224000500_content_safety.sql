-- Content safety, AI permission and data rights, server side.
--
-- 1. The person's choice about AI (profiles.ai_enabled) and "I'm 18 or older"
--    (profiles.adult_confirmed_at): get_my_profile, update_profile, set_ai_enabled. Another first
--    name: 3 times in 30 days, also in the lines of group chats (private.name_changes).
-- 2. ai_allow_call: nothing without permission, a cap per person, a lower one for new accounts
--    and one for everybody together. ai_network_tags: a rare second-hop tag stays private.
-- 3. The text filter: private.blocked_terms, private.text_ok, private.label_ok and one trigger
--    function, private.check_text. New error code: text_not_allowed.
-- 4. Reports: three more reasons, and report_message with a copy of the message for staff.
-- 5. export_my_data: a copy of what I put into meshfolk.
--
-- Old app builds keep working: update_profile without the new arguments records null for both,
-- and a null AI choice means the `ai` function answers "unavailable", as with AI switched off.

-- ===========================================================================================
-- 1. My profile: the AI choice and the age confirmation
-- ===========================================================================================

-- ai_enabled: null until the person chooses; only true lets their sentence, speech, searches and
-- asks reach the AI, also when somebody else's draft needs their ask. First names and tags are
-- outside it: a contact who uses AI sends the names they write to, and tags without names.
-- adult_confirmed_at: when they said they are 18 or older. null: never asked (an older build).
-- Neither is granted to an API role, like tour_done_at.
alter table public.profiles
  add column ai_enabled boolean,
  add column adult_confirmed_at timestamptz;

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
           'avatar', p.avatar, 'created_at', p.created_at, 'updated_at', p.updated_at,
           'tour_done_at', p.tour_done_at, 'ai_enabled', p.ai_enabled,
           'adult_confirmed_at', p.adult_confirmed_at)
  from public.profiles p
  where p.id = p_me;
$$;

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

-- One row per change of a first name, kept 30 days, for its limit of 3 in that time. People know
-- each other here by a first name and a picture, so neither may change from day to day.
create table private.name_changes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  changed_at timestamptz not null default now()
);
create index name_changes_user_idx on private.name_changes (user_id, changed_at);
alter table private.name_changes enable row level security;
revoke all on private.name_changes from public, anon, authenticated, service_role;

-- Creates my profile at the end of onboarding, or changes it. A null argument keeps the value.
-- New: p_ai_enabled (the AI choice made during onboarding) and p_adult. p_adult true records
-- the time once; it never moves. false is refused: there is no "no" to record.
-- Another first name also goes into the lines of my group chats that hold it
-- (private.lines_naming), and the 4th change in 30 days is rate_limited: nothing is changed then.
drop function public.update_profile(text, text, text[], integer);

create function public.update_profile(
  p_first_name text default null,
  p_bio text default null,
  p_tags text[] default null,
  p_avatar integer default null,
  p_ai_enabled boolean default null,
  p_adult boolean default null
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
  v_was text;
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
  if p_adult is false then
    raise exception 'invalid_input';
  end if;

  select p.first_name into v_was from public.profiles p where p.id = v_me for update;

  if found then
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
           ai_enabled = coalesce(p_ai_enabled, p.ai_enabled),
           adult_confirmed_at = coalesce(p.adult_confirmed_at, case when p_adult then now() end),
           updated_at = now()
     where p.id = v_me;
  else
    if v_first_name is null then
      raise exception 'invalid_input';
    end if;
    insert into public.profiles (id, first_name, bio, tags, avatar, ai_enabled, adult_confirmed_at)
    values (v_me, v_first_name, v_bio, coalesce(v_tags, '{}'),
            coalesce(p_avatar::smallint, private.default_avatar(v_me)),
            p_ai_enabled, case when p_adult then now() end)
    on conflict (id) do nothing;
  end if;

  return private.my_profile(v_me);
end;
$$;

-- leave_conversation(chat): as before, but it holds my profile from the start. A change of my name
-- at the same moment comes before it or after it, so the line never keeps the old one.
create or replace function public.leave_conversation(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_profile();
  v_name text;
begin
  select p.first_name into v_name from public.profiles p where p.id = v_me for key share;

  update public.conversation_members cm
     set left_at = now()
    from public.conversations c
   where c.id = cm.conversation_id
     and c.kind = 'intro'
     and cm.conversation_id = p_conversation
     and cm.user_id = v_me
     and cm.left_at is null;

  if not found then
    raise exception 'not_allowed';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (p_conversation, null, 'system', v_name || ' left');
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

-- ===========================================================================================
-- 2. The `ai` Edge Function's two functions (service_role only)
-- ===========================================================================================

-- AI calls per UTC day, all accounts together. Holds no user id, so deleting an account does
-- not give its calls back.
create table private.ai_days (
  day date primary key,
  calls integer not null
);
alter table private.ai_days enable row level security;
revoke all on private.ai_days from public, anon, authenticated, service_role;

-- The most AI calls a day, all accounts together: a ceiling on the bill.
create function private.ai_daily_cap()
returns integer
language sql
immutable
set search_path = ''
as $$ select 5000 $$;

-- May this person's words go to the AI now? Counts the call if so.
--   Permission  with a profile: ai_enabled is true, nothing else counts. Before the profile
--               exists: only the two onboarding actions, and only with p_consent (the request's
--               own p_consent, sent after the person chose). Never while suspended.
--               draft_vouch also needs p_ask, the ask as it was sent to this person: it is
--               somebody else's text, so everybody who sent them that text must have said yes.
--   Limits      60 calls per rolling hour, 20 while the account is under a day old, and
--               private.ai_daily_cap() for everybody together.
drop function public.ai_allow_call(uuid, text);

create function public.ai_allow_call(
  p_user uuid,
  p_action text,
  p_consent boolean default false,
  p_ask text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_joined timestamptz;
  v_profile boolean;
  v_on boolean;
  v_recent integer;
begin
  select u.created_at, p.id is not null, p.ai_enabled
    into v_joined, v_profile, v_on
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user;

  if not found or private.is_suspended(p_user) then
    return false;
  end if;
  if v_profile then
    if v_on is not true then
      return false;
    end if;
  elsif p_consent is not true
        or p_action is null
        or p_action not in ('tags_from_bio', 'bio_from_speech') then
    return false;
  end if;
  if p_action = 'draft_vouch' and not coalesce((
       select bool_and(w.ai_enabled is true)
       from public.intro_requests r
       join public.profiles w on w.id = r.requester_id
       where r.mutual_id = p_user and r.message = p_ask), false) then
    return false;
  end if;

  -- One call at a time per person, so parallel calls are counted one by one.
  perform pg_advisory_xact_lock(hashtextextended('meshfolk:ai:' || p_user::text, 0));
  delete from private.ai_calls a
   where a.user_id = p_user and a.called_at <= now() - interval '1 hour';
  select count(*) into v_recent from private.ai_calls a where a.user_id = p_user;
  if v_recent >= (case when v_joined > now() - interval '1 day' then 20 else 60 end) then
    return false;
  end if;

  insert into private.ai_days as d (day, calls)
  values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update set calls = d.calls + 1
    where d.calls < private.ai_daily_cap();
  if not found then
    return false;
  end if;

  insert into private.ai_calls (user_id) values (p_user);
  return true;
end;
$$;

-- The tags the AI may match an ask to: every tag of my own contacts, and a second-hop tag only
-- when at least two people hold it, so one search cannot point at one person I have not met.
create or replace function public.ai_network_tags(p_user uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with direct as (
    select c.user_b as id
    from public.connections c
    where c.user_a = p_user
      and not private.blocked_either(p_user, c.user_b)
  ),
  second_hop as (
    select distinct c2.user_b as id
    from public.connections c1
    join public.connections c2 on c2.user_a = c1.user_b and c2.kind = 'met'
    where c1.user_a = p_user
      and c1.kind = 'met'
      and c2.user_b <> p_user
      and c2.user_b not in (select d.id from direct d)
      and private.met_both(p_user, c1.user_b)
      and private.met_both(c1.user_b, c2.user_b)
      and not private.blocked_either(p_user, c1.user_b)
      and not private.blocked_either(p_user, c2.user_b)
  ),
  offered as (
    select t.tag
    from direct d
    join public.profiles p on p.id = d.id
    cross join lateral unnest(p.tags) as t(tag)
    union
    select t.tag
    from second_hop s
    join public.profiles p on p.id = s.id
    cross join lateral unnest(p.tags) as t(tag)
    group by t.tag
    having count(*) >= 2
  )
  select coalesce((array_agg(o.tag order by o.tag))[1:500], '{}') from offered o;
$$;

-- ===========================================================================================
-- 3. The text filter
-- ===========================================================================================
-- A text is compared with private.blocked_terms word by word, never inside a word, in every way
-- a person could read it (private.text_readings): without capitals, accents and characters
-- nobody sees, with digits, signs and look-alikes as the letters they copy (n1g...), without the
-- marks inside a word (n-ig...), with letters spelled out one by one (n i g...), and with chat
-- spelling written out ("im gonna", "u"). Whole words are what keeps "Scunthorpe", "snigger",
-- "Niger" and "spic and span" out of it.
--
-- To guard a new text column:
--   create trigger <table>_check_text before insert or update of <column> on public.<table>
--     for each row execute function private.check_text('text', '<column>');
-- 'text' for sentences and messages, 'labels' for names and tags (stricter, and no links).

-- Without the characters nobody sees (controls, soft hyphen, zero-width, bidi, blank Hangul,
-- plane 14).
create function private.strip_invisible(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(p_text,
    '[\u0001-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u00AD\u034F\u061C\u115F\u1160\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U000E0000-\U000E0FFF]',
    '', 'g');
$$;

-- Lower case, one form per character, no accents, small capitals and the like as plain letters.
-- "Kike's" is Kike (a first name), not the plural; every other apostrophe goes ("I'll": ill).
create function private.plain_letters(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(regexp_replace(
    translate(
      lower(regexp_replace(
        normalize(private.strip_invisible(p_text), nfkd),
        '[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]', '', 'g')),
      'ıɩɪɨłʟøđɖɗɡɢɑᴀʙᴄᴅᴇꜰʜᴊᴋᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ',
      'iiiillodddggaabcdefhjkmnoprstuvwyz'),
    '[''`\u00B4\u02BC\u2018\u2019\u2032]s(?![[:alnum:]])', '', 'g'),
    '[''`\u00B4\u02BC\u2018\u2019\u2032]', '', 'g');
$$;

-- The words of a text: everything that is not a letter, a digit or a mark becomes p_gap, and
-- there is one space between words and at both ends.
create function private.words_of(p_letters text, p_gap text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select ' ' || btrim(regexp_replace(
           regexp_replace(p_letters,
             '[\u0021-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u007E\u00A1-\u00BF\u00D7\u00F7\u0640\u2010-\u2029\u2030-\u205E\u20A0-\u20CF\u2100-\u2BFF\u3001-\u303F\u30FB\U0001F000-\U0001FAFF]+',
             p_gap, 'g'),
           '[[:space:]]+', ' ', 'g')) || ' ';
$$;

-- How a term is stored, and how a text without tricks is read.
create function private.fold_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select private.words_of(private.plain_letters(p_text), ' ');
$$;

-- Digits, signs, letter emoji, and Greek and Cyrillic look-alikes as the letters they stand for,
-- in words that also hold plain letters. A word of digits alone ("step 1") stays as it is.
-- p_one is what 1 and | read as: i or l.
create function private.unmask_text(p_letters text, p_one text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(string_agg(
           case when s.w ~ '[a-z]' and s.w ~ '[^a-z]' then
             translate(
               regexp_replace(s.w, '(?<=[a-z0-9])!(?=[a-z0-9])', '1', 'g'),
               '013456789@$€£|' || 'аеорсухіѕјкмтһӏ' || 'αβεηικμνορτυχγ',
               'o' || p_one || 'easgtbgasel' || p_one || 'aeopcyxisjkmthl' || 'abenikmvoptuxy')
           else s.w end, ' ' order by s.ord), '')
  from regexp_split_to_table(
         -- 🅐 🅰 🇦 (three runs of 26; 🄰 is already a letter by now)
         translate(p_letters,
           (select string_agg(chr(f.first + i.n), '' order by f.first, i.n)
            from unnest(array[127312, 127344, 127462]) as f(first), generate_series(0, 25) as i(n)),
           repeat('abcdefghijklmnopqrstuvwxyz', 3)),
         '[[:space:]]+') with ordinality as s(w, ord);
$$;

-- Chat spelling written out: " ur a " is " you are a ". Without p_force the words that only add
-- force are left out as well: " im gonna fucking kill u " is " i am going to kill you ".
create function private.plain_speech(p_words text, p_force boolean)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
           ' ' || coalesce(string_agg(
             coalesce(nullif(m.plain, ''), case s.w when 'fuckin' then 'fucking' else s.w end),
             ' ' order by s.ord), '') || ' ',
           ' your (an?) ', ' you are \1 ', 'g')
  from regexp_split_to_table(btrim(p_words), ' ') with ordinality as s(w, ord)
  left join (values
    ('u', 'you'), ('ya', 'you'), ('ur', 'your'), ('urself', 'yourself'), ('youre', 'you are'),
    ('im', 'i am'), ('ill', 'i will'), ('ima', 'i am going to'), ('imma', 'i am going to'),
    ('gonna', 'going to'), ('wanna', 'want to'),
    ('fucking', ''), ('fuckin', ''), ('literally', ''), ('really', ''), ('seriously', ''),
    ('actually', ''), ('just', '')) as m(chat, plain) on m.chat = s.w
  where p_force or m.plain is distinct from '';
$$;

-- Every way to read a text, each once. A plain sentence has one or two.
create function private.text_readings(p_text text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  with plain as (select private.plain_letters(p_text) as t),
  letters as (
    select p.t from plain p
    union select private.unmask_text(p.t, 'i') from plain p
    union select private.unmask_text(p.t, 'l') from plain p
  ),
  words as (
    select private.words_of(l.t, ' ') as w from letters l
    union select private.words_of(l.t, '') from letters l
  ),
  joined as (
    select w.w from words w
    -- Two single letters in a row are one word: " k i l l " is "kill".
    union select regexp_replace(w.w, '(?<= [^ ]) (?=[^ ] )', '', 'g') from words w
  ),
  spoken as (
    select j.w from joined j
    union select private.plain_speech(j.w, f.force) from joined j, (values (true), (false)) as f (force)
  )
  select array_agg(s.w) from spoken s;
$$;

-- A term as a regular expression in which every letter may be repeated: "abba" is a+b{2,}a+.
-- Doubled letters stay doubled at least, so the double g keeps the country Niger out. A single
-- word under six letters is taken as it is: "kikkes" is Danish.
create function private.term_pattern(p_term text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when p_term !~ ' ' and char_length(p_term) < 6 then p_term
              else string_agg(
                     case when m.run[2] = ' ' then ' '
                          when char_length(m.run[1]) = 1 then m.run[2] || '+'
                          else m.run[2] || '{' || char_length(m.run[1]) || ',}' end,
                     '' order by m.ord) end
  from regexp_matches(p_term, '((.)\2*)', 'g') with ordinality as m(run, ord);
$$;

-- Severity 2: refused everywhere. Severity 1: refused in first names and tags only (words that
-- have a place in a sentence, such as "I work against child pornography").
-- Staff edit this table in Studio or psql; a change counts from the next save. Before adding a
-- word, look for its innocent meanings, names and other languages: "Kike" is a first name,
-- "en retard" is French for late, "kys" is Danish for kiss, SPICS is a program. When it has any,
-- add a phrase. Write phrases in full ("i am going to", "you"): chat spelling is read that way.
create table private.blocked_terms (
  term text primary key,
  kind text not null,
  severity smallint not null,
  pattern text not null generated always as (private.term_pattern(term)) stored,
  constraint blocked_terms_term_check check (term <> '' and private.fold_text(term) = ' ' || term || ' '),
  constraint blocked_terms_kind_check check (kind in ('slur', 'minors', 'threat', 'abuse')),
  constraint blocked_terms_severity_check check (severity in (1, 2))
);
alter table private.blocked_terms enable row level security;
revoke all on private.blocked_terms from public, anon, authenticated, service_role;

insert into private.blocked_terms (term, kind, severity) values
  -- Slurs. A word with an innocent meaning is here only as a phrase.
  ('nigger', 'slur', 2), ('niggers', 'slur', 2), ('niggerz', 'slur', 2),
  ('faggot', 'slur', 2), ('faggots', 'slur', 2), ('faggotz', 'slur', 2),
  ('raghead', 'slur', 2), ('ragheads', 'slur', 2),
  ('towelhead', 'slur', 2), ('towelheads', 'slur', 2),
  ('jigaboo', 'slur', 2), ('jigaboos', 'slur', 2),
  ('gooks', 'slur', 2), ('kikes', 'slur', 2),
  ('porch monkey', 'slur', 2), ('porch monkeys', 'slur', 2),
  ('dirty gook', 'slur', 2), ('dirty kike', 'slur', 2),
  ('dirty spic', 'slur', 2), ('dirty spics', 'slur', 2),
  ('dirty chink', 'slur', 2), ('dirty chinks', 'slur', 2),
  ('dirty paki', 'slur', 2), ('dirty pakis', 'slur', 2),
  ('fucking gook', 'slur', 2), ('fucking kike', 'slur', 2),
  ('fucking spic', 'slur', 2), ('fucking spics', 'slur', 2),
  ('fucking chink', 'slur', 2), ('fucking chinks', 'slur', 2),
  ('fucking paki', 'slur', 2), ('fucking pakis', 'slur', 2),
  ('fucking fag', 'slur', 2), ('fucking fags', 'slur', 2),
  ('fucking dyke', 'slur', 2), ('fucking dykes', 'slur', 2),
  ('fucking retard', 'slur', 2), ('fucking retards', 'slur', 2),
  ('nigga', 'slur', 1), ('niggas', 'slur', 1), ('niggaz', 'slur', 1),
  ('heil hitler', 'slur', 1), ('sieg heil', 'slur', 1),
  -- Sexual solicitation of minors.
  ('kiddie porn', 'minors', 2), ('kiddy porn', 'minors', 2), ('kid porn', 'minors', 2),
  ('preteen porn', 'minors', 2), ('underage porn', 'minors', 2), ('loli porn', 'minors', 2),
  ('child porn pics', 'minors', 2), ('child porn videos', 'minors', 2),
  ('child porn links', 'minors', 2), ('buy child porn', 'minors', 2),
  ('sell child porn', 'minors', 2), ('selling child porn', 'minors', 2),
  ('send child porn', 'minors', 2), ('trade child porn', 'minors', 2),
  ('kid nudes', 'minors', 2), ('kids nudes', 'minors', 2), ('teen nudes', 'minors', 2),
  ('preteen nudes', 'minors', 2), ('underage nudes', 'minors', 2),
  ('nudes of kids', 'minors', 2), ('nudes of minors', 'minors', 2), ('nudes of children', 'minors', 2),
  ('have sex with kids', 'minors', 2), ('have sex with children', 'minors', 2),
  ('have sex with minors', 'minors', 2), ('have sex with a minor', 'minors', 2),
  ('have sex with a child', 'minors', 2), ('sex with little kids', 'minors', 2),
  ('sex with little girls', 'minors', 2), ('sex with little boys', 'minors', 2),
  ('sex with underage', 'minors', 2),
  ('child porn', 'minors', 1), ('child pornography', 'minors', 1),
  -- Threats.
  ('i will kill you', 'threat', 2), ('i am going to kill you', 'threat', 2),
  ('i want to kill you', 'threat', 2),
  ('i will kill your family', 'threat', 2), ('i am going to kill your family', 'threat', 2),
  ('i will murder you', 'threat', 2), ('i am going to murder you', 'threat', 2),
  ('i will rape you', 'threat', 2), ('i am going to rape you', 'threat', 2),
  ('i want to rape you', 'threat', 2),
  ('i will rape your', 'threat', 2), ('i am going to rape your', 'threat', 2),
  ('i will stab you', 'threat', 2), ('i am going to stab you', 'threat', 2),
  ('i will beat you to death', 'threat', 2), ('i will find you and kill you', 'threat', 2),
  ('slit your throat', 'threat', 2), ('slit your wrists', 'threat', 2),
  ('go kill yourself', 'threat', 2), ('go hang yourself', 'threat', 2), ('you should kill yourself', 'threat', 2),
  ('please kill yourself', 'threat', 2), ('you deserve to die', 'threat', 2),
  ('gas the jews', 'threat', 2), ('kill all jews', 'threat', 2),
  ('kill all muslims', 'threat', 2), ('kill all gays', 'threat', 2),
  -- Abuse of the reader: a few phrases that nobody can mean kindly. This is no swear filter. A
  -- crude word alone, a crude word about a thing, and what one would say to comfort somebody
  -- ("you are not ...") stay free; for the rest there are block and report.
  ('go fuck yourself', 'abuse', 2), ('go and fuck yourself', 'abuse', 2),
  ('eat shit and die', 'abuse', 2), ('go die in a fire', 'abuse', 2),
  ('i hope you die in a fire', 'abuse', 2), ('i hope you get cancer', 'abuse', 2),
  ('i hope you get raped', 'abuse', 2), ('you deserve to be raped', 'abuse', 2),
  ('suck my dick', 'abuse', 2), ('suck my cock', 'abuse', 2),
  ('you piece of shit', 'abuse', 2), ('you worthless piece of shit', 'abuse', 2),
  ('you are a piece of shit', 'abuse', 2), ('you are a worthless piece of shit', 'abuse', 2),
  ('you are a cunt', 'abuse', 2), ('you are a retard', 'abuse', 2), ('you are retarded', 'abuse', 2);
insert into private.blocked_terms (term, kind, severity)
select o.opening || ' ' || w.word, 'abuse', 2
from unnest(array['you fucking', 'you stupid', 'you dumb', 'you ugly',
                  'you are a fucking', 'you are a stupid', 'you are a dumb', 'you are an ugly']) as o (opening),
     unnest(array['bitch', 'cunt', 'whore', 'slut']) as w (word);

-- Does the text hold a term of at least this severity?
create function private.has_blocked_term(p_text text, p_severity integer)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Every column this guards is shorter; the cut keeps a huge body from costing time here
  -- before its size check refuses it.
  v_text text := left(p_text, 4000);
  v_any text;
  v_words text;
  v_spelled text;
begin
  select string_agg(b.pattern, '|'),
         string_agg(b.pattern, '|') filter (where b.term !~ ' ')
    into v_any, v_words
  from private.blocked_terms b
  where b.severity >= p_severity;
  if v_any is null then
    return false;
  end if;

  -- Digits hung on a word change nothing.
  if array_to_string(private.text_readings(v_text), '') ~ (' [0-9]*(?:' || v_any || ')[0-9]* ') then
    return true;
  end if;

  -- Letters spelled out one by one, four or more. The words around them ("a n i g...") may be
  -- single letters too, so here a word may start inside the run; "s n i g g e r" is still the
  -- ordinary word.
  select string_agg(replace(m.run[1], ' ', ''), ' ')
    into v_spelled
  from regexp_matches(private.fold_text(v_text), '((?: [^ ]){4,})(?= )', 'g') as m(run);
  return coalesce(
    private.unmask_text(v_spelled, 'i') ~ ('(?<!s)(?:' || v_words || ')')
    or private.unmask_text(v_spelled, 'l') ~ ('(?<!s)(?:' || v_words || ')'),
    false);
end;
$$;

-- A web address: a scheme, "www." or a name with a common ending. "asp.net" and "socket.io" are
-- skills. Names are often written without a space ("Md.Rahman"), so only known endings count.
-- supabase/functions/ai/draftCheck.ts is stricter with what the AI writes.
create function private.has_link(p_text text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
           lower(translate(normalize(private.strip_invisible(p_text), nfkc), '。', '.')),
           '(?<![[:alnum:]])(?:(?:asp|ado|vb|ml)\.net|(?:socket|itch|draw)\.io|fast\.ai)(?!\.?[[:alnum:]])', '', 'g')
         ~ ('://|(?<![[:alnum:]])https?:|(?<![[:alnum:]])www\.|(?<![[:alnum:]])(?:t|wa|x)\.(?:me|co|com)(?![[:alnum:]])'
            || '|[[:alnum:]-]{2}\.(?:com|org|net|info|biz|co|me|ly|gg|xyz|link|site|online|shop|store|club|top|live|page|io|ai|app|dev'
            || '|tech|blog|cloud|website|space|email|chat|money|casino|bet|vip|win|fun|pro'
            || '|ru|cn|tk|cc|tv|uk|us|eu|de|fr|in|es|it|nl|pl|pt|be|ch|at|se|dk|cz|ee|gr|ro|hu|ua|tr|br|mx|ar|ca|au|nz|za|jp|kr|to|st|sh|рф)(?![[:alnum:]])');
$$;

-- For a sentence or a message.
create function private.text_ok(p_text text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_text is null or not private.has_blocked_term(p_text, 2);
$$;

-- For a first name or a tag: what everybody who can see the person sees. Stricter, no links.
create function private.label_ok(p_text text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_text is null
      or (not private.has_link(p_text) and not private.has_blocked_term(p_text, 1));
$$;

-- Trigger: check_text('text' or 'labels', column, ...). Text and text[] columns. Raises
-- text_not_allowed to whoever is writing; nothing is stored and nobody else is told. A value
-- that was there before the change passes, so a term added later never blocks an unrelated edit.
create function private.check_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_value jsonb;
  v_text text;
begin
  for v_i in 1 .. tg_nargs - 1 loop
    if not v_new ? tg_argv[v_i] then
      raise exception 'check_text: % has no column %', tg_table_name, tg_argv[v_i];
    end if;
    v_value := v_new -> tg_argv[v_i];
    if jsonb_typeof(v_value) <> 'array' then
      v_value := jsonb_build_array(v_value);
    end if;
    for v_text in select e.value from jsonb_array_elements_text(v_value) as e(value) loop
      if v_text is null or (v_old -> tg_argv[v_i]) ? v_text then
        continue;
      end if;
      if not (case tg_argv[0] when 'labels' then private.label_ok(v_text) else private.text_ok(v_text) end) then
        raise exception 'text_not_allowed';
      end if;
    end loop;
  end loop;
  return new;
end;
$$;

create trigger profiles_check_labels
  before insert or update of first_name, tags on public.profiles
  for each row execute function private.check_text('labels', 'first_name', 'tags');
create trigger profiles_check_text
  before insert or update of bio on public.profiles
  for each row execute function private.check_text('text', 'bio');
create trigger intro_requests_check_labels
  before insert on public.intro_requests
  for each row execute function private.check_text('labels', 'tags');
create trigger intro_requests_check_text
  before insert on public.intro_requests
  for each row execute function private.check_text('text', 'message');
create trigger intro_targets_check_text
  before insert on public.intro_targets
  for each row execute function private.check_text('text', 'vouch_note');
-- Only what a person types. The vouch note that opens a group chat was checked when it was
-- written, and must not make the other person's Accept fail.
create trigger messages_check_text
  before insert on public.messages
  for each row when (new.kind = 'text')
  execute function private.check_text('text', 'body');

-- ===========================================================================================
-- 4. Reports
-- ===========================================================================================

alter table public.reports drop constraint reports_reason_check;
alter table public.reports add constraint reports_reason_check check (reason in (
  'spam', 'harassment', 'impersonation', 'child_safety', 'sexual_content', 'threats', 'other'));

-- report_message copies the message, so staff can read it after its chat is gone. The report
-- goes when either person deletes their account; private.kept_reports (account safety) reads
-- message_body and message_sent_at by name and keeps the words for 180 days, without names.
alter table public.reports
  add column message_id bigint references public.messages (id) on delete set null,
  add column message_body text,
  add column message_sent_at timestamptz,
  add constraint reports_message_check check (
    (message_body is null) = (message_sent_at is null)
    and (message_id is null or message_body is not null));
create index reports_message_idx on public.reports (message_id) where message_id is not null;

-- One report, of a person or of a message of theirs. Both kinds share the limit of 20 per
-- person per rolling hour (security requirement 10).
create function private.add_report(
  p_me uuid,
  p_user uuid,
  p_reason text,
  p_note text,
  p_message bigint default null,
  p_message_body text default null,
  p_message_sent_at timestamptz default null
)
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

-- report_user(user, reason, note): as before, with three more reasons. Reporting someone who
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

-- Staff only, in Studio or psql (as postgres): both kinds of report, with names. The three
-- message columns are null for a report about a person.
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

-- ===========================================================================================
-- 5. export_my_data
-- ===========================================================================================

-- One row per export, kept 24 hours, for its limit of 5 per rolling 24 hours.
create table private.export_calls (
  user_id uuid not null references public.profiles (id) on delete cascade,
  called_at timestamptz not null default now()
);
create index export_calls_user_idx on private.export_calls (user_id, called_at);
alter table private.export_calls enable row level security;
revoke all on private.export_calls from public, anon, authenticated, service_role;

-- The first names of the other people in a chat, as its header shows them to me.
create function private.chat_names(p_me uuid, p_conversation uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(p.first_name order by cm.joined_at, p.first_name, p.id), '[]'::jsonb)
  from public.conversation_members cm
  join public.profiles p on p.id = cm.user_id
  where cm.conversation_id = p_conversation and cm.user_id <> p_me;
$$;

-- What I put into meshfolk, and the people I met as my own lists show them. First names and no
-- ids. Left out because it is not mine to know: who I could have been introduced to or was not,
-- who passed or ignored, blocks and reports about me, and other people's words.
-- A later table that holds what a person wrote for themselves (private notes) adds its key here.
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
               'tags', to_jsonb(p.tags), 'avatar', p.avatar, 'joined_at', p.created_at,
               'updated_at', p.updated_at, 'adult_confirmed_at', p.adult_confirmed_at)
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.id = v_me),
    -- As get_network() shows them to me.
    'connections', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'first_name', p.first_name, 'kind', c.kind, 'connected_at', c.created_at,
                 'introduced_by', ip.first_name)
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
                                    case when r.status = 'accepted' then 'accepted' else 'closed' end),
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
-- 6. Grants
-- ===========================================================================================

revoke all on function
  private.my_profile(uuid),
  private.ai_daily_cap(),
  private.strip_invisible(text),
  private.plain_letters(text),
  private.words_of(text, text),
  private.fold_text(text),
  private.unmask_text(text, text),
  private.plain_speech(text, boolean),
  private.text_readings(text),
  private.term_pattern(text),
  private.has_blocked_term(text, integer),
  private.has_link(text),
  private.text_ok(text),
  private.label_ok(text),
  private.check_text(),
  private.add_report(uuid, uuid, text, text, bigint, text, timestamptz),
  private.report_note(text, text),
  private.chat_names(uuid, uuid),
  public.update_profile(text, text, text[], integer, boolean, boolean),
  public.set_ai_enabled(boolean),
  public.ai_allow_call(uuid, text, boolean, text),
  public.report_message(bigint, text, text),
  public.export_my_data()
from public, anon, authenticated, service_role;

grant execute on function
  public.update_profile(text, text, text[], integer, boolean, boolean),
  public.set_ai_enabled(boolean),
  public.report_message(bigint, text, text),
  public.export_my_data()
to authenticated;

-- The `ai` Edge Function only.
grant execute on function public.ai_allow_call(uuid, text, boolean, text) to service_role;
