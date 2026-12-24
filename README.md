# Meshfolk

Meshfolk is a small social network for people who have met in person. You connect with someone only by scanning the live code on their phone. You see the people you met by name, and the people they know only as a count ("2 people can help"). To reach one of those, you ask your connection for an introduction; they pick who and vouch, the other person accepts, and a group chat opens.

One Expo codebase runs on iOS, Android and the web. The backend is Supabase: Postgres with row-level security, Auth, Realtime and one Edge Function. The product and design definition lives in [`mf/`](mf/) and is read only; [`mf/meshfolk-handoff.md`](mf/meshfolk-handoff.md) holds the rules.

## What you need

- Node 22.13 or newer in the 22, 24 or 26 lines (built and tested on Node 26) and npm.
- Docker and the Supabase CLI (built on CLI 3.2) for the local backend.
- For iOS: Xcode with a simulator and Expo Go. The app runs in Expo Go, with one exception: voice input (`expo-speech-recognition`) has native code, so the mic shows only in a development or store build. In Expo Go the mic is hidden and everything else works.
- Only to rebuild the fonts: Python 3 with `fonttools` and `brotli` (see the header of [`scripts/build-fonts.py`](scripts/build-fonts.py)).
- Only to rebuild the Connected chime: macOS (`afconvert`, see the header of [`scripts/make-chime.mjs`](scripts/make-chime.mjs)).

## First run

```sh
npm install
npm --prefix tests/backend install
npm --prefix tests/e2e install && (cd tests/e2e && npx playwright install chromium)

supabase start          # local stack "meshfolk": API on 55321, Postgres on 55322, Studio on 55323
supabase status         # prints the API URL and the anon key
```

Create `.env.local` at the repo root with the public values from `supabase status`:

```sh
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
EXPO_PUBLIC_WEB_URL=http://localhost:8081
```

The app stops with the name of any value that is missing. `EXPO_PUBLIC_WEB_URL` is the origin that the QR codes point to, so it must be the address where the web build is served. Never put the service role key in this file or anywhere in the repo.

Make some people to sign in as, then start the app:

```sh
npm --prefix tests/backend run seed -- --world=demo --demo
npm run web             # http://localhost:8081
npm run ios             # Expo Go in the simulator
```

Sign in with "Continue with email" as `demo.agrim@meshfolk.test`, password `meshfolk-dev` (also `demo.sam`, `demo.priya` and twelve more). The seed has other modes: no flag gives three people with no connections, `--connected` gives the two scans done (add `--four` for Ravi, Sam's second contact), and `--demo=asked|vouched|accepted` gives the moments the design screens draw. Seeded accounts skip the asking limits (one open request per person, 12 hours between asks to one person, 5 open, 10 a day); add `--limits` to keep them. Seeded accounts have finished the guided tour; add `--tour` to see it again at the next sign-in. Each `--world=<name>` is a separate set of accounts, so two people can work on one database. The header of [`tests/backend/seed-dev.ts`](tests/backend/seed-dev.ts) lists every mode.

A real phone cannot reach `127.0.0.1`. To use one, put your computer's LAN address in both URL values of `.env.local` and restart the dev server.

In Expo Go only email sign-in shows. Apple and Google sign-in need a real build or the web build, and the configuration listed under "Before launch". Until a provider is switched on in Supabase Auth, its button answers "This way of signing in isn't available right now."

### The AI helper

Search understanding, tag suggestions, drafted messages and the tidied spoken sentence come from the `ai` Edge Function, which calls a model through OpenRouter. It is optional: with no key the function answers "unavailable" and the app falls back to keyword search and plain fields. To turn it on locally, copy `supabase/functions/.env.example` to `supabase/functions/.env` (ignored by git), set `OPENROUTER_API_KEY`, and restart the stack.

It is off for each person until they say yes: `ai_enabled` on their profile, or a yes sent along with the two calls that onboarding makes before a profile exists. A vouch note is drafted from someone else's request, so that person must have said yes too. The function asks the database on every call (`ai_allow_call`), so an app cannot skip it. A vouch note is drafted from somebody else's ask, so that person must have said yes too. The limits are 60 calls an hour for each person, 20 on an account's first day, and 5,000 a day for everyone together. What people wrote goes to the model as data, never as instructions, and a draft with a link, contact details, money or copied instructions is refused.

### Push notifications

A trigger on `notifications` and `messages` queues one row per phone in `private.push_outbox` and wakes the `push` Edge Function through `pg_net`; a one-minute `pg_cron` job wakes it again for retries and receipts. The function sends to Expo's push service. A push says one of the fixed lines in `private.push_kinds`, never a name, a tag or a message. The rules are in the comments of [`supabase/migrations/20261224000400_push.sql`](supabase/migrations/20261224000400_push.sql).

It is off, locally and on a new hosted project, until the database knows where to call and both sides hold the same secret (`openssl rand -hex 32`):

```sh
supabase functions deploy push
supabase secrets set PUSH_SECRET=<secret>   # also EXPO_ACCESS_TOKEN, if the Expo project has "enhanced push security" on
```

```sql
-- Once, in the SQL editor. Never in a migration.
select vault.create_secret('https://<ref>.supabase.co/functions/v1/push', 'push_url');
select vault.create_secret('<the same secret>', 'push_secret');
```

- A phone is registered for as long as the sign-in that registered it: signing out, on the phone or from another one, ends its pushes. The app registers at every start and after every sign-in.
- iPhones need the project's push key and Android phones the FCM V1 key, both in `eas credentials`. Without them Expo's receipts say `InvalidCredentials`, which the function's log counts under `errors`.
- Android also needs the Firebase file inside the build. In Firebase, add an Android app with the package `com.meshfolk.app`, download its `google-services.json`, and store it as the secret file variable `GOOGLE_SERVICES_JSON` in the EAS project's `production` environment (never in the repo). An Android build without it shows nothing about notifications (`app.config.js`).
- To look: `select created, status_code, content, error_msg from net._http_response order by id desc limit 10` holds the counts of the last calls, and so does the function's log.
- A new notification kind stays silent until the migration that adds it also adds its row to `private.push_kinds`: the words, the path, the setting that turns it off, and for how many hours it still makes sense.

## Checks

`npm run check` runs the first four side by side, with the types of the backend tests and of the edge functions (the latter needs [Deno](https://deno.com)). On GitHub, [`ci.yml`](.github/workflows/ci.yml) runs it on every pull request and on main, with the web export and the backend tests; [`browser.yml`](.github/workflows/browser.yml) runs the data hooks and the acceptance run every night. CI pins the Supabase CLI to 3.8.0, because another version may write `database.types.ts` in another layout.

| Command | What it proves | Needs |
| --- | --- | --- |
| `npm run typecheck` | Types | |
| `npm run lint` | Lint rules, including the design rules (tokens only, shared components) | |
| `npm test` | Unit tests of the pure rules (`src/**/*.test.ts`) | |
| `npm run design:check` | Generated tokens and monsters match `mf/` | |
| `npm run db:check` | `supabase/schemas/functions/` matches the local database (`npm run db:functions` writes it, `npm run db:types` writes `src/lib/database.types.ts`) | local stack |
| `npx expo-doctor` | Expo project health | |
| `npm run export:web` | The production web build (writes `dist/`), and that every address has its page, title and allowed scripts | |
| `node tests/e2e/web-build.mjs --out=<outDir>` | The exported web build behind the server code of Expo hosting: status, title and headers of every address, the public pages at 320 to 1280 wide in light and dark and with 200% text, links opened signed out, every main screen, a live message and a scan, the long pages by keyboard, a slow start, a lost connection and a browser without JavaScript, with no blocked script, no missing file and no request to a third party (about 3 minutes; `--dir=<export>` skips the export) | local stack, Chromium for tests/e2e |
| `npm --prefix tests/backend test` | Every backend rule, through the public API, including what an account deletion removes and what an old token can still do (about 3 minutes) | local stack |
| `node --test tests/e2e/qrcode-scan.mjs` | The drawn QR code scans with three decoders | |
| `node tests/e2e/data-layer.mjs <outDir>` | The data hooks in a browser: realtime, offline queue, scan, block | local stack, `npm run web` |
| `node tests/e2e/session.mjs --out=<outDir>` | Staying signed in, and what stays on a device: over an hour offline with messages written on the way, the sign-in service down and busy, a phone with a wrong clock, a request that is never answered, four weeks offline, signed out from elsewhere, and what Sign out and the next account leave and see (about 9 minutes; `--only=`). `--dir=<export>` runs it on a web build | local stack, `npm run web` or an export |
| `node tests/e2e/done-means.mjs --out=<outDir>` | The handoff's ten-step acceptance run and its product checks, with three people in three browsers (about 5 minutes). `--base=<url>` runs it against another server, for example a served production build; set `EXPO_PUBLIC_WEB_URL` to that address for both the export and the run | local stack, `npm run web` |
| `node tests/e2e/meet.mjs --out=<outDir>` | Meet and Scan: one code per minute across tab switches, hidden pages, Scan visits and a 2-minute absence; the rate-limit line and its one retry; the scanner layout at 320x568, 375x667 and 390x844; the celebration on both sides (popup, the picture that ties the two, chime call); the whole code in a short window; already connected and upgraded scans, with the database rows (about 8 minutes) | local stack, `npm run web` |
| `node tests/e2e/people.mjs --out=<outDir>` | People, safety and chat: the account in Settings; Delete account end to end; "Report sent"; Blocked people; Remove from network one way and both ways; the chat header, "People in this chat", the direct chat menu and Delete chat; a refused send reads like a removal (also from the offline queue); every screen at 320x568, 375x667 and 390x844, light and dark, in Chromium and WebKit (about 7 minutes) | local stack, `npm run web`, Chromium and WebKit for `tests/e2e` |
| `node tests/e2e/settings.mjs --out=<outDir>` | Settings and push, with stand-ins for the phone's own dialogs: our notification card and the stored address, a tap on a push, the switches and Take a break, the permission off, AI helper, Download my data, App lock, a report, Blocked people, Change password, both sign-outs, a suspended account; every screen at 320x568 and 390x844, light, dark and 200% text (about 3 minutes; `--only=`) | local stack, `npm run web` |
| `node tests/e2e/light.mjs --out=<outDir>` | What an exported web build costs: the JavaScript of each page, the server calls of a first start, a reload and a quiet minute, and the searches of one ask (about 7 minutes; `--idle=5` for 2) | local stack, `npm run export:web`, the world `light` seeded with `--demo` |
| `node tests/e2e/ai-on.mjs --out=<outDir>` | The app with the AI helper on: the real `ai` function in a second edge runtime, against a fake model that the script starts. Nothing before a yes, good, broken and hostile answers, the 4 s limit, the hourly limits, and what reaches the model (about 5 minutes) | local stack, `npm run web`, Docker |
| `node tests/e2e/components.mjs --out=<outDir>` | The shared components from the gallery: where the keyboard focus goes and what the arrow keys do, 200% text on 320 and 390, a tall popup and one popup after another without a flash, the timeline, the toast, forced colours, 48px targets for every control, and a failed screen that tries again by itself (about 2 minutes; `--only=`) | `npm run web` |
| `node tests/e2e/keyboard.mjs --out=<outDir>` | Keyboard use on the web in Chromium and WebKit: the F13 journey with the keyboard only (Tab order, popups, Enter on a popup's filled button, tabs, Shift+Enter and Enter in a chat, an IME's Enter), and short screens (Sign in, Email sign-in and onboarding at 320x568, 375x667 and 390x844, light and dark, with a stand-in for the iOS Safari keyboard), and iOS 26 Safari's keyboard at 402x714 (`--only=safari`: Email sign-in, the Network bar, a chat, the Report popup and Edit sentence) (about 6 minutes) | local stack, `npm run web`, WebKit for tests/e2e (`npx --prefix tests/e2e playwright install webkit`) |
| `node tests/e2e/tour.mjs --out=<outDir>` | The guided tour in Chromium and WebKit: a new account sees the six steps right after onboarding, Skip tour and Done end it for good (after a reload, in a second browser, with `mark_tour_done` failing), Replay tour, the card beside its cut-out at 320x568, 375x667, 390x844 and 1280x800 in light and dark, taps through the cut-out and on the scrim, the keys and Reduce Motion (about 5 minutes; `--only=first,layout,touch,keys,motion`) | local stack, `npm run web`, WebKit for tests/e2e |
| `node tests/e2e/voice.mjs --out=<outDir>` | Voice input with a stand-in recognizer (no microphone opens): the gallery's live sample in Chromium and WebKit, onboarding with the `ai` function mocked, and Edit your sentence (about 3 minutes) | local stack, `npm run web`, `seed -- --world=voice` |
| `node tests/e2e/inbox.mjs --out=<outDir>` | One ask walked end to end with three people: the ask, the card with its three answers and its Report and Block, what a screen reader hears after each, whom to introduce (private lines stay private), a second person added later, the yes and its moment (also when the app was closed), a pass, "I can help", both answered offline, the last day, "Stop waiting", Past requests, the keyboard alone, and 320 to 390 wide in light, dark and at 200% text (about 3 minutes) | local stack, `npm run web` |
| `node tests/e2e/asks.mjs --out=<outDir>` | The rules around asking: "You asked" in the server's order after a reload and with no cache, a pass and a "Not now" that read as waiting until their day, Past months; the "Asked" pill, "Stop waiting" (taps counted) that leaves no sign for the others, "Ask again at" against `get_ask_status`, the total and daily limit lines; an ask by voice (stand-in); two people introduced where one says yes and nothing of the other reaches the asker; no fourth person; two yeses give two chats; screenshots at 320x568, 375x667 and 390x844, light and dark, in Chromium and, where it is installed, WebKit (about 5 minutes) | local stack, `npm run web` |

The browser tests give Chromium a fake camera and a stand-in speech recognizer. They never open the computer's real camera or microphone.

Two development pages exist only in development builds: `/dev/gallery` (every component, light and dark: `/dev/gallery?scheme=dark&only=Button`) and `/dev/harness?world=<name>` (what each data hook returns).

## How the code is laid out

[`docs/product.md`](docs/product.md) says what the app is for and what it never does; where it differs from the first handoff in `mf/`, it wins. [`CLAUDE.md`](CLAUDE.md) is the map: where things live, how to add a screen, component, data hook or popup, and the rules (every colour and size from the theme, copy from the frames, one filled button per screen). In short:

- `app/` holds routes only; each file re-exports a screen.
- `src/features/<feature>/` holds a feature's screens, popups and hooks. A screen hook gives its screen every word, state and action; the screen only composes components.
- `src/components/` holds the shared components; each file's doc comment is its contract.
- `src/lib/` holds the Supabase client, the query cache, the offline queue, realtime and the crash log (on the device only). `src/lib/api/` holds the typed server calls and `src/lib/contract/` the schema that every answer is checked against.
- `supabase/migrations/` holds the schema, the policies and the functions. The app never reads the relationship tables; it calls security definer functions that check the caller.

## Hosting the web build

`npm run export:web` writes two folders. `dist/client/` holds the files that anyone may fetch: scripts, fonts, pictures and everything from `public/`. `dist/server/` holds the pages and the route table. [Expo hosting](https://docs.expo.dev/eas/hosting/introduction/) runs both: every address gets its own page with status 200, also `/c/<token>`, `/chat/<id>`, `/person/<id>`, `/intro/<id>` and the tabs, and an unknown one gets the not-found page with status 404. Set `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the hosted values before you export: they are built into the files, the QR codes use the web URL, and the policy below names the Supabase host.

`npm run export:web` sets `MESHFOLK_WEB_BUILD=1`, which [`app.config.js`](app.config.js) reads. Three things happen only then: the route table is written (without it the host answered 404 for every address that holds an id), every screen goes into one bundle, and the headers are those of [`scripts/web-headers.js`](scripts/web-headers.js):

- `Content-Security-Policy`: scripts from our own site and two inline ones by their hash, connections to our own site and the Supabase project, no frames around the app. A code opened as a link asks the person to press "Connect"; no other site can frame that page to trick the press. `'unsafe-inline'` is allowed for styles only, because React Native for Web writes its styles while it runs.
- `Referrer-Policy: no-referrer`, because an address can hold a code.
- `Permissions-Policy`: the camera and the microphone for our own pages, and nothing else.
- `X-Content-Type-Options: nosniff`.

One bundle, because Expo Router otherwise splits the web by route (`asyncRoutes`): a screen opened for the first time offline, or from a tab older than the last deploy, then asked for a file it could not get, and the whole app gave way to an error page. It costs 12% on the first visit (1,106 kB instead of 988 kB gzipped, measured on 2026-12-24).

Each exported page holds two things for the time before the bundle runs, in `src/shell/`: `LoadingSign` appears when a start takes more than a second, and `PlainPage` is what a reader without JavaScript gets, the full text of the legal and help pages and one honest line on every other page. An exported picture needs a file without `@2x` in its name: the exporter asks for that one (`assets/paper/grain.png` is the same file as `grain@2x.png`).

The export then checks itself ([`scripts/check-web-export.mjs`](scripts/check-web-export.mjs)): every address has its page, every page a title and its plain text, every picture and font is there under the name the app asks for, every inline script has a hash that the policy knows. A changed inline script makes it fail and print the new hash.

`node tests/e2e/web-build.mjs` serves the export with the server code that Expo hosting runs (`expo-server`) and opens every main screen in Chromium. After a deploy, look at the real site once:

```sh
curl -sI https://<site>/c/x | head -20                                # 200, and the headers above
curl -s https://<site>/.well-known/apple-app-site-association         # JSON, not a page
```

Another host needs a Node server around `expo-server`; plain file hosting cannot serve this build.

Every page has its own title: [`src/shell/pageMeta.ts`](src/shell/pageMeta.ts). Pages that need an account are kept out of search engines. `public/manifest.webmanifest` and `public/icons/` (drawn by `scripts/make-app-icons.mjs`) are for a home screen.

`public/scan/zxing_reader.wasm` is the QR decoder for browsers that cannot read a code themselves. It is a copy from the `zxing-wasm` package, so that a scan asks no other site; a unit test fails when the package moves on.

### Links that open the installed app

A link to `/c/*`, `/chat/*`, `/person/*` or `/inbox` opens the installed app instead of the browser once both phones can check that the site and the app belong together. The app side is in `app.json` (`ios.associatedDomains`, `android.intentFilters`; `app.config.js` puts the host of an https `EXPO_PUBLIC_WEB_URL` there). The site side is two files that need values only the owner has:

| File | Replace | Where the value is |
| --- | --- | --- |
| [`public/.well-known/apple-app-site-association`](public/.well-known/apple-app-site-association) | `REPLACE_WITH_APPLE_TEAM_ID` | Apple Developer > Membership details, or `eas credentials -p ios` |
| [`public/.well-known/assetlinks.json`](public/.well-known/assetlinks.json) | `REPLACE_WITH_SHA256_FINGERPRINT_OF_THE_SIGNING_CERTIFICATE` | Play Console > App integrity > App signing key certificate. For a build outside Play, also `eas credentials -p android` |

Then export and deploy the web build, and install a new store build: phones read the files when the app is installed. Until the values are there, links open the web app, which works too. Not yet tried on a phone.

## The hosted project and the store build

The hosted backend is the Supabase project named in the `[remotes.hosted]` block of [`supabase/config.toml`](supabase/config.toml). That block holds the hosted settings (the "Hosted" column of the table below); none of it is secret. The Supabase CLI applies it:

```sh
supabase link --project-ref <ref>     # once on each machine
supabase db push --remote             # new migrations
supabase config diff                  # preview the settings
supabase config push                  # apply them
supabase functions deploy ai
supabase functions deploy push                                           # see "Push notifications" for its two secrets
supabase secrets set OPENROUTER_API_KEY=<key> OPENROUTER_MODEL=<model>   # both turn the AI helper on (set a spend cap on the key)
```

The app is the EAS project `@meshfolk/meshfolk` (`owner` and `extra.eas.projectId` in `app.json`, build profiles in `eas.json`). The three public values of a build (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` with the project's publishable key, `EXPO_PUBLIC_WEB_URL`) live in the EAS project's `production` environment, not in the repo: `eas env:list production`.

```sh
# The web build on Expo hosting. The check in the middle stops it while a public page still has a gap (see "Before launch").
eas env:exec production "npm run export:web" && node scripts/check-web-export.mjs --release && eas deploy --prod
eas build -p ios --profile production --auto-submit                     # the iPhone build, to TestFlight
eas update --channel production --environment production -m "<what changed>"   # a JavaScript-only fix, no new build
```

Updates: the build carries `expo-updates` and reads the `production` channel (`eas.json`). It takes an update only when the runtime version matches, and the runtime version is the app `version` (`runtimeVersion.policy` is `appVersion` in `app.json`). Raise `version` with every build that changes native code (a new plugin, a permission, a package with native code); otherwise an update written for the new build also reaches the old one. A phone downloads an update when the app starts and shows it at the next start. Expo Go ignores the package.

### Releasing version 2.0.0

Version 2 changes native settings (links, notifications, backups), so it is a new store build, not an update over the air: a phone with 1.x never gets this JavaScript.

An app of version 1.x keeps working on the new database, but not live. The migration `20261224000300_private_realtime.sql` moves live events to private channels that 1.x does not know. Its own subscription still reports that it is joined, and no event ever comes: a new message or request shows up at the next catch-up, up to 60 seconds later, or when the person opens the app or the screen. So keep the time between the two short:

1. Have the store build approved first, with a manual release (App Store: "Manually release this version"; Play: managed publishing).
2. On the same day: `supabase db push --remote`, `supabase config push`, the two functions, then the web build.
3. Release the store build right after, and ask the testers to update.
4. When nobody uses 1.x any more, switch off "Allow public access" and check it (see "Realtime" below).

The iPhone build asks for an Apple ID the first time, to make the signing certificate and the app record. The app is phone only (`ios.supportsTablet` is false).

## Before launch

These need accounts, keys or decisions that the repo cannot hold.

**Sign-in providers**

- Apple: on. The button shows on iPhone only, and the hosted project lists the bundle identifier (`com.meshfolk.app`) as the Apple client id, which is all the native sheet needs. Not yet tried with a real Apple account.
- Google: on. The hosted project holds a Google OAuth web client with redirect `<supabase-url>/auth/v1/callback`; its id is in `[remotes.hosted]`, its secret only in the dashboard. Not yet tried with a real Google account. In Google Cloud the consent screen must be "In production", or only the test users listed there can sign in.
- Email: confirmation is off for the hosted project during the TestFlight phase (the owner's decision, 2026-12-06, as the handoff says), so a sign-up signs in at once and no mail is sent. Before a public launch, set your own SMTP sender under `[remotes.hosted.auth.email.smtp]` and turn `enable_confirmations` on: Supabase's own mailer sends only to members of the Supabase team (2 messages an hour).
- While confirmation is off, a tester who signed up with a password has not shown that the address is theirs. The first time they continue with Google or Apple, every other way into the account is closed and it starts empty, because the password may be a stranger's (`private.provider_identity_added()`). Run `select private.mark_proven('<address>');` in the SQL editor for every tester you know, before they try it. If it already happened, `select private.give_back('<address>');` brings back the name and the connections for 30 days, not the chats.

**Hosted Supabase project**: `supabase/config.toml` is tuned for local work, and `[remotes.hosted]` overrides it. The settings that differ:

| Setting | Local | Hosted |
| --- | --- | --- |
| `site_url` | `http://localhost:8081` | the web origin (https), same as `EXPO_PUBLIC_WEB_URL` |
| `additional_redirect_urls` | localhost, `meshfolk://**`, `exp://**` | the web origin and `meshfolk://**` only |
| `auth.email.enable_confirmations` | false | false for the TestFlight phase; true before a public launch |
| SMTP | local mail catcher | your provider |
| `minimum_password_length` | 6 | 8 (the app asks for 8 on every platform). Leaked-password protection is a dashboard switch on paid plans |
| `secure_password_change` | false | true |
| `auth.email.max_frequency` | 1s | 60s |
| `auth.rate_limit.sign_in_sign_ups` | 1000 (for the tests) | 30 |
| `auth.rate_limit.token_refresh` | 150 | 3000 (Supabase's own default is 150). Counted per internet address, and everybody at an event is behind one |
| Google `skip_nonce_check` | true | false |
| Realtime "Allow public access" | on | off (a dashboard switch, see the note below) |
| `graphql_public` in `api.schemas` | present | removed |

Not in the block: "Enforce SSL" and the database network restrictions. They are dashboard switches (Database > Settings) and are still off.

Realtime: every channel is private. Typing and read receipts use the chat's channel; new messages and notifications come from triggers (`private.send_live`) on a channel that only the person's own session can join. No table of ours is in the `supabase_realtime` publication, so "Allow public access" can be switched off in the dashboard (Realtime > Settings) once every app in use has this version. While it is on, anybody with the public key can open public channels of their own on the project: nothing of ours travels there and the app does not listen, but the traffic counts towards the project's allowance. Nothing in the repo can set or check the switch, so look for yourself afterwards, with the two values of the hosted project in `.env.local`. It must print `CHANNEL_ERROR` and `PrivateOnly`; `SUBSCRIBED` means that the switch is still on:

```sh
node --env-file=.env.local --input-type=module -e "import { createClient } from '@supabase/supabase-js'; const { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_ANON_KEY: key } = process.env; createClient(url, key).channel('check').subscribe((state, error) => { console.log(state, error?.message ?? ''); process.exit(); });"
```

What `realtime.send()` stores is deleted in the same call (`private.send_to_topic()`). A copy that such a delete missed goes with its day: Supabase [drops the partitions of `realtime.messages` after three days](https://supabase.com/docs/guides/realtime/architecture). So there is no cleanup job of ours.

**Store builds**: TestFlight and Play need your Apple and Google accounts. TestFlight's outside testers need a first review by Apple, with a sign-in the reviewer can use. `npm --prefix tests/backend run seed:review -- --hosted` makes that sign-in on the hosted project: `review-agrim@meshfolk.test` with two connections and a request waiting, and a new password that it prints once (add `--dry-run` to only look; the header of [`tests/backend/seed-review.ts`](tests/backend/seed-review.ts) says what it touches). The reviewer can answer that request for 4 days (it closes after 7), so run it again right before each review; what to tell the reviewer is in [`store/review-notes.md`](store/review-notes.md). The app icon and splash are drawn from the Meshfolk mark by `node scripts/make-app-icons.mjs`. The logo on Sign in is cut from the logo card `assets/brand/meshfolk-logo-card.svg` by `node scripts/make-wordmark.mjs`; replace the card and run the script to change it.

**Facts only the owner has**: the public pages read them from one file, [`src/features/legal/owner.ts`](src/features/legal/owner.ts). Until a value is filled in, the page shows it in square brackets, its "Write to us" button stays away, and `node scripts/check-web-export.mjs --release` refuses the build.

| Fact | Shown on |
| --- | --- |
| `operator`, `address`: who runs meshfolk | Terms, Privacy Policy, Child safety |
| `helpEmail`: an inbox that a person reads | every public page |
| `childSafetyEmail`: who answers for child safety (Google Play asks for it in the console as well) | Child safety |
| `answersWithin`: how soon somebody answers | Help and contact, Child safety |
| `law`: the country or state whose law the Terms follow | Terms |
| `reportCopyDays`: how long a copy of a report is kept. 180 is what the database does today; to change it, change the migration too | Privacy Policy, Delete your account |

The Child safety page also makes promises that a person has to keep: a report about a child is read first, the account is suspended, and abuse material is reported to the authority that the law names. Read it, and change it if you will work in another way.

**Public pages**: Terms (`/terms`), Privacy Policy (`/privacy`), Help and contact (`/help`), Community rules (`/help/rules`), Child safety (`/help/child-safety`) and Delete your account (`/help/delete-account`) are pages of the app outside the sign-in gate. Sign in and Settings lead to them, and the stores link to them. The words are data in [`copy.ts`](src/features/legal/copy.ts) and [`helpCopy.ts`](src/features/legal/helpCopy.ts) and say only what the code does today; `copy.test.ts` checks them for the banned words and empty parts. It is not a finished legal text. Before launch, have it reviewed and add what the repo cannot know: liability terms, where the data is hosted, and how long the processors (Supabase, OpenRouter, Expo) keep their logs.

**Store listings**: the texts, the privacy answers, the screenshot plan and the review notes for both stores are in [`store/`](store/README.md).

**Account deletion**: Settings > Delete account deletes the account at once (`delete_account()`, which calls [`private.erase_person()`](supabase/schemas/functions/private.erase_person.sql)). The design has no screen for it; the row and the confirmation are built from the shared components. Everything that hangs off `auth.users` goes: the person's first name, picture, sentence and tags, connections, the requests they made or were asked to vouch on, their part in any introduction they were picked for (the request stays for the others), messages, direct chats, and the system lines that name them. A group chat stays for the two people still in it. Other devices sign out within about a minute. To know before launch:

- Reports outlive the account for 180 days, for staff only: `private.kept_reports` keeps the reason, the time, a keyed hash of the reported address and, for a reported message, its words. It holds no name and no id, and not who reported. `private.reports_about(<address>)` in the SQL editor finds them. The Privacy Policy must say so. Blocks go with the account.
- Supabase Auth's audit log keeps the email address. The Privacy Policy says so.
- Google Play wants a public web page that explains how to delete an account: `https://<site>/help/delete-account`. It leads through Sign in to Settings, so an account can be deleted without the app.

## Known limits

- Tested on the web (Chromium, and WebKit for the keyboard run and the people run) and on the iOS simulator, in Expo Go and as a standalone Release build. Not yet run on a real iPhone or on Android (the Android bundle builds; no emulator was available), and not yet scanned phone to phone with real cameras. Haptics, screen brightness, the camera and microphone permission prompts, the flashlight, the Connected chime (and that the iOS silent switch mutes it), and voice input can only be judged on a device.
- Voice input is tested with a stand-in recognizer (`tests/e2e/voice.mjs`) and unit tests only. Real speech has not been tried on an iPhone, on Android, in mobile Chrome or in mobile Safari. Firefox has no speech recognition, so the mic is hidden there. Brave has the recognizer but no speech service behind it (every session ends with a `network` error before a word arrives; seen with real speech in Brave 1.99 on a Mac, with a sound file as the microphone), so the mic is hidden there too. Never test the mic in the iOS simulator: it uses the Mac's microphone.
- In a phone's web browser, Return in the chat composer sends: an on-screen keyboard has no Shift+Return, so a message typed there cannot hold a line break. On iOS Safari the keyboard leaves the page its height; `followWebKeyboard` (`src/theme/web.ts`) makes the page as tall as what shows above the keyboard and Safari's bars while a text field has focus. That was tested in Safari on the iOS 26.5 simulator (iPhone 17 Pro) and with a stand-in for the keyboard in Chromium and WebKit, not on a real iPhone, on iOS 17 or 18, or on an iPad. On Android Chrome with Gboard, Return right after a suggested word may only accept the word; a second Return sends.
- On this machine (Xcode 27.2) `npx expo run:ios` stops with "No code signing certificates are available to use", also for a simulator. A simulator build works with `npx expo prebuild -p ios` and then `xcodebuild -workspace ios/meshfolk.xcworkspace -scheme meshfolk -configuration Release -sdk iphonesimulator -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO build`. Prebuild rewrites the `ios` and `android` scripts in `package.json`; put them back.
- The automated tests of the AI helper use a stand-in model. The hosted project has a key and the model `google/gemini-2.5-flash-lite`; one manual run there (2026-12-06, five calls across the four actions) answered with JSON alone in 0.5 to 1.4 s, the first call included, well inside the 4 s limit. Still to judge with more asks: how good the tags and drafts are (one vouch draft changed the meaning of the ask slightly).
- When a person deletes their account, the requests they made or were asked to vouch on go with them. Where they were only picked, their part goes and the request stays: a requester sees no change while it waits, and an accepted request stays Accepted with no name.
- Tags keep the combining marks of any script (Devanagari vowel signs, Hebrew points, Arabic harakat). The letters, digits and marks a tag may hold are a fixed list taken from Unicode 17.0 (`scripts/tag-chars.mjs`), so a character added to Unicode later is dropped until a new list ships with a new migration, and a tag cut at 30 code points can end in a half form after a virama. Tag suggestions without the AI helper find no words in text written without spaces (Chinese, Japanese, Thai).
- A code holds 32 random bytes, as the handoff requires. It scans reliably at 15 to 35 cm from a phone screen. The finder corners are drawn solid, not as the design's rounded dots, because the dots failed to scan reliably. Scan fills the screen. On the web it asks the camera for a picture up to 1920px wide, because at the browser's default 640 by 480 a code 30 cm away is about 67px wide, too small to read (measured with scaled pictures, not with a phone).
- A request reads "Waiting" to the person who asked until someone says yes, they stop waiting themselves, or 7 days are over. A pass, a block, a removal and silence all look like that, so the asker may wait for an answer that will not come.
- A person can try at most 10 blocks per day. Inside that limit, blocking and unblocking a known account still shows whether that account is one of a connection's matching contacts, because counts leave out the people I blocked. Being blocked shows nowhere: whoever blocked me still counts. A person can search 120 times an hour and 500 times a day, with 12 words and 12 tags each time. That slows down, and does not stop, someone who tries a word list to learn what single people behind a connection hold: about 1,200 words an hour.
- Removing someone from your network only one way is visible to them: they can no longer ask you, and their search no longer goes through you.
- A request row shows the first line of the message as sent, without its greeting and without an opening like "Could you introduce me to" or "I am looking for": the server keeps the message, not the ask that produced it. An ask typed on a person's page is sent as it was typed. The openings the row removes are English only.
- The server sorts the people to introduce by the tags of the ask, then by the words of its message. An ask made from a person's page has only its words. The person asked can still pick anyone they have met.
- "Stop waiting" needs a connection; it is never queued. The server never tells the person who asked that an ask closed: it shows at the next visit to Inbox, to search or to the person's page.
- Test worlds skip the asking limits (`private.ask_limit_exempt`, unless seeded with `--limits`), but `get_ask_status()` does not read that table, so their Ask pills still show "Asked" and "Ask again at". The browser runs that ask one person twice move the times back first (`tests/e2e/lib/asks.mjs` `freeToAsk`).
- Email sign-up tells an attacker whether an address has an account until email confirmation is on. It is off on the hosted project for the TestFlight phase, and nothing checks that a person owns the address they sign up with.
- A link opened while signed out leads to its screen after sign-in. The app keeps that route in memory only: Google sign-in on the web leaves the page, so the person lands on Network.
- The web build that answers 200 for every address (see "Hosting the web build") was checked locally against the server code of Expo hosting, not yet on the hosted site: look at the two `curl` lines there after the first deploy.
- The app is drawn in the browser: nothing but the legal and help pages can be read without JavaScript, and the first visit waits for about 1.1 MB. There is no service worker, so a reload offline shows the browser's own error page.
- Tags in a line are shown with a capital on each tag ("Fundraising, Angel investing"); the frames draw the later tags in lower case.
