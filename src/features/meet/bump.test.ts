import { describe, expect, it, vi } from 'vitest';

// bump.ts reads Platform; the tests run in Node with no React Native. expo-sensors is loaded
// with a guarded require, which fails here, as it would in a build without the native module.
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
}));
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const bump = await import('./bump');

const G = 1; // a phone at rest reads about 1 g

describe('the bump detector', () => {
  it('never fires on the first sample', () => {
    const detect = bump.createDetector(0.5);
    expect(detect(0, 0, 5)).toBe(false);
  });
  it('fires when the magnitude jumps by the threshold from one sample to the next', () => {
    const detect = bump.createDetector(0.5);
    expect(detect(0, 0, G)).toBe(false);
    expect(detect(0, 0, G + 0.49)).toBe(false);
    expect(detect(0, 0, G + 0.49 + 0.5)).toBe(true);
  });
  it('fires on a drop as well as a rise', () => {
    const detect = bump.createDetector(0.5);
    detect(0, 0, 2);
    expect(detect(0, 0, 1.4)).toBe(true);
  });
  it('reads the magnitude, whatever way the phone is held', () => {
    const detect = bump.createDetector(0.5);
    detect(0, 0, G);
    expect(detect(G, 0, 0)).toBe(false); // turned on its side: same magnitude
    expect(detect(0.6, 0.8, 0)).toBe(false); // tilted: still 1 g
    expect(detect(0.6, 0.8, 1.2)).toBe(true); // |a| = 1.56 g: a jump of 0.56
  });
  it('ignores a slow change (walking) that never jumps in one sample', () => {
    const detect = bump.createDetector(0.5);
    let fired = false;
    for (let i = 0; i <= 100; i += 1) fired = detect(0, 0, G + i * 0.02) || fired;
    expect(fired).toBe(false);
  });
});

describe('a bump reply', () => {
  const contact = { id: 'p', first_name: 'Priya', avatar: 2, bio: null, tags: [], connected_at: '2026-12-06' };
  it('keeps waiting on `waiting`', () => {
    expect(bump.bumpMatch({ outcome: 'waiting' })).toBeNull();
  });
  it('shows any other outcome, as a scan would', () => {
    for (const outcome of ['connected', 'upgraded', 'reconnected', 'already'] as const) {
      expect(bump.bumpMatch({ outcome, contact })).toEqual({ outcome, contact });
    }
  });
  it('says "Too many bumps" only for rate_limited; any other error is a miss', () => {
    expect(bump.bumpErrorStage('rate_limited')).toBe('limited');
    expect(bump.bumpErrorStage('network')).toBe('miss');
    expect(bump.bumpErrorStage('unknown')).toBe('miss');
  });
});

describe('bump availability', () => {
  it('stays hidden without the sensor module or a threshold', async () => {
    expect(bump.Accelerometer).toBeNull();
    await expect(bump.bumpAvailable()).resolves.toBe(false);
  });
  it('has the simulator aid off outside development', () => {
    expect(bump.BUMP_SIM).toBe(false);
  });
});

describe('bump timing', () => {
  it('polls only inside the 3 s find window, in order', () => {
    expect([...bump.POLL_MS].sort((a, b) => a - b)).toEqual(bump.POLL_MS);
    expect(Math.max(...bump.POLL_MS)).toBeLessThan(bump.FIND_MS);
  });
  it('listens only after the arming haptic, and well inside the armed time', () => {
    expect(bump.LISTEN_DELAY_MS).toBeGreaterThan(0);
    expect(bump.LISTEN_DELAY_MS).toBeLessThan(bump.ARM_MS);
  });
});
