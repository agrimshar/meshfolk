# Field

Where people type. Three shapes.

- `mf-search` is the search bar on Network: a glass pill, 56px, with the search icon leading and your avatar trailing inside the bar. Placeholder: "What do you need help with?"
- `mf-field` is a text field: `surface-container-high`, `radius-md`, no border.
- `mf-field--draft` tints the field `secondary-container` while the text is an AI draft the person has not edited. Drop the tint on the first keystroke. Wrap it in `mf-draft` to show a small pencil in the top-right corner instead of a caption: the tint plus the pencil says "drafted, edit me" without extra text. The accessible label says it in words.
- No labels above fields. The screen headline is the label. Help goes in `mf-field__hint` under the field.
- Never show a red border. An error is an `error` sentence in the hint line.

You provide: the value or placeholder, and the hint text.
