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

Search understanding, tag suggestions, drafted messages, the tidied spoken sentence and suggested asks come from the `ai` Edge Function, which calls a model through OpenRouter. It is optional: with no key the function answers "unavailable" and the app falls back to keyword search and plain fields. To turn it on locally, copy `supabase/functions/.env.example` to `supabase/functions/.env` (ignored by git), set `OPENROUTER_API_KEY`, and restart the stack. Each person gets at most 60 AI calls per hour.

## Checks

| Command | What it proves | Needs |
| --- | --- | --- |
| `npm run typecheck` | Types | |
| `npm run lint` | Lint rules, including the design rules (tokens only, shared components) | |
| `npm test` | Unit tests of the pure rules (`src/**/*.test.ts`) | |
| `npm run design:check` | Generated tokens and monsters match `mf/` | |
| `npx expo-doctor` | Expo project health | |
| `npm run export:web` | The production web build (writes `dist/`) | |
| `npm --prefix tests/backend test` | Every backend rule, through the public API, including what an account deletion removes and what an old token can still do (about 3 minutes) | local stack |
| `node --test tests/e2e/qrcode-scan.mjs` | The drawn QR code scans with three decoders | |
| `node tests/e2e/data-layer.mjs <outDir>` | The data hooks in a browser: realtime, offline queue, scan, block | local stack, `npm run web` |
| `node tests/e2e/done-means.mjs --out=<outDir>` | The handoff's ten-step acceptance run and its product checks, with three people in three browsers (about 5 minutes). `--base=<url>` runs it against another server, for example a served production build; set `EXPO_PUBLIC_WEB_URL` to that address for both the export and the run | local stack, `npm run web` |
| `node tests/e2e/meet.mjs --out=<outDir>` | Meet and Scan: one code per minute across tab switches, hidden pages, Scan visits and a 2-minute absence; the rate-limit line and its one retry; the scanner layout at 320x568, 375x667 and 390x844; the celebration on both sides (popup, confetti, chime call); already connected and upgraded scans, with the database rows (about 8 minutes) | local stack, `npm run web` |
| `node tests/e2e/people.mjs --out=<outDir>` | People, safety and chat: Your profile's icon column and Blocked row; Delete account end to end; "Report sent"; the Blocked screen; Remove from network one way and both ways; the chat header, "People in this chat", the direct chat menu and Delete chat; a refused send reads like a removal (also from the offline queue); every screen at 320x568, 375x667 and 390x844, light and dark, in Chromium and WebKit (about 7 minutes) | local stack, `npm run web`, Chromium and WebKit for `tests/e2e` |
| `node tests/e2e/ai-on.mjs --out=<outDir>` | The app with the AI helper on: the real `ai` function in a second edge runtime, against a fake model that the script starts. Good, broken and hostile answers, the 4 s limit, the hourly limit, and what reaches the model (about 3 minutes) | local stack, `npm run web`, Docker |
| `node tests/e2e/keyboard.mjs --out=<outDir>` | Keyboard use on the web in Chromium and WebKit: the F13 journey with the keyboard only (Tab order, popups, Enter on a popup's filled button, tabs, Shift+Enter and Enter in a chat, an IME's Enter), and short screens (Sign in, Email sign-in and onboarding at 320x568, 375x667 and 390x844, light and dark, with a stand-in for the iOS Safari keyboard), and iOS 26 Safari's keyboard at 402x714 (`--only=safari`: Email sign-in, the Network bar, a chat, the Report popup and Edit sentence) (about 6 minutes) | local stack, `npm run web`, WebKit for tests/e2e (`npx --prefix tests/e2e playwright install webkit`) |
| `node tests/e2e/tour.mjs --out=<outDir>` | The guided tour in Chromium and WebKit: a new account sees the six steps right after onboarding, Skip tour and Done end it for good (after a reload, in a second browser, with `mark_tour_done` failing), Replay tour, the card beside its cut-out at 320x568, 375x667, 390x844 and 1280x800 in light and dark, taps through the cut-out and on the scrim, the keys and Reduce Motion (about 5 minutes; `--only=first,layout,touch,keys,motion`) | local stack, `npm run web`, WebKit for tests/e2e |
| `node tests/e2e/voice.mjs --out=<outDir>` | Voice input with a stand-in recognizer (no microphone opens): the gallery's live sample in Chromium and WebKit, onboarding with the `ai` function mocked, and Edit your sentence (about 3 minutes) | local stack, `npm run web`, `seed -- --world=voice` |
| `node tests/e2e/asks.mjs --out=<outDir>` | Asks and requests (F15, F23 to F27): "Your requests" in the server's order after a reload and with no cache, the time captions and Past months; the "Asked" pill and the request popup, a cancel (taps counted) that leaves no sign for the mutual or a target, "Ask again at" against `get_ask_status`, the total and daily limit lines; an ask from a profile with chips and the speech stand-in; a vouch for two people where one accepts and nothing of the other reaches the requester; a 4th pick; two accepts give two chats; screenshots in Chromium and WebKit at 320x568, 375x667 and 390x844, light and dark (about 5 minutes) | local stack, `npm run web`, WebKit for tests/e2e |

The browser tests give Chromium a fake camera and a stand-in speech recognizer. They never open the computer's real camera or microphone.

Two development pages exist only in development builds: `/dev/gallery` (every component, light and dark: `/dev/gallery?scheme=dark&only=Button`) and `/dev/harness?world=<name>` (what each data hook returns).

## How the code is laid out

[`CLAUDE.md`](CLAUDE.md) is the map: where things live, how to add a screen, component, data hook or popup, and the rules (every colour and size from the theme, copy from the frames, one filled button per screen). In short:

- `app/` holds routes only; each file re-exports a screen.
- `src/features/<feature>/` holds a feature's screens, popups and hooks. A screen hook gives its screen every word, state and action; the screen only composes components.
- `src/components/` holds the shared components; each file's doc comment is its contract.
- `src/lib/` holds the Supabase client, the typed `api`, the query cache, the offline queue and realtime.
- `supabase/migrations/` holds the schema, the policies and the functions. The app never reads the relationship tables; it calls security definer functions that check the caller.

## Hosting the web build

`npm run export:web` writes a static site to `dist/`. Set `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the hosted values before you export: they are built into the files, and the QR codes use the web URL.

The host must do three things:

1. Serve clean URLs: `/network` from `network/index.html` or `network.html`, and so on.
2. Rewrite the four dynamic routes, with status 200:

   | Request | File |
   | --- | --- |
   | `/c/*` | `/c/[token].html` |
   | `/chat/*` | `/chat/[id].html` |
   | `/person/*` | `/person/[id].html` |
   | `/intro/*` | `/intro/[id].html` |

   Anything else that matches no file gets `/+not-found.html` with status 404.
3. Send `Content-Security-Policy: frame-ancestors 'none'` on every page. A code opened as a link asks the person to press "Connect"; this header stops another site from framing that page to trick the press. The app also refuses to show the button inside a frame, as a second line.

`npx expo serve` does not apply these rewrites. The acceptance run was done against a small static server with exactly these rules.

On Expo hosting (`eas deploy`) the header comes from the `headers` option of the `expo-router` plugin in `app.json`. After a deploy, check the header and one dynamic route by hand (`curl -I https://<site>/c/x`).

Seen on the first deploy (2026-12-06, `https://meshfolk.expo.app`): the header is there, but Expo hosting does not apply rule 2 and serves a folder's page only with a trailing slash. The four dynamic routes and the three tab addresses (`/network`, `/inbox`, `/meet`) answer with the not-found file and status 404. The app then loads and shows the right screen (checked in Chromium, signed out and signed in; a code link shows its popup), so a person sees no error. A program that reads only the status, such as a link preview, takes these addresses for missing pages.

## The hosted project and the store build

The hosted backend is the Supabase project named in the `[remotes.hosted]` block of [`supabase/config.toml`](supabase/config.toml). That block holds the hosted settings (the "Hosted" column of the table below); none of it is secret. The Supabase CLI applies it:

```sh
supabase link --project-ref <ref>     # once on each machine
supabase db push --remote             # new migrations
supabase config diff                  # preview the settings
supabase config push                  # apply them
supabase functions deploy ai
supabase secrets set OPENROUTER_API_KEY=<key> OPENROUTER_MODEL=<model>   # both turn the AI helper on (set a spend cap on the key)
```

The app is the EAS project `@meshfolk/meshfolk` (`owner` and `extra.eas.projectId` in `app.json`, build profiles in `eas.json`). The three public values of a build (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` with the project's publishable key, `EXPO_PUBLIC_WEB_URL`) live in the EAS project's `production` environment, not in the repo: `eas env:list production`.

```sh
eas env:exec production "npx expo export -p web" && eas deploy --prod   # the web build on Expo hosting
eas build -p ios --profile production --auto-submit                     # the iPhone build, to TestFlight
eas update --channel production --environment production -m "<what changed>"   # a JavaScript-only fix, no new build
```

Updates: the build carries `expo-updates` and reads the `production` channel (`eas.json`). It takes an update only when the runtime version matches, and the runtime version is the app `version` (`runtimeVersion.policy` is `appVersion` in `app.json`). Raise `version` with every build that changes native code (a new plugin, a permission, a package with native code); otherwise an update written for the new build also reaches the old one. A phone downloads an update when the app starts and shows it at the next start. Expo Go ignores the package.

The iPhone build asks for an Apple ID the first time, to make the signing certificate and the app record. The app is phone only (`ios.supportsTablet` is false).

## Before launch

These need accounts, keys or decisions that the repo cannot hold.

**Sign-in providers**

- Apple: on. The button shows on iPhone only, and the hosted project lists the bundle identifier (`com.meshfolk.app`) as the Apple client id, which is all the native sheet needs. Not yet tried with a real Apple account.
- Google: on. The hosted project holds a Google OAuth web client with redirect `<supabase-url>/auth/v1/callback`; its id is in `[remotes.hosted]`, its secret only in the dashboard. Not yet tried with a real Google account. In Google Cloud the consent screen must be "In production", or only the test users listed there can sign in.
- Email: confirmation is off for the hosted project during the TestFlight phase (the owner's decision, 2026-12-06, as the handoff says), so a sign-up signs in at once and no mail is sent. Before a public launch, set your own SMTP sender under `[remotes.hosted.auth.email.smtp]` and turn `enable_confirmations` on: Supabase's own mailer sends only to members of the Supabase team (2 messages an hour).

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
| Google `skip_nonce_check` | true | false |
| Realtime "Allow public access" | on | see the note below |
| `graphql_public` in `api.schemas` | present | removed |

Not in the block: "Enforce SSL" and the database network restrictions. They are dashboard switches (Database > Settings) and are still off.

Realtime: typing and read receipts already use private channels. The two listeners for new messages and notifications (`onMessage`, `onNotification` in `src/lib/api.ts`) use public channels filtered by row-level security. To turn "Allow public access" off, they must first move to private channels with a matching policy on `realtime.messages`.

**Store builds**: TestFlight and Play need your Apple and Google accounts. TestFlight's outside testers need a first review by Apple, with a sign-in the reviewer can use. `npm --prefix tests/backend run seed:review -- --hosted` makes that sign-in on the hosted project: `review-agrim@meshfolk.test` with two connections and a request waiting, and a new password that it prints once (add `--dry-run` to only look; the header of [`tests/backend/seed-review.ts`](tests/backend/seed-review.ts) says what it touches). The request closes after 7 days, so run it again before each review. The app icon and splash are drawn from the Meshfolk mark by `node scripts/make-app-icons.mjs`. The logo on Sign in is cut from the logo card `assets/brand/meshfolk-logo-card.svg` by `node scripts/make-wordmark.mjs`; replace the card and run the script to change it.

**Legal pages**: Terms (`/terms`) and Privacy Policy (`/privacy`) are pages of the app, outside the sign-in gate. The Sign in links open them, and they also open by URL. The text is data in [`src/features/legal/copy.ts`](src/features/legal/copy.ts) and says only what the code does today; `copy.test.ts` checks it for the banned words and empty parts. It is not a finished legal text. Before launch, have it reviewed and add what the repo cannot know: the operator's name and a contact address, governing law, a minimum age, liability terms, where the data is hosted, and how long the processors (Supabase, OpenRouter, the web host) keep their logs.

**Account deletion**: Your profile > Delete account deletes the account at once (`delete_account()` in [`supabase/migrations/20261205000700_delete_account.sql`](supabase/migrations/20261205000700_delete_account.sql)). The design has no screen for it; the row and the confirmation are built from the shared components. Everything that hangs off `auth.users` goes: the person's first name, picture, sentence and tags, connections, the requests they made or were asked to vouch on, their part in any introduction they were picked for (the request stays for the others), messages, direct chats, and the system lines that name them. A group chat stays for the two people still in it. Other devices sign out within about a minute. Three things to decide or do before launch:

- Reports and blocks are deleted too, the ones the person made and the ones about them. A person who was reported can remove that record by deleting the account. If the team must keep reports, they need a copy outside the cascade, and the Privacy Policy must say so.
- Supabase Auth's audit log keeps the email address. The Privacy Policy says so.
- Google Play also wants a public web page that explains how to delete an account. Signed in, `/profile` on the web has the row, but no public page explains it yet.

## Known limits

- Tested on the web (Chromium, and WebKit for the keyboard run and the people run) and on the iOS simulator, in Expo Go and as a standalone Release build. Not yet run on a real iPhone or on Android (the Android bundle builds; no emulator was available), and not yet scanned phone to phone with real cameras. Haptics, screen brightness, the camera and microphone permission prompts, the flashlight, the Connected chime (and that the iOS silent switch mutes it), and voice input can only be judged on a device.
- Voice input is tested with a stand-in recognizer (`tests/e2e/voice.mjs`) and unit tests only. Real speech has not been tried on an iPhone, on Android, in mobile Chrome or in mobile Safari. Firefox has no speech recognition, so the mic is hidden there. Brave has the recognizer but no speech service behind it (every session ends with a `network` error before a word arrives; seen with real speech in Brave 1.99 on a Mac, with a sound file as the microphone), so the mic is hidden there too. Never test the mic in the iOS simulator: it uses the Mac's microphone.
- In a phone's web browser, Return in the chat composer sends: an on-screen keyboard has no Shift+Return, so a message typed there cannot hold a line break. On iOS Safari the keyboard leaves the page its height; `followWebKeyboard` (`src/theme/web.ts`) makes the page as tall as what shows above the keyboard and Safari's bars while a text field has focus. That was tested in Safari on the iOS 26.5 simulator (iPhone 17 Pro) and with a stand-in for the keyboard in Chromium and WebKit, not on a real iPhone, on iOS 17 or 18, or on an iPad. On Android Chrome with Gboard, Return right after a suggested word may only accept the word; a second Return sends.
- On this machine (Xcode 27.2) `npx expo run:ios` stops with "No code signing certificates are available to use", also for a simulator. A simulator build works with `npx expo prebuild -p ios` and then `xcodebuild -workspace ios/meshfolk.xcworkspace -scheme meshfolk -configuration Release -sdk iphonesimulator -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO build`. Prebuild rewrites the `ios` and `android` scripts in `package.json`; put them back.
- The automated tests of the AI helper use a stand-in model. The hosted project has a key and the model `google/gemini-2.5-flash-lite`; one manual run there (2026-12-06, five calls across the four actions) answered with JSON alone in 0.5 to 1.4 s, the first call included, well inside the 4 s limit. Still to judge with more asks: how good the tags and drafts are (one vouch draft changed the meaning of the ask slightly).
- When a person deletes their account, the requests they made or were asked to vouch on go with them. Where they were only picked, their part goes and the request stays: a requester sees no change while it waits, and an accepted request stays Accepted with no name.
- Tags keep the combining marks of any script (Devanagari vowel signs, Hebrew points, Arabic harakat). The letters, digits and marks a tag may hold are a fixed list taken from Unicode 17.0 (`scripts/tag-chars.mjs`), so a character added to Unicode later is dropped until a new list ships with a new migration, and a tag cut at 30 code points can end in a half form after a virama. Tag suggestions without the AI helper find no words in text written without spaces (Chinese, Japanese, Thai).
- A code holds 32 random bytes, as the handoff requires. It scans reliably at 15 to 35 cm from a phone screen. The finder corners are drawn solid, not as the design's rounded dots, because the dots failed to scan reliably. Scan fills the screen. On the web it asks the camera for a picture up to 1920px wide, because at the browser's default 640 by 480 a code 30 cm away is about 67px wide, too small to read (measured with scaled pictures, not with a phone).
- A pass, a cancel, a block, a removal, or an ignore by everyone picked closes a request for the requester at once, as the handoff says. The Inbox never orders by closing time. A request that runs out closes after 7 days, so the moment of closing still tells an early close from an expiry.
- A person can try at most 10 blocks per day. Inside that limit, blocking and unblocking a known account still shows whether that account is one of a connection's matching contacts, because counts leave out blocked people. Suggested-ask topics leave out blocked people the same way, and they need at least two people, but someone who watches the topics as one person joins or leaves can still learn that person's tags.
- Removing someone from your network only one way is visible to them: they can no longer ask you, and their search no longer goes through you.
- A request row shows the first line of the message as sent, without its greeting and without an opening like "Could you introduce me to" or "I am looking for": the server keeps the message, not the ask that produced it. An ask typed on a profile goes first in the draft ("Hi Sam, I need a lawyer. Would you…"). If the person rewrites the draft, the row shows their first line, and the openings it removes are English only.
- An ask made from a profile has no tags, so the server picks the mutual's candidates by the words of the message. A contact whose tags share no word with it is not offered, even when they could help.
- Cancelling a request needs a connection; it is never queued. A request that closes another way (a pass, everyone ignoring, the 7 days) shows on the requester's Ask pill at the next visit to search or the profile, or when its popup opens: the server never tells the requester that a request closed.
- Test worlds skip the asking limits (`private.ask_limit_exempt`, unless seeded with `--limits`), but `get_ask_status()` does not read that table, so their Ask pills still show "Asked" and "Ask again at". The browser runs that ask one person twice move the times back first (`tests/e2e/lib/asks.mjs` `freeToAsk`).
- Email sign-up tells an attacker whether an address has an account until email confirmation is on. It is off on the hosted project for the TestFlight phase, and nothing checks that a person owns the address they sign up with.
- A link opened while signed out leads to its screen after sign-in. The app keeps that route in memory only: Google sign-in on the web leaves the page, so the person lands on Network.
- On the hosted site (static export on EAS Hosting) a full page load of a code link (`/c/<token>`), of `/network`, `/meet` or `/inbox` without a closing slash, and of a person or chat page answers HTTP 404 with the HTML of the not-found page. The app then starts and shows the right screen: checked on 2026-12-06 in Chromium with three new accounts (code link signed out and signed in, Connect, in-app scan, chat, reload, account deletion), and the not-found text was never on screen. So a person sees no error, but a messaging app shows no preview for such a link. A different web output (`server` or `single`) was not tried.
- Tags in a line are shown with a capital on each tag ("Fundraising, Angel investing"); the frames draw the later tags in lower case.
