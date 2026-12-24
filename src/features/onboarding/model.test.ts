import { describe, expect, it } from 'vitest';

import { joinNames } from '@/lib/format';
import { lookOf, lookWords } from '@/lib/look';
import { cleanTags } from '@/lib/tags';

import {
  aboutMayOpen,
  askAboutAgain,
  draftSentence,
  draftTags,
  EMPTY_DRAFT,
  laterAgain,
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
  it('is spoken as what it looks like, after the words on its button', () => {
    const spoken = onboardingCopy.name.face(lookWords(lookOf(3, 2)));
    expect(spoken).toBe('Another monster. Now: Green, three eyes, two little fangs, in a beanie');
    // Someone who says the words on the button must hit it.
    expect(spoken.startsWith(onboardingCopy.name.changeFace)).toBe(true);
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

describe('someone who joined to connect', () => {
  it('is asked only once they have: a tab never opens a form in place of my code', () => {
    for (const path of ['/network', '/meet', '/inbox']) expect(aboutMayOpen(path, null, 10_000_000, false)).toBe(false);
    expect(aboutMayOpen('/meet', null, 10_000_000, true)).toBe(true);
  });
});

describe('after "Later" it is asked once more, another day', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
  const later = laterAgain(null, at(1, 18));

  it('not that evening, not after midnight the same night, but the next day, and on a later first visit too', () => {
    expect(askAboutAgain(null, at(2, 9))).toBe(false);
    expect(askAboutAgain(later, at(1, 23))).toBe(false);
    expect(askAboutAgain(laterAgain(null, at(1, 23, 50)), at(2, 0, 10))).toBe(false);
    expect(askAboutAgain(later, at(2, 9))).toBe(true);
    expect(askAboutAgain(later, at(9, 9))).toBe(true);
  });
  it('stays for the day it showed on, and never comes back', () => {
    const shown = { ...later, shown: at(2, 9) };
    expect(askAboutAgain(shown, at(2, 21))).toBe(true);
    expect(askAboutAgain(shown, at(3, 9))).toBe(false);
  });
  it('a second "Later" ends it, on the same day as well', () => {
    const again = laterAgain({ ...later, shown: at(2, 9) }, at(2, 9, 5));
    expect(askAboutAgain(again, at(2, 9, 6))).toBe(false);
  });
  it('names the one person met; with more it names nobody', () => {
    expect(onboardingCopy.again.text(['Sam'])).toBe("Sam can't see what you're good at yet.");
    expect(onboardingCopy.again.text(['Sam', 'Priya'])).toBe("The people you've met can't see what you're good at yet.");
  });
});
