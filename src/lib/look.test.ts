import { describe, expect, it } from 'vitest';

import { colorTokens } from '../theme/tokens.extended';
import { wears } from '../../assets/monsters/wears';
import { lookFromId, lookOf, lookWords, MONSTERS, monsterOf, monsterWords, nextLook, THINGS, thingOf, thingWords } from './look';

const looks = Array.from({ length: MONSTERS * THINGS }, (_, look) => look);

describe('a look', () => {
  it('is a monster and a thing in one number; below 8 the bare monster', () => {
    for (const look of looks) expect(lookOf(monsterOf(look), thingOf(look))).toBe(look);
    expect([lookOf(7, 0), lookOf(0, 1), lookOf(7, 9)]).toEqual([7, 8, 79]);
  });

  it('never breaks on bad data', () => {
    for (const bad of [80, -1, 1e9, 2.7, NaN]) {
      expect(looks).toContain(lookOf(monsterOf(bad), thingOf(bad)));
      expect(lookWords(bad)).not.toContain('undefined');
    }
  });

  it('"Another monster" changes the monster every time, and goes through all 80 before one comes back', () => {
    const seen = [0];
    while (seen.length < looks.length) {
      const next = nextLook(seen.at(-1)!);
      expect(monsterOf(next)).not.toBe(monsterOf(seen.at(-1)!));
      seen.push(next);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(looks);
    expect(nextLook(seen.at(-1)!)).toBe(0);
  });

  it('a new person has something on, the same for one id, and near ids do not look alike', () => {
    expect(lookFromId('8c1f')).toBe(lookFromId('8c1f'));
    expect(thingOf(lookFromId(undefined))).toBeGreaterThan(0);
    const given = Array.from({ length: 720 }, (_, n) => lookFromId(`7a0c3f0e-6d3b-4c43-9a1e-${String(n).padStart(12, '0')}`));
    expect(given.every((look) => thingOf(look) > 0)).toBe(true);
    // 72 looks for 720 people: every one is given, and none to a crowd.
    const counts = looks.map((look) => given.filter((g) => g === look).length);
    expect(counts.slice(MONSTERS).every((n) => n > 0 && n < 30)).toBe(true);
  });
});

describe('in words', () => {
  it('every look has words of its own', () => {
    expect(new Set(looks.map(lookWords)).size).toBe(looks.length);
    expect(lookWords(lookOf(3, 0))).toBe('Green, three eyes, two little fangs');
    expect(lookWords(lookOf(3, 2))).toBe('Green, three eyes, two little fangs, in a beanie');
    expect(monsterWords(lookOf(3, 2))).toBe(monsterWords(3));
  });
});

describe('the drawings', () => {
  it('are in the order of the names', () => {
    expect(wears.map((wear) => wear.key)).toEqual(Array.from({ length: THINGS }, (_, thing) => thingWords(thing).toLowerCase()));
  });

  it('keep to colours that are the same by day and by night, as the monsters are', () => {
    const inks = wears.flatMap((wear) =>
      [wear.marks, ...Object.values(wear.on ?? {}).map((own) => own.marks ?? [])].flat().flatMap((mark) => [mark.fill, mark.ink ?? 'onPlate']),
    );
    for (const ink of new Set(inks)) if (ink) expect(colorTokens.dark[ink], ink).toBe(colorTokens.light[ink]);
  });

  it('are still whole below 32px, without their finest lines', () => {
    for (const wear of wears.slice(1)) expect(wear.marks.some((mark) => !mark.fine), wear.key).toBe(true);
  });
});
