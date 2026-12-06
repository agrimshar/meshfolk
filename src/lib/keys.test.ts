import { describe, expect, it } from 'vitest';

import { isComposingKey, isSendEnter } from './keys';

describe('isSendEnter', () => {
  it.each([
    ['Enter', { key: 'Enter', keyCode: 13 }, true],
    ['Enter from a synthetic event (no keyCode)', { key: 'Enter' }, true],
    ['Shift+Enter makes a new line', { key: 'Enter', shiftKey: true, keyCode: 13 }, false],
    ['Enter while an IME composes (Chrome, Firefox)', { key: 'Enter', isComposing: true, keyCode: 229 }, false],
    ['the Enter that confirms IME characters (Safari: keyCode 229 only)', { key: 'Enter', isComposing: false, keyCode: 229 }, false],
    ['another key', { key: 'a', keyCode: 65 }, false],
  ])('%s', (_name, event, expected) => {
    expect(isSendEnter(event)).toBe(expected);
  });
});

describe('isComposingKey', () => {
  it('reads isComposing or keyCode 229', () => {
    expect(isComposingKey({ key: 'a', isComposing: true })).toBe(true);
    expect(isComposingKey({ key: 'Process', keyCode: 229 })).toBe(true);
    expect(isComposingKey({ key: 'Enter', keyCode: 13 })).toBe(false);
  });
});
