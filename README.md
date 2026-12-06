# Meshfolk

Meshfolk is a small social network for people who have met in person. You connect with someone only by scanning the live code on their phone. You see the people you met by name, and the people they know only as a count ("2 people can help"). To reach one of those, you ask your connection for an introduction; they pick who and vouch, the other person accepts, and a group chat opens.

One Expo codebase runs on iOS, Android and the web. The backend is Supabase: Postgres with row-level security, Auth, Realtime and one Edge Function. The product and design definition lives in [`mf/`](mf/) and is read only; [`mf/meshfolk-handoff.md`](mf/meshfolk-handoff.md) holds the rules.

## What you need

- Node 22.13 or newer in the 22, 24 or 26 lines (built and tested on Node 26) and npm.
- Docker and the Supabase CLI (built on CLI 3.2) for the local backend.
- For iOS: Xcode with a simulator and Expo Go. The app runs in Expo Go; it uses no custom native code.
- Only to rebuild the fonts: Python 3 with `fonttools` and `brotli` (see the header of [`scripts/build-fonts.py`](scripts/build-fonts.py)).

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

Sign in with "Continue with email" as `demo.agrim@meshfolk.test`, password `meshfolk-dev` (also `demo.sam`, `demo.priya` and twelve more). The seed has other modes: no flag gives three people with no connections, `--connected` gives the two scans done, and `--demo=asked|vouched|accepted` gives the moments the design screens draw. Each `--world=<name>` is a separate set of accounts, so two people can work on one database. The header of [`tests/backend/seed-dev.ts`](tests/backend/seed-dev.ts) lists every mode.

A real phone cannot reach `127.0.0.1`. To use one, put your computer's LAN address in both URL values of `.env.local` and restart the dev server.

In Expo Go only email sign-in shows. Apple and Google sign-in need a real build or the web build, and the configuration listed under "Before launch". Until a provider is switched on in Supabase Auth, its button answers "This way of signing in isn't available right now."

### The AI helper

Search understanding, tag suggestions and drafted messages come from the `ai` Edge Function, which calls a model through OpenRouter. It is optional: with no key the function answers "unavailable" and the app falls back to keyword search and plain fields. To turn it on locally, copy `supabase/functions/.env.example` to `supabase/functions/.env` (ignored by git), set `OPENROUTER_API_KEY`, and restart the stack. Each person gets at most 60 AI calls per hour.

## Checks

| Command | What it proves | Needs |
| --- | --- | --- |
| `npm run typecheck` | Types | |
| `npm run lint` | Lint rules, including the design rules (tokens only, shared components) | |
| `npm test` | Unit tests of the pure rules (`src/**/*.test.ts`) | |
| `npm run design:check` | Generated tokens and monsters match `mf/` | |
| `npx expo-doctor` | Expo project health | |
| `npm run export:web` | The production web build (writes `dist/`) | |
| `npm --prefix tests/backend test` | Every backend rule, through the public API (about 2 minutes) | local stack |
| `node --test tests/e2e/qrcode-scan.mjs` | The drawn QR code scans with three decoders | |
| `node tests/e2e/data-layer.mjs <outDir>` | The data hooks in a browser: realtime, offline queue, scan, block | local stack, `npm run web` |
| `node tests/e2e/done-means.mjs --out=<outDir>` | The handoff's ten-step acceptance run and its product checks, with three people in three browsers (about 5 minutes). `--base=<url>` runs it against another server, for example a served production build; set `EXPO_PUBLIC_WEB_URL` to that address for both the export and the run | local stack, `npm run web` |
| `node tests/e2e/ai-on.mjs --out=<outDir>` | The app with the AI helper on: the real `ai` function in a second edge runtime, against a fake model that the script starts. Good, broken and hostile answers, the 4 s limit, the hourly limit, and what reaches the model (about 3 minutes) | local stack, `npm run web`, Docker |

The browser tests give Chromium a fake camera. They never open the computer's real camera.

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

## Before launch

These need accounts, keys or decisions that the repo cannot hold.

**Sign-in providers**

- Apple: an App ID with "Sign in with Apple" for the app's bundle identifier, `ios.bundleIdentifier` in `app.json`, and the Supabase Apple provider with that identifier.
- Google: an OAuth web client id and secret in the Supabase Google provider, with redirect `<supabase-url>/auth/v1/callback`.
- Email: turn on confirmation (below) and set your own SMTP sender. The app handles both settings.

**Hosted Supabase project**: link the project, push the migrations, deploy the `ai` function and set its `OPENROUTER_API_KEY` secret (with a spend cap on the key). `supabase/config.toml` is tuned for local work. For the hosted project use:

| Setting | Local | Hosted |
| --- | --- | --- |
| `site_url` | `http://localhost:8081` | the web origin (https), same as `EXPO_PUBLIC_WEB_URL` |
| `additional_redirect_urls` | localhost, `meshfolk://**`, `exp://**` | the web origin and `meshfolk://**` only |
| `auth.email.enable_confirmations` | false | true |
| SMTP | local mail catcher | your provider |
| `minimum_password_length`, `password_requirements` | 6, none | 8 or more, letters and digits; leaked-password protection on |
| `secure_password_change` | false | true |
| `auth.email.max_frequency` | 1s | 60s |
| `auth.rate_limit.sign_in_sign_ups` | 1000 (for the tests) | 30 |
| Google `skip_nonce_check` | true | false |
| Realtime "Allow public access" | on | see the note below |
| Database network restrictions, enforce SSL | off | on |
| `graphql_public` in `api.schemas` | present | remove |

Realtime: typing and read receipts already use private channels. The two listeners for new messages and notifications (`onMessage`, `onNotification` in `src/lib/api.ts`) use public channels filtered by row-level security. To turn "Allow public access" off, they must first move to private channels with a matching policy on `realtime.messages`.

**Store builds**: EAS builds, TestFlight and Play need your accounts. The app icon and splash are drawn from the Meshfolk mark by `node scripts/make-app-icons.mjs`.

**Legal pages**: Terms (`/terms`) and Privacy Policy (`/privacy`) are pages of the app, outside the sign-in gate. The Sign in links open them, and they also open by URL. The text is data in [`src/features/legal/copy.ts`](src/features/legal/copy.ts) and says only what the code does today; `copy.test.ts` checks it for the banned words and empty parts. It is not a finished legal text. Before launch, have it reviewed and add what the repo cannot know: the operator's name and a contact address, governing law, a minimum age, liability terms, where the data is hosted, and how long the processors (Supabase, OpenRouter, the web host) keep their logs.

**Account deletion**: the app cannot delete an account or a person's data. Apple requires deletion inside the app for store review, and Google Play requires a deletion path with a web address. The design has no screen for it. Decide first what a deletion keeps: `profiles` cascades from `auth.users`, so deleting the auth user also removes that person's messages in other people's chats and the reports about them.

## Known limits

- Tested on the web (Chromium) and on the iOS simulator in Expo Go. Not yet run on Android (the Android bundle builds; no emulator was available), and not yet scanned phone to phone with real cameras. Haptics and screen brightness can only be judged on a device.
- The AI helper is tested with a stand-in model only. A real model must still show three things: that it answers with plain JSON (an answer wrapped in a code block reads as "unavailable"), that its tags and drafts are good, and that the 4 s limit covers a cold start on the hosted project.
- A code holds 32 random bytes, as the handoff requires. It scans reliably at 15 to 35 cm from a phone screen. The finder corners are drawn solid, not as the design's rounded dots, because the dots failed to scan reliably.
- A pass or an ignore closes a request for the requester at once, as the handoff says. A request that runs out closes after 7 days, so the moment of closing still tells an early close from an expiry.
- A person can try at most 10 blocks per day. Inside that limit, blocking and unblocking a known account still shows whether that account is one of a connection's matching contacts, because counts leave out blocked people.
- Email sign-up tells an attacker whether an address has an account until email confirmation is on.
- A link opened while signed out leads to its screen after sign-in. The app keeps that route in memory only: Google sign-in on the web leaves the page, so the person lands on Network.
- Tags in a line are shown with a capital on each tag ("Fundraising, Angel investing"); the frames draw the later tags in lower case.
