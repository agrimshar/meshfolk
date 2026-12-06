# NetworkGraph

The Network tab, drawn as a 2D line-art bloom on plain `surface`. Each person you met is a petal growing out of you. No card, no frame, no counter. Classes `mf-bloom`, `mf-bloom-edge`, `mf-bloom-contour`, `mf-bloom-blob--pine|fog|slate`, `mf-bloom-thread`, `mf-bloom-hair`, `mf-bloom-node`, `mf-net-me`.

- You: your monster avatar in an 80px disc with a 2px `primary` ring, at the heart of the bloom.
- Petal: one per person. An organic, slightly lopsided closed curve from you to their avatar. Edge is a thin line. Inside are 2 or 3 contour lines, nested copies of the edge that pinch toward a point near the base, off to one side (alternating sides), like an engraving.
- Person: their avatar at 48px at the petal tip, ringed in `surface` then a 1px `outline` line, with the first name on a `surface` pill just under it.
- Colour: light and quiet. Lines use `on-surface-variant`: edges 0.5px at 32%, contours 0.3px at 16%, so the drawing sits back into the background. Three soft flat shapes behind them: `secondary-container` at 70% behind you, `primary-container` at 80%, `tint-fog` at 32%. Nothing else is filled.
- Full bleed: the drawing fills the whole screen behind the glass search bar and tab bar. No box and no edge: the thread and the ribbon enter and leave off-screen.
- Thread: one continuous 0.5px line at 30% that comes in from off-screen bottom left, loops through you and every petal, and leaves off the top right. It is the network, drawn by hand.
- Idle: petals sway a few degrees and breathe in length, contour lines shimmer slightly, shapes morph slowly.
- Pull: drag a person and their petal stretches after your finger (soft limit at 110px), then springs back with a wobble when you let go. A tap without moving opens their popup with Message.
- Many people: the 8 closest people (most recent chats and meetings) get petals. Everyone else you met is not drawn one by one. A quiet ribbon of 24 hairlines (0.3px at 10%) sweeps across the whole screen, from off the bottom left, pinched behind you, to off the top right, as a sign there are more. With only a few people the ribbon has 12 lines. Line budget: about 50 lines on screen at most. No names, no counts. Search reaches anyone. Past about 300, cap the ribbon at 300 lines.
- All people: a glass "All people" pill (list icon) sits centred just above the tab bar. It opens a flat list of everyone you met: back arrow, "Find by name" field, then PersonRows, most recently met first (avatar, first name, and under it their tags, what people come to them for, on one line). Tap a row for their popup. Rows sit straight on `surface` with hairline dividers, no card. The list scrolls under the glass tab bar and fades out over the bottom 96px, and 132px of end padding lets the last row rest fully above the bar. Three taps from anywhere: Network, All people, person.
- Only people you met appear. Friends of friends are never drawn.
- Reduce Motion: no sway, shimmer or morph. Pulling still works.
- Dark: same drawing; `on-surface` flips to light lines, tints stay.
- Build in the app: `react-native-svg` paths computed from shared values in a Reanimated worklet (closed Catmull-Rom curves, contours scaled about the pinch point). `Gesture.Pan` per person, `withSpring` (stiffness 60, damping 5) for the snap back.

You provide: your photo, and the people you met (id, first name, photo), ordered by closeness.
