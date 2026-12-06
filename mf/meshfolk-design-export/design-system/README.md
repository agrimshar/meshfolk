Meshfolk turns the people you have met in person into warm introductions to people you have not. The interface is calm and private, built on a warm cream and olive palette. Flat surfaces, liquid glass for the chrome that floats, and a cast of hand-drawn monsters who carry the only illustration and most of the warmth on the screen.

It should feel premium, human, warm, private and simple. It is not another social network, so it never looks like one: no feeds, no counts of likes, no profile photos, no badges.

## Five rules that decide most questions

1. **Flat and tonal.** No gradients anywhere. Surfaces are solid colours one tonal step apart: `surface`, `surface-container`, `surface-container-high`. Cards have no border and no shadow.
2. **Glass only floats.** Liquid glass is for chrome that sits over content: the tab bar, the search bar, icon buttons, the composer, popups, tips. If it does not float over something, it is a flat surface.
3. **Cream and olive, each with a job.** Cream and Olive night are the grounds. Olive black is text and the one filled button on a screen. Olive is a mark, never text. Everything else is a step of sage or sand.
4. **Three taps.** Every goal is reachable in three taps or fewer from the tab that owns it, confirm popups included.
5. **Show less.** If the server does not send it, the screen has no place for it. No empty slots for hidden names, no "3 others" avatars, no disabled buttons hinting at hidden data. The one exception is the Ask popup's single "?" circle: it stands for "someone your contact knows", is the same whatever the count, and reveals nothing the result row has not already said.

## Voice

- Plain, short sentences. Second person. Present tense. "Sam knows 2 people who can help." "Meet your first person."
- First names only. Never a surname, handle, email or job title.
- Sentence case everywhere, including buttons. No exclamation marks. No emoji.
- Button labels are one verb, or a verb and a name: "Ask", "Message", "Accept", "Vouch for Agrim".
- Say what happens next, not how the system works: "Agrim and Sam will only see that the request closed."
- Words the product never uses: verified, trusted, secure, proves, friends, followers, profile, declined, rejected, expired. A request that did not go through is "Closed", whatever the reason.
- AI is never named, given a persona or marked with an icon. Drafted text is tinted `secondary-container` and carries one plain line: "Drafted for you. Edit anything."
- Do not caption what the screen already shows. Matched tags under the search bar need no label.
- A caption has to earn its line. Keep one only when it says something the screen does not show and that changes what the person does or trusts: who will see something, that an action cannot be undone, where drafted text came from. Cut a caption that repeats the headline, names a control that already has a label or an icon, or explains how the system works.
- A kept caption is one sentence, ten words or fewer where it can be. Rarely more than one per screen. A screen people return to every day (Meet, a chat) carries none: the first-time tip does that job once.

## Colour

Two themes with the same structure. Cream (light) is the default and the one the flows are drawn in. Olive night (dark) follows the system setting; the flows show eight key screens in it. The palette comes from the Cream Olive Figma file and its Monster library.

Core colours: Cream `#f4efe4` (ground), warm white `#fffdf7` (cards), olive black `#2f3420` (text, main button), deep olive `#25291a` (selected tab, your bubbles), olive `#6b7340` (accent), moss `#9da27a`, sage `#cfcba9`, sand `#e3dfc8`, tan `#d9c7a7`, blush `#e2b9a0`. Olive night is `#1c1f13` with lifted olive cards and Cream text.

- The screen is `surface`, one flat colour.
- Cards and list groups are `surface-container`. Blocks inside them, fields, chips and other people's chat bubbles are `surface-container-high`.
- Text is `on-surface`. Secondary text is `on-surface-variant` (grey olive, 4.6:1 or better on every surface).
- The main button is `primary` with `on-primary` text: olive black with Cream text on light, pale sand with olive black text on dark. One per screen or popup.
- `inverse-surface` is the selected tab, your own chat bubbles, and the confirm button of an action that takes something away.
- `accent` is olive on light and moss on dark: the unread dot, the send button, the focus ring. Never text.
- The tints (`tint-mist`, `tint-fog`, `tint-pine`, `tint-slate`, `tint-tan`, `tint-peach`) are flat fills for avatar discs and the odd stage. Never put text, a button or a card on a tint, and never use two tints as a gradient.
- `primary-container` (sand) tints things tied to what you asked: matched tag chips and live status chips. `secondary-container` (a greener sage) tints words that came from someone else: a vouch note and drafted text.
- `error` is an error sentence, never a button fill. The buttons in a confirm popup stay neutral.
- `plate` is the warm white `#fffdf7` inside the QR border, the same in both themes.
- Dividers and glass edges are `outline`, 1px.

## Glass

Liquid glass is the one material with depth.

- Recipe: a translucent fill (`glass` or `glass-strong`), a backdrop blur of `blur-glass` at 160% saturation, `shadow-edge` for the lit top edge, a 1px `outline` ring, and `shadow-float` when it floats over scrolling content.
- `glass` for controls. `glass-strong` for panels people read.
- Content scrolls under glass. The tab bar and the composer float over the list, so the list ends `space-12` above them and stays visible through them.
- No gradient inside glass. No colour tint. No glass on cards.
- Fallback when blur is unavailable or Reduce Transparency is on: `surface-container-high` with the same ring.

## Type

Two families, both open source on Google Fonts. In the Expo app load them with `expo-font`.

- **Source Serif 4, semibold (600)** for `display` and `title`: hero headlines ("Meet people in person."), screen titles ("Inbox", "People"), popup titles ("Ask Sam") and the wordmark. It is what makes the app feel warm and editorial.
- **Google Sans Flex, 400 and 500** for everything else: headings in cards and rows, body, buttons, labels, captions.
- `display` for the one headline on a hero screen. A second line under it is `body` in `on-surface-variant`.
- `title` for screen and popup titles. `heading` (sans) for card and row titles.
- `body` for anything a person wrote. `body-strong` for names in rows and button labels.
- `label` for chips, tabs and names. `caption` for timestamps and hints. Nothing is smaller than 12px.
- Left align everything. Emphasis is weight, never italics, never colour. Never set body text in the serif.
- Respect Dynamic Type and Android font scale up to 130%. Above that, let rows grow taller rather than truncating names.

## Layout

- Design for a 390 by 844 phone. Side margin `space-4` for cards, `space-6` for text set straight on the ground.
- The tab bar floats `space-6` from the sides and above the bottom safe area.
- Touch targets are 48px at least (`space-12`). Primary buttons and the search bar are 56px (`space-14`).
- Gap between cards `space-4`. Padding inside cards and popups `space-6`. Gap from a headline to its content `space-8`.
- On web and tablets, keep the phone layout in a 430px column centred on `surface`. Do not stretch cards wide.

## Shape

- `radius-pill` for everything a finger presses: buttons, chips, the search bar, the tab bar, avatars.
- `radius-lg` (24px) for cards.
- `radius-xl` (36px) for popups and figure stages.
- `radius-md` (16px) for fields, bubbles and blocks inside a card.
- No outlines except three: the glass ring, the dashed ring of a weak tie, and the Add chip.

## Monsters

The Monster library is the app's only illustration: 20 hand-drawn scenes and 8 avatars, SVG, from the Cream Olive Figma file. See Figure and Avatar.

- Round, fuzzy, ink-lined creatures with a soft sage hatch blob behind them. They stand for "a person" without being anyone.
- One monster per screen at most, on hero moments and empty states: sign in (`peek`), name step (`nametag`), one-sentence step (`bubble`), tags step (`binoculars`), the camera (`scan`), Meet (`peeker`, peeking over the top of the QR code), connected (`highfive`), a connection's profile (`letter`), waiting on Sam (`hourglass`), empty Network (`alone`), no requests (`airplane`), no chats (`coffee`). Each scene in the library has its intended screen noted in Figure.
- Monsters stand straight on `surface`, no stage box. Their colours are baked in; never recolour them.
- Olive night: swap each scene's pale backing shape (`#E4DFCB`) for `#3A4027`, and keep everything else. The pale shape is the brightest thing on a dark screen and fights the main button. One string replace at build time, or ship a `-dark.svg` copy of each scene.
- Avatars are monster faces on their own disc. A person's avatar is picked from their user id. Nobody uploads a photo.
- Friends of friends are never drawn as monsters or avatars, and never on the Network tab. They exist only as a count in a search result.
- The Network tab is the one place the app moves on its own: a line-art bloom with you at the heart. See NetworkGraph.
- The SVGs are in the Monsters asset group. The earlier 3D clay figures are retired; they live in this design system's version history.

## Icons

Lucide, 24px, 1.75 stroke, round caps, drawn in the current text colour. In the app use `lucide-react-native`. The set in use: `share-2` (Network), `qr-code` (Meet), `inbox` (Inbox), `search`, `scan-line`, `arrow-left`, `x`, `plus`, `check`, `chevron-right`, `send`, `clock` (waiting), `lock` (private).

- An icon alone must have an accessible label.
- No filled icons, no two-colour icons, no emoji. No sparkle or star icon for AI.
- Never use a check mark, shield or badge next to a person or a tag. The app does not say "verified".

The wordmark (`mf-wordmark`) is a 26px olive black disc holding a small three-node mark in Cream, then "meshfolk" in Source Serif 4 600, 22px, lowercase. It appears on sign in only.

## Motion and haptics

- Standard move: 240ms, ease out. Sheets rise in 240ms. Tabs cross-fade in 120ms.
- Connected: the two monsters of `highfive` slide in from each side over 480ms with a spring, and both phones give one success haptic when their hands meet.
- A light impact haptic on Vouch, Accept and Ask. Nothing else vibrates.
- The QR code cross-fades to a new one. The countdown ring drains linearly.
- On Network, people float a few pixels, an accent ring leaves You every 2.5s, and a dragged person springs home on release.
- The tab bar glides between tabs: the selected icon moves up and shrinks, its label rises in under it. 360ms. See TabBar.
- With Reduce Motion on, replace every move with a 120ms fade, hold the lines still, and keep the haptics.

## Navigation and the three tap rule

Three tabs: Network, Meet, Inbox. The app opens on Network. After onboarding it opens on Meet.

| Goal | Path | Taps |
|---|---|---|
| Show my QR | Meet | 1 |
| Scan someone | Meet, Scan | 2 |
| Search my network | Search bar, then type | 1 |
| Ask for an introduction | Search bar, Ask Sam on the result, Send to Sam | 3 |
| Message a direct match | Search bar, Message on the result | 2 |
| Vouch as the mutual | Inbox, Vouch on a candidate, confirm | 3 |
| Pass as the mutual | Inbox, Pass, confirm | 3 |
| Accept as the target | Inbox, Accept | 2 |
| Ignore as the target | Inbox, Ignore, confirm | 3 |
| Open a chat | Inbox, Chats, chat row (Inbox opens on Chats when nothing needs an answer) | 2 or 3 |
| Edit my tags | Avatar in the search bar, tap a tag | 2 |

How the design keeps this true:

- Requests are answered on the card in Inbox. There is no request detail screen.
- The mutual's candidates are listed inside the request card. Vouch is a button on each candidate row.
- The vouch note is written in the confirm popup, so the confirm tap is also the send tap.
- Search results act directly. Results come in two sections: "Through your connections" rows end in a filled "Ask Sam" pill that opens the Ask popup (you, Sam, "?" chain, draft, Send to Sam); "Already connected" rows end in an outlined "Message" pill that opens the chat. Tapping the name instead opens the person popup.
- Inbox has two segments, Requests and Chats. It opens on Requests when something needs an answer, otherwise on Chats. A dot on the other segment says it has something new.
- Nothing is more than one level below a tab, except a chat.

## Building with this system

- `tokens.json` is the source for every colour, size, radius, shadow and text style, in both themes. In the Expo app, turn it into one `theme.ts` and import that. Do not type a hex value in a component.
- `components/bundle.css` is the reference implementation of each component as plain CSS classes prefixed `mf-`. Each React Native component should match its class: same tokens, same sizes.
- Glass in React Native: `expo-blur` `BlurView` with the theme tint, plus a 1px border in `outline`. Test it on a mid-range Android phone early; blur is the one effect here that costs frames.
- Real `a`, `button`, `input` and `textarea` elements can wear the classes.
- Monsters and avatars load from `assets/monsters/` as SVG (`react-native-svg` with `react-native-svg-transformer`).

## What the interface must never show

These come from the product rules. A design that needs any of them is wrong.

- A name, avatar, tag or count for a friend of a friend beyond "Sam knows 2 people who can help".
- Who the mutual considered, or how many people they could have picked.
- The target's identity to the requester before the status is Accepted.
- Why a request closed. Decline, ignore and expiry are one state with one word.
- The word "verified", or any mark that implies it.
- A claim that a scan proves two people were together.
- A list of someone else's connections.

## Accessibility

- Every text and background pair named in a token's usage note holds 4.5:1 in both themes. The lowest is `primary` text on `surface` in the light theme at 5.9:1.
- Focus ring: 2px solid `primary`, 2px offset.
- Kinds of connection are told apart by shape and words, not colour: solid dot, dashed ring, small dot.
- Screen reader labels use the same words as the screen: "Sam knows 2 people who can help. Ask Sam for an introduction."
- The QR screen announces "Your code. New code in 42 seconds." once, not every second.
