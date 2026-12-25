import { describe, expect, it } from 'vitest';

import type { AskStatus, NetworkContact } from '@/lib/api.types';

import { readdress, someoneSections } from './someoneModel';
import { dev, maya, NOW, priya, sam } from './testRequests';

const met = (p: typeof sam, over: Partial<NetworkContact> = {}): NetworkContact => ({
  ...p,
  tags: ['design'],
  kind: 'met',
  connected_at: '2026-11-12T10:00:00Z',
  introduced_by_name: null,
  last_active_at: '2026-11-12T10:00:00Z',
  closeness_rank: null,
  note: null,
  ...over,
});
const contacts = [met(sam), met(priya), met(dev, { note: 'Rows on Tuesdays' }), met(maya, { kind: 'introduced', introduced_by_name: 'Sam' })];
const status = (mutuals: AskStatus['mutuals']): AskStatus => ({
  open_count: 0,
  open_limit: 5,
  daily_count: 0,
  daily_limit: 10,
  daily_free_at: null,
  mutuals,
});
const input = { contacts, found: undefined, query: '', except: 's', status: undefined, now: NOW };

describe('ask someone else', () => {
  it('offers everyone I met but the one I asked, and never somebody I was only introduced to', () => {
    expect(someoneSections(input)).toMatchObject([{ title: 'Everyone you met', rows: [{ firstName: 'Priya' }, { firstName: 'Dev' }] }]);
  });

  it('puts those first who fit, or who know somebody who does', () => {
    const found = {
      tags: ['design'],
      direct: [{ ...dev, tags: ['design'], kind: 'met' as const, introduced_by_name: null, matched_tags: ['design'] }],
      through: [{ mutual: priya, count: 2 }, { mutual: sam, count: 9 }],
    };
    const [matches, ...rest] = someoneSections({ ...input, found });
    expect(matches?.rows.map((r) => [r.firstName, r.line])).toEqual([
      ['Dev', 'Design'],
      ['Priya', 'May know 2 people who can help'],
    ]);
    expect(rest).toEqual([]);
  });

  it('says why somebody cannot be asked now', () => {
    const limits = status([
      { mutual_id: 'p', open_request_id: 'r1', cooldown_until: null },
      { mutual_id: 'd', open_request_id: null, cooldown_until: '2026-12-05T21:39:30Z' },
    ]);
    const rows = someoneSections({ ...input, status: limits })[0]?.rows;
    expect(rows?.map((r) => r.held)).toEqual(['Asked, waiting', 'Ask again at 9:40 PM']);
    expect(rows?.[1]?.accessibilityLabel).toBe('Ask Dev. Design. Your private line: Rows on Tuesdays. Ask again at 9:40 PM');
  });

  it('searches my notes too', () => {
    expect(someoneSections({ ...input, query: 'rows' })).toMatchObject([{ title: null, rows: [{ firstName: 'Dev' }] }]);
    expect(someoneSections({ ...input, query: 'zzz' })).toEqual([]);
  });

  it('keeps my words and changes only whom they greet', () => {
    expect(readdress('Hi Sam, I need a lawyer. Sam, thanks', 'Sam', 'Dev')).toBe('Hi Dev, I need a lawyer. Sam, thanks');
    expect(readdress('hey SAM! quick one', 'Sam', 'Dev')).toBe('hey Dev! quick one');
    expect(readdress('Hi Samantha, hello', 'Sam', 'Dev')).toBe('Hi Samantha, hello');
    expect(readdress('Who knows law?', 'Sam', 'Dev')).toBe('Who knows law?');
    // A name with signs a pattern would read, and one with "$&" in it.
    expect(readdress('Hi Jo.Ann, hello', 'Jo.Ann', '$& Lee')).toBe('Hi $& Lee, hello');
  });
});
