import { describe, expect, it } from 'vitest';

import {
  CARD_GAP,
  DRAWN_OUTSIDE,
  grow,
  HOLE_PAD,
  holeFor,
  inside,
  placeCard,
  revealDelta,
  scrimPath,
  tourKeyAction,
  type CardHeight,
  type Rect,
} from './model';

describe('holeFor: the cut-out', () => {
  const band = { top: 0, bottom: 476 };
  it('is the target plus 8px on every side', () => {
    expect(holeFor({ x: 40, y: 100, width: 240, height: 240 }, HOLE_PAD, band)).toEqual({ x: 32, y: 92, width: 256, height: 256 });
  });
  it('is cut at the tab bar, so a tap never reaches it', () => {
    expect(holeFor({ x: 24, y: 440, width: 272, height: 56 }, HOLE_PAD, band)).toEqual({ x: 16, y: 432, width: 288, height: 44 });
  });
  it('is cut at the top of the screen', () => {
    expect(holeFor({ x: 0, y: 2, width: 10, height: 10 }, HOLE_PAD, band)?.y).toBe(0);
  });
  it('is null when the target is all under the tab bar', () => {
    expect(holeFor({ x: 24, y: 570, width: 272, height: 56 }, HOLE_PAD, band)).toBeNull();
  });
});

describe('the cut-out goes round what the target draws', () => {
  it('You in the bloom: the 80px face and its glow ring (24px), then 8px (measured on an iPhone 17e: face at 155,380)', () => {
    const face = { x: 155, y: 380, width: 80, height: 80 };
    expect(holeFor(grow(face, DRAWN_OUTSIDE.networkMe), HOLE_PAD, { top: 0, bottom: 760 })).toEqual({ x: 123, y: 348, width: 144, height: 144 });
  });
  it('the glow ring round You (24px) and the 1px glass ring are all that draws outside a target', () => {
    expect(DRAWN_OUTSIDE).toEqual({ meetCode: 0, meetScan: 0, networkMe: 24, networkSearch: 1, inboxSegments: 0, inboxRequest: 0, networkAllPeople: 1 });
  });
  it('grow keeps the centre', () => {
    expect(grow({ x: 16, y: 56, width: 358, height: 56 }, 1)).toEqual({ x: 15, y: 55, width: 360, height: 58 });
    expect(grow({ x: 16, y: 56, width: 358, height: 56 }, 0)).toEqual({ x: 16, y: 56, width: 358, height: 56 });
  });
});

/** A card that needs this much; its title and buttons need 108. */
const tall = (all: number, least = 108): CardHeight => ({ all, least });

describe('placeCard', () => {
  // 320x568 on the web (no insets): the card may sit from 8 to 560.
  const area = { top: 8, bottom: 560, left: 16, right: 304 };
  it('goes below the cut-out when it fits', () => {
    expect(placeCard({ x: 16, y: 48, width: 288, height: 72 }, tall(186), area)).toEqual({ top: 48 + 72 + CARD_GAP, side: 'below' });
  });
  it('covers the tab bar whole, or not at all: a card that would reach over it goes to the end', () => {
    // 390x844: the bar starts at 756. The code ends at 520; the card is 236 tall.
    const phone = { top: 8, bottom: 836, tabBar: 756 };
    const hole = { x: 40, y: 200, width: 310, height: 320 };
    expect(placeCard(hole, tall(236), phone)).toEqual({ top: 836 - 236, side: 'below' });
    expect(placeCard(hole, tall(200), phone)).toEqual({ top: 520 + CARD_GAP, side: 'below' });
  });
  it('goes above when only that fits', () => {
    expect(placeCard({ x: 16, y: 372, width: 288, height: 72 }, tall(186), area)).toEqual({ top: 372 - CARD_GAP - 186, side: 'above' });
  });
  it('is centred when there is no cut-out, and never taller than the screen', () => {
    expect(placeCard(null, tall(186), area)).toEqual({ top: (8 + 560 - 186) / 2, side: 'centre' });
    expect(placeCard(null, tall(700), area)).toEqual({ top: 8, side: 'centre', height: 552 });
  });

  // Measured with the text at 200%: the card "Your code" needs 393, its title and buttons 156.
  it('large text: as tall as the room under the cut-out, and off it', () => {
    const hole = { x: 44, y: 24, width: 232, height: 232 };
    expect(placeCard(hole, tall(393, 156), area)).toEqual({ top: 256 + CARD_GAP, side: 'below', height: 560 - 256 - CARD_GAP });
  });
  it('large text: over the cut-out where that is the larger room', () => {
    const you = { x: 88, y: 238, width: 144, height: 144 };
    expect(placeCard(you, tall(465, 156), area)).toEqual({ top: 8, side: 'above', height: 238 - CARD_GAP - 8 });
  });
  it('where not even the title and the buttons fit, it covers as little as it can', () => {
    const hole = { x: 16, y: 100, width: 288, height: 380 };
    expect(placeCard(hole, tall(465, 156), area)).toEqual({ top: 8, side: 'overlap', height: 156 });
  });

  // A phone on its side in a browser, 844x390: the column starts at 182, so the window from there
  // goes from -182 to 662.
  const side = { top: 8, bottom: 382, left: -166, right: 646 };
  it('stands beside the cut-out where a window is wider than high', () => {
    const code = { x: 17, y: 16, width: 254, height: 254 };
    const place = placeCard(code, tall(206), side);
    expect(place).toEqual({ top: 16 + 127 - 103, side: 'beside', left: 17 + 254 + CARD_GAP, width: 358 });
    // The same card at 200%: its words scroll there too.
    expect(placeCard(code, tall(450, 156), side)).toMatchObject({ side: 'beside', top: 8, height: 374 });
  });
  it('on the side with more room', () => {
    const scan = { x: 271, y: 120, width: 192, height: 200 };
    expect(placeCard(scan, tall(206), side)).toMatchObject({ side: 'beside', left: 271 - CARD_GAP - 358, width: 358 });
  });
});

describe('revealDelta: Meet scrolls so the card fits next to its cut-out', () => {
  const area = { top: 8, bottom: 560 };
  // Meet at 320x568 with the frame's sizes, as before brief 11 fitted it (meetLayout.ts): the
  // cases stand for any phone where the code or Scan starts too low. The scroll view starts at
  // 64; the tab bar starts at 476.
  const view = { top: 64, bottom: 476 };
  const card = tall(186);
  const fits = (hole: Rect, delta: number) => {
    const moved = { ...hole, y: hole.y - delta };
    const place = placeCard(moved, card, area);
    return place.height === undefined && moved.y >= view.top && moved.y + moved.height <= view.bottom;
  };
  it('does not scroll when the card fits already', () => {
    expect(revealDelta({ x: 32, y: 136, width: 256, height: 256 }, tall(150), area, view)).toBe(0);
  });
  it('scrolls the code up until the card fits below it (a met account, 320x568)', () => {
    // The code square at 182 (the peeker and title above it): hole 174..430.
    const hole = { x: 32, y: 174, width: 256, height: 256 };
    const delta = revealDelta(hole, card, area, view);
    expect(delta).toBeGreaterThan(0);
    expect(fits(hole, delta)).toBe(true);
  });
  it('brings Scan up from under the tab bar (a new account, 320x568)', () => {
    const hole = { x: 16, y: 562, width: 288, height: 72 };
    const delta = revealDelta(hole, card, area, view);
    expect(fits(hole, delta)).toBe(true);
  });
  it('puts the card above the code when the scroll range leaves no room below (a new account, 320x568)', () => {
    // Measured in Chromium and WebKit: the code's cut-out at 246 with Meet at the top, and
    // Meet can scroll 110px. Below would need 140.
    const hole = { x: 32, y: 246, width: 256, height: 256 };
    const delta = revealDelta(hole, card, area, view, { min: 0, max: 110 });
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThanOrEqual(110);
    expect(fits(hole, delta)).toBe(true);
    expect(placeCard({ ...hole, y: hole.y - delta }, card, area).side).toBe('above');
  });
  it('large text: the code goes to the top, so the card gets all the room there is', () => {
    const hole = { x: 32, y: 112, width: 232, height: 232 };
    expect(revealDelta(hole, tall(393, 156), area, view)).toBe(112 - 64);
    // Meet that cannot scroll that far goes as far as it can.
    expect(revealDelta(hole, tall(393, 156), area, view, { min: -20, max: 30 })).toBe(30);
  });
  it('large text: a cut-out near the foot goes down, and the card over it', () => {
    const hole = { x: 32, y: 300, width: 232, height: 88 };
    expect(revealDelta(hole, tall(465, 156), area, view, { min: -100, max: 0 })).toBe(300 - (476 - 88));
  });
  it('a card beside the cut-out needs no scrolling', () => {
    const hole = { x: 17, y: 72, width: 254, height: 254 };
    expect(revealDelta(hole, tall(206), { top: 8, bottom: 382, left: -166, right: 646 }, { top: 16, bottom: 350 })).toBe(0);
  });
  it('never moves the cut-out above the top of the scroll view', () => {
    const hole = { x: 32, y: 300, width: 256, height: 400 };
    expect(hole.y - revealDelta(hole, card, area, view)).toBe(view.top);
  });
});

describe('scrimPath', () => {
  it('is the plain box without a cut-out', () => {
    expect(scrimPath(390, 844, 0, 0, 0, 0, 24)).toBe('M0 0H390V844H0Z');
  });
  it('adds a rounded rectangle (even-odd) for the cut-out', () => {
    expect(scrimPath(390, 844, 10, 20, 100, 60, 24)).toBe(
      'M0 0H390V844H0ZM34 20H86A24 24 0 0 1 110 44V56A24 24 0 0 1 86 80H34A24 24 0 0 1 10 56V44A24 24 0 0 1 34 20Z',
    );
  });
  it('keeps the radius at most half the side: a 48px cut-out is a circle', () => {
    expect(scrimPath(100, 100, 0, 0, 48, 48, 24)).toContain('A24 24');
    expect(scrimPath(100, 100, 0, 0, 30, 48, 24)).toContain('A15 15');
  });
});

describe('inside', () => {
  it('reads a point in a rectangle, edges included; null is never hit', () => {
    const r = { x: 10, y: 10, width: 20, height: 20 };
    expect([inside(r, 10, 10), inside(r, 30, 30), inside(r, 31, 20), inside(null, 0, 0)]).toEqual([true, true, false, false]);
  });
});

describe('tourKeyAction (web keys)', () => {
  it('Enter Next on the card, Escape ends it, Left Back, Right Next', () => {
    expect(tourKeyAction({ key: 'Enter' }, false)).toBe('next');
    expect(tourKeyAction({ key: 'Escape' }, false)).toBe('skip');
    expect(tourKeyAction({ key: 'ArrowLeft' }, false)).toBe('back');
    expect(tourKeyAction({ key: 'ArrowRight' }, false)).toBe('next');
  });
  it('leaves Enter to a focused button, Shift+Enter, IME and repeats alone', () => {
    expect(tourKeyAction({ key: 'Enter' }, true)).toBeNull();
    expect(tourKeyAction({ key: 'Enter', shiftKey: true }, false)).toBeNull();
    expect(tourKeyAction({ key: 'Enter', isComposing: true }, false)).toBeNull();
    expect(tourKeyAction({ key: 'Enter', keyCode: 229 }, false)).toBeNull();
    expect(tourKeyAction({ key: 'ArrowRight', repeat: true }, false)).toBeNull();
    expect(tourKeyAction({ key: 'ArrowRight', altKey: true }, false)).toBeNull();
  });
  it("blocks Network's search shortcuts under the scrim", () => {
    expect(tourKeyAction({ key: '/' }, false)).toBe('block');
    expect(tourKeyAction({ key: 'k', metaKey: true }, false)).toBe('block');
    expect(tourKeyAction({ key: 'K', ctrlKey: true }, true)).toBe('block');
    expect(tourKeyAction({ key: 'a' }, false)).toBeNull();
  });
});
