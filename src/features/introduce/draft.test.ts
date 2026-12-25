import { beforeEach, describe, expect, it, vi } from 'vitest';

import { draftStore, lineIn, refusedIn, refuseLines, writeLine } from './draft';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

const asked = [
  { id: 'ben', text: 'ask maya' },
  { id: 'maya', text: 'You both sing' },
];

describe('the lines while they are written', () => {
  beforeEach(() => {
    draftStore.set(null);
    for (const line of asked) writeLine('ben', 'maya', line.id, line.text);
  });

  it('belong to one pair, whoever came first', () => {
    expect(lineIn(draftStore.get(), 'maya', 'ben', 'ben')).toBe('ask maya');
    expect(lineIn(draftStore.get(), 'ben', 'sam', 'ben')).toBe('');
    writeLine('ben', 'sam', 'ben', 'Hi');
    expect(lineIn(draftStore.get(), 'ben', 'maya', 'ben')).toBe('');
  });

  it('keep what the server refused until one of them changes', () => {
    refuseLines('ben', 'maya', asked, 'names_the_other');
    expect(refusedIn(draftStore.get(), 'maya', 'ben')).toBe('names_the_other');
    expect(refusedIn(draftStore.get(), 'ben', 'sam')).toBeNull();
    writeLine('ben', 'maya', 'ben', 'You both sing');
    expect(refusedIn(draftStore.get(), 'ben', 'maya')).toBeNull();
  });

  it('are not blamed for words that changed while the call was on its way', () => {
    writeLine('ben', 'maya', 'ben', 'You both sing');
    refuseLines('ben', 'maya', asked, 'names_the_other');
    expect(refusedIn(draftStore.get(), 'ben', 'maya')).toBeNull();
  });
});
