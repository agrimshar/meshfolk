import { describe, expect, it } from 'vitest';

import { person } from './people';
import { droppedFields, type Issue, list } from './schema';

const row = { id: '7a0c3f0e-6d3b-4c43-9a1e-2f4b1c9d8e7f', first_name: 'Sam' };

function read(value: unknown) {
  const issues: Issue[] = [];
  return { clean: person.read(value, '', issues), issues };
}

describe('how a person looks', () => {
  it('two columns become one number, and the second is not kept', () => {
    const raw = { ...row, avatar: 3, wears: 2 };
    const { clean, issues } = read(raw);
    expect(clean).toEqual({ ...row, avatar: 19 });
    expect(issues).toEqual([]);
    // The contract tests refuse a field that nobody reads: this one was read.
    expect(droppedFields(raw, clean)).toEqual([]);
    expect(droppedFields({ ...row, wears: 2 }, row)).toHaveLength(1);
  });

  it('without the second it is what it says: a row saved by this app, or by one from before there was anything to wear', () => {
    expect(read({ ...row, avatar: 5 }).clean.avatar).toBe(5);
    const saved = read(read({ ...row, avatar: 7, wears: 9 }).clean);
    expect(saved).toEqual({ clean: { ...row, avatar: 79 }, issues: [] });
  });

  it('says which of the two is wrong, and where', () => {
    const at = (value: unknown) => {
      const issues: Issue[] = [];
      list(person).read([value], '', issues);
      return issues.map((issue) => issue.path);
    };
    expect(at({ ...row, avatar: 8, wears: 0 })).toEqual(['[0].avatar']);
    expect(at({ ...row, avatar: 1, wears: 10 })).toEqual(['[0].wears']);
    expect(at({ ...row, avatar: 1, wears: null })).toEqual(['[0].wears']);
    expect(at({ ...row, avatar: 80 })).toEqual(['[0].avatar']);
    expect(at({ ...row, wears: 2 })).toEqual(['[0].avatar']);
  });
});
