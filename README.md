# Meshfolk

Meshfolk is the private app for the people you have actually met, and who they can introduce you to. You connect face to face: a scan of the live code on the other phone, or a bump that both of you confirm. You keep one private line about each person. When you need help you ask a connection, who introduces someone, helps you themselves, or passes without a word to anyone. When the other person says yes, a chat opens for the three of you.

One Expo codebase runs on iOS, Android and the web. The backend is Supabase: Postgres with row-level security, Auth, Realtime and two Edge Functions (`ai` and `push`). [`docs/product.md`](docs/product.md) says what version 2 is and never does. The first design and its rules are in [`mf/`](mf/), read only.

Releasing it? Go to [The release list](#the-release-list).

## What you need

- Node 22.13 or newer in the 22, 24 or 26 lines (built and tested on Node 26) and npm.
- Docker and the Supabase CLI (3.8.0, as in CI) for the local backend.
- For iOS: Xcode with a simulator and Expo Go. The app starts in Expo Go. What needs native code that Expo Go lacks hides there and shows in a development or store build: voice input, notifications on Android, and hiding the screen in Android's app switcher.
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

In Expo Go only email sign-in shows. Apple and Google sign-in need a real build or the web build, and the settings under [Sign-in providers](#sign-in-providers). Until a provider is switched on in Supabase Auth, its button answers "This way of signing in isn't available right now."

### The AI helper

Search understanding, tag suggestions, drafted messages and the tidied spoken sentence come from the `ai` Edge Function, which calls a model through OpenRouter. It is optional: with no key the function answers "unavailable" and the app falls back to keyword search and plain fields. To turn it on locally, copy `supabase/functions/.env.example` to `supabase/functions/.env` (ignored by git), set `OPENROUTER_API_KEY`, and restart the stack.

It is off for each person until they say yes: `ai_enabled` on their profile, or a yes sent along with the two calls that onboarding makes before a profile exists. The note of an introduction is drafted from somebody else's ask, so that person must have said yes too. The function asks the database on every call (`ai_allow_call`), so an app cannot skip it. The limits are 60 calls an hour for each person, 20 on an account's first day, and 5,000 a day for everyone together. What people wrote goes to the model as data, never as instructions, and a draft with a link, contact details, money or copied instructions is refused.

### Push notifications

A trigger on `notifications` and `messages` queues one row per phone in `private.push_outbox` and wakes the `push` Edge Function through `pg_net`; a one-minute `pg_cron` job wakes it again for retries and receipts. The function sends to Expo's push service. A push says one of the fixed lines in `private.push_kinds`, never a name, a tag or a message. The rules are in the comments of [`supabase/migrations/20261224001100_push.sql`](supabase/migrations/20261224001100_push.sql).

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

`npm run check` runs the first four side by side, with the types of the backend tests and of the edge functions (the latter needs [Deno](https://deno.com)). On GitHub, [`ci.yml`](.github/workflows/ci.yml) runs it on every pull request and on main, with the app bundles, the backend tests and the browser scripts for joining, meeting, chats and the web build; [`browser.yml`](.github/workflows/browser.yml) runs all the others every night, in Chromium and in WebKit. CI pins the Supabase CLI to 3.8.0, because another version may write `database.types.ts` in another layout.

| Command | What it proves | Needs |
| --- | --- | --- |
| `npm run typecheck` | Types | |
| `npm run lint` | Lint rules, including the design rules (tokens only, shared components) | |
| `npm test` | Unit tests of the pure rules (`src/**/*.test.ts`), the words of the public pages and of the stores | |
| `npm run design:check` | Generated tokens and monsters match `mf/` | |
| `npm run db:check` | `supabase/schemas/functions/` matches the local database (`npm run db:functions` writes it, `npm run db:types` writes `src/lib/database.types.ts`) | local stack |
| `npx expo-doctor` | Expo project health | |
| `npm run export:web` | The production web build (writes `dist/`), and that every address has its page, title and allowed scripts | |
| `npm --prefix tests/backend test` | Every backend rule, through the public API, including what an account deletion removes and what an old token can still do (about 9 minutes, 15 and more on a busy machine) | local stack |

For daily work name the file you touch: `npm --prefix tests/backend test -- introduce` runs `introduce.test.ts` alone. After a new migration run `-- upgrade`: it applies the migrations to a version 1 database with people in it (`tests/backend/upgrade/`), as the hosted one is.

### In a browser

```sh
node tests/e2e/run.mjs --only=chat,search      # builds the app once, runs the scripts, says what failed
node tests/e2e/run.mjs --group=people          # a group, as in CI (the list is at the top of the file)
node tests/e2e/chat.mjs --out=<outDir>         # one script against `npm run web`, while you work on it
```

Each script seeds a world of its own, prints one line per check, saves screenshots and ends with an error if a check failed. Its header says what each part walks through; most take `--only=<part>` and `--base=<url>`. They need the local stack and Chromium for `tests/e2e`; what else stands in the last column. The minutes are for an idle machine; on a busy one they double.

| Name | What it walks through | Also needs |
| --- | --- | --- |
| `done-means` | The first handoff's ten-step acceptance run and its product checks, with three people in three browsers (5 minutes, 14 under load) | |
| `data-layer` | The data hooks: live events, offline queue, scan, block (takes the folder as `data-layer.mjs <outDir>`) | |
| `joining` | Signing up alone and with a scanned code, every error on the way, a forgotten password, a confirmed address (3 minutes) | Docker |
| `tour` | The guided tour, its card beside the cut-out, keys and Reduce Motion (5 minutes) | WebKit |
| `meet` | Meet and Scan: one code per minute, the rate limit, the scanner's layout, the celebration on both sides (8 minutes) | |
| `meeting` | The page behind a scanned code and the owner's yes, a bump, several people in a row, meeting again | |
| `memory` | The private line, our story, finding people by both, offline too | |
| `network` | The empty start, the map, one next step, the search, the asks I keep | |
| `search` | Asking, from the first word to the thread that reaches the person asked | |
| `asks` | The rules around asking: what reads as waiting and until when, limits, voice, two yeses give two chats (5 minutes) | |
| `inbox` | One ask from end to end with three people, answers given offline, the last day (3 minutes) | |
| `introduce` | Introducing two people, from picking them to the thank-you | |
| `chat` | Chats, from an empty list to a chat that was left | |
| `people` | Settings and safety: Delete account end to end, reports, blocks, removing someone (7 minutes) | WebKit |
| `settings` | Settings and push with stand-ins for the phone's own dialogs, App lock, the download, a suspended account (3 minutes) | |
| `session` | Staying signed in: hours offline, a sign-in service that is down, a wrong clock, and what Sign out leaves (9 minutes) | |
| `looks` | The monsters and what they wear, with one sheet of all of them by day and by night | |
| `components` | The shared components from the gallery: focus, keys, 200% text, forced colours, 48px targets (2 minutes) | |
| `keyboard` | The keyboard alone, and the on-screen keyboard of iOS Safari, on short screens (6 minutes) | WebKit |
| `voice` | Voice input with a stand-in recognizer (3 minutes) | the world `voice`; `run.mjs` seeds it |
| `ai-on` | The AI helper on: the real `ai` function against a fake model, with broken and hostile answers (5 minutes) | Docker |
| `light` | What the web build costs: bytes, server calls, searches (7 minutes; `--idle=5` for 2) | an export and the world `light`; `run.mjs` makes both |
| `web-build` | The exported web build behind the server code of Expo hosting: every address, headers, without JavaScript, a lost connection (3 minutes) | it exports by itself; `--dir=<export>` skips that |

Two more: `node --test tests/e2e/qrcode-scan.mjs` scans the drawn QR code with three decoders, and `node tests/e2e/shoot.mjs <outDir> <name>=<path>` takes pictures of any page at the design size. WebKit comes with `npx --prefix tests/e2e playwright install webkit`.

The browser tests give Chromium a fake camera and a stand-in speech recognizer. They never open the computer's real camera or microphone.

Three development pages exist only in development builds: `/dev/gallery` (every component, light and dark: `/dev/gallery?scheme=dark&only=Button`), `/dev/harness?world=<name>` (what each data hook returns) and `/dev/bump` (what the motion sensor of this phone reads).

## How the code is laid out

[`docs/product.md`](docs/product.md) says what the app is for and what it never does; where it differs from the first handoff in `mf/`, it wins. [`CLAUDE.md`](CLAUDE.md) is the map: where things live, how to add a screen, component, data hook or popup, and the rules (every colour and size from the theme, copy from the frames, one filled button per screen). In short:

- `app/` holds routes only; each file re-exports a screen.
- `src/features/<feature>/` holds a feature's screens, popups and hooks. A screen hook gives its screen every word, state and action; the screen only composes components.
- `src/components/` holds the shared components; each file's doc comment is its contract.
- `src/lib/` holds the Supabase client, the query cache, the offline queue, realtime and the crash log (on the device only). `src/lib/api/` holds the typed server calls and `src/lib/contract/` the schema that every answer is checked against.
- `supabase/migrations/` holds the schema, the policies and the functions. The app never reads the relationship tables; it calls security definer functions that check the caller.

## The release list

Everything about releasing version 2.0.0 that only the owner can do, in the order it has to happen. *Without it* says what breaks when a step is skipped. The commands and the details are in the sections below.

**Part 1. Before anything goes out** (accounts, keys, decisions; nobody notices these yet)

1. Fill in [`src/features/legal/owner.ts`](src/features/legal/owner.ts): who runs meshfolk, the address, the two inboxes, how soon somebody answers, the law ([which fact shows where](#facts-only-the-owner-has)).
   *Without it* the public pages show square brackets, and the check in step 14 refuses the web build.
2. Have the Terms, the Privacy Policy and the Child safety page read by a lawyer, and add what the repo cannot know: liability, where the data is hosted, how long Supabase, OpenRouter and Expo keep their logs.
   *Without it* the app makes promises that nobody has checked.
3. Set up a mail sender of your own: uncomment the block `[auth.email.smtp]` in `supabase/config.toml` as `[remotes.hosted.auth.email.smtp]`, with the password as `env(...)`.
   *Without it* the code for a forgotten password reaches nobody outside the Supabase team, and step 21 is not possible.
4. Google Cloud: set the consent screen to "In production".
   *Without it* only the test users listed there can sign in with Google.
5. OpenRouter: put a spend cap on the key, and allow only providers that neither train on the data nor keep it.
   *Without it* the answer "not shared" in both store forms is not true. Without a key at all, the AI helper stays off and the rest works.
6. Put the Apple Team ID into [`public/.well-known/apple-app-site-association`](public/.well-known/apple-app-site-association) ([where to find it](#links-that-open-the-installed-app)).
   *Without it* a code or a chat link on an iPhone opens the browser instead of the app.
7. Firebase: add an Android app with the package `com.meshfolk.app`, download its `google-services.json`, and store it as the secret file variable `GOOGLE_SERVICES_JSON` in the EAS project's `production` environment. Never in the repo.
   *Without it* the Android app shows nothing about notifications.
8. `eas credentials`: a push key for iPhone, the FCM V1 key for Android.
   *Without it* no notification arrives; the function's log says `InvalidCredentials`.
9. `eas env:list production` must show `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and `EXPO_PUBLIC_WEB_URL`.
   *Without one* the app stops at its start and names it.

**Part 2. The server and the web, in one sitting** (from here on, phones with 1.x get news up to a minute late: [why](#version-1x-on-the-new-server))

10. Keep a copy, outside the repo: `supabase db dump --remote --data-only -f <file>`. It holds what people wrote: delete it when the release has settled.
    *Without it* there is no way back if a migration goes wrong.
11. `supabase db push --remote --dry-run`, then `supabase db push --remote`. The dry run must list every file of version 2 (`20261224...`), from `000100_text` up to the newest in `supabase/migrations/`. If one is missing, or it speaks of a version that this folder does not have, stop: the hosted history holds another draft of these files.
    *Without it* nothing of version 2 works. It has to come before any build or update with this code: on a server without it, nobody can save a name, a monster or a sentence.
12. `supabase config diff`, then `supabase config push`, then try Google sign-in once (its secret is not in the file). Before a big event, decide whether 30 sign-ins and sign-ups in 5 minutes for one internet address (`sign_in_sign_ups`) are enough.
    *Without it* a full room behind one Wi-Fi waits: the old limit renews 150 sign-ins in 5 minutes, the new one 3,000. Nobody is signed out, but their messages wait.
13. Deploy both functions, then their secrets: `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` for `ai`; for `push` the same secret on both sides, `PUSH_SECRET` and the Vault entries `push_url` and `push_secret` ([commands](#push-notifications)). If you want to be told of each report, also `select vault.create_secret('<Slack or Discord webhook>', 'report_alert_url');`: it gets the number and the reason, nothing else.
    *Without it* the AI helper answers "unavailable", no notification leaves the server, and a report waits until you look.
14. Export, check and deploy the web build ([one command](#the-hosted-project-and-the-store-build)), then run the [two `curl` lines](#hosting-the-web-build).
    *Without it* the web app and the pages that both stores link to are the old ones.
15. For every tester whose address you know: `select private.mark_proven('<address>');` in the SQL editor ([why](#sign-in-providers)).
    *Without it* a tester who joined with a password and later continues with Google or Apple finds an empty account. `private.give_back` brings back the name and the connections, for 30 days.

**Part 3. The builds**

16. Build both: `eas build -p ios --profile production --auto-submit` and `eas build -p android --profile production`, for TestFlight and for Play's internal testing. `version` in `app.json` is 2.0.0; raise it with every later build that changes native code.
    A personal Play account made after 13 November 2023 must first run a closed test: [at least 12 testers who stay in it for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465). Start it with this build. It takes two weeks, whatever else is ready.
    *Without it* a phone with 1.x never gets version 2: an update over the air does not reach it.
17. When Play has the first build, copy the SHA-256 of its signing key into [`public/.well-known/assetlinks.json`](public/.well-known/assetlinks.json) and deploy the web build again.
    *Without it* links on Android open the browser instead of the app.
18. Try it [on real phones](#on-real-phones).
    *Without it* nobody has ever felt a bump, heard the chime or received a notification: none of that runs in a browser.

**Part 4. The stores**

19. Fill in both listings from [`store/`](store/README.md): texts, screenshots, privacy answers, 18 and older, the page for deleting an account, the child-safety contact.
    *Without it* neither store takes the app.
20. Right before each review: `npm --prefix tests/backend run seed:review -- --hosted`, the new password into both consoles, the notes from [`store/review-notes.md`](store/review-notes.md). Send it in with a manual release (Play: managed publishing).
    *Without it* the reviewer sees an empty app, and an approved build goes out before you are there.
21. Before anybody outside your circle can join, set `enable_confirmations = true` in `[remotes.hosted.auth.email]` and push the settings.
    *Without it* people can join with an address that is not theirs, sign-up tells a stranger which addresses have an account, and a suspended person can come back with an address nobody has proven.
22. Release both. Then set `EXPO_PUBLIC_APP_STORE_IOS` and `EXPO_PUBLIC_APP_STORE_ANDROID` (the addresses of the store pages) in the `production` environment and deploy the web build again.
    *Without it* the page behind a scanned code offers no "Get the app".

**Part 5. From then on**

23. Every day: `select * from private.open_reports;` in the SQL editor, then suspend or mark as handled ([how](store/review-notes.md#for-the-owner)).
    *Without it* a threat waits unread, and the promise to both stores (24 hours) is broken.
24. When nobody uses 1.x any more: Realtime > Settings, switch off "Allow public access", then run [the check](#realtime). It must print `CHANNEL_ERROR` and `PrivateOnly`.
    *Without it* strangers with the public key can open channels of their own on your allowance. Nothing of ours is in them.
25. In Database > Settings, switch on "Enforce SSL" and limit the networks that may reach the database.
    *Without it* whoever learns the database password can try it from anywhere.

### On real phones

- **Android**: the keyboard up in the Ask, Report and Change name popups, in onboarding and in email sign-in: the field and its button both stay in view. With App lock on, the app switcher shows no picture, a screenshot is refused, and after a minute away the first thing you see is the lock. A notification arrives with its icon. Meet turns the screen to full brightness and back. A new phone set up from the old one starts at Sign in. In the Play Console, look at the final list of permissions once.
- **iPhone**: App lock asks again after a minute away, also with Scan open. The chime is silent with the silent switch on. Sign in with Apple and with Google.
- **Two phones**: a scan, a real bump, and a code opened with the phone's own camera. One light tap as the thread closes, at the meeting, the introduction and the thank-you, and one as a new face lands on the map.
- **Dictation**: say a sentence and an ask, on both.

## Hosting the web build

`npm run export:web` writes two folders. `dist/client/` holds the files that anyone may fetch: scripts, fonts, pictures and everything from `public/`. `dist/server/` holds the pages and the route table. [Expo hosting](https://docs.expo.dev/eas/hosting/introduction/) runs both: every address gets its own page with status 200, also `/c/<token>`, `/chat/<id>`, `/person/<id>`, `/intro/<id>` and the tabs, and an unknown one gets the not-found page with status 404. Set `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the hosted values before you export: they are built into the files, the QR codes use the web URL, and the policy below names the Supabase host.

`npm run export:web` sets `MESHFOLK_WEB_BUILD=1`, which [`app.config.js`](app.config.js) reads. Three things happen only then: the route table is written (without it the host answered 404 for every address that holds an id), every screen goes into one bundle, and the headers are those of [`scripts/web-headers.js`](scripts/web-headers.js):

- `Content-Security-Policy`: scripts from our own site and two inline ones by their hash, connections to our own site and the Supabase project, no frames around the app. A code opened as a link asks the person to press "Connect"; no other site can frame that page to trick the press. `'unsafe-inline'` is allowed for styles only, because React Native for Web writes its styles while it runs.
- `Referrer-Policy: no-referrer`, because an address can hold a code.
- `Permissions-Policy`: the camera and the microphone for our own pages, and nothing else.
- `X-Content-Type-Options: nosniff`.

One bundle, because Expo Router otherwise splits the web by route (`asyncRoutes`): a screen opened for the first time offline, or from a tab older than the last deploy, then asked for a file it could not get, and the whole app gave way to an error page. It costs 11% on the first visit (1,211 kB instead of 1,091 kB gzipped, measured on 2026-12-25).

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

Then export and deploy the web build, and install the app again: phones read the files when an app is installed. Until the values are there, links open the web app, which works too. Not yet tried on a phone.

## The hosted project and the store build

The hosted backend is the Supabase project named in the `[remotes.hosted]` block of [`supabase/config.toml`](supabase/config.toml). That block holds the hosted settings (the "Hosted" column of the table below); none of it is secret. The Supabase CLI applies it:

```sh
supabase link --project-ref <ref>     # once on each machine
supabase db push --remote             # new migrations (--dry-run first shows which)
supabase config diff                  # preview the settings
supabase config push                  # apply them
supabase functions deploy ai
supabase functions deploy push                                           # see "Push notifications" for its two secrets
supabase secrets set OPENROUTER_API_KEY=<key> OPENROUTER_MODEL=<model>   # both turn the AI helper on (set a spend cap on the key)
```

The app is the EAS project `@meshfolk/meshfolk` (`owner` and `extra.eas.projectId` in `app.json`, build profiles in `eas.json`). The three public values of a build (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` with the project's publishable key, `EXPO_PUBLIC_WEB_URL`) live in the EAS project's `production` environment, not in the repo: `eas env:list production`.

```sh
# The web build on Expo hosting. The check in the middle stops it while a public page still has a gap (step 1).
eas env:exec production "npm run export:web" && node scripts/check-web-export.mjs --release && eas deploy --prod
eas build -p ios --profile production --auto-submit                     # the iPhone build, to TestFlight
eas update --channel production --environment production -m "<what changed>"   # a JavaScript-only fix, no new build
```

Updates: the build carries `expo-updates` and reads the `production` channel (`eas.json`). It takes an update only when the runtime version matches, and the runtime version is the app `version` (`runtimeVersion.policy` is `appVersion` in `app.json`). Raise `version` with every build that changes native code (a new plugin, a permission, a package with native code); otherwise an update written for the new build also reaches the old one. A phone downloads an update when the app starts and shows it at the next start. Expo Go ignores the package.

### Version 1.x on the new server

Version 2 changes native settings (links, notifications, backups), so it is a new store build: a phone with 1.x never gets this JavaScript. The new app needs the new database, also while the stores review it, so the server goes first.

An app of version 1.x keeps working on it, but not live. The migration `20261224001000_chats.sql` moves live events to private channels that 1.x does not know. Its own subscription still reports that it is joined, and no event ever comes: a new message or ask shows up at the next catch-up, up to 60 seconds later, or when the person opens the app or the screen. So keep the time between step 11 and the release short, and give testers the TestFlight build as soon as it is there.

The iPhone build asks for an Apple ID the first time, to make the signing certificate and the app record. The app is phone only (`ios.supportsTablet` is false).

## Behind the release list

### Sign-in providers

- Apple: on. The button shows on iPhone only, and the hosted project lists the bundle identifier (`com.meshfolk.app`) as the Apple client id, which is all the native sheet needs. Not yet tried with a real Apple account.
- Google: on. The hosted project holds a Google OAuth web client with redirect `<supabase-url>/auth/v1/callback`; its id is in `[remotes.hosted]`, its secret only in the dashboard. Not yet tried with a real Google account. In Google Cloud the consent screen must be "In production", or only the test users listed there can sign in.
- Email: confirmation is off for the hosted project during the TestFlight phase (the owner's decision, 2026-12-06, as the handoff says), so a sign-up signs in at once and no mail is sent. Before a public launch it goes on (steps 3 and 21): Supabase's own mailer sends only to members of the Supabase team (2 messages an hour), which is also why nobody else gets the code for a forgotten password until then.
- While confirmation is off, a tester who signed up with a password has not shown that the address is theirs. The first time they continue with Google or Apple, every other way into the account is closed and it starts empty, because the password may be a stranger's (`private.provider_identity_added()`). Run `select private.mark_proven('<address>');` in the SQL editor for every tester you know, before they try it. If it already happened, `select private.give_back('<address>');` brings back the name and the connections for 30 days, not the chats.

### The settings of the hosted project

`supabase/config.toml` is tuned for local work, and `[remotes.hosted]` overrides it. The settings that differ:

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
| Realtime "Allow public access" | on | off (a dashboard switch, see [Realtime](#realtime)) |
| `graphql_public` in `api.schemas` | present | removed |

Not in the block: "Enforce SSL" and the database network restrictions. They are dashboard switches (Database > Settings) and are still off.

### Realtime

Every channel is private. Typing and read receipts use the chat's channel; new messages and notifications come from triggers (`private.send_live`) on a channel that only the person's own session can join. No table of ours is in the `supabase_realtime` publication, so "Allow public access" can be switched off in the dashboard (Realtime > Settings) once every app in use has this version. While it is on, anybody with the public key can open public channels of their own on the project: nothing of ours travels there and the app does not listen, but the traffic counts towards the project's allowance. Nothing in the repo can set or check the switch, so look for yourself afterwards, with the two values of the hosted project in `.env.local`. It must print `CHANNEL_ERROR` and `PrivateOnly`; `SUBSCRIBED` means that the switch is still on:

```sh
node --env-file=.env.local --input-type=module -e "import { createClient } from '@supabase/supabase-js'; const { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_ANON_KEY: key } = process.env; createClient(url, key).channel('check').subscribe((state, error) => { console.log(state, error?.message ?? ''); process.exit(); });"
```

What `realtime.send()` stores is deleted in the same call (`private.send_to_topic()`). A copy that such a delete missed goes with its day: Supabase [drops the partitions of `realtime.messages` after three days](https://supabase.com/docs/guides/realtime/architecture). So there is no cleanup job of ours.

### The reviewer's account

TestFlight's outside testers need a first review by Apple, and both stores review the app, each with a sign-in the reviewer can use. `npm --prefix tests/backend run seed:review -- --hosted` makes that sign-in on the hosted project: `review-agrim@meshfolk.test` with two connections and an ask that waits, and a new password that it prints once (add `--dry-run` to only look; the header of [`tests/backend/seed-review.ts`](tests/backend/seed-review.ts) says what it touches). The reviewer can answer that ask for 4 days, so run it again right before each review; what to tell the reviewer is in [`store/review-notes.md`](store/review-notes.md).

### The icon and the logo

The app icon and splash are drawn from the Meshfolk mark by `node scripts/make-app-icons.mjs`. The logo on Sign in is cut from the logo card `assets/brand/meshfolk-logo-card.svg` by `node scripts/make-wordmark.mjs`; replace the card and run the script to change it.

### Facts only the owner has

The public pages read them from one file, [`src/features/legal/owner.ts`](src/features/legal/owner.ts). Until a value is filled in, the page shows it in square brackets, its "Write to us" button stays away, and `node scripts/check-web-export.mjs --release` refuses the build.

| Fact | Shown on |
| --- | --- |
| `operator`, `address`: who runs meshfolk | Terms, Privacy Policy, Child safety |
| `helpEmail`: an inbox that a person reads | every public page |
| `childSafetyEmail`: who answers for child safety (Google Play asks for it in the console as well) | Child safety |
| `answersWithin`: how soon somebody answers | Help and contact, Child safety |
| `law`: the country or state whose law the Terms follow | Terms |
| `reportCopyDays`: how long a copy of a report is kept. 180 is what the database does today; to change it, change the migration too | Privacy Policy, Delete your account |

The Child safety page also makes promises that a person has to keep: a report about a child is read first, the account is suspended, and abuse material is reported to the authority that the law names. Read it, and change it if you will work in another way.

### The public pages

Terms (`/terms`), Privacy Policy (`/privacy`), Help and contact (`/help`), Community rules (`/help/rules`), Child safety (`/help/child-safety`) and Delete your account (`/help/delete-account`) are pages of the app outside the sign-in gate. Sign in and Settings lead to them, and the stores link to them. The words are data in [`copy.ts`](src/features/legal/copy.ts) and [`helpCopy.ts`](src/features/legal/helpCopy.ts) and say only what the code does today; `copy.test.ts` checks them for the banned words and empty parts. It is not a finished legal text (step 2).

### Account deletion

Settings > Delete account deletes the account at once (`delete_account()`, which calls [`private.erase_person()`](supabase/schemas/functions/private.erase_person.sql)). The design has no screen for it; the row and the confirmation are built from the shared components. Everything that hangs off `auth.users` goes: the person's first name, picture, sentence and tags, connections, the asks they sent or were asked, their part in any introduction they were picked for (the ask stays for the others), messages, direct chats, and the system lines that name them. A group chat stays for the two people still in it. Other devices sign out within about a minute. To know before launch:

- Reports outlive the account for 180 days, for staff only. `private.kept_reports` holds the reason, the time, the reporter's note and the words the report is about: the reported message, or the last things that person wrote to the reporter. First names are taken out of the words, and it does not say who reported. It points to the account for as long as that exists; after that, only a keyed hash of the address is left. Read them through `private.open_reports`, act with `private.suspend_reported(<report>, '<why>', <until>)`, and find what there is about an address with `private.reports_about('<address>')`. The Privacy Policy says all of this. Blocks go with the account.
- A suspension outlives the account too: a keyed hash of the address and of the Google and Apple ids stays until it ends, so that signing up again does not end it. `private.unsuspend_address('<address>')` takes it back when somebody else now has that address.
- Supabase Auth's audit log keeps the email address. The Privacy Policy says so.
- Google Play wants a public web page that explains how to delete an account: `https://<site>/help/delete-account`. It leads through Sign in to Settings, so an account can be deleted without the app.

## Known limits

- Tested on the web (Chromium, and WebKit for the keyboard run and the people run) and on the iOS simulator, in Expo Go and as a standalone Release build. A release build for Android was made on 2026-12-24 and tried on an emulator (Android 14): sign-in with email, Network, Inbox, Settings, App lock (the picture in the app switcher is black) and the scanner screen work. No real code has been read by it. Not yet run on a real iPhone or a real Android phone, and not yet scanned phone to phone with real cameras. Haptics, screen brightness, the camera and microphone permission prompts, the flashlight, the Connected chime (and that the iOS silent switch mutes it), and voice input can only be judged on a device.
- Voice input is tested with a stand-in recognizer (`tests/e2e/voice.mjs`) and unit tests only. Real speech has not been tried on an iPhone, on Android, in mobile Chrome or in mobile Safari. Firefox has no speech recognition, so the mic is hidden there. Brave has the recognizer but no speech service behind it (every session ends with a `network` error before a word arrives; seen with real speech in Brave 1.99 on a Mac, with a sound file as the microphone), so the mic is hidden there too. Never test the mic in the iOS simulator: it uses the Mac's microphone.
- In a phone's web browser, Return in the chat composer sends: an on-screen keyboard has no Shift+Return, so a message typed there cannot hold a line break. On iOS Safari the keyboard leaves the page its height; `followWebKeyboard` (`src/theme/web.ts`) makes the page as tall as what shows above the keyboard and Safari's bars while a text field has focus. That was tested in Safari on the iOS 26.5 simulator (iPhone 17 Pro) and with a stand-in for the keyboard in Chromium and WebKit, not on a real iPhone, on iOS 17 or 18, or on an iPad. On Android Chrome with Gboard, Return right after a suggested word may only accept the word; a second Return sends.
- On the Mac it was built on (Xcode 27.2) `npx expo run:ios` stops with "No code signing certificates are available to use", also for a simulator. A simulator build works with `npx expo prebuild -p ios` and then `xcodebuild -workspace ios/meshfolk.xcworkspace -scheme meshfolk -configuration Release -sdk iphonesimulator -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO build`. Prebuild rewrites the `ios` and `android` scripts in `package.json`; put them back.
- The automated tests of the AI helper use a stand-in model. The hosted project has a key and the model `google/gemini-2.5-flash-lite`; one manual run there (2026-12-06, five calls across the four actions) answered with JSON alone in 0.5 to 1.4 s, the first call included, well inside the 4 s limit. Still to judge with more asks: how good the tags and drafts are (one drafted note changed the meaning of the ask slightly).
- When a person deletes their account, the asks they sent or were asked go with them. Where they were only picked, their part goes and the ask stays: the asker sees no change while it waits, and an accepted one stays accepted with no name.
- Tags keep the combining marks of any script (Devanagari vowel signs, Hebrew points, Arabic harakat). The letters, digits and marks a tag may hold are a fixed list taken from Unicode 17.0 (`scripts/tag-chars.mjs`), so a character added to Unicode later is dropped until a new list ships with a new migration, and a tag cut at 30 code points can end in a half form after a virama. Tag suggestions without the AI helper find no words in text written without spaces (Chinese, Japanese, Thai).
- A code holds 32 random bytes, as the handoff requires. It scans reliably at 15 to 35 cm from a phone screen. The finder corners are drawn solid, not as the design's rounded dots, because the dots failed to scan reliably. Scan fills the screen. On the web it asks the camera for a picture up to 1920px wide, because at the browser's default 640 by 480 a code 30 cm away is about 67px wide, too small to read (measured with scaled pictures, not with a phone).
- An ask reads "Waiting" to the person who sent it until someone says yes, they stop waiting themselves, or 7 days are over. A pass, a block, a removal and silence all look like that, so the asker may wait for an answer that will not come.
- In 24 hours a person can block at most 10 people they have no tie to; blocking somebody again whom they had just unblocked counts as well. Inside that limit, blocking and unblocking a known account still shows whether that account is one of a connection's matching contacts, because counts leave out the people I blocked. Being blocked shows nowhere: whoever blocked me still counts. A person can search 120 times an hour and 500 times a day, with 12 words and 12 tags each time. That slows down, and does not stop, someone who tries a word list to learn what single people behind a connection hold: about 1,200 words an hour.
- Removing someone from your network only one way is visible to them: they can no longer ask you, and their search no longer goes through you.
- A row in Inbox shows the first line of the message as sent, without its greeting and without an opening like "Could you introduce me to" or "I am looking for": the server keeps the message, not the ask that produced it. An ask typed on a person's page is sent as it was typed. The openings the row removes are English only.
- The server sorts the people to introduce by the tags of the ask, then by the words of its message. An ask made from a person's page has only its words. The person asked can still pick anyone they have met.
- "Stop waiting" needs a connection; it is never queued. The server never tells the person who asked that an ask closed: it shows at the next visit to Inbox, to search or to the person's page.
- Test worlds skip the asking limits (`private.ask_limit_exempt`, unless seeded with `--limits`), but `get_ask_status()` does not read that table, so their buttons still show "Asked, waiting" and "Ask again at". The browser runs that ask one person twice move the times back first (`tests/e2e/lib/asks.mjs` `freeToAsk`).
- Email sign-up tells an attacker whether an address has an account until email confirmation is on (step 21 of the release list). Until then nothing checks that a person owns the address they sign up with.
- A link opened while signed out leads to its screen after sign-in. The app keeps that route in memory only: Google sign-in on the web leaves the page, so the person lands on Network.
- The web build that answers 200 for every address (see "Hosting the web build") was checked locally against the server code of Expo hosting, not yet on the hosted site: look at the two `curl` lines there after the first deploy.
- The app is drawn in the browser: nothing but the legal and help pages can be read without JavaScript, and the first visit waits for about 1.2 MB. There is no service worker, so a reload offline shows the browser's own error page.
- Tags in a line are shown with a capital on each tag ("Fundraising, Angel investing"); the frames draw the later tags in lower case.
