# Meshfolk Handoff

**Platform.** iOS, Android and web from one Expo codebase. A paid Apple Developer account is available.

**Design.** The design system (tokens, components, monsters) and all 64 screens ship with this file. Read `START-HERE.md` for the folder layout and the screen numbers. Where this file and a screen disagree, this file wins on rules and backend, and the screen wins on looks and wording.

## Product

**One line pitch.** Meet people in person. Reach everyone they know, with a vouch and without a cold message.

Meshfolk turns the people you have met in person into warm introductions to people you have not.

Users connect by scanning a live QR code face to face. That is the only way to create a full connection. When someone needs help, they ask their network. Meshfolk finds which of their contacts knows someone relevant. The mutual contact chooses whom to introduce and vouches. The other person accepts or ignores. If accepted, a group chat opens with all three people. If the right person is already a direct connection, you just message them.

There are no public profiles, no public connection lists and no directory. Nobody sees an ask except the people involved.

It should feel premium, human, warm, private and simple. It is not another social network.

## Product rules

These define the product. They are backend rules, not just interface rules. Do not relax them.

1. A full connection is created only by scanning a live QR code in person.
2. QR tokens expire after 60 seconds and work once.
3. Users see first names, avatars, tags and the one sentence for people they have met. Introduced contacts show first name, avatar and tags only.
4. For friends of friends, users see only a line like "Sam knows 2 people who can help". No names. No profiles. The Ask popup may show one "?" for the unknown person, the same whatever the count.
5. Nothing is visible beyond two hops. The Network tab shows only people you have met: no friends-of-friends dots and no network counter.
6. The mutual contact chooses the person to introduce. The requester never sees who was considered.
7. The target can accept or ignore.
8. Decline, ignore and expiry all look the same to the requester. The status is "closed".
9. An introduced contact is a weak tie. Weak ties cannot vouch onward. They become full ties only after an in-person scan.
10. Tags are self-described. The app never says "verified".
11. The client never receives the full graph.
12. Blocking and reporting are silent. The other person is never told.

A live QR scan does not prove two people are in the same room. Token expiry only stops later screenshot reuse. Do not claim more than that. Never write "secure", "verified" or "proves you are together" near the code.

## Look and feel

- Two themes from the tokens: Cream (light) and Olive night (dark). The app follows the phone's setting. The camera screen stays dark in both.
- Source Serif 4 semibold for titles and the wordmark. Google Sans Flex 400 and 500 for everything else. Lucide icons, 24px, 1.75 stroke.
- One filled button per screen. Flat surfaces, no gradients. Glass (`expo-blur`) only for chrome that floats: the search bar, the tab bar, popups. Test glass on a mid-range Android phone early; fall back to a flat surface.
- Popups, not bottom sheets: a centred glass card, 16px in from each edge.
- Illustration is the Monster library only: 20 SVG scenes and 8 avatar faces, at most one scene per screen. Colours are baked in; never recolour. In dark mode, swap each scene's pale backing shape `#E4DFCB` for `#3A4027` (the `-dark.svg` copies already do this).
- Avatars are monster faces. No photo upload and no storage bucket.
- Tags are stored lowercase and shown in sentence case ("angel-investing" shows as "Angel investing").

## Screens

Exactly three tabs. Network, Meet, Inbox.

**Network.** Home. A glass search bar on top with your avatar at its right; the avatar opens Your profile. Below it, a 2D line-art "bloom": your avatar at the heart and each person you met as a petal of fine lines with their face at the tip. Pull a face and its petal stretches, then springs back. With many people, the 8 closest get petals and a faint ribbon of hairlines stands for the rest. An "All people" pill above the tab bar opens a flat list of everyone you met: face, name, tags. Introduced contacts appear in that list with a dashed ring and "Introduced by Sam", never as petals. With nobody yet, an empty state says "No connections yet".

**Search results** replace the bloom. Tags the ask matched show as chips. "Through your connections" rows show the mutual's name, "2 people can help" and a filled "Ask Sam" pill. "Already connected" rows show the name, their tags and an outlined "Message" pill. A line at the bottom says "Names stay private. Your contact picks who to introduce."

**Connection profile.** Opens from a name. Their monster scene, name, "Met in person, Nov 12", tags (shared ones filled), "Sam can introduce you", then Message and "Ask Sam for help". The ⋯ menu has Report and Block.

**Meet.** "Your code." The QR fills most of the screen, in a 2px border, with a monster peeking over its top edge, and a countdown ring under it ("New code in 42s"). The code holds an https link with the token, so a phone camera opens it in the web build. It refreshes every 60 seconds and the moment it is scanned. A Scan button opens the camera. A successful scan opens the Connected popup on both phones (two monsters high-fiving, "You're connected with Priya", her sentence and tags, "Say hello"), with a haptic tap on both.

**Inbox.** Two segments, Requests and Chats. Inbox opens on Requests when something needs an answer, otherwise on Chats. A dot marks the segment with something new. Requests are answered on the card; there is no request detail screen. The newest request that needs an answer is a full card; the rest are compact rows under it. Your own requests are compact rows with a status pill: Waiting, Accepted or Closed. Closed requests leave Inbox after 7 days and move to Past requests.

**Your profile.** Avatar with "Change avatar" (pick one of the 8 monsters), first name, the one sentence (tap to edit, 120 characters), tags with × and "+ Add" (suggestions come from your sentence), the sign in method, Sign out.

### Onboarding

Under a minute.

1. Sign in with Apple, Google, or email and password.
2. Type your first name. Prefill it when Apple or Google provides one.
3. Type one sentence. "What can people come to you for?"
4. AI turns it into tag chips. Tap to remove or add.
5. Land on Meet with your QR showing and the line "Meet your first person."

Every user has an account. Sign in uses Apple, Google, or email and password through Supabase Auth. The same account and graph load on any device. Returning users only do step 1.

Show Apple on iPhone. Show Google and email on every platform. Apple and Google need a real build or the web build. In Expo Go, use email and password. "Continue with email" opens a short email and password screen (sign in, or create an account); this screen is not drawn yet, so build it from the Field and Button components.

A person should stick to one sign in method. Apple can hide the real email, which would create a second account. Your profile shows "Signed in with Apple" to remind them.

Turn off email confirmation in Supabase Auth. Then sign up sends no email and needs no mail provider.

First-time users get one short tip on each tab, shown once. "Got it" closes one, "Skip all" closes them for good. Nothing behind a tip is blocked.

### Tap budget

| Goal | Path | Taps |
|---|---|---|
| Show my QR | Meet | 1 |
| Scan someone | Meet, Scan | 2 |
| Search my network | Search bar, then type | 1 |
| Ask for an introduction | Search bar, Ask Sam, Send to Sam | 3 |
| Message a direct match | Search bar, Message | 2 |
| Find anyone you met | Network, All people, person | 3 |
| Vouch as the mutual | Inbox, Vouch, confirm | 3 |
| Accept as the target | Inbox, Accept | 2 |
| Open a chat | Inbox, chat (Chats is the default when nothing needs an answer) | 2 |
| Edit my tags | Avatar, tag | 2 |
| Report or block | Name, ⋯, Report or Block, confirm | 4 |

The budget counts taps to reach an action. Confirm actions that cannot be undone: vouching, passing on a request, ignoring an introduction, blocking and leaving a group chat. Keep every other action free of extra dialogs.

### When something goes wrong

Every failure says what happened and offers the next step.

- **Camera access off:** "Camera access is off", with Open Settings and "Show my code".
- **Expired or used code:** "That code has expired. Codes change every minute. Ask them to open Meet again, then scan the new one." Scan again.
- **Message not sent:** the bubble dims and "Not sent. Tap to try again." appears under it.
- **Offline:** a banner, "You're offline. Your answers send when you're back." Answers and messages queue and send on reconnect.

## Core journeys

Use these three people in all development and tests. Agrim is looking for help. Sam is connected to Agrim and to Priya. Sam knows design. Priya has fundraising experience.

Both journeys start the same way. People meet. Priya shows her QR. Sam scans it. One scan connects both. A `met` connection is created.

### Journey 1. Direct match

The person who can help is already a direct connection.

1. **Ask.** Agrim types "I need help with design". Sam appears by name under "Already connected".
2. **Message.** Agrim taps Message on Sam's row. (Tapping Sam's name opens his profile, which also has Message.)
3. **Chat.** A direct chat opens between Agrim and Sam.

### Journey 2. Introduction

The person who can help is a friend of a friend.

1. **Ask.** Agrim types "I need someone who knows fundraising". Keyword results show at once. AI maps the ask to existing tags and refines; while it does, the chips show a quiet refining state and the results stay usable. Results show Sam with "1 person can help".
2. **Request.** Agrim taps Ask Sam. A popup shows him, Sam and a "?" in a chain, "Sam knows 1 person who can help. Sam picks who to introduce.", and an AI drafted message he can edit. He taps Send to Sam. His request shows as Waiting.
3. **Vouch.** Sam sees "Agrim asks for an introduction", the ask, and a list of his own `met` contacts who match ("Only you see who you might pick"). He taps Vouch on Priya. A confirm popup holds an AI drafted one line note he can edit, then "Vouch for Agrim". Or he taps Pass, which also asks for confirmation.
4. **Accept.** Priya sees "Sam vouches for Agrim", the ask, and Sam's note. She taps Accept, or Ignore with a confirm ("Agrim and Sam will only see that the request closed").
5. **Group chat.** A group chat opens with Agrim, Sam and Priya. A system line says "Sam introduced you. Everyone here can see this chat." Sam's note is the first message. An `introduced` connection is created between Agrim and Priya. Tapping the chat header opens the other person's Introduced contact screen: "Not connected yet. You were introduced, not met. Scan each other's code in person to connect fully."

AI conversation starters are not in the design. Leave them out unless there is time after Phase 5.

### Chats

- Anchored to the bottom (an inverted list). Your messages dark on the right; others on cards on the left with their name; the introducer's first message tinted.
- Read receipts: one "Read 12:41" line under your newest message only.
- Typing: three bouncing dots while someone types.
- The group chat ⋯ menu: View profile, Mute, Report, Leave chat. Leaving asks for confirmation, posts "Priya left", and cannot be undone.

## Tech stack

| Layer | Choice |
|---|---|
| App | Expo, React Native, Expo Router, TypeScript. One codebase for iOS, Android and web. |
| Backend | Supabase. Postgres, Auth with Apple, Google, and email and password, Realtime |
| Server logic | Postgres functions called with `supabase.rpc` |
| AI | OpenRouter through one Supabase Edge Function |
| Data fetching | TanStack Query, with persisted mutations for the offline queue |
| QR | `qrcode` (module matrix only, error correction H), drawn with `react-native-svg`; `expo-camera` to scan |
| Network bloom | `react-native-svg`, `react-native-reanimated`, `react-native-gesture-handler` |
| Motion | `react-native-reanimated`, `expo-haptics` |
| Look | `expo-blur`, `expo-font`, `@expo-google-fonts/source-serif-4`, `lucide-react-native`, `react-native-svg-transformer` |
| Builds | EAS Build for iOS and Android. TestFlight for iOS. EAS Hosting for web. |

Avoid custom native modules. Keep the app working in Expo Go as a development convenience. Test on real iOS builds as well.

```bash
npx create-expo-app@latest meshfolk
cd meshfolk
npx expo install expo-camera expo-haptics react-native-svg react-native-reanimated react-native-gesture-handler expo-blur expo-font @react-native-async-storage/async-storage expo-apple-authentication expo-web-browser
npm install @supabase/supabase-js @tanstack/react-query @tanstack/query-async-storage-persister @tanstack/react-query-persist-client qrcode lucide-react-native @expo-google-fonts/source-serif-4
npm install -D react-native-svg-transformer @types/qrcode
```

**The QR code.** Do not use `react-native-qrcode-svg`; it cannot draw the design. Get the matrix with `QRCode.create(link, { errorCorrectionLevel: 'H' })`, draw each dark module as a rounded square (corner radius 18% of a module) in `#2f3420` on `#fffdf7`, leave a clear circle in the centre, and put the meshfolk mark on a 46px `#2f3420` disc there. Same colours in both themes. Error correction must be H or the mark breaks scanning. Check every build by scanning the screen with a phone camera.

## Data model

Ten tables. This is a starting point and has not been run against a database. Change it where the build needs it, as long as every product rule still holds.

```sql
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  first_name text not null check (char_length(first_name) <= 40),
  bio text check (char_length(bio) <= 120),
  tags text[] not null default '{}',          -- lowercase, at most 12, 30 characters each
  avatar smallint not null default 0 check (avatar between 0 and 7),  -- set to hash(id) % 8 on sign up
  created_at timestamptz not null default now()
);
create index on profiles using gin (tags);

-- Two rows per connection, one in each direction, written in one transaction.
create table connections (
  user_a uuid not null references profiles on delete cascade,
  user_b uuid not null references profiles on delete cascade,
  kind text not null check (kind in ('met', 'introduced')),
  introduced_by uuid references profiles on delete set null,  -- for "Introduced by Sam"
  created_at timestamptz not null default now(),               -- for "Met in person, Nov 12"
  primary key (user_a, user_b),
  check (user_a <> user_b)
);

create table qr_tokens (
  token_hash text primary key,
  user_id uuid not null references profiles on delete cascade,
  expires_at timestamptz not null,
  redeemed_at timestamptz
);

create table intro_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references profiles on delete cascade,
  mutual_id uuid not null references profiles on delete cascade,
  target_id uuid references profiles on delete cascade,  -- null until the mutual picks
  message text not null,
  tags text[] not null default '{}',
  vouch_note text,
  status text not null default 'pending_vouch'
    check (status in ('pending_vouch', 'pending_acceptance', 'accepted', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A direct chat has two members. An introduction chat has three.
create table conversations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references intro_requests on delete set null,
  created_at timestamptz not null default now()
);

create table conversation_members (
  conversation_id uuid not null references conversations on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  read_at timestamptz,        -- for "Read 12:41"
  muted boolean not null default false,
  left_at timestamptz,        -- set once; a member who left cannot rejoin
  primary key (conversation_id, user_id)
);

create table messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references conversations on delete cascade,
  sender_id uuid references profiles on delete cascade,  -- null for system lines ("Priya left")
  kind text not null default 'text' check (kind in ('text', 'intro', 'system')),
  body text not null check (char_length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index on messages (conversation_id, created_at);

-- Realtime listens here. Rows carry no private data.
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  kind text not null,
  request_id uuid,
  created_at timestamptz not null default now()
);

create table blocks (
  blocker_id uuid not null references profiles on delete cascade,
  blocked_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references profiles on delete cascade,
  reported_id uuid not null references profiles on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'impersonation', 'other')),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
```

## Server functions

Write these as Postgres functions with `security definer`. Each one checks `auth.uid()`. The app never reads `connections`, `qr_tokens`, `intro_requests`, `blocks` or `reports` directly.

| Function | Responsibility |
|---|---|
| `create_qr_token()` | Make a random token that expires in 60 seconds. Store its hash. Return the raw token once. |
| `redeem_qr_token(token)` | Reject expired, used or own tokens, and tokens between blocked people (with the same generic error). Mark used. Write both `met` rows. Upgrade `introduced` to `met`. Notify both users. One transaction. |
| `get_network()` | Return my `met` contacts (name, avatar, tags, met date) and my `introduced` contacts (name, avatar, tags, introduced by). No counts and no second hop identities. |
| `get_profile(contact)` | One contact's profile. Bio only for `met` contacts. |
| `search_network(tags, text)` | Return direct matches with names. Return second hop matches grouped by mutual as counts only. Skip anyone blocked either way. |
| `create_intro_request(mutual, message, tags)` | Create a request with status `pending_vouch`. Notify the mutual. |
| `get_vouch_candidates(request)` | Mutual only. List their own `met` contacts who match the tags and are not already connected to the requester or blocked either way. |
| `submit_vouch(request, target, note)` | Mutual only. Set the target. Status becomes `pending_acceptance`. Notify the target. |
| `pass_on_request(request)` | Mutual only. Status becomes `closed`. |
| `respond_to_intro(request, accept)` | Target only. Accept writes `introduced` rows (with `introduced_by`), creates a three person conversation, posts a system line and the vouch note as the first message (`kind = 'intro'`), and notifies the requester and the mutual. Ignore sets `closed`. |
| `open_direct_chat(contact)` | Return my two person conversation with a direct connection. Create it if missing. Reject if no connection exists or either has blocked the other. |
| `get_inbox()` | Return my requests with fields masked by role. The requester sees `pending_vouch` and `pending_acceptance` as one status, Waiting, and never gets `target_id` before `accepted`. Requests older than 7 days read as `closed`. |
| `get_past_requests()` | Closed and accepted requests older than 7 days, masked the same way. |
| `mark_read(conversation)` | Set my `read_at` to now. |
| `set_muted(conversation, muted)` | Mute or unmute a chat for me. |
| `leave_conversation(conversation)` | Set my `left_at`, post "First name left" as a system line. Final. |
| `update_profile(first_name, bio, tags, avatar)` | Update my row within the size limits. Tags are lowercased and deduplicated. |
| `block_user(user)` | Insert the block. Delete both connection rows. Close open requests between us. Remove the blocked person from shared direct chats for me. Never notify them. |
| `unblock_user(user)` | Remove the block. Connections are not restored; they need a new scan. |
| `get_blocked()` | My blocked list (first name, avatar) for Your profile. |
| `report_user(user, reason, note)` | Insert a report. Nobody can read reports from the app. |

Second hop paths use `met` connections only, on both hops. That is how weak ties are stopped from vouching onward.

When the owner's token is redeemed, the Meet tab fetches a new one at once.

### Security requirements

Apply these to every function and table.

1. Take the caller from `auth.uid()` only. Never accept a user id that says who the caller is. Reject signed-out callers.
2. Check the caller's role and the current status before any change. Only the mutual can vouch or pass. Only the target can accept or ignore. A request moves forward one step at a time and never backward.
3. Check relationships on the server. The mutual must be a `met` contact of the requester. The chosen target must be a `met` contact of the mutual. A block in either direction ends every path between two people.
4. Set `search_path = ''` on every `security definer` function and use full names like `public.connections`.
5. Revoke execute from `public` and `anon`. Grant it to `authenticated` only.
6. Return named columns only. Never `select *`. Never return an id the caller may not see.
7. Closed requests return the same shape and the same message for decline, ignore, expiry and block.
8. Make QR tokens from 32 random bytes with `gen_random_bytes`. Store only the SHA-256 hash. Redeem with one atomic update that checks unused and unexpired.
9. Limit input sizes with check constraints. First name 40 characters. Bio 120. Tags 12 per person and 30 characters each. Messages 2,000 characters. Report notes 500.
10. Cap abuse inside the functions. At most 20 introduction requests, 300 messages and 20 reports per user per hour.
11. Keep error messages generic. Never reveal whether a person, token, request or block exists.
12. Notifications carry ids and a kind only. No names and no message text. Blocks and reports create no notifications.
13. The `ai` Edge Function requires a signed-in caller, limits input length and does not log message content.
14. The service role key is used only inside Edge Functions. It never ships in the app or the repo.
15. Email and password with confirmation off does not verify emails. Turn confirmation on or remove that method before a public launch.

### Row level security

Turn RLS on for every table.

| Table | Rule |
|---|---|
| `profiles` | Read my row. Read first name, avatar and tags of my contacts through functions. Write my row through `update_profile`. |
| `connections`, `qr_tokens`, `intro_requests`, `blocks`, `reports` | No direct access. Functions only. |
| `conversations`, `conversation_members` | Read rows for conversations I belong to. Created and changed by functions only. |
| `messages` | Read in conversations I belong to. Insert only as myself, only `kind = 'text'`, only while I have not left. |
| `notifications` | Read my rows. |

Subscribe Realtime to `notifications` and `messages` only. Typing dots use Realtime presence on a channel per conversation and are never stored.

## AI

One Edge Function named `ai`. It holds the OpenRouter key.

| Action | Input | Output |
|---|---|---|
| `tags_from_bio` | One sentence | 3 to 6 short lowercase tags |
| `tags_from_ask` | The ask and the tags that exist in my two hop network | The subset that fits |
| `draft_intro` | The ask and the mutual's first name | A two sentence request |
| `draft_vouch` | The ask and both first names | A one line note |

Example for `tags_from_ask`. The ask is "I need someone who has experience raising a seed round". Available tags are `fundraising`, `venture-capital`, `startups`, `angel-investing`, `product-design`, `marketing`.

```json
{ "tags": ["fundraising", "venture-capital", "startups"] }
```

Rules.

1. AI never runs searches, picks recipients or judges trust. It only turns words into tags and drafts text.
2. Require JSON output. Validate it. Reject any tag that does not exist.
3. Send first names and tags only. Never send the graph.
4. Show keyword results first. Never block them on AI.
5. Time out after 4 seconds and keep the keyword results.
6. The model name comes from `OPENROUTER_MODEL`. Pick a small fast model.
7. Drafted text always shows a small pencil and stays editable. It is never sent without the person tapping send.

## Environment

App.

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_WEB_URL=          # base of the https link inside the QR code
```

Edge Function secrets.

```env
OPENROUTER_API_KEY=
OPENROUTER_MODEL=
```

Never commit secrets. The service role key never goes in the app.

## Performance targets

| Thing | Target |
|---|---|
| Search without AI | Under 300 ms round trip |
| Search with AI refine | Under 2.5 s, keyword results visible first |
| Scan to Connected popup | Under 1 s |
| Network bloom | 60 fps, at most 8 petals and about 50 lines on screen, layout cached |
| Cold start to usable | Under 2 s |

## Build order

1. **Phase 1.** Expo app with three tabs, design tokens (both themes), fonts, Supabase client, schema, email and password sign in, onboarding. Boots on three phones and on web.
2. **Phase 2.** QR create, draw, scan and redeem. Two phones connect. Connected popup and haptics. Apple and Google sign in. First EAS build uploaded and submitted for TestFlight external review.
3. **Phase 3.** Search, request, vouch, accept, with every confirm. No AI yet.
4. **Phase 4.** Inbox realtime with segments, direct chat, group chat, read receipts, typing, Introduced contact screen, Network bloom and All people.
5. **Phase 5.** AI function wired with keyword fallback.
6. **Phase 6.** Your profile edits, Past requests, failure states and the offline queue. Then block, report, mute and leave. If time runs out, cut block, report, mute and leave together and remove the ⋯ menus; never ship a menu item that does nothing.
7. **Feature freeze.** Web build deployed. Polish and bug fixes only.
8. Record the video.
9. Devpost draft complete.
10. Submit.

Keep the app runnable at the end of every phase.

## Done means

Three test accounts complete this run.

1. Sam scans Priya's QR. They are connected and both phones show Connected.
2. Agrim scans Sam's QR. They are connected.
3. Agrim searches for fundraising and sees Sam with "1 person can help".
4. Agrim sends a request. Sam receives it. Agrim's request shows Waiting.
5. Sam privately sees Priya as a candidate, picks her and vouches.
6. Priya receives the introduction and accepts.
7. A group chat opens with Agrim, Sam and Priya. All three can message. Read receipts and typing dots work.
8. The new connection is `introduced`, shows "Not connected yet", and cannot vouch onward.
9. Agrim searches for design, sees Sam by name and opens a direct chat in 2 taps.
10. Agrim signs in on a second device and sees the same network and chats.

Test these on the backend, not through the UI.

- [ ] Agrim cannot get Priya's identity before she accepts
- [ ] Agrim cannot get Sam's candidate list
- [ ] Third hop data is unreachable
- [ ] Decline, ignore, expiry and block return the same thing to Agrim
- [ ] An expired or used QR token is rejected
- [ ] A signed-out caller is rejected by every function
- [ ] A user cannot read or change a request they are not part of
- [ ] An introduced contact cannot read the other person's bio
- [ ] A blocked person cannot message, request, find or scan the blocker, and gets no sign of the block
- [ ] No user can read any report
- [ ] A member who left a chat cannot post to it

Product checks.

- [ ] Full flow works with AI switched off
- [ ] Sign in works with Apple, Google, and email and password
- [ ] The app runs on iPhone, on Android and in the web build, in light and dark
- [ ] A QR scanned with a phone camera opens the web build and connects, with the mark in the centre
- [ ] Every goal in the tap budget is met
- [ ] Vouching, passing, ignoring, blocking and leaving a chat each ask for confirmation
- [ ] First-time tips show once and can be skipped
- [ ] Every screen matches its picture in `screens/png`

## Agent instructions

1. Inspect the repository first. If no project exists, scaffold one named `meshfolk`.
2. Read `START-HERE.md`, then build one phase at a time. Do not attempt every feature in one pass.
3. Before building a screen, open its picture in `screens/png` and its component READMEs in `design-system/components`. Take sizes, colours and spacing from `design-system/tokens.json` and `design-system/meshfolk.css`, never by eye.
4. Use real backend calls. No fake UI-only features.
5. Write database migrations. Turn on RLS from the start.
6. Never weaken a product rule to make something easier. Raise it instead.
7. Never hardcode credentials.
8. Never say something works unless it was run.
9. After each phase report what was built, files changed, what was tested, known limits, the commands to run it, and the next step.

**First task.** Phase 1.
