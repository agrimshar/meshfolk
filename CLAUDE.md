# Meshfolk app

Expo SDK 58 (iOS, Android, web) with Expo Router and Supabase.

`docs/product.md` says what version 2 is, its rules, and what we said no to. Read it before you build a feature. Where it differs from the first handoff (`mf/meshfolk-handoff.md`) or from a frame, it wins.

The app must always start in Expo Go. A package with native code that Expo Go lacks (voice, and our own `modules/hide-screen`) is loaded so that its feature hides there (`requireOptionalNativeModule`, as `src/lib/speech/engine.ts` does), and is tried in a development build (`npx expo run:ios`, `run:android`). Add packages with `npx expo install <pkg>`.

## Where things live

| Path | What |
| --- | --- |
| `app/` | Routes only. Each route file re-exports one screen: `export { NetworkScreen as default } from '@/features/network/NetworkScreen';`. Layouts hold the gate (`app/_layout.tsx`) and the tab bar (`app/(tabs)/_layout.tsx`). Keep routes in `app/`; a `src/app/` folder would replace it. |
| `src/features/<feature>/` | Screens (`XScreen.tsx`), popups (`popups/XPopup.tsx`), data hooks (`hooks.ts`), queued actions (`offline.ts`). Features: auth, onboarding, tour, network, meet, memory (private lines, our story), introduce, inbox, chat, profile, settings, push, safety, legal. |
| `src/components/` | Shared UI, one component per file, exported from `src/components/index.ts`. Import from `@/components`. |
| `src/theme/` | Tokens and the typed theme. A new or changed token goes in `tokens.extended.ts`, which is merged over `tokens.generated.ts` (built from `mf/`, never edited). |
| `src/lib/` | Supabase client, the session keeper (`sessionKeeper.ts`), query client, offline queue, realtime (`realtime/`), the clock (`clock.ts`), looks (`look.ts`), crash log, env, tags, links, platform checks. |
| `src/lib/api/`, `src/lib/contract/` | One file per domain: the server calls, and the schema of every answer with what each field means. `api.ts` puts them together; `api.types.ts` re-exports the types. |
| `src/shell/` | Root providers, phone column, gate error, error screens, the start of the crash log, and what a web page holds before the app runs (`LoadingSign`, `PlainPage`). |
| `src/dev/` | Component gallery (`/dev/gallery`), the data harness (`/dev/harness`), the bump meter (`/dev/bump`), and stand-ins for a phone's own dialogs (`device/`). Development builds only. |
| `modules/hide-screen/` | Our own Android module: a blank picture in the app switcher and no screenshots while App lock is on. |
| `scripts/with-*.js` | Config plugins for the Android build: `with-no-transfer.js` keeps every file of the app on the phone (no backup, no move to a new phone), `with-no-extras.js` leaves out reports to Google and permissions we never use. |
| `assets/monsters/` | The monsters, generated from the design export: never recolour one. `wears.ts`, what they can wear, is drawn by hand. |
| `docs/product.md` | The product decisions behind version 2. |
| `supabase/schemas/functions/` | A generated copy of every database function as it is now, one file each. Read it to see the current body; never edit it. |
| `mf/` | The design export: read only. Screens: `mf/meshfolk-design-export/screens/html/*.html` and `png/`. |

## Run and check

- `.env.local` at the root holds `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL`. A missing value stops the app with its name.
- Build screens without signing in: `EXPO_PUBLIC_DEV_SESSION=ready npx expo start` (also `signedOut`, `needsOnboarding`). Development builds only. Data calls still need a real session.
- `npm run check` runs types (app, backend tests, edge functions; the last needs Deno), lint, unit tests and the design tokens side by side. It, `npx expo-doctor` and `npm run export:web` pass before you hand work back. One at a time: `npm run typecheck`, `typecheck:backend`, `check:functions`, `lint`, `test`, `design:check`.
- After a migration is in the local database: `npm run db:types` (`src/lib/database.types.ts`) and `npm run db:functions` (`supabase/schemas/functions/`). `npm run db:check` proves the second is up to date.
- CI: `.github/workflows/ci.yml` runs `npm run check`, the app bundles, the backend tests and four browser groups on every pull request and on main, and fails when either generated copy is old. `browser.yml` runs the other browser groups every night and by hand. A new browser script needs a line in `tests/e2e/run.mjs`.
- Web: `npm run web`. It sets `MESHFOLK_WEB_OUTPUT=single` (read by `app.config.js`) so the dev server does not render pages on the server; without it the dev server runs out of memory. Never set it for `export:web`. iOS: `npm run ios` (Expo Go). Gallery: `/dev/gallery?scheme=dark&only=Button` (`open=1` opens popups).
- Tests: `npm test` (unit tests next to the code, `src/**/*.test.ts`). Backend: `npm --prefix tests/backend test` (needs the local Supabase stack, about 9 minutes; one file: `-- introduce`). Browser: one script for each part of the app in `tests/e2e/` (the table is in README, "In a browser"); `node tests/e2e/run.mjs --only=chat,search` builds the app once and runs them, `node tests/e2e/chat.mjs --out=<outDir>` runs one against `npm run web`. They need the stack; `ai-on` also needs Docker: `tests/backend/helpers/aiStub.ts` starts a fake model and an extra edge runtime for it and for `ai.test.ts`.
- Test data: `npm --prefix tests/backend run seed -- --world=<name> [--connected | --demo]` makes accounts `<name>.<person>@meshfolk.test` (password `meshfolk-dev`) in a world of their own. See the header of `tests/backend/seed-dev.ts`.
- Fonts and icons are built files: `scripts/build-fonts.py` (serif cuts, see its header) and `node scripts/make-app-icons.mjs`. The Sign in logo is built too: `node scripts/make-wordmark.mjs` cuts `assets/brand/wordmark.svg` and `wordmark-dark.svg` from the owner's logo card, `assets/brand/meshfolk-logo-card.svg` (it replaces the wordmark that frame 01 draws).
- After `tokens.json` or a monster SVG changes in `mf/`: `npm run design:sync`.
- Hosted: the settings of the hosted Supabase project are the `[remotes.hosted]` block of `supabase/config.toml`; the public values of a store or web build live in the EAS project's `production` environment (`eas env:list production`), never in the repo. So does `GOOGLE_SERVICES_JSON`, the Firebase file: an Android build without it hides everything about notifications. What the owner has to do, in order: README, "The release list"; a change that adds a step adds it there.
- Updates: a store build takes JavaScript-only fixes from `eas update --channel production --environment production`. The runtime version is `version` in `app.json`: raise it with every build that changes native code.

## How to add

- **Screen**: `src/features/<feature>/<X>Screen.tsx`, re-exported by one route file in `app/`. Start from `<Screen>` with the frame's padding (`top`, `bottom`, `padX` from the HTML). Every word, state and action comes from the feature's screen hook (see the reference at the top of its `hooks.ts`).
- **Component**: one file in `src/components/`. Its doc comment is the contract (props, the frame's classes, sizes, tokens, copy, accessibility); keep it true when you change the component. Export it from `index.ts` and add a gallery section in `src/dev/gallery/sections/`.
- **Route over the tabs**: also `export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';` in its route file (a tab's layout: `TabError`), so a screen that fails shows words and a way back.
- **Every route** has a page title for the web: a line in `src/shell/pageMeta.ts` and `export const generateMetadata = () => pageMetadata('<its path>');` in its route file (`pageMeta.test.ts` names the file that has none). A title never holds a name.
- **Server call**: a schema in `src/lib/contract/<domain>.ts`, a method named after the function in `src/lib/api/<domain>.ts`, the type in `src/lib/api.types.ts`, and a case in `tests/backend/contract.test.ts` (it fails when a method has none). A new domain also gets its line in `src/lib/api.ts`. Imports inside both folders end in `.ts`.
- **Data**: a hook in `src/features/<feature>/hooks.ts` calling `api` from `@/lib/backend`, with a key from `src/lib/queryKeys.ts` and that key's schema in `src/lib/contract/cached.ts`. Components call hooks, never `api` or `supabase`; lint allows the import only in `src/lib`, `hooks.ts`, `queries.ts`, `offline.ts` and `use*.ts`.
- **Icon**: one line in `src/components/icons.ts`, from `lucide-react-native/icons/<name>`. The package's index puts all 2,000 and more in the build; lint refuses it.
- **Error words**: one place, `src/lib/errors.ts`, by what the person was doing. A new server code goes into `ApiErrorCode` and gets words there. Never "Try again" when trying again cannot help.
- **Queued action** (answers, messages): register it in `src/features/<feature>/offline.ts` with a key from `offlineKeys`, then import that file in `src/lib/offline.ts`. The queue is saved at every change under its own key, apart from the query cache (`src/lib/queueStore.ts`, `savedQueue.ts`): clearing the cache must never touch it.
- **Tag rule** (what a tag may hold): edit `src/lib/tagRule.ts`, then `node scripts/tag-chars.mjs --copy` (the `ai` function's copy). A new character list also needs `--write <new migration>`; `--check` proves the app, the function and the newest migration agree.
- **Legal text** (Terms, Privacy Policy): edit `src/features/legal/copy.ts` only (a string is a paragraph, `{ list }` a list) and change `lastUpdated` with it. The help pages (`/help/*`) are `helpCopy.ts`, in the same shape. A fact that only the owner has goes in `owner.ts`; never invent one. When what the app stores or sends changes, `store/privacy.md` changes too. Keep every line true to the code (migrations, `supabase/functions/ai`, `src/lib`).
- **Popup**: a component in `src/features/<feature>/popups/` built on `Popup` or `ConfirmPopup`. The screen keeps which popup is open in state. Popups are not routes. Call `onClose()` before navigating.

## Rules

- Every colour, size, font and duration comes from `useTheme()`. Hex values, `rgb()` and `fontFamily` belong only in `src/theme/`; lint enforces it.
- Copy comes from `docs/product.md` where it gives the words, else from the screens' HTML word for word, including accessibility labels. Tags are stored lowercase; show them with `formatTag` / `formatTagLine` from `src/lib/tags.ts`.
- Banned in any copy the frames do not supply: verified, trusted, secure, proves, friends, followers, profile, declined, rejected, expired. Say "connection", "network", "closed". The frames' own lines stay as drawn ("Your profile", "View Agrim's profile", "That code has expired").
- One name for each thing: a **private line** is what only its writer reads, a **note** is what others read; you **ask** somebody, and they **introduce** you (never "vouch", which lives on only in the names of functions and columns).
- Every time of day that the app shows or says comes from `src/lib/clock.ts`: it follows the clock of the device, "9:41 PM" or "21:41". A limit names the time it ends ("Ask again tomorrow at 9:40 AM"), never "later".
- `avatar` in the app is a look: the monster and what it wears in one number (`src/lib/look.ts`). Pass it on as it is; only `Avatar` and the pickers take it apart. In the database they are two columns: a function that returns `avatar` returns `wears`.
- `useToast().show()` for one line, with `{ problem: true }` when something did not work; `.say()` for a line that only a screen reader needs.
- No exported web page may name a font file (no `@font-face`, no preload): words that stand there before the script runs use the system font. The running app loads the fonts (`src/theme/useAppFonts.web.ts`).
- A screen whose status bar differs from the theme's (the camera) sets `statusBarStyle` on its `Stack.Screen` in the layout. On iOS the app-level call (`setStatusBarStyle`) does nothing in a store build.
- One filled (`primary`) button per screen or popup. No bottom sheets, no gradients, no full-screen modals.
- Use `Text`, `Screen`, `Popup` and `Glass` from `@/components`; lint blocks the raw React Native ones in `app/` and `src/features/`.
- Leave `mf/` exactly as it is.
- Leave git alone: no commits, no branches.

## Boundaries

- The app reaches the backend only through `api` in `src/lib/api.ts` (typed by `api.types.ts` and the generated `database.types.ts`). Hooks call `api`; screens and components call hooks.
- A backend rule changes in `supabase/migrations/` together with its test in `tests/backend/`. The relationship tables have no direct access: every read and write is a security definer function that checks its caller. Never return a name, a face or an id that the handoff hides (second hop, candidates, a target before acceptance), and keep every ending that is not a yes the same, in shape and in time, whatever ended it. Another person's name and picture come from `private.person()`, which keeps them as they were when one of the two blocked the other; never read them from `profiles`. No answer, event or readable row carries a counter that several people share: put things in order by their time, never by comparing the ids of two people's rows.
- `private.require_user()` checks that the caller's session still exists (so after a sign-out, a new password or a deletion an old token answers `unauthenticated`) and that the account is not suspended (`account_suspended`). Start every new function with it, or with `private.require_profile()`; in a policy use `private.live_uid()`, never bare `auth.uid()`. Read your own profile row with `api.getMyProfile()` (`get_my_profile()`), never the table: null means onboarding, `unauthenticated` means signed out.
- Somebody is signed out for two reasons only: they pressed it (Sign out, Delete account), or the auth server refused the refresh token itself. Everything else (offline, a slow answer, 5xx, 429, a wrong clock) is "no connection for now" and deletes nothing: `src/lib/sessionRules.ts`, `sessionKeeper.ts`. At a sign-out everything of that person leaves the device through `src/features/auth/forget.ts`: keep anything new in a `createStore` with a `persistKey`, or clear it there.
- `delete_account()` takes no argument and deletes the caller's `auth.users` row. A new table that references `profiles` must cascade, and any stored text that copies a person's name (like the system lines in a chat) must be deleted in `private.erase_person()`, which everything that deletes an account calls.
- Reports outlive the accounts they are about: `private.kept_reports` holds a copy for 180 days, for staff only, with the reporter's note and the reported words but never a name, and not who reported. It points to the account while that exists. A suspension leaves a keyed hash of the address and of the Google and Apple ids until it ends (`private.suspended_ways`). Keep the Privacy Policy in step with both.
- Live events go from a trigger through `private.send_live()` to a private topic that only one session can join (`src/lib/api/live.ts`). None of our tables is in the `supabase_realtime` publication: never add one, and never send a payload that its reader could not also read through `api`.
- The crash log (`src/lib/report.ts`) stays on the device: a code, a route pattern and a release. Never pass it a name, a message, an id or a token.
- AI is off until the person says yes (`ai_enabled`; `consent` for the two calls before a profile exists). A request's words also need the yes of the person who wrote them. The server checks it on every call, and every screen works without it.
- `src/components/QRCode.tsx` must keep passing `tests/e2e/qrcode-scan.mjs`. `src/components/NetworkGraph.tsx` keeps its layout stable (same people, same places) and animates on the UI thread only.
- Shared files (`src/components/index.ts`, `src/lib/queryKeys.ts`, `src/lib/offline.ts`, `src/theme/*`): add lines; change an existing one only with its users.
- A code opened as a link (`/c/<token>`) never connects by itself. The link takes a code for 3 minutes (the in-app scanner for 60 seconds), uses it up and leaves a claim (`claimQrToken`), pressing "Connect" asks (`askToConnect`), and the code's owner says yes within 24 hours (`answerLinkAsk`). A bump needs a yes on both phones (`bumpConfirm`). Only the in-app scanner connects at once.
