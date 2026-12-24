import { describe, expect, it } from 'vitest';

import { EMPTY_DRAFT, draftTags, sentenceReady, tagsReady } from '../onboarding/model';
import {
  blockCopy,
  directChatsWith,
  networkWithout,
  profileMenuCopy,
  reportCopy,
  reportErrorLine,
  reportSteps,
  searchWithout,
} from '../safety/model';

import {
  MAX_FIRST_NAME,
  capTagInput,
  checkNewTag,
  editableTags,
  mergeTagEdit,
  monsterLabel,
  nameProblem,
  nameProblemCopy,
  sentenceCard,
  sentenceCounter,
  suggestionList,
} from './model';

describe('Your profile', () => {
  it('labels tags and monsters as the frames do (14, 43)', () => {
    expect(editableTags(['data-engineering'])).toEqual([
      { tag: 'data-engineering', label: 'Data engineering', removeLabel: 'Remove Data engineering' },
    ]);
    expect(monsterLabel(0)).toBe('Monster 1');
    expect(monsterLabel(7)).toBe('Monster 8');
  });
  it('counts the sentence (frame 45)', () => {
    expect(sentenceCounter('Help with data pipelines, and honest feedback on hackathon projects.')).toBe('68 / 120');
    expect(sentenceCard({ bio: null })).toEqual({ text: 'Add one sentence.', empty: true });
  });
  it('checks a new tag', () => {
    expect(checkNewTag('  Airflow ', ['python'])).toEqual({ tag: 'airflow', error: null });
    expect(checkNewTag('Python', ['python']).error).toBe('You already have that tag.');
    expect(checkNewTag('one more', Array.from({ length: 12 }, (_, i) => `t${i}`)).error).toMatch(/up to 12 tags/);
    expect(checkNewTag('  ', [])).toEqual({ tag: null, error: null });
  });
  it('adds a tag with combining marks as typed', () => {
    expect(checkNewTag('वेब विकास', [])).toEqual({ tag: 'वेब-विकास', error: null });
    expect(checkNewTag('Việt Nam'.normalize('NFD'), ['việt-nam']).error).toBe('You already have that tag.');
  });
  it('caps typed tag text at 30 code points, never in the middle of one', () => {
    expect(capTagInput('a'.repeat(31))).toBe('a'.repeat(30));
    const deseret = '𐐨'.repeat(31); // 31 code points, 62 UTF-16 units
    expect(capTagInput(deseret)).toBe('𐐨'.repeat(30));
    expect(capTagInput('विकास')).toBe('विकास');
  });
  it('suggests AI tags first, then local ones, never one I have, at most three', () => {
    expect(suggestionList(['spark', 'python'], ['data-pipelines', 'mentoring', 'sql'], ['python'])).toEqual([
      'spark',
      'data-pipelines',
      'mentoring',
    ]);
    expect(suggestionList(null, ['a', 'b'], [])).toEqual(['a', 'b']);
  });
});

// The database has the same rule and the same examples: private.name_ok(), tests/backend/people-safety.test.ts.
describe('a first name', () => {
  it('may be a name from anywhere', () => {
    for (const name of [
      'Kike', 'Dick', 'Fanny', 'Jong-gook', 'Goo Hara', 'Phuc', 'Niger', 'Cockburn', "D'Angelo", 'D’Angelo', 'D´Angelo', 'J.R.', 'St. John', 'Mary-Ann', 'Will', 'Essex', 'Stafford',
      'Juan Carlos de la Cruz', 'Zoë', 'Zoë'.normalize('NFD'), 'Nguyễn', 'İbrahim', 'Åsa', 'Иван', 'محمد', 'عبد الله', 'علی\u200cرضا', 'विकास', 'श्रेया', '志明', '민국', 'ジャン・ポール', 'ג׳ורג׳',
      'בן־ציון', 'བསྟན་འཛིན་', 'สมชาย', 'ณัฐวุฒิ', 'ខេម', 'თამარ', 'Gal·la', 'X', 'x'.repeat(MAX_FIRST_NAME), ' Priya ', '\u202eSam\u200b', 'Ａｎｎａ',
    ]) {
      expect(nameProblem(name), name).toBeNull();
    }
  });
  it('is not empty, not a number, a sign or a picture, not a sentence, and not our name', () => {
    for (const none of ['', '  ', '\u200b', '\u202e\u2066 ']) expect(nameProblem(none)).toBe(nameProblemCopy.missing);
    for (const name of ['Call me 555 0133', '+4915112345', '@evil', 'ig: hotgirl', 'a/b', 'Sam1', 'Sam²', 'Sam٣', 'Sam५', 'สม๕', 'Sam 😀', 'C#', '...', '-', 'Sam!']) {
      expect(nameProblem(name), name).toBe(nameProblemCopy.signs);
    }
    expect(nameProblem('one two three four five six')).toBe(nameProblemCopy.words);
    for (const name of ['Meshfolk Support', 'meshfolk', 'TheMeshfolkTeam', 'Mesh.folk', 'mesh folk', 'Admin', 'Official Sam', 'ＳＴＡＦＦ']) {
      expect(nameProblem(name), name).toBe(nameProblemCopy.notYours);
    }
  });
});

describe('safety words (frames 38 to 40)', () => {
  it('puts the name in every line', () => {
    expect(profileMenuCopy('Sam').block.sub).toBe("Sam leaves your network and can't reach you.");
    expect(reportCopy('Sam').alsoBlock).toBe('Block Sam as well');
    expect(blockCopy('Sam').body).toBe(
      "Sam leaves your network, can't message you or ask you for introductions, and won't see you in search. Sam isn't told. You can unblock in Settings.",
    );
  });
});

describe('onboarding draft', () => {
  it('needs a sentence and one tag', () => {
    expect(sentenceReady('')).toBe(false);
    expect(tagsReady([])).toBe(false);
    expect(tagsReady(['fundraising'])).toBe(true);
  });
  it('drafts locally first, takes the AI tags when they come, and keeps the person\'s edits', () => {
    const s = 'I know angel investors';
    const first = draftTags(EMPTY_DRAFT, s, null, ['angel-investing']);
    expect(first).toEqual({ tags: ['angel-investing'], tagsFrom: s, tagsEdited: false });
    const withAi = draftTags({ ...EMPTY_DRAFT, ...first }, s, ['fundraising', 'angel-investing'], ['angel-investing']);
    expect(withAi.tags).toEqual(['fundraising', 'angel-investing']);
    const edited = { ...EMPTY_DRAFT, tags: ['startups'], tagsFrom: s, tagsEdited: true };
    expect(draftTags(edited, s, ['fundraising'], []).tags).toEqual(['startups']);
    // A new sentence drafts again.
    expect(draftTags(edited, 'I design brands', null, ['branding']).tags).toEqual(['branding']);
  });
});

describe('Send report with Also block: one report per open popup (reportSteps)', () => {
  it('first press: report, then block when ticked', () => {
    expect(reportSteps({ reported: false, alsoBlock: true })).toEqual({ report: true, block: true });
    expect(reportSteps({ reported: false, alsoBlock: false })).toEqual({ report: true, block: false });
  });
  it('a retry after a failed block only blocks; with the tick off it does nothing', () => {
    expect(reportSteps({ reported: true, alsoBlock: true })).toEqual({ report: false, block: true });
    expect(reportSteps({ reported: true, alsoBlock: false })).toEqual({ report: false, block: false });
  });
  it('says the report went through when only the block failed', () => {
    expect(reportErrorLine('block', 'Too many blocks today. Try again later.')).toBe(
      'Report sent. Too many blocks today. Try again later.',
    );
    expect(reportErrorLine('report', "You've sent a lot of reports this hour. Try again later.")).toBe(
      "You've sent a lot of reports this hour. Try again later.",
    );
  });
});

describe('a tag edit applied to the server list', () => {
  it('keeps tags changed on another device since this one loaded', () => {
    // This device loaded [a, b]; another device added c; here I remove a.
    expect(mergeTagEdit(['a', 'b', 'c'], ['a', 'b'], ['b'])).toEqual(['b', 'c']);
    // Here I add d; the other device removed b meanwhile.
    expect(mergeTagEdit(['a'], ['a', 'b'], ['a', 'b', 'd'])).toEqual(['a', 'd']);
  });
  it('is the plain edit when nothing changed elsewhere, and adds a tag once', () => {
    expect(mergeTagEdit(['a', 'b'], ['a', 'b'], ['a'])).toEqual(['a']);
    expect(mergeTagEdit(['a', 'd'], ['a'], ['a', 'd'])).toEqual(['a', 'd']);
  });
});

describe('after a block the person leaves every cached list', () => {
  it('drops them from the network, candidates and search (direct rows and "through" rows)', () => {
    expect(networkWithout([{ id: 's' }, { id: 'p' }], 's')).toEqual([{ id: 'p' }]);
    expect(networkWithout(undefined, 's')).toBeUndefined();
    const result = {
      tags: ['fundraising'],
      direct: [{ id: 's' }, { id: 'p' }],
      through: [{ mutual: { id: 's' }, count: 2 }, { mutual: { id: 'p' }, count: 1 }],
    };
    expect(searchWithout(result, 's')).toEqual({
      tags: ['fundraising'],
      direct: [{ id: 'p' }],
      through: [{ mutual: { id: 'p' }, count: 1 }],
    });
  });
  it('finds my direct chats with them; group chats stay', () => {
    const chats = [
      { id: 'd1', kind: 'direct', members: [{ id: 's' }] },
      { id: 'd2', kind: 'direct', members: [{ id: 'p' }] },
      { id: 'g1', kind: 'intro', members: [{ id: 's' }, { id: 'p' }] },
    ];
    expect(directChatsWith(chats, 's')).toEqual(['d1']);
    expect(directChatsWith(undefined, 's')).toEqual([]);
  });
});
