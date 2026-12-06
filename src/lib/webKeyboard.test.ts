import { describe, expect, it } from 'vitest';

import {
  isTextEntry,
  keyboardOverlap,
  pageFit,
  publishWebKeyboard,
  stillEditing,
  subscribeWebKeyboard,
  webKeyboardOverlap,
} from './webKeyboard';

// Measured in Safari on iOS 26.5, iPhone 17 Pro (402 wide), the bottom toolbar showing:
// the layout viewport (documentElement.clientHeight, 100dvh) is 714 with and without the
// keyboard; with the keyboard the visual viewport is 377 tall, its foot at the top of
// Safari's floating address pill (the pill, the form bar and the keyboard are below it).
const page = { editing: true, layoutHeight: 714, viewportHeight: 714, scale: 1 };
const still = { scrollX: 0, scrollY: 0 };

describe('keyboardOverlap', () => {
  it('no keyboard: 0', () => {
    expect(keyboardOverlap(page)).toBe(0);
  });
  it('iOS 26 Safari with the keyboard up: the keyboard and the two bars cover 337', () => {
    expect(keyboardOverlap({ ...page, viewportHeight: 377 })).toBe(337);
  });
  it('a hardware keyboard: Safari shows only its form bar and pill, below the page (712 of 714): 0', () => {
    expect(keyboardOverlap({ ...page, viewportHeight: 712 })).toBe(0);
  });
  it('Chrome on Android (resizes-content): the layout viewport shrinks with it, nothing to fit', () => {
    expect(keyboardOverlap({ ...page, layoutHeight: 508, viewportHeight: 508 })).toBe(0);
  });
  it('no text field has focus: 0', () => {
    expect(keyboardOverlap({ ...page, editing: false, viewportHeight: 377 })).toBe(0);
  });
  it('pinch zoom: 0', () => {
    expect(keyboardOverlap({ ...page, viewportHeight: 357, scale: 2 })).toBe(0);
  });
  it('a browser bar is not a keyboard', () => {
    expect(keyboardOverlap({ ...page, viewportHeight: 660 })).toBe(0);
  });
  it('rounds Safari fractions', () => {
    expect(keyboardOverlap({ ...page, viewportHeight: 376.6 })).toBe(337);
  });
});

describe('pageFit', () => {
  it('Email sign-in (the field near the top, Safari did not scroll): the page becomes 377 tall', () => {
    expect(pageFit({ ...page, ...still, viewportHeight: 377 })).toEqual({ overlap: 337, height: '377px', scrollToTop: false });
  });
  it('chat: Safari scrolled the page 337 to show the composer (innerHeight 377, offsetTop 337): fit and scroll back', () => {
    // brief 02's innerHeight - height - offsetTop gave 377 - 377 - 337: no inset, the header out of view.
    expect(pageFit({ ...page, viewportHeight: 377, scrollX: 0, scrollY: 337 })).toEqual({ overlap: 337, height: '377px', scrollToTop: true });
  });
  it('a field in a popup: Safari scrolled 157 (innerHeight 557): fit and scroll back', () => {
    // brief 02's formula gave 557 - 377 - 157 = 23, under the minimum: no inset.
    expect(pageFit({ ...page, viewportHeight: 377, scrollX: 0, scrollY: 157 })).toEqual({ overlap: 337, height: '377px', scrollToTop: true });
  });
  it('the keyboard went down: the stylesheet height again, no scroll', () => {
    expect(pageFit({ ...page, ...still })).toEqual({ overlap: 0, height: '', scrollToTop: false });
  });
  it('focus left the field while the keyboard was still up: the stylesheet height again', () => {
    expect(pageFit({ ...page, ...still, editing: false, viewportHeight: 377 })).toEqual({ overlap: 0, height: '', scrollToTop: false });
  });
  it('pinch zoom with the keyboard up: the page is left alone, also its scroll', () => {
    expect(pageFit({ ...page, viewportHeight: 188, scale: 2, scrollX: 40, scrollY: 300 })).toEqual({ overlap: 0, height: '', scrollToTop: false });
  });
  it('desktop: no on-screen keyboard, nothing to fit', () => {
    expect(pageFit({ ...page, ...still, layoutHeight: 900, viewportHeight: 900 })).toEqual({ overlap: 0, height: '', scrollToTop: false });
  });
});

describe('stillEditing', () => {
  it('a text field has focus', () => {
    expect(stillEditing('text', false)).toBe(true);
    expect(stillEditing('text', true)).toBe(true);
  });
  it('a tap on Send moved focus from the composer to the button while the page was fitted: keep the fit', () => {
    expect(stillEditing('control', true)).toBe(true);
  });
  it('a control with focus and no keyboard before: nothing to keep', () => {
    expect(stillEditing('control', false)).toBe(false);
  });
  it("Safari's Done, or a tap beside the field: focus on the body ends it", () => {
    expect(stillEditing('none', true)).toBe(false);
  });
});

describe('isTextEntry', () => {
  it('inputs, text areas and editable elements raise a keyboard', () => {
    expect(isTextEntry({ tagName: 'INPUT' })).toBe(true);
    expect(isTextEntry({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTextEntry({ tagName: 'DIV', isContentEditable: true })).toBe(true);
  });
  it('buttons, the popup card and nothing do not', () => {
    expect(isTextEntry({ tagName: 'BUTTON' })).toBe(false);
    expect(isTextEntry({ tagName: 'DIV', isContentEditable: false })).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});

describe('the web keyboard store', () => {
  it('tells listeners about a change once, and not about the same value', () => {
    let calls = 0;
    const off = subscribeWebKeyboard(() => {
      calls += 1;
    });
    publishWebKeyboard(337);
    publishWebKeyboard(337);
    expect(webKeyboardOverlap()).toBe(337);
    publishWebKeyboard(0);
    expect(calls).toBe(2);
    off();
    publishWebKeyboard(337);
    expect(calls).toBe(2);
    publishWebKeyboard(0);
    expect(webKeyboardOverlap()).toBe(0);
  });
});
