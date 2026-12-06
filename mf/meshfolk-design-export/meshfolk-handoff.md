# Meshfolk Handoff

**Platform.** iOS, Android and web from one Expo codebase. A paid Apple Developer account is available.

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
3. Users see first names and tags for people they have met.
4. For friends of friends, users see only a line like "Sam knows 2 people who can help with this". No names. No profiles.
5. Nothing is visible beyond two hops.
6. The mutual contact chooses the person to introduce. The requester never sees who was considered.
7. The target can accept or ignore.
8. Decline, ignore and expiry all look the same to the requester. The status is "closed".
9. An introduced contact is a weak tie. Weak ties cannot vouch onward. They become full ties only after an in-person scan.
10. Tags are self-described. The app never says "verified".
11. The client never receives the full graph.

A live QR scan does not prove two people are in the same room. Token expiry only stops later screenshot reuse. Do not claim more than that.

## Screens

Exactly three tabs. Network, Meet, Inbox.

**Network.** Home. Search bar on top. Graph below. Direct connections are solid dots with names. Friends of friends are small unnamed dots behind their mutual contact. A counter shows the size of your network. The avatar opens tag editing.

**Meet.** Full screen QR that refreshes on its own. The QR holds an https link with the token, so a phone camera can open it in the web build. A Scan button opens the camera. A successful scan plays a connection animation with a haptic tap on both phones.

**Inbox.** Two sections. Requests that need an answer, and chats.

### Onboarding

Under a minute.

1. Sign in with Apple, Google, or email and password.
2. Type your first name. Prefill it when Apple or Google provides one.
3. Type one sentence. "What can people come to you for?"
4. AI turns it into tag chips. Tap to remove or add.
5. Land on Meet with your QR showing and the line "Meet your first person."

Every user has an account. Sign in uses Apple, Google, or email and password through Supabase Auth. The same account and graph load on any device. Returning users only do step 1.

Show Apple on iPhone. Show Google and email on every platform. Apple and Google need a real build or the web build. In Expo Go, use email and password.

A person should stick to one sign in method. Apple can hide the real email, which would create a second account.

Turn off email confirmation in Supabase Auth. Then sign up sends no email and needs no mail provider.

First-time users get short tips on each tab. Every tip can be skipped.

### Tap budget

| Goal | Taps |
|---|---|
| Show my QR | 1 |
| Scan someone | 2 |
| Search my network | 1, then type |
| Ask for an introduction | 3 |
| Message a direct match | 3 |
| Vouch as the mutual | 3 |
| Accept as the target | 2 |
| Open a chat | 2 |
| Edit my tags | 2 |

The budget counts taps to reach an action. Confirm critical actions that cannot be undone. Those are vouching, passing on a request and ignoring an introduction. Keep every other action free of extra dialogs.

## Core journeys

Use these three people in all development and tests. Agrim is looking for help. Sam is connected to Agrim and to Priya. Sam knows design. Priya has fundraising experience.

Both journeys start the same way. People meet. Priya shows her QR. Sam scans it. One scan connects both. A `met` connection is created.

### Journey 1. Direct match

The person who can help is already a direct connection.

1. **Ask.** Agrim types "I need help with design". Sam appears by name.
2. **Message.** Agrim taps Sam, then taps Message.
3. **Chat.** A direct chat opens between Agrim and Sam.

### Journey 2. Introduction

The person who can help is a friend of a friend.

1. **Ask.** Agrim types "I need someone who knows fundraising". Keyword results show at once. AI maps the ask to existing tags and refines. Results show "Sam knows 1 person".
2. **Request.** Agrim taps the Sam result. A sheet shows an AI drafted message he can edit. He taps Ask.
3. **Vouch.** Sam sees the request and a list of his own `met` contacts who match. He picks Priya and can add a one line note.
4. **Accept.** Priya sees "Sam vouches for Agrim", the ask, and the note. She taps Accept or Ignore.
5. **Group chat.** A group chat opens with Agrim, Sam and Priya. Sam's note is the first message. Three AI conversation starters follow. An `introduced` connection is created between Agrim and Priya.

## Tech stack

| Layer | Choice |
|---|---|
| App | Expo, React Native, Expo Router, TypeScript. One codebase for iOS, Android and web. |
| Backend | Supabase. Postgres, Auth with Apple, Google, and email and password, Realtime |
| Server logic | Postgres functions called with `supabase.rpc` |
| AI | OpenRouter through one Supabase Edge Function |
| Data fetching | TanStack Query |
| QR | `react-native-qrcode-svg`, `expo-camera` |
| Graph | `react-native-svg`, `d3-force` |
| Motion | `react-native-reanimated`, `expo-haptics` |
| Builds | EAS Build for iOS and Android. TestFlight for iOS. EAS Hosting for web. |

Avoid custom native modules. Keep the app working in Expo Go as a development convenience. Test on real iOS builds as well.

```bash
npx create-expo-app@latest meshfolk
cd meshfolk
npx expo install expo-camera expo-haptics react-native-svg react-native-reanimated react-native-qrcode-svg @react-native-async-storage/async-storage expo-apple-authentication expo-web-browser
npm install @supabase/supabase-js @tanstack/react-query d3-force
```

## Data model

Eight tables. This is a starting point and has not been run against a database. Change it where the build needs it, as long as every product rule still holds.

```sql
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  first_name text not null,
  bio text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index on profiles using gin (tags);

-- Two rows per connection, one in each direction, written in one transaction.
create table connections (
  user_a uuid not null references profiles on delete cascade,
  user_b uuid not null references profiles on delete cascade,
  kind text not null check (kind in ('met', 'introduced')),
  created_at timestamptz not null default now(),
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
  primary key (conversation_id, user_id)
);

create table messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references conversations on delete cascade,
  sender_id uuid not null references profiles on delete cascade,
  body text not null,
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
```

## Server functions

Write these as Postgres functions with `security definer`. Each one checks `auth.uid()`. The app never reads `connections`, `qr_tokens` or `intro_requests` directly.

| Function | Responsibility |
|---|---|
| `create_qr_token()` | Make a random token that expires in 60 seconds. Store its hash. Return the raw token once. |
| `redeem_qr_token(token)` | Reject expired, used or own tokens. Mark used. Write both `met` rows. Upgrade `introduced` to `met`. Notify both users. One transaction. |
| `get_network()` | Return my direct contacts. For each `met` contact, add a count of their other `met` contacts. An `introduced` contact gets no count. No second hop identities. |
| `search_network(tags, text)` | Return direct matches with names. Return second hop matches grouped by mutual as counts only. |
| `create_intro_request(mutual, message, tags)` | Create a request with status `pending_vouch`. Notify the mutual. |
| `get_vouch_candidates(request)` | Mutual only. List their own `met` contacts who match the tags and are not already connected to the requester. |
| `submit_vouch(request, target, note)` | Mutual only. Set the target. Status becomes `pending_acceptance`. Notify the target. |
| `pass_on_request(request)` | Mutual only. Status becomes `closed`. |
| `respond_to_intro(request, accept)` | Target only. Accept writes `introduced` rows, creates a three person conversation, posts the vouch note as its first message and notifies the requester and the mutual. Ignore sets `closed`. |
| `open_direct_chat(contact)` | Return my two person conversation with a direct connection. Create it if missing. Reject if no connection exists. |
| `get_inbox()` | Return my requests with fields masked by role. The requester never gets `target_id` before `accepted`. Requests older than 7 days read as `closed`. |

Second hop paths use `met` connections only, on both hops. That is how weak ties are stopped from vouching onward.

When the owner's token is redeemed, the Meet tab fetches a new one at once.

### Security requirements

Apply these to every function and table.

1. Take the caller from `auth.uid()` only. Never accept a user id that says who the caller is. Reject signed-out callers.
2. Check the caller's role and the current status before any change. Only the mutual can vouch or pass. Only the target can accept or ignore. A request moves forward one step at a time and never backward.
3. Check relationships on the server. The mutual must be a `met` contact of the requester. The chosen target must be a `met` contact of the mutual.
4. Set `search_path = ''` on every `security definer` function and use full names like `public.connections`.
5. Revoke execute from `public` and `anon`. Grant it to `authenticated` only.
6. Return named columns only. Never `select *`. Never return an id the caller may not see.
7. Closed requests return the same shape and the same message for decline, ignore and expiry.
8. Make QR tokens from 32 random bytes with `gen_random_bytes`. Store only the SHA-256 hash. Redeem with one atomic update that checks unused and unexpired.
9. Limit input sizes with check constraints. First name 40 characters. Tags 12 per person and 30 characters each. Messages 2,000 characters.
10. Cap abuse inside the functions. At most 20 introduction requests and 300 messages per user per hour.
11. Keep error messages generic. Never reveal whether a person, token or request exists.
12. Notifications carry ids and a kind only. No names and no message text.
13. The `ai` Edge Function requires a signed-in caller, limits input length and does not log message content.
14. The service role key is used only inside Edge Functions. It never ships in the app or the repo.
15. Email and password with confirmation off does not verify emails. Turn confirmation on or remove that method before a public launch.

### Row level security

Turn RLS on for every table.

| Table | Rule |
|---|---|
| `profiles` | Read my row and my direct contacts. Write my row. |
| `connections`, `qr_tokens`, `intro_requests` | No direct access. Functions only. |
| `conversations`, `conversation_members` | Read rows for conversations I belong to. Created by functions only. |
| `messages` | Read and insert only in conversations I belong to. Insert only as myself. |
| `notifications` | Read my rows. |

Subscribe Realtime to `notifications` and `messages` only.

## AI

One Edge Function named `ai`. It holds the OpenRouter key.

| Action | Input | Output |
|---|---|---|
| `tags_from_bio` | One sentence | 3 to 6 short lowercase tags |
| `tags_from_ask` | The ask and the tags that exist in my two hop network | The subset that fits |
| `draft_intro` | The ask and the mutual's first name | A two sentence request |
| `draft_vouch` | The ask and both first names | A one line note |
| `starters` | Both people's tags and the ask | Three conversation starters |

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

## Environment

App.

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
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
| Scan to animation | Under 1 s |
| Graph | 60 fps, at most 150 nodes drawn, positions cached |
| Cold start to usable | Under 2 s |

## Build order

1. **Phase 1.** Expo app with three tabs, design tokens, Supabase client, schema, email and password sign in, onboarding. Boots on three phones and on web.
2. **Phase 2.** QR create, scan and redeem. Two phones connect. Animation and haptics. Apple and Google sign in. First EAS build uploaded and submitted for TestFlight external review.
3. **Phase 3.** Search, request, vouch, accept. No AI yet.
4. **Phase 4.** Inbox realtime, direct chat, group chat, graph view.
5. **Phase 5.** AI function wired with keyword fallback.
6. **Feature freeze.** Web build deployed. Polish and bug fixes only.
7. Record the video.
8. Devpost draft complete.
9. Submit.

Keep the app runnable at the end of every phase.

## Done means

Three test accounts complete this run.

1. Sam scans Priya's QR. They are connected.
2. Agrim scans Sam's QR. They are connected.
3. Agrim searches for fundraising and sees "Sam knows 1 person".
4. Agrim sends a request. Sam receives it.
5. Sam privately sees Priya as a candidate, picks her and vouches.
6. Priya receives the introduction and accepts.
7. A group chat opens with Agrim, Sam and Priya. All three can message.
8. The new connection is `introduced` and cannot vouch onward.
9. Agrim searches for design, sees Sam by name and opens a direct chat.
10. Agrim signs in on a second device and sees the same graph and chats.

Test these seven on the backend, not through the UI.

- [ ] Agrim cannot get Priya's identity before she accepts
- [ ] Agrim cannot get Sam's candidate list
- [ ] Third hop data is unreachable
- [ ] Decline, ignore and expiry return the same thing to Agrim
- [ ] An expired or used QR token is rejected
- [ ] A signed-out caller is rejected by every function
- [ ] A user cannot read or change a request they are not part of

Product checks.

- [ ] Full flow works with AI switched off
- [ ] Sign in works with Apple, Google, and email and password
- [ ] The app runs on iPhone, on Android and in the web build
- [ ] A QR scanned with a phone camera opens the web build and connects
- [ ] Every goal in the tap budget is met
- [ ] Vouching, passing on a request and ignoring an introduction each ask for confirmation
- [ ] First-time tips show once and can be skipped

## Agent instructions

1. Inspect the repository first. If no project exists, scaffold one named `meshfolk`.
2. Build one phase at a time. Do not attempt every feature in one pass.
3. Use real backend calls. No fake UI-only features.
4. Write database migrations. Turn on RLS from the start.
5. Never weaken a product rule to make something easier. Raise it instead.
6. Never hardcode credentials.
7. Never say something works unless it was run.
8. After each phase report what was built, files changed, what was tested, known limits, the commands to run it, and the next step.

**First task.** Phase 1.
