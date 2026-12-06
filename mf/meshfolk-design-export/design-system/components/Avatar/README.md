# Avatar

A hand-drawn monster face on its own round disc, from the Monster library. Meshfolk has no profile photos, so every person gets one of eight monster avatars.

- The avatar is assigned from the user id (`hash(id) % 8`), so it is the same on every device and for every viewer. People cannot upload a photo.
- Files: `avatar-you`, `avatar-jun`, `avatar-mae`, `avatar-ari`, `avatar-sam`, `avatar-lena`, `avatar-omar`, `avatar-priya` in the Monsters asset group, SVG, 96px square. The disc colour is part of the drawing (moss, olive, sand, tan or blush), so `mf-avatar--*` tints are only a fallback while it loads.
- In the test flows: Agrim is `avatar-you`, Sam `avatar-sam`, Priya `avatar-priya`, Dev `avatar-ari`, Noor `avatar-mae`, Kai `avatar-omar`.
- Sizes: 32px in stacks and inside the search bar, 48px in rows, 72px in popups.
- `mf-avatar--introduced` adds a dashed ring for a weak tie (introduced, not yet met in person). Always pair it with the word "Introduced" nearby.
- Friends of friends never get an avatar or any stand-in shape. PersonRow says how many in words.

You provide: the person's id (to pick the avatar) and the size.
