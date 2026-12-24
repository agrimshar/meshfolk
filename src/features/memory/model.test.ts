import { describe, expect, it } from 'vitest';

import type { StoryFact } from '@/lib/api.types';
import { HOUR } from '@/lib/format';

import { placeFor, placeForPage, placeIn, storyEntries, storyFromContact, type LastPlace } from './model';

const NOW = new Date('2026-12-05T15:00:00Z');
const sam = { id: 's', first_name: 'Sam', avatar: 1 };
const priya = { id: 'p', first_name: 'Priya', avatar: 2 };
const fact = (kind: StoryFact['kind'], at: string, person: StoryFact['person'] = null): StoryFact => ({ kind, at, person, how: null });
const lines = (facts: StoryFact[], options: Partial<Parameters<typeof storyEntries>[1]> = {}) =>
  storyEntries(facts, { name: 'Sam', met: true, now: NOW, ...options }).entries.map((e) => [e.title, e.detail, e.open]);

describe('our story', () => {
  it('is one finished line for somebody I met today', () => {
    expect(lines([fact('met', '2026-12-05T14:00:00Z')])).toEqual([['Met in person', 'Today', false]]);
  });

  it('says "by link" for a code opened as a link, and "in person" on the day the two really met', () => {
    const link: StoryFact = { ...fact('met', '2026-10-01T10:00:00Z'), how: 'link' };
    expect(lines([link])).toEqual([['Connected by link', 'Oct 1', false]]);
    const met = [fact('met_again', '2026-10-09T10:00:00Z'), fact('met_again', '2026-11-20T10:00:00Z')].map((f) => ({ ...f, how: 'scan' as const }));
    expect(lines([link, ...met]).map((l) => l[0])).toEqual(['Connected by link', 'Met in person', 'Met again']);
    for (const how of ['scan', 'bump', null] as const) expect(lines([{ ...link, how }, ...met]).map((l) => l[0])).toEqual(['Met in person', 'Met again', 'Met again']);
  });

  it('starts dotted when we were introduced first, and says who did it only when they are known', () => {
    const facts = [fact('introduced_by', '2026-10-03T10:00:00Z', sam), fact('met', '2026-11-12T10:00:00Z')];
    expect(lines(facts, { name: 'Priya' })).toEqual([
      ['Sam introduced you', 'Oct 3', true],
      ['Met in person', 'Nov 12', false],
    ]);
    expect(lines([fact('introduced_by', '2026-10-03T10:00:00Z')])[0][0]).toBe('You were introduced');
  });

  it('shows the face of somebody else on the thread', () => {
    const { entries } = storyEntries([fact('met', '2026-11-12T10:00:00Z'), fact('introduced_me', '2026-12-04T10:00:00Z', priya)], {
      name: 'Sam',
      met: true,
      now: NOW,
    });
    expect(entries[1]).toMatchObject({ title: 'Sam introduced you to Priya', detail: 'Yesterday', face: 2, open: false });
    expect(entries[0].face).toBeUndefined();
  });

  it('puts days we met again in one month on one line, in words when there are many', () => {
    const again = (...days: string[]) => days.map((d) => fact('met_again', `${d}T10:00:00Z`));
    const first = fact('met', '2025-10-01T10:00:00Z');
    expect(lines([first, ...again('2025-11-03', '2025-11-10', '2025-11-24')])[1]).toEqual(['Met again', 'Nov 3, 10 and 24, 2025', false]);
    expect(lines([first, ...again('2026-11-03', '2026-11-10')])[1][1]).toBe('Nov 3 and 10');
    expect(lines([first, ...again('2026-11-03', '2026-11-10', '2026-11-12', '2026-11-20')])[1][1]).toBe('Several days in November 2026');
    expect(lines([first, ...again('2026-11-03'), ...again('2026-12-03')])).toHaveLength(3);
  });

  it('keeps an introduction between two meetings of one month in its place', () => {
    const facts = [
      fact('met', '2026-10-01T10:00:00Z'),
      fact('met_again', '2026-11-03T10:00:00Z'),
      fact('introduced_me', '2026-11-05T10:00:00Z', priya),
      fact('met_again', '2026-11-20T10:00:00Z'),
    ];
    expect(lines(facts).map((l) => l[1])).toEqual(['Oct 1', 'Nov 3', 'Nov 5', 'Nov 20']);
  });

  it('folds a long story to its first line and its last ones, and opens whole', () => {
    const facts = [fact('met', '2025-01-05T10:00:00Z'), ...[2, 3, 4, 5, 6, 7, 8, 9].map((m) => fact('met_again', `2025-0${m}-05T10:00:00Z`))];
    const folded = storyEntries(facts, { name: 'Sam', met: true, now: NOW });
    expect(folded.folded).toBe(true);
    expect(folded.entries.map((e) => e.title)).toEqual(['Met in person', 'More days in between', 'Met again', 'Met again', 'Met again', 'Met again']);
    const whole = storyEntries(facts, { name: 'Sam', met: true, all: true, now: NOW });
    expect(whole).toMatchObject({ folded: false });
    expect(whole.entries).toHaveLength(9);
  });

  it('ends with how to connect fully for a contact I have not met', () => {
    const { entries } = storyEntries([fact('introduced_by', '2026-12-04T10:00:00Z', sam)], { name: 'Priya', met: false, now: NOW });
    expect(entries.map((e) => [e.title, e.open])).toEqual([
      ['Sam introduced you', true],
      ['Not met in person yet', true],
    ]);
    expect(entries[1].detail).toBe("When you meet, scan each other's code. Then you're fully connected.");
  });

  it('has something true to draw before the server answers', () => {
    expect(storyFromContact({ kind: 'met', connected_at: '2026-11-12T10:00:00Z' })).toEqual([fact('met', '2026-11-12T10:00:00Z')]);
    expect(storyFromContact({ kind: 'introduced', connected_at: '2026-11-12T10:00:00Z' })).toEqual([fact('introduced_by', '2026-11-12T10:00:00Z')]);
  });

  it('gives every line its own id', () => {
    const at = '2026-11-05T10:00:00Z';
    const { entries } = storyEntries([fact('met', at), fact('introduced_me', at, priya), fact('introduced_me', at, sam)], { name: 'Dev', met: true });
    expect(new Set(entries.map((e) => e.id)).size).toBe(3);
  });
});

describe('the same place for the next person', () => {
  it.each([
    ['Design Night', 'Design Night'],
    ['  Design   Night, by the coffee', 'Design Night'],
    ['At the market. She keeps bees', 'At the market'],
    ['Design Night - talked about bees', 'Design Night'],
    ['Saint-Denis', 'Saint-Denis'],
    ['x', null],
    ['', null],
    ['A long story about how we ended up at the same table that evening', null],
  ])('%s -> %s', (answer, place) => expect(placeIn(answer)).toBe(place));

  const at = NOW.getTime();
  const last: LastPlace = { text: 'Design Night', at, contactId: 'a' };
  it('is offered for a few hours, and not for the person it came from', () => {
    expect(placeFor(last, 'b', at + HOUR)).toBe('Design Night');
    expect(placeFor(last, 'b', at + 4 * HOUR)).toBeNull();
    expect(placeFor(last, 'b', at - HOUR)).toBeNull();
    expect(placeFor(last, 'a', at + HOUR)).toBeNull();
    expect(placeFor(null, 'b', at)).toBeNull();
  });
  it('is offered on a page only for somebody I met around then', () => {
    expect(placeForPage(last, 'b', new Date(at + HOUR), at + 2 * HOUR)).toBe('Design Night');
    expect(placeForPage(last, 'b', '2026-11-12T10:00:00Z', at + HOUR)).toBeNull();
  });
});
