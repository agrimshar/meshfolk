# Meshfolk: design and build package

This folder is everything needed to build Meshfolk: the product spec, the design decisions, the design system and every screen.

## Read in this order

1. `meshfolk-handoff.md`: the product, its 11 product rules, the stack, the data model, the server functions, security, the build order and "Done means". This is the spec.
2. `meshfolk-design.md`: the look and 27 design decisions. Several of them change the handoff (listed below).
3. `design-system/README.md`, then `design-system/tokens.json`: colours, type, spacing, radii, monsters, navigation, tap counts.
4. `screens/SCREENS.md`: all 64 screens, in flow order, with what each tap opens. Look at the PNG of every screen before you build it.
5. `design-system/components/*/README.md`: one per component, with the rules and the props it needs. `preview.html` shows each one.

## Which document wins

- **Product rules, privacy, security, backend:** the handoff. Never relax them for the design.
- **Everything the user sees:** `meshfolk-design.md` and the screens. Where they disagree with the handoff's "Screens" section, the design wins. The main changes:
  - **Network (decisions 6, 10, 11):** no friends-of-friends dots and no network counter. Only people you met. A 2D line-art "bloom" with your avatar at the heart, plus an "All people" list. `d3-force` is not needed; see `components/NetworkGraph/README.md`.
  - **Avatars (4, 25):** assigned monster faces, no photo upload. Store `profiles.avatar smallint` (0 to 7), default `hash(user_id) % 8`, and let the user change it.
  - **Inbox (1, 3, 12, 18):** Requests and Chats segments. Requests are answered on the card. The requester only ever sees Waiting, Accepted or Closed.
  - **Group chat (13, 22):** the intro message from the mutual opens the chat. Read receipts (`read_at` per member) and typing dots (Realtime presence). The current design shows no AI conversation starters; treat them as optional.
  - **Tags (24):** store and send them lowercase (as the AI functions return them). Display them in sentence case.
  - **QR (16, 27):** in production the code holds the https link from the handoff. Draw it yourself: get the module matrix from the `qrcode` npm package (`QRCode.create(text, { errorCorrectionLevel: 'H' })`), render rounded modules with `react-native-svg`, leave the centre clear and put the mark on top. Error correction must be H. `react-native-qrcode-svg` cannot draw rounded modules.
  - **Popups, not bottom sheets (15).** Glass needs `expo-blur` (8).

## Not in the handoff yet: backend the design needs

The design promises these, so either build them or change the screens' words.

| Feature | Screens | Backend sketch |
|---|---|---|
| Block | 38, 40 | `blocks (blocker_id, blocked_id, created_at)`. `block_user(user)` deletes both connection rows, hides each person from the other in search, inbox and chats, closes open requests between them, and never notifies the blocked person. The copy says "Sam isn't told" and "You can unblock from Your profile", so add `unblock_user` and a list on Your profile. |
| Report | 39 | `reports (reporter_id, reported_id, reason, note, created_at)`, insert-only through `report_user(user, reason, note)`, readable by nobody in the app. "Only the meshfolk team sees a report" means a staff-only view. |
| Mute, leave chat | 41, 42 | `conversation_members.muted boolean`, `left_at timestamptz`. Leaving posts a system line ("Priya left"). No rejoin. |
| Read receipts, typing | 13, 26 | `conversation_members.read_at`. Typing over Realtime presence, never stored. |
| Change avatar, edit sentence, add tag | 43 to 45 | `update_profile(avatar, bio, tags)` with the existing size limits. Bio 120 characters in the design. |
| Past requests | 46 | `get_inbox()` already returns everything; the app shows closed and older requests on a separate screen. |
| Offline | 50 | Queue answers and messages locally (TanStack Query mutations with persistence) and send on reconnect. |

## Suggested routes (Expo Router)

```
app/(auth)/sign-in.tsx            01
app/(onboarding)/name.tsx         02
app/(onboarding)/sentence.tsx     03
app/(onboarding)/tags.tsx         04
app/(tabs)/network/index.tsx      06, 07, 09, search results 10 and 19, Ask popup 20
app/(tabs)/network/people.tsx     08
app/(tabs)/meet/index.tsx         05, 15, Connected popup 17
app/(tabs)/meet/scan.tsx          16, 47, 48
app/(tabs)/inbox/index.tsx        21 to 25, 28 to 32, 50
app/person/[id].tsx               11, 12, menu, report and block popups 38 to 40
app/intro/[id].tsx                27, 34 (introduced contact)
app/chat/[id].tsx                 13, 18, 26, 33, menus 41 and 42, 49
app/profile.tsx                   14, popups 43 to 45
app/past-requests.tsx             46
first-time tips                   35 to 37, overlays on each tab
```

Numbers are the screen numbers in `screens/SCREENS.md`. Popups (Ask, Vouch, Ignore, Connected, Report, Block, menus, pickers) are modals over their screen, not routes, unless deep links need them.

## Building the look

- `design-system/tokens.json` is the source of truth. Turn it into a typed theme with a light ("Cream") and dark ("Olive night") set. The app follows the system setting.
- `design-system/meshfolk.css` is the same tokens and every component as CSS, for reference: class names match the components (`mf-row`, `mf-chip`, `mf-popup`, …). Use it for exact sizes, radii and spacing.
- Fonts: Source Serif 4 semibold (titles, display, wordmark) via `@expo-google-fonts/source-serif-4`. Google Sans Flex 400 and 500 for everything else; load its files with `expo-font`.
- Icons: Lucide (`lucide-react-native`), 24px, 1.75 stroke.
- Monsters: `design-system/assets/monsters/*.svg`, shipped with `react-native-svg-transformer`. Colours are baked in; never recolour. In dark mode use the `-dark.svg` copies where they exist; for any other scene, replace `#E4DFCB` with `#3A4027` (see `design-system/README.md`, Monsters).
- The HTML screens are static references (no interaction beyond links). The Network bloom's motion is described in `components/NetworkGraph/README.md`.

## Live versions

These folders are a snapshot from 5 December 2026. The live design system and canvas may change:

- Design system: https://claude.ai/artifact/XmnTNXnaEN6GXpGgoqC29U
- Screens canvas: https://claude.ai/artifact/5yAcnzja8eKQ8w5hUmvKeV

## Known gaps

- 36 screens have no drawn dark version; build them from the tokens.
- The QR in the screens holds a placeholder (`meshfolk://c/7Q2XK9PA`); production uses the handoff's https link.
- Some screens exist twice because a prototype screen can only go back to one place (a profile from search and from All people; the group chat from each side). In the app these are one screen each.
