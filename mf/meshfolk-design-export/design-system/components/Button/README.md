# Button

A pill that does one thing. One filled button per screen or popup.

- `mf-btn` is the filled button: `primary` with `on-primary` text (olive black with Cream text on light, pale sand with olive black text on dark). It is the main action everywhere: Continue, Scan, Message, Ask, Accept, Vouch. One per screen or popup, so the eye always lands on it.
- `mf-btn--tonal` is the second choice next to it: `surface-container-high`. Ignore, Pass, Keep it.
- `mf-btn--ink` is the filled button in `inverse-surface` (deep olive on light, Cream on dark). Use it where the confirm takes something away (Ignore) and for the small "Got it" in a tip, so neither competes with the main action.
- `mf-btn--outline` is the outlined alternative on Cream: a 1.5px `on-surface` ring, no fill. Continue with Google on sign in, and the small Message pill on a search result.
- `mf-btn--text` is the quiet way out: Not yet, Skip, Sign out, Continue with email.
- `mf-btn--glass` and `mf-iconbtn` are glass, for controls that sit over content: Scan, back, close.
- `mf-iconbtn--solid` is the send button: olive (`accent`) with a Cream icon.
- Height is `space-14` (56px). `mf-btn--sm` is `space-12` (48px) and is the smallest touch target allowed.
- Labels are a verb, sentence case, weight 500, two or three words at most.

You provide: the label, an optional leading Lucide icon, the variant class. Add `mf-btn--block` to fill the width.
