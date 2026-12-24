import { describe, expect, expectTypeOf, it } from 'vitest';

import { bool, droppedFields, firstOf, type Infer, int, isoDateTime, type Issue, list, nullable, object, oneOf, type Schema, text, uuid } from './schema.ts';

const ID = '7a0c3f0e-6d3b-4c43-9a1e-2f4b1c9d8e7f';
const NOW = '2026-12-24T10:00:00.123456+00:00';

function read<T>(schema: Schema<T>, value: unknown) {
  const issues: Issue[] = [];
  return { value: schema.read(value, '', issues), issues };
}

const pet = object({
  id: uuid,
  name: text,
  legs: int(0, 8),
  born: nullable(isoDateTime),
  toys: list(object({ squeaks: bool })),
});

describe('reading an answer', () => {
  it('gives a clean copy of what fits, without fields the schema does not name', () => {
    const { value, issues } = read(pet, { id: ID, name: 'Rex', legs: 4, born: NOW, toys: [{ squeaks: true, colour: 'red' }], owner: 'Sam' });
    expect(issues).toEqual([]);
    expect(value).toEqual({ id: ID, name: 'Rex', legs: 4, born: NOW, toys: [{ squeaks: true }] });
  });

  it('names every place that does not fit, and never the value', () => {
    const { issues } = read(pet, { id: 'Rex', legs: 2.5, born: 'soon', toys: [{ squeaks: true }, { squeaks: null }, 'ball'] });
    expect(issues).toEqual([
      { path: 'id', expected: 'a uuid', got: 'text' },
      { path: 'name', expected: 'text', got: 'missing' },
      { path: 'legs', expected: 'a whole number in range', got: 'number' },
      { path: 'born', expected: 'a time', got: 'text' },
      { path: 'toys[1].squeaks', expected: 'true or false', got: 'null' },
      { path: 'toys[2]', expected: 'an object', got: 'text' },
    ]);
    expect(JSON.stringify(issues)).not.toMatch(/Rex|soon|ball/);
  });

  it('keeps what does not fit as it came, around clean parts', () => {
    const { value } = read(list(pet), [{ id: ID, name: 7, legs: 4, born: null, toys: 'none', extra: 1 }]);
    expect(value).toEqual([{ id: ID, name: 7, legs: 4, born: null, toys: 'none' }]);
  });

  it('asks for null where the server has nothing: a missing field is not null', () => {
    expect(read(object({ note: nullable(text) }), {}).issues).toEqual([{ path: 'note', expected: 'text or null', got: 'missing' }]);
    expect(read(nullable(text), null)).toEqual({ value: null, issues: [] });
  });

  it('refuses lists and null where an object belongs, and the reverse', () => {
    for (const value of [null, [], 'x', undefined]) expect(read(pet, value).issues).toHaveLength(1);
    expect(read(list(text), { 0: 'a' }).issues).toEqual([{ path: '', expected: 'a list', got: 'object' }]);
  });

  it('is not fooled by inherited names', () => {
    expect(read(object({ constructor: text }), {}).issues).toHaveLength(1);
  });
});

describe('firstOf', () => {
  const answer = firstOf(object({ kind: oneOf('cat'), lives: int() }), object({ kind: oneOf('dog') }));

  it('takes the form that fits', () => {
    expect(read(answer, { kind: 'dog', lives: 9 })).toEqual({ value: { kind: 'dog' }, issues: [] });
    expect(read(answer, { kind: 'cat', lives: 9 })).toEqual({ value: { kind: 'cat', lives: 9 }, issues: [] });
  });

  it('explains the closest form, and keeps the value whole', () => {
    const { value, issues } = read(answer, { kind: 'cat', lives: 'nine' });
    expect(issues).toEqual([{ path: 'lives', expected: 'a whole number in range', got: 'text' }]);
    expect(value).toEqual({ kind: 'cat', lives: 'nine' });
  });
});

describe('droppedFields', () => {
  it('lists what reading left out, at any depth', () => {
    const raw = { a: [{ b: 1, secret: 'x' }], c: null, more: {} };
    expect(droppedFields(raw, { a: [{ b: 1 }], c: null })).toEqual([
      { path: 'a[0].secret', expected: 'no such field', got: 'text' },
      { path: 'more', expected: 'no such field', got: 'object' },
    ]);
  });
});

it('reads the TypeScript type from the schema', () => {
  expectTypeOf<Infer<typeof pet>>().toEqualTypeOf<{
    id: string;
    name: string;
    legs: number;
    born: string | null;
    toys: { squeaks: boolean }[];
  }>();
  expectTypeOf(read(oneOf('met', 'introduced'), 'met').value).toEqualTypeOf<'met' | 'introduced'>();
  const either = firstOf(object({ on: oneOf(true), at: isoDateTime }), object({ on: oneOf(false) }));
  expectTypeOf(read(either, { on: false }).value).toEqualTypeOf<{ on: true; at: string } | { on: false }>();
});
