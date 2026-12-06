import { describe, expect, it } from 'vitest';

import { EMPTY_DRAFT, draftTags, nameReady, sentenceReady, tagsReady } from '../onboarding/model';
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
import { closedTips, tipApplies, tipStep } from '../tips/model';

import {
  blockedRow,
  capTagInput,
  checkNewTag,
  editableTags,
  introducedVM,
  mergeTagEdit,
  monsterLabel,
  personVM,
  sentenceCard,
  sentenceCounter,
  suggestionList,
} from './model';

const NOW = new Date('2026-12-05T15:00:00Z');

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
  it('writes a blocked row', () => {
    expect(blockedRow({ id: 's', first_name: 'Sam', avatar: 1, blocked_at: '2026-11-20T10:00:00Z' }, NOW)).toMatchObject({
      subtitle: 'Blocked Nov 20',
      unblockLabel: 'Unblock',
      accessibilityLabel: 'Unblock Sam',
    });
  });
});

describe('profiles of others', () => {
  it('builds the Connection profile (frame 11)', () => {
    const vm = personVM(
      { first_name: 'Sam', avatar: 1, tags: ['product-design', 'branding', 'figma'], connected_at: '2026-11-12T18:00:00Z', bio: null },
      ['product-design', 'branding'],
      NOW,
    );
    expect(vm.metLine).toBe('Met in person, Nov 12');
    expect(vm.tags.map((t) => [t.label, t.tone])).toEqual([
      ['Product design', 'match'],
      ['Branding', 'match'],
      ['Figma', 'outline'],
    ]);
    expect(vm.note).toEqual({ title: 'Sam can introduce you', sub: 'Ask Sam and Sam picks who to introduce.' });
    expect(vm.askLabel).toBe('Ask Sam for help');
  });
  it('builds the Introduced contact screen (frame 27)', () => {
    const vm = introducedVM(
      { first_name: 'Agrim', avatar: 0, tags: ['startups', 'python'], introduced_by_name: 'Sam', intro_conversation_id: 'c1' },
      ['startups'],
    );
    expect(vm.introducedLine).toBe('Introduced by Sam');
    expect(vm.note.title).toBe('Not connected yet');
    expect(vm.openChatLabel).toBe('Open group chat');
    expect(introducedVM({ first_name: 'A', avatar: 0, tags: [], introduced_by_name: null, intro_conversation_id: null }, []))
      .toMatchObject({ introducedLine: null, openChatLabel: null });
  });
});

describe('safety words (frames 38 to 40)', () => {
  it('puts the name in every line', () => {
    expect(profileMenuCopy('Sam').block.sub).toBe("Sam leaves your network and can't reach you.");
    expect(reportCopy('Sam').alsoBlock).toBe('Also block Sam');
    expect(blockCopy('Sam').body).toBe(
      "Sam leaves your network, can't message you or ask you for introductions, and won't see you in search. Sam isn't told. You can unblock from Your profile.",
    );
  });
});

describe('onboarding draft', () => {
  it('needs a name, a sentence and one tag', () => {
    expect(nameReady('  ')).toBe(false);
    expect(nameReady('Priya')).toBe(true);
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

describe('tips', () => {
  it('numbers the tips by tab', () => {
    expect(tipStep('network')).toBe('1 of 3');
    expect(tipStep('meet')).toBe('2 of 3');
    expect(tipStep('inbox')).toBe('3 of 3');
  });
  it('shows a tip only where its words are true', () => {
    expect(tipApplies('network', { network: [] })).toBe(false);
    expect(tipApplies('network', { network: [{ kind: 'met' }] })).toBe(true);
    // The Inbox tip: only while a card that needs my answer is on screen (not on Chats).
    expect(tipApplies('inbox', {})).toBe(false);
    expect(tipApplies('inbox', { inboxCardOnScreen: false })).toBe(false);
    expect(tipApplies('inbox', { inboxCardOnScreen: true })).toBe(true);
    expect(tipApplies('meet', {})).toBe(true);
  });
  it('treats a tip closed on this device as closed before the server knows', () => {
    expect(closedTips(['network'], ['meet'])).toEqual(new Set(['network', 'meet']));
    expect(closedTips(undefined, [])).toEqual(new Set());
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
