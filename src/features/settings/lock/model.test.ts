import { describe, expect, it } from 'vitest';

import { LOCK_AFTER_MS, lockCopy, lockNext, startState, type LockState } from './model';

const open = startState(false);
/** Both clocks, `ms` after the start: nobody touched the time of day. */
const at = (ms: number) => ({ wall: 1_800_000_000_000 + ms, run: ms });

describe('App lock', () => {
  it('is locked when the app starts, and only when it is on', () => {
    expect(startState(true).phase).toBe('locked');
    expect(startState(false).phase).toBe('open');
  });

  it('covers the app as it leaves the front, before the picture for the app switcher', () => {
    const away = lockNext(open, true, false, at(1000));
    expect(away).toEqual({ phase: 'covered', left: at(1000) });
    // iOS says inactive, then background: the first of the two counts.
    expect(lockNext(away, true, false, at(5000))).toBe(away);
  });

  it('opens again after a short look elsewhere, and locks after a minute', () => {
    const away = lockNext(open, true, false, at(1000));
    expect(lockNext(away, true, true, at(1000 + LOCK_AFTER_MS - 1)).phase).toBe('open');
    expect(lockNext(away, true, true, at(1000 + LOCK_AFTER_MS)).phase).toBe('locked');
  });

  it('locks when the time was set back meanwhile, however little is left to see of it', () => {
    const away: LockState = { phase: 'covered', left: at(5000) };
    const back = (wall: number, run: number) => lockNext(away, true, true, { wall: at(5000).wall + wall, run: 5000 + run }).phase;
    expect(back(-4000, 1000)).toBe('locked');
    // Ten minutes gone, and the time set back to half a minute after the person left.
    expect(back(30_000, 600_000)).toBe('locked');
    expect(back(10_000, 40_000)).toBe('locked');
    // The network moved the time by a second: nobody did anything.
    expect(back(9_000, 10_000)).toBe('open');
  });

  it('counts the time a phone slept, when its second clock stood still', () => {
    const away: LockState = { phase: 'covered', left: at(0) };
    expect(lockNext(away, true, true, { wall: at(600_000).wall, run: 4000 }).phase).toBe('locked');
    expect(lockNext(away, true, true, { wall: at(30_000).wall, run: 4000 }).phase).toBe('open');
  });

  it('stays locked through leaving and coming back: only the unlock opens it', () => {
    const locked = startState(true);
    expect(lockNext(locked, true, false, at(1))).toBe(locked);
    expect(lockNext(locked, true, true, at(2))).toBe(locked);
  });

  it('does nothing while it is off, and opens at once when it is turned off', () => {
    expect(lockNext(open, false, false, at(1))).toBe(open);
    expect(lockNext(open, false, true, at(9e9))).toBe(open);
    expect(lockNext(startState(true), false, true, at(1)).phase).toBe('open');
  });

  it('names the way this phone unlocks', () => {
    expect(lockCopy.sub('ios', 'face')).toBe('Open meshfolk with Face ID');
    expect(lockCopy.sub('android', 'finger')).toBe('Open meshfolk with your fingerprint');
    expect(lockCopy.sub('ios', 'code')).toBe("Open meshfolk with your phone's code");
    expect(lockCopy.noScreenshots(lockCopy.sub('android', 'face'))).toBe('Open meshfolk with your face. Screenshots are off while it is on.');
  });
});
