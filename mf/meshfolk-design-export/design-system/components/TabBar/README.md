# TabBar

Exactly three tabs: Network, Meet, Inbox. A glass pill floating `space-6` from the screen edges and above the bottom safe area. Content scrolls under it.

- The selected tab is an `inverse-surface` pill with the icon stacked on its label, both centred. The icon is 20px and the label is 12px, 5px above the bottom edge of the pill. The other two tabs show a 24px icon only, centred, in `on-surface-variant`.
- Selecting a tab glides, it does not swap. The icon moves up 8px and scales from 24 to 20px. The label rises 6px into place and fades in. The pill grows from 70% and fades in. All in 360ms on `cubic-bezier(0.2, 0, 0, 1)`; the fades take 200ms. The tab being left plays the same thing backwards at the same time.
- Build in the app: one shared value per tab driven by `withTiming`, mapped to the icon's `translateY` and `scale`, the label's `opacity` and `translateY`, and the pill's `opacity` and `scale`. Transforms and opacity only, so it stays on the UI thread. With Reduce Motion on, jump to the end state.
- A dot on Inbox means something is new. Inside Inbox, the same dot sits on the Requests or Chats segment that has the new thing. No counts anywhere.
- Inbox itself is split by `mf-seg`, a two-part segmented control under the title: a `surface-container-high` track with the selected half in `surface-container`. Requests and Chats. It opens on Requests when something needs an answer, otherwise on Chats.
- The bar is on every top-level screen and hidden inside chats, popups, the camera and onboarding.
- Never add a fourth tab or a floating action button. Tag editing lives behind the avatar in the search bar.

You provide: which tab is selected and whether Inbox has something waiting.
