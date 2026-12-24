import { describe, expect, it } from 'vitest';

import { LOCK_AFTER_MS, lockCopy, lockNext, startState } from './model';

const open = startState(false);

describe('App lock', () => {
  it('is locked when the app starts, and only when it is on', () => {
    expect(startState(true).phase).toBe('locked');
    expect(startState(false).phase).toBe('open');
  });

  it('covers the app as it leaves the front, before the picture for the app switcher', () => {
    const away = lockNext(open, true, false, 1000);
    expect(away).toEqual({ phase: 'covered', leftAt: 1000 });
    // iOS says inactive, then background: the first of the two counts.
    expect(lockNext(away, true, false, 5000)).toBe(away);
  });

  it('opens again after a short look elsewhere, and locks after a minute', () => {
    const away = lockNext(open, true, false, 1000);
    expect(lockNext(away, true, true, 1000 + LOCK_AFTER_MS - 1).phase).toBe('open');
    expect(lockNext(away, true, true, 1000 + LOCK_AFTER_MS).phase).toBe('locked');
  });

  it('locks when the clock was set back meanwhile', () => {
    expect(lockNext({ phase: 'covered', leftAt: 5000 }, true, true, 1000).phase).toBe('locked');
  });

  it('stays locked through leaving and coming back: only the unlock opens it', () => {
    const locked = startState(true);
    expect(lockNext(locked, true, false, 1)).toBe(locked);
    expect(lockNext(locked, true, true, 2)).toBe(locked);
  });

  it('does nothing while it is off, and opens at once when it is turned off', () => {
    expect(lockNext(open, false, false, 1)).toBe(open);
    expect(lockNext(open, false, true, 9e9)).toBe(open);
    expect(lockNext(startState(true), false, true, 1).phase).toBe('open');
  });

  it('names the way this phone unlocks', () => {
    expect(lockCopy.sub('ios', 'face')).toBe('Open meshfolk with Face ID');
    expect(lockCopy.sub('android', 'finger')).toBe('Open meshfolk with your fingerprint');
    expect(lockCopy.sub('ios', 'code')).toBe("Open meshfolk with your phone's code");
  });
});
