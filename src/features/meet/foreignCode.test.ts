import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createForeignWatch, FOREIGN_AFTER_MS, FOREIGN_GONE_MS } from './foreignCode';

beforeEach(() => vi.useFakeTimers({ now: 0 }));
afterEach(() => vi.useRealTimers());

function camera() {
  const said: boolean[] = [];
  const watch = createForeignWatch((inView) => said.push(inView));
  /** The code stays in the picture for `ms`. */
  const look = (ms: number, every = 100) => {
    for (let at = 0; at <= ms; at += every) {
      watch.saw(Date.now());
      if (at + every <= ms) vi.advanceTimersByTime(every);
    }
  };
  return { said, watch, look };
}

describe('a code that is not ours', () => {
  it('says nothing about one that passes through', () => {
    const { said, look } = camera();
    look(FOREIGN_AFTER_MS - 200);
    vi.advanceTimersByTime(FOREIGN_GONE_MS);
    look(FOREIGN_AFTER_MS - 200);
    expect(said).toEqual([]);
  });
  it('says so once when it stays, and takes it back when it is gone', () => {
    const { said, look } = camera();
    look(FOREIGN_AFTER_MS * 3);
    expect(said).toEqual([true]);
    vi.advanceTimersByTime(FOREIGN_GONE_MS);
    expect(said).toEqual([true, false]);
  });
  it('a picture without it in between is no reason to take it back', () => {
    const { said, look } = camera();
    look(FOREIGN_AFTER_MS * 2, FOREIGN_GONE_MS - 100);
    expect(said).toEqual([true]);
  });
  it('one of ours takes it back at once', () => {
    const { said, watch, look } = camera();
    look(FOREIGN_AFTER_MS * 2);
    watch.clear();
    expect(said).toEqual([true, false]);
    vi.advanceTimersByTime(FOREIGN_GONE_MS);
    expect(said).toEqual([true, false]);
  });
});
