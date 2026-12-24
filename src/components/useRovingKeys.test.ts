import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));

const { rovingStep } = await import('./useRovingKeys');

describe('the arrow keys of a radio group', () => {
  const keys = ['a', 'b', 'c'] as const;
  it.each([
    ['a', 'ArrowDown', 'b'],
    ['a', 'ArrowRight', 'b'],
    ['b', 'ArrowUp', 'a'],
    ['c', 'ArrowDown', 'a'],
    ['a', 'ArrowLeft', 'c'],
  ] as const)('%s, %s: %s', (from, key, to) => expect(rovingStep(keys, from, key)).toBe(to));

  it('leaves every other key alone', () => {
    expect(rovingStep(keys, 'a', 'Tab')).toBeNull();
    expect(rovingStep(keys, 'a', 'Enter')).toBeNull();
  });

  it('one item stays where it is', () => expect(rovingStep(['a'], 'a', 'ArrowDown')).toBe('a'));
});
