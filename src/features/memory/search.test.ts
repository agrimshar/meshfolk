import { describe, expect, it } from 'vitest';

import { excerpt, searchPeople, touches } from './search';

const person = (first_name: string, tags: string[] = [], note: string | null = null, introduced_by_name: string | null = null) => ({
  first_name,
  tags,
  note,
  introduced_by_name,
});
const people = [
  person('Isabel', ['react-native']),
  person('Sam', ['product-design', 'figma'], 'Design Night, by the coffee. Keeps bees.'),
  person('Zoë', ['fundraising']),
  person('Noor', [], 'Sat next to Sam at the market'),
  person('Priya', ['angel-investing'], null, 'Sam'),
  person('Jean-Luc', ['c++']),
];
const find = (query: string) => searchPeople(people, query).map((f) => `${f.person.first_name} ${f.in}`);

describe('searchPeople', () => {
  it('gives names first, then tags, then my notes, then who introduced us', () => {
    expect(find('sam')).toEqual(['Sam name', 'Noor note', 'Priya introducer']);
    expect(find('design')).toEqual(['Sam tag']);
    expect(find('sa')).toEqual(['Sam name', 'Isabel name', 'Noor note', 'Priya introducer']);
  });
  it('reads accents, capitals and hyphens as people type them', () => {
    expect(find('zoe')).toEqual(['Zoë name']);
    expect(find('ZOË')).toEqual(['Zoë name']);
    expect(find('react native')).toEqual(['Isabel tag']);
    expect(find('jean luc')).toEqual(['Jean-Luc name']);
    expect(find('c++')).toEqual(['Jean-Luc tag']);
  });
  it('needs every word, wherever each one stands', () => {
    expect(find('sam figma')).toEqual(['Sam tag']);
    expect(find('figma bees')).toEqual(['Sam note']);
    expect(find('figma market')).toEqual([]);
  });
  it('finds the start of a word in notes, never its middle', () => {
    expect(find('mark')).toEqual(['Noor note']);
    expect(find('arket')).toEqual([]);
  });
  it('reads what they wrote about themselves, where it is known, after their tags', () => {
    const lee = { ...person('Lee', ['bikes']), sentence: 'I build cargo bikes and teach welding' };
    expect(searchPeople([{ ...person('Ana'), sentence: null }, lee, person('Kim', ['welding'])], 'weld').map((f) => `${f.person.first_name} ${f.in}`)).toEqual(['Kim tag', 'Lee sentence']);
    expect(searchPeople([lee], 'lee cargo')[0]?.in).toBe('sentence');
  });
  it('gives everybody for no words', () => expect(searchPeople(people, '  ')).toHaveLength(6));
  it('keeps marks of other scripts', () => {
    expect(searchPeople([person('क्षितिज', ['वेब-विकास'])], 'विकास')).toHaveLength(1);
  });
});

describe('excerpt', () => {
  const note = 'We sat by the window for an hour and talked about her roof, where she keeps bees and repairs old radios.';
  it('starts near the words that matched', () => {
    expect(excerpt(note, 'radio')).toBe('…and repairs old radios.');
    expect(excerpt(note, 'window')).toBe(note);
    expect(excerpt('Bees', 'bees')).toBe('Bees');
  });
});

it('touches: any one word of the search', () => {
  expect(touches('Product design', 'sam des')).toBe(true);
  expect(touches('Figma', 'sam des')).toBe(false);
});
