import { describe, expect, it } from 'vitest';

import { spaceTokens } from '@/theme/tokens.generated';

import { CHAIN_FACE, CHAIN_LINK, chainFace } from './introChainSize';

/** The whole chain as IntroChain draws it: three discs and two links, no gap. 248 at full size, 200 narrow. */
const chainWidth = (face: number) => 3 * face + 2 * CHAIN_LINK;

// theme.ts cannot load in Node (it imports Reanimated), so its two layout values are copied
// here: layout.compactWidth and layout.phoneColumn.
const COMPACT_WIDTH = 360;
const PHONE_COLUMN = 480;
/** IconButton variant "close": 40px, at top and right space-3 in the Popup card. */
const CLOSE = 40;

/** Popup: card = min(window, phoneColumn) - 2 x space-4; content = card - 2 x space-6. */
function popupContent(windowWidth: number) {
  const width = Math.min(windowWidth, PHONE_COLUMN) - 2 * spaceTokens['4'] - 2 * spaceTokens['6'];
  // The close button's left edge, measured from the content's left edge.
  const closeLeft = width + spaceTokens['6'] - spaceTokens['3'] - CLOSE;
  return { width, closeLeft };
}

describe('IntroChain size', () => {
  it('is 248px, and 200px under the compact width', () => {
    expect(chainWidth(chainFace(390, COMPACT_WIDTH))).toBe(248);
    expect(chainWidth(chainFace(359, COMPACT_WIDTH))).toBe(200);
    expect(chainFace(360, COMPACT_WIDTH)).toBe(CHAIN_FACE.full);
  });

  it('would run under the close button at 320 at full size', () => {
    expect(chainWidth(CHAIN_FACE.full)).toBeGreaterThan(popupContent(320).closeLeft);
  });

  it('fits the popup and keeps 4px from the close button at every width from 320 to 1024', () => {
    for (let w = 320; w <= 1024; w += 1) {
      const { width, closeLeft } = popupContent(w);
      const chain = chainWidth(chainFace(w, COMPACT_WIDTH));
      expect(chain, `window ${w}`).toBeLessThanOrEqual(width);
      expect(closeLeft - chain, `window ${w}`).toBeGreaterThanOrEqual(spaceTokens['1']);
    }
  });
});
