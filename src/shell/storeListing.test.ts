import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const store = path.resolve(__dirname, '../../store');
const read = (file: string) => readFileSync(path.join(store, file), 'utf8').replace(/\n$/, '');

/** The most characters each store takes (App Store Connect and Play Console, December 2026). */
const LIMITS: Record<string, number> = {
  'apple/name.txt': 30,
  'apple/subtitle.txt': 30,
  'apple/promotional_text.txt': 170,
  'apple/keywords.txt': 100,
  'apple/description.txt': 4000,
  'apple/release_notes.txt': 4000,
  'play/title.txt': 30,
  'play/short_description.txt': 80,
  'play/full_description.txt': 4000,
  'play/release_notes.txt': 500,
};
const BANNED = /verified|trusted|secure|proves|friends|followers|profile|declined|rejected|expired|vouch|streak|[–—!]/i;

describe('the store listings (store/)', () => {
  it('have every text, and no other', () => {
    const files = ['apple', 'play'].flatMap((dir) => readdirSync(path.join(store, dir)).map((file) => `${dir}/${file}`));
    expect(files.sort()).toEqual(Object.keys(LIMITS).sort());
  });

  it.each(Object.entries(LIMITS))('%s fits in %i characters and uses our words', (file, limit) => {
    const text = read(file);
    expect(text.trim()).toBe(text);
    expect(text.length).toBeGreaterThan(0);
    expect(text.length).toBeLessThanOrEqual(limit);
    expect(text.match(BANNED)?.[0]).toBeUndefined();
  });

  it('keep the keywords apart from the words Apple already reads in the name and subtitle', () => {
    const shown = `${read('apple/name.txt')} ${read('apple/subtitle.txt')}`.toLowerCase().split(/[^a-z]+/);
    const keywords = read('apple/keywords.txt').split(',');
    expect(new Set(keywords).size).toBe(keywords.length);
    expect(keywords.filter((word) => shown.includes(word) || /\s/.test(word))).toEqual([]);
  });

  it('do not offer the bump on Android, where it does not exist', () => {
    for (const file of ['play/full_description.txt', 'play/release_notes.txt']) expect(read(file)).not.toMatch(/bump/i);
  });
});
