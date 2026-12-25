// Finding a person among my own, on the phone: names, tags and my own lines about them. Pure, and
// used by every list of people (People, picking someone to introduce, the search on Network).
import type { NetworkContact } from '@/lib/api.types';
import { formatTag } from '@/lib/tags';

export type Findable = Pick<NetworkContact, 'first_name' | 'tags' | 'note'> & {
  introduced_by_name?: string | null;
  /** What they wrote about themselves, where this phone has read it. */
  sentence?: string | null;
};

/** Where the words were found: the row shows it, so it is clear why somebody is in the list. */
export type FoundIn = 'name' | 'tag' | 'sentence' | 'note' | 'introducer';
export type Found<T> = { person: T; in: FoundIn };

/** "Zoë" and "zoe" are the same word, and so are "react-native" and "React native". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, (marks) => marks.replace(/[\u0300-\u036f]/g, ''))
    .toLowerCase()
    .replace(/[-_]+/g, ' ');
}

const SPACE = /\s+/;
const wordsOf = (text: string) => fold(text).split(/[^\p{L}\p{N}\p{M}+#.]+/u).filter(Boolean);

const askedFor = (query: string) => fold(query).trim().split(SPACE).filter(Boolean);

/** Every word asked for starts one of these words. */
const startsAll = (asked: readonly string[], text: string) => {
  const words = wordsOf(text);
  return asked.every((a) => words.some((w) => w.startsWith(a)));
};

/** A word of `query` starts a word of `text`: this is part of why somebody was found. */
export function touches(text: string, query: string): boolean {
  return askedFor(query).some((word) => startsAll([word], text));
}

/**
 * The people who match every word of `query`, those found by name first, then by tag, by their
 * sentence, by my line, each group in the order given. Words may come from different places ("sam figma").
 * An empty query gives everybody.
 */
export function searchPeople<T extends Findable>(people: readonly T[], query: string): Found<T>[] {
  const asked = askedFor(query);
  if (asked.length === 0) return people.map((person) => ({ person, in: 'name' }));
  const groups: Record<FoundIn, Found<T>[]> = { name: [], tag: [], sentence: [], note: [], introducer: [] };
  const inside: Found<T>[] = [];
  const whole = asked.join(' ');
  for (const person of people) {
    const name = fold(person.first_name);
    const tags = person.tags.map(formatTag).join(' ');
    const sentence = person.sentence ?? '';
    const note = person.note ?? '';
    const by = person.introduced_by_name ?? '';
    if (name.startsWith(whole) || startsAll(asked, person.first_name)) groups.name.push({ person, in: 'name' });
    else if (name.includes(whole)) inside.push({ person, in: 'name' });
    else if (startsAll(asked, `${person.first_name} ${tags}`)) groups.tag.push({ person, in: 'tag' });
    else if (sentence && startsAll(asked, `${person.first_name} ${tags} ${sentence}`)) groups.sentence.push({ person, in: 'sentence' });
    else if (startsAll(asked, `${person.first_name} ${tags} ${sentence} ${note}`)) groups.note.push({ person, in: 'note' });
    else if (startsAll(asked, `${person.first_name} ${tags} ${sentence} ${note} ${by}`)) groups.introducer.push({ person, in: 'introducer' });
  }
  return [...groups.name, ...inside, ...groups.tag, ...groups.sentence, ...groups.note, ...groups.introducer];
}

const EXCERPT = 60;

/** My line, or their sentence, cut so the words asked for show: "…keeps bees on her roof and knows who fixes". */
export function excerpt(note: string, query: string): string {
  const asked = askedFor(query);
  const starts = [...note.matchAll(/[\p{L}\p{N}\p{M}+#.]+/gu)];
  const hit = starts.find((m) => asked.some((a) => fold(m[0]).startsWith(a)));
  if (!hit || hit.index < EXCERPT / 2) return note;
  // Back to the start of a word, a few words before the match.
  const from = starts.filter((m) => m.index <= hit.index - EXCERPT / 4).pop()?.index ?? 0;
  return from === 0 ? note : `…${note.slice(from)}`;
}
