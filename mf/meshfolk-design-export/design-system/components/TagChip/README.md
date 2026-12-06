# TagChip

A self-described tag. Lowercase, hyphenated, 30 characters at most, 12 per person.

- `mf-chip` is `surface-container-high` with `on-surface` text. On a card it reads as a tonal step, on the ground as a quiet pill.
- An editable chip ends with a small x. Tapping the chip removes it. No confirm.
- `mf-chip--add` is the last chip in an editable set.
- `mf-chip--match` (`primary-container`) marks the tags a search was matched to.
- Tags are what people say about themselves. Never add a check mark, a badge or the word "verified" to a chip.
- The chip is 36px tall. In the app give it 6px of hit slop above and below so the target is 48px.

You provide: the tag text, and whether it is editable.
