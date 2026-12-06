# Card

A flat tonal surface: `surface-container`, `radius-lg`, `space-6` padding. No border, no shadow, no gradient.

- Cards sit on `surface` with `space-4` side margins and `space-4` between them.
- Do not nest a card in a card. Inside a card use `surface-container-high` or `secondary-container` blocks with `radius-md`.
- `mf-stagebox` is the figure stage: a flat box in one of the four pine tints, with `radius-xl` corners and a Figure standing on its bottom edge. One per screen at most. Each hero moment owns one tint: sign in `--pine`, connected `--fog`, empty Inbox `--mist`. Nothing but a Figure goes on a tint.
- Text on a card is `on-surface` and `on-surface-variant`.

You provide: the content.
