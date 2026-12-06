# Meshfolk app

Expo SDK 58 (iOS, Android, web) with Expo Router and Supabase. Runs in Expo Go: add only packages without custom native code (`npx expo install <pkg>`).

## Where things live

| Path | What |
| --- | --- |
| `app/` | Routes only. Each route file re-exports one screen: `export { NetworkScreen as default } from '@/features/network/NetworkScreen';`. Layouts hold the gate (`app/_layout.tsx`) and the tab bar (`app/(tabs)/_layout.tsx`). Keep routes in `app/`; a `src/app/` folder would replace it. |
| `src/features/<feature>/` | Screens (`XScreen.tsx`), popups (`popups/XPopup.tsx`), data hooks (`hooks.ts`), queued actions (`offline.ts`). Features: auth, onboarding, network, meet, inbox, chat, profile, safety, tips, legal. |
| `src/components/` | Shared UI, one component per file, exported from `src/components/index.ts`. Import from `@/components`. |
| `src/theme/` | Tokens and the typed theme. `tokens.generated.ts` is generated. |
| `src/lib/` | Supabase client, `api`, query client, offline queue, env, tags, links, platform checks. |
| `src/shell/` | Root providers, phone column, gate error. |
| `src/dev/` | Component gallery (`/dev/gallery`) and the data harness (`/dev/harness`). Development builds only. |
| `assets/monsters/` | Generated from the design export. Never recolour a monster. |
| `mf/` | The design export: read only. Screens: `mf/meshfolk-design-export/screens/html/*.html` and `png/`. |

## Run and check

- `.env.local` at the root holds `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL`. A missing value stops the app with its name.
- Build screens without signing in: `EXPO_PUBLIC_DEV_SESSION=ready npx expo start` (also `signedOut`, `needsOnboarding`). Development builds only. Data calls still need a real session.
- `npm run typecheck`, `npm run lint`, `npm run design:check`, `npx expo-doctor`, `npm run export:web`. All pass before you hand work back.
- Web: `npm run web`. It sets `MESHFOLK_WEB_OUTPUT=single` (read by `app.config.js`) so the dev server does not render pages on the server; without it the dev server runs out of memory. Never set it for `export:web`. iOS: `npm run ios` (Expo Go). Gallery: `/dev/gallery?scheme=dark&only=Button` (`open=1` opens popups).
- Tests: `npm test` (unit tests next to the code, `src/**/*.test.ts`). Backend: `npm --prefix tests/backend test` (needs the local Supabase stack). Browser: `node --test tests/e2e/qrcode-scan.mjs`, `node tests/e2e/data-layer.mjs <outDir>`, the acceptance run `node tests/e2e/done-means.mjs --out=<outDir>`, and the AI-on run `node tests/e2e/ai-on.mjs --out=<outDir>` (the last three need `npm run web` and the stack; the AI-on run also needs Docker: `tests/backend/helpers/aiStub.ts` starts a fake model and an extra edge runtime for it and for `ai.test.ts`).
- Test data: `npm --prefix tests/backend run seed -- --world=<name> [--connected | --demo]` makes accounts `<name>.<person>@meshfolk.test` (password `meshfolk-dev`) in a world of their own. See the header of `tests/backend/seed-dev.ts`.
- Fonts and icons are built files: `scripts/build-fonts.py` (serif cuts, see its header) and `node scripts/make-app-icons.mjs`. The Sign in logo is built too: `node scripts/make-wordmark.mjs` cuts `assets/brand/wordmark.svg` and `wordmark-dark.svg` from the owner's logo card, `assets/brand/meshfolk-logo-card.svg` (it replaces the wordmark that frame 01 draws).
- After `tokens.json` or a monster SVG changes in `mf/`: `npm run design:sync`.
- Hosted: the settings of the hosted Supabase project are the `[remotes.hosted]` block of `supabase/config.toml`; the public values of a store or web build live in the EAS project's `production` environment (`eas env:list production`), never in the repo. Commands: README, "The hosted project and the store build".
- Updates: a store build takes JavaScript-only fixes from `eas update --channel production --environment production`. The runtime version is `version` in `app.json`: raise it with every build that changes native code.

## How to add

- **Screen**: `src/features/<feature>/<X>Screen.tsx`, re-exported by one route file in `app/`. Start from `<Screen>` with the frame's padding (`top`, `bottom`, `padX` from the HTML). Every word, state and action comes from the feature's screen hook (see the reference at the top of its `hooks.ts`).
- **Component**: one file in `src/components/`. Its doc comment is the contract (props, the frame's classes, sizes, tokens, copy, accessibility); keep it true when you change the component. Export it from `index.ts` and add a gallery section in `src/dev/gallery/sections/`.
- **Data**: a hook in `src/features/<feature>/hooks.ts` calling `api` from `@/lib/backend`, with a key from `src/lib/queryKeys.ts`. Components call hooks, never `api` or `supabase`.
- **Queued action** (answers, messages): register it in `src/features/<feature>/offline.ts` with a key from `offlineKeys`, then import that file in `src/lib/offline.ts`.
- **Tag rule** (what a tag may hold): edit `src/lib/tagRule.ts`, then `node scripts/tag-chars.mjs --copy` (the `ai` function's copy). A new character list also needs `--write <new migration>`; `--check` proves the app, the function and the newest migration agree.
- **Legal text** (Terms, Privacy Policy): edit `src/features/legal/copy.ts` only (a string is a paragraph, `{ list }` a list) and change `lastUpdated` with it. Keep every line true to the code (migrations, `supabase/functions/ai`, `src/lib`).
- **Popup**: a component in `src/features/<feature>/popups/` built on `Popup` or `ConfirmPopup`. The screen keeps which popup is open in state. Popups are not routes. Call `onClose()` before navigating.

## Rules

- Every colour, size, font and duration comes from `useTheme()`. Hex values, `rgb()` and `fontFamily` belong only in `src/theme/`; lint enforces it.
- Copy comes from the screens' HTML word for word, including accessibility labels. Tags are stored lowercase; show them with `formatTag` / `formatTagLine` from `src/lib/tags.ts`.
- Banned in any copy the frames do not supply: verified, trusted, secure, proves, friends, followers, profile, declined, rejected, expired. Say "connection", "network", "closed". The frames' own lines stay as drawn ("Your profile", "View Agrim's profile", "That code has expired").
- A screen whose status bar differs from the theme's (the camera) sets `statusBarStyle` on its `Stack.Screen` in the layout. On iOS the app-level call (`setStatusBarStyle`) does nothing in a store build.
- One filled (`primary`) button per screen or popup. No bottom sheets, no gradients, no full-screen modals.
- Use `Text`, `Screen`, `Popup` and `Glass` from `@/components`; lint blocks the raw React Native ones in `app/` and `src/features/`.
- Leave `mf/` exactly as it is.
- Leave git alone: no commits, no branches.

## Boundaries

- The app reaches the backend only through `api` in `src/lib/api.ts` (typed by `api.types.ts` and the generated `database.types.ts`). Hooks call `api`; screens and components call hooks.
- A backend rule changes in `supabase/migrations/` together with its test in `tests/backend/`. The relationship tables have no direct access: every read and write is a security definer function that checks `auth.uid()`. Never return a name, a face or an id that the handoff hides (second hop, candidates, a target before acceptance), and keep closed requests the same shape whatever closed them.
- `private.require_user()` also checks that the `auth.users` row exists, so a token from a deleted account answers `unauthenticated`. Read your own profile row with `api.getMyProfile()` (`get_my_profile()`), never the table: null means onboarding, `unauthenticated` means signed out.
- `delete_account()` takes no argument and deletes the caller's `auth.users` row. A new table that references `profiles` must cascade, and any stored text that copies a person's name (like the system lines in a chat) must be deleted in `delete_account()`.
- The `supabase_realtime` publication carries inserts only: Realtime sends a DELETE event to every subscriber without row-level security. Never publish or subscribe to UPDATE or DELETE.
- `src/components/QRCode.tsx` must keep passing `tests/e2e/qrcode-scan.mjs`. `src/components/NetworkGraph.tsx` keeps its layout stable (same people, same places) and animates on the UI thread only.
- Shared files (`src/components/index.ts`, `src/lib/queryKeys.ts`, `src/lib/offline.ts`, `src/theme/*`): add lines; change an existing one only with its users.
- A code opened as a link (`/c/<token>`) never connects by itself: the person presses "Connect". Only the in-app scanner redeems at once.
