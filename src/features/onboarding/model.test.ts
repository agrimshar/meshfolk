import { describe, expect, it } from 'vitest';

import { joinNames } from '@/lib/format';
import { cleanTags } from '@/lib/tags';

import {
  aboutMayOpen,
  draftSentence,
  draftTags,
  EMPTY_DRAFT,
  faceOf,
  FACES,
  MAX_SENTENCE,
  moreTags,
  onboardingCopy,
  sentenceFromPicks,
  togglePick,
  TOPICS,
} from './model';

describe('topics write the sentence', () => {
  it('in the order they were tapped, as a person would say it', () => {
    expect(sentenceFromPicks(['cooking'])).toBe('Come to me for cooking.');
    expect(sentenceFromPicks(['cooking', 'fixing-things'])).toBe('Come to me for cooking and fixing things.');
    expect(sentenceFromPicks(['music', 'travel', 'design'])).toBe('Come to me for music, travel and design.');
    expect(sentenceFromPicks([])).toBe('');
    expect(joinNames(['a', 'b'])).toBe('a and b');
  });
  it('fit the sentence even when all are tapped, and are tags as they are stored', () => {
    expect(sentenceFromPicks(TOPICS).length).toBeLessThanOrEqual(MAX_SENTENCE);
    expect(cleanTags(TOPICS)).toEqual([...TOPICS]);
  });
  it('give way to the person\'s own words, and come back when those are rubbed out', () => {
    expect(draftSentence({ sentence: 'I know bakers.', picks: ['cooking'] })).toBe('I know bakers.');
    expect(draftSentence({ sentence: '  ', picks: ['cooking'] })).toBe('Come to me for cooking.');
  });
  it('come and go with a tap', () => {
    expect(togglePick(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePick(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('the tags', () => {
  const draft = { ...EMPTY_DRAFT, picks: ['cooking'] };

  it('start with the topics, then what the words say', () => {
    expect(draftTags(draft, 'I know bakers', null, ['baking']).tags).toEqual(['cooking', 'baking']);
    expect(draftTags(draft, 'I know bakers', ['bread', 'cooking'], ['baking']).tags).toEqual(['cooking', 'bread']);
  });
  it('are drafted again when a topic changes, but never over the person\'s own list', () => {
    const first = draftTags(draft, 'Come to me for cooking.', null, []);
    const kept = { ...draft, ...first, tags: ['cooking', 'bread'], tagsEdited: true };
    expect(draftTags(kept, 'Come to me for cooking.', ['x'], ['y']).tags).toEqual(['cooking', 'bread']);
    const more = { ...kept, picks: ['cooking', 'music'] };
    expect(draftTags(more, 'Come to me for cooking and music.', null, []).tags).toEqual(['cooking', 'music']);
  });
  it('one tap away: what the words suggest first, topics while the list is short', () => {
    expect(moreTags(['cooking'], ['bread', 'cooking'], ['baking', 'bread'])).toEqual(['bread', 'baking']);
    expect(moreTags(['cooking'], null, [])).toEqual(['hiring', 'design', 'coding', 'writing', 'travel']);
    expect(moreTags(['a', 'b', 'c'], null, [])).toEqual([]);
  });
});

describe('the monster', () => {
  it('stays the same for one account and is one of the eight', () => {
    expect(faceOf('8c1f')).toBe(faceOf('8c1f'));
    for (const id of ['a', 'b', '8c1f-22', undefined]) expect(faceOf(id)).toBeLessThan(FACES);
    expect(onboardingCopy.name.face(3)).toBe('Another monster. This is 3 of 8');
    // Someone who says the words on the button must hit it.
    expect(onboardingCopy.name.face(3).startsWith(onboardingCopy.name.changeFace)).toBe(true);
  });
});

describe('when the steps after the name come up', () => {
  const now = 10_000_000;
  it('on a tab as it starts, once nobody waits for an answer', () => {
    expect(aboutMayOpen('/network', null, now)).toBe(true);
    for (const path of ['/chat/x', '/meet/scan', '/c/abc', '/sentence', '/settings']) expect(aboutMayOpen(path, null, now)).toBe(false);
  });
  it('not between a scanned code and Connect, nor in the minutes after', () => {
    expect(aboutMayOpen('/meet', { askedAt: null }, now)).toBe(false);
    expect(aboutMayOpen('/meet', { askedAt: now - 60_000 }, now)).toBe(false);
    expect(aboutMayOpen('/meet', { askedAt: now - 11 * 60_000 }, now)).toBe(true);
  });
});
