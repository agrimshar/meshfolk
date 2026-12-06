# Glass

Liquid glass is the material for chrome that floats over content. A translucent fill, the content behind it blurred, a lit top edge and a 1px ring.

- Recipe: `glass` fill, backdrop blur of `blur-glass` with 160% saturation, `shadow-edge` for the lit top edge, a 1px `outline` ring. Add `shadow-float` when the element floats over scrolling content. Class `mf-glass`, plus `mf-glass--float`.
- `glass` is for controls: the tab bar, the search bar, icon buttons, the composer.
- `glass-strong` is for panels people read: popups and tips. Class `mf-glass--strong`.
- Glass is never a card. Cards are flat `surface-container`. If it does not float over something, it is not glass.
- No gradients inside glass. The lit edge is an inset shadow, not a gradient.
- On Android below API 31 and wherever blur is unavailable, fall back to `surface-container-high` with the same ring. In React Native use `expo-blur` (`BlurView`, tint from the theme).
- With Reduce Transparency on, use the fallback.

You provide: the content, and whether the element floats.
