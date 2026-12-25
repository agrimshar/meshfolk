-- What people may write: names, sentences, tags and messages.
--
-- 1. Cleaning     characters that never show, or that turn the text around, leave it.
-- 2. The filter   private.blocked_terms, read word by word. New error code: text_not_allowed.
-- 3. First names  what a new one may hold.
-- 4. Names in a text: does it name somebody, and the text without them.
--
-- To guard a new text column:
--   create trigger <table>_check_text before insert or update of <column> on public.<table>
--     for each row execute function private.check_text('text', '<column>');
-- 'text' for sentences and messages, 'labels' for names and tags (stricter, and no links).

-- ===========================================================================================
-- 1. Cleaning
-- ===========================================================================================

-- Takes out what never shows (controls, zero-width characters, fillers) and what changes the
-- direction of the text around it; every run of spaces, of any kind, becomes one space. A joiner
-- (U+200C, U+200D) stays between two visible characters, where Persian, Hindi and emoji need it,
-- and so do the hidden letters behind a black flag (they make it the flag of Wales).
create function private.clean_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(p_text,
    '[\u0001-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF0-\uFFFB]|(?<!\U0001F3F4[\U000E0020-\U000E007F]{0,6})[\U000E0000-\U000E0FFF]', '', 'g'),
    '[[:space:]\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\u3000]', ' ', 'g'),
    '(?<![^ ])[\u200C\u200D]+|(?<=[\u200C\u200D])[\u200C\u200D]+|[\u200C\u200D]+(?= |$)', '', 'g'),
    ' +', ' ', 'g'), ' ');
$$;

-- For a name also: no variation selectors, and a joiner only inside a script that has a use for
-- it. "Sam" with one in the middle would be a second Sam that nobody can tell apart.
create function private.clean_name(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select private.clean_text(regexp_replace(regexp_replace(p_text,
    '[\uFE00-\uFE0F\U000E0000-\U000E0FFF]', '', 'g'),
    '(?<![\u200C\u200D\u0600-\u109F\u1780-\u18AF\uA840-\uABFF\U00010A00-\U00011FFF])[\u200C\u200D]+|[\u200C\u200D]+(?![\u200C\u200D\u0600-\u109F\u1780-\u18AF\uA840-\uABFF\U00010A00-\U00011FFF])', '', 'g'));
$$;

-- ===========================================================================================
-- 2. The filter
-- ===========================================================================================
-- A text is compared with private.blocked_terms word by word, never inside a word, in every way
-- a person could read it (private.text_readings): without capitals, accents and characters
-- nobody sees, with digits, signs and look-alikes as the letters they copy (n1g...), without the
-- marks inside a word (n-ig...), with letters spelled out one by one (n i g...), and with chat
-- spelling written out ("im gonna", "u"). Whole words are what keeps "Scunthorpe", "snigger",
-- "Niger" and "spic and span" out of it.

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

-- severity 2: refused everywhere.
--          1: refused in first names and tags only (words that have a place in a sentence, such as
--             "I work against child pornography").
--          0: refused in first names only. A name stands in a question on a stranger's phone ("...
--             scanned your code"), with nothing around it that says who wrote it. "meshfolk"
--             itself is in name_ok(), because it may not be part of a longer word either.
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
  constraint blocked_terms_kind_check check (kind in ('slur', 'minors', 'threat', 'abuse', 'reserved')),
  constraint blocked_terms_severity_check check (severity in (0, 1, 2))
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
-- In first names only. A word that is on the list already keeps its severity.
insert into private.blocked_terms (term, kind, severity) values
  ('support', 'reserved', 0), ('admin', 'reserved', 0), ('administrator', 'reserved', 0),
  ('official', 'reserved', 0), ('team', 'reserved', 0), ('staff', 'reserved', 0),
  ('moderator', 'reserved', 0), ('helpdesk', 'reserved', 0), ('help desk', 'reserved', 0),
  ('customer service', 'reserved', 0),
  ('kys', 'threat', 0), ('kill yourself', 'threat', 0), ('kill you', 'threat', 0),
  ('kill your', 'threat', 0), ('kill her', 'threat', 0), ('kill him', 'threat', 0),
  ('where you live', 'threat', 0), ('i will find you', 'threat', 0), ('suicide', 'threat', 0),
  ('rape', 'threat', 0), ('rapist', 'threat', 0),
  ('fuck', 'abuse', 0), ('fucker', 'abuse', 0), ('fucking', 'abuse', 0), ('motherfucker', 'abuse', 0),
  ('shit', 'abuse', 0), ('bitch', 'abuse', 0), ('whore', 'abuse', 0), ('slut', 'abuse', 0),
  ('cunt', 'abuse', 0), ('asshole', 'abuse', 0), ('penis', 'abuse', 0), ('vagina', 'abuse', 0),
  ('pussy', 'abuse', 0), ('dildo', 'abuse', 0), ('porn', 'abuse', 0), ('porno', 'abuse', 0),
  ('nudes', 'abuse', 0), ('sex', 'abuse', 0), ('pedophile', 'abuse', 0), ('paedophile', 'abuse', 0)
on conflict (term) do nothing;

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
-- 3. First names
-- ===========================================================================================

-- May this be a new first name? It has been through clean_name(). 1 to 40 characters: letters of
-- any script with their marks, spaces, hyphens, apostrophes, full stops, and the signs that stand
-- for one of these in Hebrew, Catalan, Japanese and Tibetan. No digit, @, + or /. At most five
-- words, and no pile of marks that runs into the line above. The collation says what a letter is:
-- with the database's own, a C library may count the digits of other scripts as letters.
-- The app says the same before it asks: nameProblem() in src/features/profile/model.ts.
create function private.name_ok(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text collate "unicode" := p_name;
begin
  return coalesce(
    char_length(p_name) between 1 and 40
    and v_name ~ ('^[[:alpha:]\u200C\u200D .''\u2018\u2019\u05F3\u2010\u05BE\u00B7\u30FB\u0F0B' || private.tag_marks() || '-]+$')
    and v_name ~ '[[:alpha:]]'
    and p_name !~ ('^[' || private.tag_marks() || ']|[' || private.tag_marks() || ']{5}')
    and p_name !~ '(?:[^ ]+ ){5}'
    and replace(array_to_string(private.text_readings(p_name), '|'), ' ', '') !~ 'm+e+s+h+f+o+l+k'
    and not private.has_blocked_term(p_name, 0),
    false);
end;
$$;

-- ===========================================================================================
-- 4. Names in a text
-- ===========================================================================================

-- Does a text name this person? Whole words, whatever the case, the accents and a possessive s.
-- The first word of the name counts, and any longer one ("Mary Ann Miller": Mary, Miller). A name
-- that is an ordinary word too ("Will", "Can") or one letter counts when it is written like a
-- name; "a" and "I" never do. Scripts that put no space between words: the whole name, anywhere.
--   p_reader: the name of whoever reads the text. A word of their own name gives nobody away: not
-- "Sam" to a Sam who is introduced to a Sam, nor "Mary" to Mary Ann who is introduced to Mary Lou.
create function private.names_person(p_text text, p_name text, p_reader text default '')
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]' then
      char_length(p_name) > 1
      and private.fold_text(p_name) <> private.fold_text(p_reader)
      and position(btrim(private.fold_text(p_name)) in private.fold_text(p_text)) > 0
    else exists (
      select 1
      from regexp_split_to_table(btrim(private.fold_text(p_name)), ' ') with ordinality as w (word, n)
      where w.word not in ('', 'a', 'i')
        and (w.n = 1 or char_length(w.word) > 3)
        and position(' ' || w.word || ' ' in private.fold_text(p_text)) > 0
        and position(' ' || w.word || ' ' in private.fold_text(p_reader)) = 0
        and ((char_length(w.word) > 1
              and w.word not in ('an', 'are', 'art', 'bill', 'can', 'chase', 'dawn', 'do', 'drew', 'even',
                                 'faith', 'frank', 'grace', 'guy', 'he', 'hope', 'hunter', 'in', 'joy',
                                 'long', 'mark', 'may', 'my', 'odd', 'per', 'rich', 'rose', 'see', 'sky',
                                 'so', 'song', 'star', 'summer', 'sun', 'sunny', 'the', 'to', 'will', 'you'))
             or private.strip_invisible(p_text) ~ ('\m(' || initcap(w.word) || '|' || upper(w.word) || ')\M')))
  end;
$$;

-- A text without the first names of these people, for the copy that is kept.
create function private.without_names(p_text text, p_names text[])
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_text text := p_text;
  v_name text;
begin
  -- Scripts that put no space between words: the name wherever it stands.
  foreach v_name in array p_names loop
    if v_name ~ '[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]' and char_length(v_name) > 1 then
      v_text := replace(v_text, v_name, '(name)');
    end if;
  end loop;
  -- The others word by word, as names_person() knows them: "will" is a word, "Will" is Will. The later
  -- parts of a name go too when they are short ("Ann" in "Fay Ann"), but only with a capital: "de" and
  -- "la" are words.
  return (
    select string_agg(
             case when w.word ~ '[[:alpha:]]' and exists (
                         select 1
                         from unnest(p_names) as n (name)
                         cross join lateral regexp_split_to_table(btrim(n.name), '\s+') as part (word)
                         where n.name !~ '[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]'
                           and (private.names_person(w.word, n.name)
                                or (w.word ~ '^[[:upper:]]' and private.names_person(w.word, part.word))))
                  then '(name)' else w.word end, '' order by w.ord)
    from (select m.run[1] as word, m.ord
          from regexp_matches(v_text,
                 '([[:alnum:]''’' || private.tag_marks() || ']+|[^[:alnum:]''’' || private.tag_marks() || ']+)', 'g')
               with ordinality as m (run, ord)) w);
end;
$$;

-- ===========================================================================================
-- Grants
-- ===========================================================================================

revoke all on function
  private.clean_text(text),
  private.clean_name(text),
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
  private.name_ok(text),
  private.names_person(text, text, text),
  private.without_names(text, text[])
from public, anon, authenticated, service_role;
