import { describe, expect, it } from 'vitest';

import type { VouchCandidate } from '@/lib/api.types';

import { fallbackNote, introduceCopy, nobodyFits, pickCopy, pickSections, pickTitle, savedToast, sentCopy } from './pickModel';
import { dev, NOW, priya } from './testRequests';

const LINE = 'Harbour market, she sold me a lamp';
const people: VouchCandidate[] = [
  { ...priya, tags: ['angel-investing', 'fundraising'], matched_tags: ['fundraising'], match: true, note: LINE },
  { ...dev, tags: ['backend'], matched_tags: [], match: false, note: null },
];

describe('whom to introduce', () => {
  it('asks for somebody else once one is picked', () => {
    expect([pickTitle('Agrim'), pickTitle('Agrim', true)]).toEqual(['Who could help Agrim?', 'Who else could help Agrim?']);
  });

  it('puts those who fit first, with the tag that fits first, then everyone else', () => {
    const [matches, others] = pickSections(people, '');
    expect(matches).toMatchObject({ title: 'May be able to help', rows: [{ firstName: 'Priya', line: 'Fundraising, Angel investing', note: LINE }] });
    expect(others).toMatchObject({ title: 'Everyone else you met', rows: [{ firstName: 'Dev' }] });
  });

  it('nobody fits: one list of everyone', () => {
    expect(pickSections([people[1]!], '')).toMatchObject([{ title: 'Everyone you met' }]);
    // The only match is picked already: the rest is still "everyone else".
    expect(pickSections(people, '', ['p'])).toMatchObject([{ title: 'Everyone else you met' }]);
    expect(pickSections([], '')).toEqual([]);
  });

  it('searches names, tags and my own line, in one list', () => {
    const found = (q: string) => pickSections(people, q).flatMap((s) => s.rows.map((r) => r.firstName));
    expect(found('lamp')).toEqual(['Priya']);
    expect(found('BACK')).toEqual(['Dev']);
    expect(found('dev')).toEqual(['Dev']);
    expect(found('zzz')).toEqual([]);
  });

  it('reads my private line aloud as private', () => {
    expect(pickSections(people, '')[0]?.rows[0]?.accessibilityLabel).toBe(`Priya. Fundraising, Angel investing. Your private line: ${LINE}`);
  });

  it('calls what only I read a private line, and never a note', () => {
    const { placeholder, searchLabel, private: only, noMatch } = pickCopy;
    for (const line of [placeholder, searchLabel, only, noMatch]) {
      expect(line).toMatch(/private line/);
      expect(line).not.toMatch(/note/);
    }
  });

  it('says until when somebody new can still be added', () => {
    expect(nobodyFits('2026-12-09T10:00:00Z', NOW)).toBe('If you meet someone by Wednesday, they show up here.');
    expect(nobodyFits('2026-12-05T21:40:00Z', NOW)).toBe('If you meet someone before 9:40 PM, they show up here.');
    expect(nobodyFits(null, NOW)).toBeNull();
  });
});

describe('the confirm', () => {
  it('says who reads what, for one and for several', () => {
    expect(introduceCopy('Agrim', ['Priya'])).toMatchObject({
      title: 'Introduce Agrim to Priya?',
      body: "Priya sees Agrim's name and picture, what Agrim wrote and your note. If Priya says yes, a chat for the three of you opens with your note, so Agrim reads it too. If not, nobody is told.",
      confirm: 'Introduce Agrim',
    });
    const several = introduceCopy('Agrim', ['Priya', 'Dev', 'Leo']);
    expect(several.title).toBe('Introduce Agrim to Priya, Dev and Leo?');
    expect(several.body).toBe(
      "Each sees Agrim's name and picture, what Agrim wrote and only their own note. Every yes opens a chat for three with that note in it, so Agrim reads it too. If not, nobody is told.",
    );
  });

  it('drafts a note that is true for anyone I met and never holds my line', () => {
    expect(fallbackNote('Agrim', 'Priya')).toBe('Priya, meet Agrim. We met in person, and I think you two should talk.');
  });

  it('tells what happens now, and offline that it waits', () => {
    expect(sentCopy(['Priya'])).toEqual({ title: 'Sent to Priya', body: "You'll hear if Priya says yes. If not, nobody is told." });
    expect(sentCopy(['Priya', 'Dev'])).toEqual({ title: 'Sent to Priya and Dev', body: "You'll hear when someone says yes. If not, nobody is told." });
    expect(savedToast).toBe("Saved. It sends when you're back online.");
  });
});
