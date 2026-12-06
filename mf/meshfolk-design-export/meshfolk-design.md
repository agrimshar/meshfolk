# Meshfolk design

Companion to `meshfolk-handoff.md`. The handoff says what to build. This says what it looks like and where the design changed the spec.

## Where the design lives

- Design system "Meshfolk": https://claude.ai/artifact/XmnTNXnaEN6GXpGgoqC29U
  Tokens (`project/tokens.json`), brand book (`project/README.md`), components with a CSS reference (`project/components/bundle.css`), and the Monster library (asset group Monsters, 20 scenes and 8 avatars, SVG).
- Flows "Meshfolk flows": https://claude.ai/artifact/5yAcnzja8eKQ8w5hUmvKeV
  50 light-theme screens at 390 by 844: onboarding, Network (4 people and 100 people), All people, Meet, both journeys, Inbox for each role plus a busy Inbox, first-time tips. Linked as a clickable prototype. A dark row shows 14 key screens in the dark theme; two more rows cover profile and safety, and failure states.
- Figma "Meshfolk – Sign in (Cream Olive) (Copy)" (file `L2NjdHF7dVXzciF1u51OX1`): the source of the palette and the Monster library. Its flows show friends-of-friends dots, a "knows 9 people you don't" line and a "12 people you've met" counter; those were not brought over (decision 6).
- The older Figma code layer (file `XmQX5Nj5fxBc58vfd3Uu8S`) predates almost everything below.

A coding agent should read the design system README first, then `tokens.json`.

## The look

Version 6, 5 December 2026: the cream and olive palette and the hand-drawn monsters from the Cream Olive Figma file replaced v5 (Platinum and Pine Blue with 3D clay figures). Rejected before: green, graphite and blue, sand and iris, apricot and tangerine, Platinum and Pine.

- Two themes, same structure. Cream (light, default): ground `#f4efe4`, cards `#fffdf7`, inset blocks `#eae5d4`, text olive black `#2f3420`, secondary text `#5f614b`. Olive night (dark): ground `#1c1f13`, cards `#262a1b`, inset `#323726`, text Cream. The app follows the system setting.
- One filled button per screen (`primary`): olive black with Cream text on light, pale sand `#e3dfc8` with olive black text on dark.
- `accent` is olive `#6b7340` on light and moss `#9da27a` on dark: unread dot, send button, focus ring. Never text.
- Tints: sand, sage, moss, olive, tan `#d9c7a7`, blush `#e2b9a0`. Flat fills only.
- Monsters: 20 SVG scenes, one per screen at most, standing straight on the ground (no stage box). Sign in `peek`, name step `nametag`, sentence step `bubble`, camera `scan`, Meet `peeker` behind the top edge of the QR, Connected `highfive`, waiting `hourglass`, new group chat `confetti`, empty Inbox `sleepy`. Avatars are 8 monster faces on their own discs.
- Flat surfaces, no gradients, no card borders or shadows. Liquid glass only for chrome that floats.
- Source Serif 4 semibold for hero headlines, screen and popup titles, and the wordmark; Google Sans Flex 400 and 500 for everything else. Radii 16, 24, 36 and pill. Touch targets 48 at least. Lucide icons, 24px, 1.75 stroke.

## Decisions that change or add to the handoff

1. **Requests are answered on the card in Inbox.** No request detail screen. Accept is 2 taps, Vouch 3 with the confirm.
2. **The vouch note is written in the confirm popup**, drafted for Sam and editable.
3. **The requester sees three statuses only: Waiting, Accepted, Closed.** `get_inbox()` should return `pending_vouch` and `pending_acceptance` as one value for the requester.
4. **Avatars are assigned monster faces, not photos.** Eight avatars, picked with `hash(user_id) % 8`. No photo upload, no storage bucket.
5. **Illustration ships as SVG.** The Monster library, sliced one SVG per drawing from the Figma frame. Use `react-native-svg` with the SVG transformer. Colours are baked in; never recolour.
6. **Network shows only people you met. No counter, no friends of friends.** What a contact knows appears only as "Sam knows 2 people who can help" inside a search result. `get_network()` returns direct contacts only.
7. **Sign out sits on Your profile**, behind the avatar in the search bar.
8. **Glass needs `expo-blur`.** Test on a mid-range Android phone early. Fallback: flat `surface-container-high` with the same 1px edge.
9. **The app follows the system light or dark setting.** The camera screen stays dark in both.
10. **The Network tab is a 2D line-art bloom (NetworkGraph).** Your avatar at the heart; each person you met is a petal of fine contour lines with their face at the tip; one thin thread loops through every petal and runs off-screen; soft sand and sage shapes behind. Full bleed under the glass search bar and tab bar. Pull a person and their petal stretches, then springs back. Line budget about 50 on screen. With many people, the 8 closest get petals and a faint ribbon of hairlines hints at the rest. Earlier attempts rejected: orbit, line field, tethered graph, particle sphere, 3D constellation.
11. **All people list.** A glass "All people" pill above the tab bar opens a flat list: face, name, their tags. Rows on the ground, no card; the list fades out under the tab bar with 132px end padding. Network, All people, person: 3 taps.
12. **Inbox stacking.** Newest request needing an answer is a full card; the rest are compact rows under it. Your own requests are always compact rows with a status pill. Closed ones leave after 7 days, behind "Past requests".
13. **Chats have read receipts and typing dots.** One "Read 12:41" line under your newest message only; three bouncing dots while the other person types. Supabase Realtime presence for typing, `read_at` per member for receipts.
14. **Chats are anchored to the bottom.** An inverted `FlatList`.
15. **Popups, not bottom sheets.** Centred glass card, 16px in from each edge.
16. **The QR code: rounded olive-black modules on warm white `#fffdf7`, a 2px border, and the meshfolk mark in the centre** on a 46px olive-black disc with no ring. Same colours in both themes. Generate at error correction level H so the mark does not break scanning.
17. **Sign in matches the Figma 1.1 screen.** Wordmark (dark disc mark plus serif "meshfolk"), `peek`, "Meet people in person." / "Reach everyone they know, with a vouch.", Continue with Apple (filled), Continue with Google (outlined), Continue with email (text), terms line.
18. **Inbox has Requests and Chats segments.** Opens on Requests when something needs an answer, otherwise Chats. A dot marks the segment with something new. An accepted request row opens its group chat.
19. **Search results act inline.** "Through your connections" rows end in a filled "Ask Sam" pill; "Already connected" rows end in an outlined "Message" pill. The Ask popup shows a you, Sam, "?" chain and sends with "Send to Sam". The single "?" is the one allowed stand-in for a hidden person, the same whatever the count.
20. **Captions have to earn their line.** Tags in captions are comma separated, no middle dots. Drafted text shows a small pencil, not a caption.
21. **Profiles follow Figma 2.3 to 2.5.** A name opens a full-screen Connection profile: their monster scene, serif name, where you met, tags (shared ones filled), "Sam can introduce you", then Message and "Ask Sam for help". Your profile: avatar, Change avatar (pick a monster, no photo upload), the one sentence with a pencil, tags with × and a dashed Add, sign-in method, Sign out. The Ask popup uses 64px chain avatars, a dashed "?" and an outlined draft field. Figma's "knows 9 people you don't" count was left out (decision 6: no counts of people you have not met).
22. **Intros, Connected and empty states follow Figma 2.6, 2.7, 3.2, 4.3 to 4.5.** Connected is a popup over Meet: `highfive`, "You're connected with Priya", her one sentence, shared tags, "Say hello". The group chat opens with "Sam introduced you. Everyone here can see this chat.", the introducer's message tinted sand, others on cards, yours dark. Tapping the chat header opens the introduced person's profile: dashed ring on the avatar, "Introduced by Sam", "Not connected yet" until you scan in person. Empty states: Network `alone`, Requests `airplane`, Chats `coffee`, each a serif line plus one sentence. Screen titles (Network, Inbox) are serif. Figma's "Jun knows 14 people you don't" line was left out (decision 6).
23. **Block and report live in a profile's ⋯ menu.** Report: four reasons, an optional note, "Also block" ticked by default. Block: the person leaves your network, can't message you, ask you for intros or find you in search, and isn't told. The group chat ⋯ menu has View profile, Mute, Report and Leave.
24. **Tags are sentence case everywhere** ("Angel investing", not "angel-investing"). Search rows read "Dev" over "2 people can help", so they never wrap.
25. **Your profile edits in popups**: Change avatar (pick one of 8 monsters), edit your sentence (120 characters), add a tag with suggestions from your sentence.
26. **Failure states**: camera off (Open Settings, or show my code), expired code (scan again), message not sent (tap to try again), offline banner (answers queue).
27. **The QR on the Meet screens is real.** It encodes the sample deep link `meshfolk://c/7Q2XK9PA` at error correction level H and decodes with the mark on top (checked with OpenCV and WeChat's decoder). Swap in the production link format once the domain is set.

## Tap counts as designed

| Goal | Path | Taps |
|---|---|---|
| Show my QR | Meet | 1 |
| Scan someone | Meet, Scan | 2 |
| Search | Search bar, type | 1 |
| Ask for an introduction | Search bar, Ask Sam, Send to Sam | 3 |
| Message a direct match | Search bar, Message | 2 |
| Find anyone you met | Network, All people, person | 3 |
| Vouch | Inbox, Vouch, confirm | 3 |
| Accept | Inbox, Accept | 2 |
| Ignore or Pass | Inbox, button, confirm | 3 |
| Open a chat | Inbox, (Chats), chat | 2 or 3 |
| Edit tags | Avatar, tag | 2 |
| Ask from a profile | Name, Ask Sam for help, Send to Sam | 3 |

## Still to do

- Production link format for the QR code (needs the domain).
- 36 screens have no dark board; they follow from the tokens and were checked only in local renders.
- Each board leads back to one fixed screen, so a few duplicates exist (Connection profile from search and from All people; the group chat from each side).
- The Network bloom's pull physics and the typing dots have only been checked in still renders, not in the live viewer.
