# Bubble

A chat message. Chats sit straight on `surface`, with a glass composer floating at the bottom.

- Others: `surface-container-high` bubble, left, with the sender's first name above it in group chats.
- Me: `inverse-surface` bubble, right.
- The vouch note is the first message of an introduction chat, on `secondary-container`, labelled "Sam's note".
- Three AI conversation starters follow the note as outlined `mf-starter` buttons. Tapping one puts the text in the composer. It does not send. They disappear after the first human message.
- The thread is anchored to the bottom. The newest message sits 16px above the composer and older ones stack upward, so a short chat leaves the empty space at the top. In the app: an inverted `FlatList`.
- `mf-composer` is a glass pill with the text input and a solid send button. Messages scroll under it.
- Read receipt (`mf-receipt`): one line of 12px `on-surface-variant` text, right-aligned under your newest message only. It says "Sent", then "Delivered", then "Read 12:41" once the other person has opened the chat with it on screen. In a group it says "Read by Priya" or "Read by Sam and Priya". It moves down to your latest message and never repeats on older ones.
- Typing (`mf-typing`): a small bubble on the left, in the other person's bubble colour, with three 6px dots that rise and fade in turn (1.2s loop, 0.15s apart). It shows only while you have the chat open and they are typing, sits below the newest message, and disappears when their message arrives or 5 seconds after they stop. In a group, the label says who ("Priya is typing"). Reduce Motion: the dots hold still at 70%.
- In the app: Supabase Realtime presence on the chat channel for typing (throttle to one event per 2s), and a `read_at` per member on the chat for receipts.
- No reactions. Text only, 2,000 characters at most.

You provide: the sender, the body, and whether it is the viewer's own message.
