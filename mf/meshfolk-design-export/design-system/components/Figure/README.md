# Figure

A hand-drawn monster scene from the Monster library, shipped as SVG. Monsters are the app's only illustration and its only warmth: round, fuzzy, ink-lined, with a soft sage hatch blob behind them.

- 20 scenes, each with one job:
  - `peek`: sign in, empty states. `wave`: welcome, first open. `nametag`: name step, profile. `scan`: Meet, scan.
  - `highfive`: you met someone (Connected). `letter`: intro request. `string`: introductions, network. `coffee`: first chat.
  - `bubble`: interests, chat. `sleepy`: empty requests (empty Inbox). `confetti`: intro accepted. `selfie`: photo step.
  - `binoculars`: ask your network. `hourglass`: waiting on an answer. `tangle`: empty network. `knock`: new request.
  - `bell`: notifications. `airplane`: empty requests. `alone`: empty network. `peeker`: peeks over the QR card.
- One monster per screen at most, on hero moments and empty states. Never in a list row, a chat bubble, the tab bar or a button.
- Monsters stand straight on `surface`. They bring their own hatch blob, so there is no tinted stage box behind them (`mf-stagebox` is now just a centring frame).
- Sizes: `mf-figure--hero` 320px, default 240px, `mf-figure--sm` 140px tall. Width follows the drawing. SVG, so one file covers every density.
- Colours are baked into the drawing: ink `#2f3420`, body `#fffdf7`, moss, olive, sand, tan, blush, and the sage hatch `#cfcba9`. Do not recolour them. On the dark theme they read as stickers on olive night; the ink line stays dark on purpose.
- Source: the Monster library frame in the Cream Olive Figma file, sliced one SVG per scene with the labels removed.
