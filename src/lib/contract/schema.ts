// A schema says what one server answer looks like. The TypeScript type is read from it
// (Infer), so the check at run time and the type can never disagree.
//
//   export const person = object({ id: uuid, first_name: text, avatar: int(0, 7) });
//   export type Person = Infer<typeof person>;
//
// Reading a value gives a clean copy: fields the schema does not name are dropped, and every
// place that does not fit is listed as an Issue while its raw value stays in the copy.
//
// Written here instead of zod because Metro does not tree-shake: zod/mini would add 514 KB
// (95 KB gzipped) to every build, this file adds about 2 KB. It imports nothing, so it runs in
// React Native, vitest and plain Node (relative imports in src/lib/contract and src/lib/api
// end in .ts for Node's type stripping, which tests/backend/seed-dev.ts relies on).

/** One place that does not fit. It never holds the value: that can be a name or a message. */
export interface Issue {
  /** Where, from the root of the answer: "[0].members[2].read_at". '' is the answer itself. */
  path: string;
  /** What the contract asks for: "a time or null". */
  expected: string;
  /** What came instead, as a kind only: "missing", "null", "text", "number", "list", "object". */
  got: string;
}

export interface Schema<T> {
  /** In words, for issues. */
  readonly expected: string;
  /**
   * A clean copy of `value`; what does not fit is added to `issues`. `beside`: the object that this
   * field stands in, for a field that is told in two parts (joinedInto).
   */
  read(value: unknown, path: string, issues: Issue[], beside?: Record<string, unknown>): T;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

type Fields = Record<string, Schema<unknown>>;

// The mapped type stands here without a name of its own, so editors show the plain fields.
export interface ObjectSchema<F extends Fields> extends Schema<{ [K in keyof F]: Infer<F[K]> }> {
  /** Spread these to build a larger object: object({ ...person.fields, bio: text }). */
  readonly fields: F;
}

function kindOf(value: unknown): string {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'list';
  return typeof value === 'string' ? 'text' : typeof value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function leaf<T>(expected: string, fits: (value: unknown) => boolean): Schema<T> {
  return {
    expected,
    read(value, path, issues) {
      if (!fits(value)) issues.push({ path, expected, got: kindOf(value) });
      return value as T;
    },
  };
}

const matches = (pattern: RegExp) => (value: unknown) => typeof value === 'string' && pattern.test(value);

export type Uuid = string;
export type IsoDateTime = string;

export const text = leaf<string>('text', (v) => typeof v === 'string');
export const bool = leaf<boolean>('true or false', (v) => typeof v === 'boolean');
export const uuid = leaf<Uuid>('a uuid', matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i));
/** ISO 8601, as Postgres sends it. */
export const isoDateTime = leaf<IsoDateTime>('a time', matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/));

/** A whole number, inside the bounds given. */
export function int(min = -Infinity, max = Infinity): Schema<number> {
  return leaf('a whole number in range', (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max);
}

/** Exactly one of these values: oneOf('met', 'introduced'), oneOf(false), oneOf(null). */
export function oneOf<const T extends string | boolean | null>(...values: T[]): Schema<T> {
  return leaf(values.join(' or '), (v) => (values as unknown[]).includes(v));
}

/** The answer of a function that returns nothing. */
export const nothing = oneOf(null);

export function nullable<T>(schema: Schema<T>): Schema<T | null> {
  const expected = `${schema.expected} or null`;
  return {
    expected,
    read(value, path, issues) {
      if (value === null) return null;
      if (value !== undefined) return schema.read(value, path, issues);
      issues.push({ path, expected, got: 'missing' });
      return value as unknown as null;
    },
  };
}

export function list<T>(item: Schema<T>): Schema<T[]> {
  const expected = 'a list';
  return {
    expected,
    read(value, path, issues) {
      if (Array.isArray(value)) return value.map((v, i) => item.read(v, `${path}[${i}]`, issues));
      issues.push({ path, expected, got: kindOf(value) });
      return value as T[];
    },
  };
}

/** Every field must be there (the server sends null, never nothing). Other fields are dropped. */
export function object<F extends Fields>(fields: F): ObjectSchema<F> {
  const expected = 'an object';
  return {
    expected,
    fields,
    read(value, path, issues) {
      if (!isRecord(value)) {
        issues.push({ path, expected, got: kindOf(value) });
        return value as Infer<ObjectSchema<F>>;
      }
      const clean: Record<string, unknown> = {};
      for (const key of Object.keys(fields)) {
        clean[key] = fields[key].read(value[key], path ? `${path}.${key}` : key, issues, value);
      }
      return clean as Infer<ObjectSchema<F>>;
    },
  };
}

/** The first of these that fits. If none does, the issues are those of the closest one. */
export function firstOf<S extends Schema<unknown>[]>(...options: S): Schema<Infer<S[number]>> {
  return {
    expected: options.map((option) => option.expected).join(' or '),
    read(value, path, issues) {
      let closest: Issue[] | undefined;
      for (const option of options) {
        const found: Issue[] = [];
        const clean = option.read(value, path, found);
        if (found.length === 0) return clean as Infer<S[number]>;
        if (!closest || found.length < closest.length) closest = found;
      }
      issues.push(...(closest ?? []));
      return value as Infer<S[number]>;
    },
  };
}

/** A field that reading joins into the one beside it, and does not keep: `look` in people.ts. */
const joinedInto: Record<string, string | undefined> = { wears: 'avatar' };

/** The fields of `raw` that reading dropped, as issues: a contract test allows none. */
export function droppedFields(raw: unknown, clean: unknown, path = ''): Issue[] {
  if (Array.isArray(raw) && Array.isArray(clean)) {
    return raw.flatMap((item, i) => droppedFields(item, clean[i], `${path}[${i}]`));
  }
  if (!isRecord(raw) || !isRecord(clean)) return [];
  return Object.keys(raw).flatMap((key) => {
    const at = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(clean, key)) {
      const home = joinedInto[key];
      if (home && Object.hasOwn(clean, home)) return [];
      return [{ path: at, expected: 'no such field', got: kindOf(raw[key]) }];
    }
    return droppedFields(raw[key], clean[key], at);
  });
}
