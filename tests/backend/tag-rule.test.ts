// The tag rule in the database (private.tag_valid, 20261205000800_tag_marks.sql) against the
// app's (src/lib/tagRule.ts): the same lists, the same verdict on every code point and on a
// sample of strings across many scripts, the old rule inside the new one, tags read back as
// sent through the API, and search and vouch candidates matching a tag with marks.
import { beforeAll, describe, expect, it } from 'vitest';
import { TAG_LETTERS_AND_DIGITS, TAG_MARKS, isTagValid, normalizeTag } from '../../src/lib/tagRule.ts';
import { createUser, expectApiError, meet, sql, type TestUser } from './helpers/world.ts';

type Ranges = [number, number][];

/** Code point ranges where `test` holds, over 1..U+10FFFF without surrogates (Postgres has no U+0000). */
function rangesWhere(test: (c: string) => boolean): Ranges {
  const out: Ranges = [];
  let open: [number, number] | null = null;
  for (let cp = 1; cp <= 0x10ffff; cp += 1) {
    if (cp >= 0xd800 && cp <= 0xdfff) {
      open = null;
      continue;
    }
    if (!test(String.fromCodePoint(cp))) {
      open = null;
    } else if (open && open[1] === cp - 1) {
      open[1] = cp;
    } else {
      open = [cp, cp];
      out.push(open);
    }
  }
  return out;
}

/** The same, computed by the database: `expr` is a boolean SQL expression of c (one character). */
async function databaseRanges(expr: string): Promise<Ranges> {
  const [row] = await sql<{ ranges: Ranges }>(`
    with v as (
      select cp, ${expr} as ok
      from generate_series(1, 1114111) as cp, lateral (select chr(cp) as c) as x
      where cp not between 55296 and 57343
    ),
    islands as (select cp, cp - row_number() over (order by cp) as g from v where ok)
    select coalesce(json_agg(json_build_array(lo, hi) order by lo), '[]'::json) as ranges
    from (select min(cp) as lo, max(cp) as hi from islands group by g) as r`);
  return row.ranges;
}

/** Parse a bracket body of \uXXXX / \UXXXXXXXX escapes and ranges, as the migration writes it. */
function parseBracket(body: string): Ranges {
  const item = /(?:\\u([0-9A-F]{4})|\\U([0-9A-F]{8}))(?:-(?:\\u([0-9A-F]{4})|\\U([0-9A-F]{8})))?/y;
  const out: Ranges = [];
  for (let at = 0; at < body.length; at = item.lastIndex) {
    item.lastIndex = at;
    const m = item.exec(body);
    if (!m) throw new Error(`unexpected text at ${at}: ${body.slice(at, at + 20)}`);
    const first = parseInt(m[1] ?? m[2], 16);
    const lastHex = m[3] ?? m[4];
    out.push([first, lastHex ? parseInt(lastHex, 16) : first]);
  }
  return out;
}

const mark = (cp: number) => String.fromCodePoint(cp);

/** Words in many scripts with combining marks, as a person types them. */
const TYPED = [
  'विकास', 'क्षेत्र', 'वेब विकास', 'শিক্ষা', 'தமிழ்', 'ดนตรี', 'น้ำ', 'العَرَبِيَّة', 'עִבְרִית',
  'Việt Nam'.normalize('NFD'), 'Việt Nam', 'Développement Web', 'Café', 'ΣΟΦΊΑ', 'ДИЗАЙН', '日本語',
  'ラーメン', '한국어', 'ગુજરાતી', 'ਪੰਜਾਬੀ', 'తెలుగు', 'ಕನ್ನಡ', 'മലയാളം', 'සිංහල', 'မြန်မာ', 'ខ្មែរ',
  'ລາວ', 'བོད་ཡིག', 'አማርኛ', 'ქართული', 'Հայերեն', 'ᏣᎳᎩ', 'ߒߞߏ', 'ތާނަ', '𐐼𐐯𐑅', 'c++', 'node.js', 'C#',
];

/** Strings around the edges of the rule. */
const EDGES = [
  'a', 'a-b', '-a', 'a-', 'a--b', '+a', '#a', '.a', 'a+', 'a#', 'a.', 'a-+', 'A', 'É', 'aB', 'ǅ', 'ǆ', 'ß', 'ẞ', 'ﬀ',
  'ς', 'σ', 'i̇stanbul', 'ⅻ', 'Ⅻ', '²', '½', '①', 'ⓐbc', `${mark(0x93f)}क`, `${mark(0x301)}abc`, `a-${mark(0x301)}b`,
  `a${mark(0x301)}`, `cafe${mark(0x301)}`, `design${mark(0xfe0f)}`, `1${mark(0xfe0f)}${mark(0x20e3)}`,
  `a${mark(0x34f)}b`, `a${mark(0x200d)}b`, `a${mark(0x200c)}b`, '💡', 'a💡', 'a b', 'a_b', ' a', 'a ',
  `a${mark(0xa0)}b`, 'x'.repeat(30), 'x'.repeat(31), '𠀀'.repeat(30), '𠀀'.repeat(31), `${'a'.repeat(29)}${mark(0x301)}`,
  `${'a'.repeat(30)}${mark(0x301)}`, 'a/b', 'a,b', "a'b", 'a"b', 'a\\b', 'a%b', 'a<b>',
];

/** Deterministic strings mixing scripts, marks, emoji, punctuation and white space. */
function corpus(count: number): string[] {
  let seed = 0x7a95;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pools = [...TYPED, '+#.-_ ', '!?,;:()💡❤️👍🏽', `${mark(0x301)}${mark(0x94d)}${mark(0xfe0f)}${mark(0x20e3)}${mark(0x200d)}`]
    .map((pool) => Array.from(pool));
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const length = 1 + Math.floor(next() * 34);
    let text = '';
    for (let j = 0; j < length; j += 1) {
      const pool = pools[Math.floor(next() * pools.length)];
      text += pool[Math.floor(next() * pool.length)];
    }
    out.push(text);
  }
  return out;
}

describe('the database holds the app\'s tag rule', () => {
  it('the same two lists, range for range', async () => {
    const [row] = await sql<{ letters: string; marks: string }>(
      'select private.tag_letters_and_digits() as letters, private.tag_marks() as marks');
    expect(parseBracket(row.letters)).toEqual(TAG_LETTERS_AND_DIGITS);
    expect(parseBracket(row.marks)).toEqual(TAG_MARKS);
  });

  it('the same verdict on every code point, as the first character and after a letter', async () => {
    expect(await databaseRanges('private.tag_valid(c)')).toEqual(rangesWhere((c) => isTagValid(c)));
    expect(await databaseRanges(`private.tag_valid('a' || c)`)).toEqual(rangesWhere((c) => isTagValid(`a${c}`)));
  });

  it('the same verdict on a sample of strings across many scripts, typed and stored', async () => {
    const typed = [...TYPED, ...EDGES, ...corpus(3000)];
    const sample = [...new Set(typed.flatMap((s) => [s, normalizeTag(s)]))];
    const rows = await sql<{ ok: boolean }>(
      'select private.tag_valid(u.t) as ok from unnest($1::text[]) with ordinality as u(t, i) order by u.i', [sample]);
    const differ = sample.filter((s, i) => rows[i].ok !== isTagValid(s));
    expect(differ).toEqual([]);
    expect(rows.filter((r) => r.ok).length).toBeGreaterThan(1000); // both verdicts really occur
    expect(rows.filter((r) => !r.ok).length).toBeGreaterThan(1000);
    // Whatever the app makes of any of them, the database stores.
    const stored = [...new Set(typed.map(normalizeTag).filter(Boolean))];
    const [all] = await sql<{ ok: boolean }>('select bool_and(private.tag_valid(t)) as ok from unnest($1::text[]) as t', [stored]);
    expect(all.ok).toBe(true);
  });

  it('every character the old rule accepted on this database, the new rule accepts too', async () => {
    // The old check, as 20261205000100 wrote it (its [[:alnum:]] and lower() follow the locale).
    const old = (t: string) =>
      `(char_length(${t}) between 1 and 30 and ${t} = lower(${t}) and ${t} ~ '^[[:alnum:]][[:alnum:]+#.]*(-[[:alnum:]+#.]+)*$')`;
    for (const t of ['c', `'a' || c`, `'a-' || c`]) {
      expect(await databaseRanges(`${old(t)} and not private.tag_valid(${t})`), t).toEqual([]);
    }
    const accepted = await databaseRanges(old('c'));
    expect(accepted.reduce((n, [a, b]) => n + b - a + 1, 0)).toBeGreaterThan(100_000);
  });
});

describe('tags with combining marks through the API', () => {
  it('update_profile stores what the app sends and reads it back unchanged', async () => {
    const user = await createUser('Asha');
    const tags = [...new Set(TYPED.map(normalizeTag))];
    expect(tags.every(isTagValid)).toBe(true);
    for (let i = 0; i < tags.length; i += 12) {
      const batch = tags.slice(i, i + 12);
      expect((await user.api.updateProfile({ tags: batch })).tags).toEqual(batch);
      expect((await user.api.getMyProfile())?.tags).toEqual(batch);
    }
    // As others see them.
    const friend = await createUser('Ravi');
    await meet(user, friend);
    await user.api.updateProfile({ tags: ['विकास', 'क्षेत्र', 'עִבְרִית'] });
    expect((await friend.api.getProfile(user.id)).tags).toEqual(['विकास', 'क्षेत्र', 'עִבְרִית']);
    const [row] = await sql<{ tags: string[] }>('select tags from public.profiles where id = $1', [user.id]);
    expect(row.tags).toEqual(['विकास', 'क्षेत्र', 'עִבְרִית']);
    expect(row.tags[0]).not.toBe('वकस');
  });

  it('typed text the database can tidy (case, spaces, underscores) becomes the app\'s stored form', async () => {
    const user = await createUser('Meera');
    const typed = ['  वेब   विकास ', 'शिक्षा_संस्थान', 'ΣΟΦΊΑ', 'Développement Web', 'Việt Nam'];
    const stored = (await user.api.updateProfile({ tags: typed })).tags;
    expect(stored).toEqual(typed.map(normalizeTag));
  });

  it('the database refuses what the app refuses', async () => {
    const user = await createUser('Kiran', { tags: ['विकास'] });
    const refused = [
      `${mark(0x93f)}क`, `${mark(0x301)}abc`, `design${mark(0xfe0f)}`, `1${mark(0xfe0f)}${mark(0x20e3)}`, '💡',
      'a💡', 'ⓐbc', `a${mark(0x200d)}b`, `a${mark(0x34f)}b`, 'x'.repeat(31), `${'a'.repeat(30)}${mark(0x301)}`,
    ];
    for (const tag of refused) {
      expect(isTagValid(tag), tag).toBe(false);
      await expectApiError(user.api.updateProfile({ tags: [tag] }), 'invalid_input');
    }
    expect((await user.api.getMyProfile())?.tags).toEqual(['विकास']);
  });
});

describe('search and candidates match a tag with marks', () => {
  let asha: TestUser;
  let ravi: TestUser;
  let dev: TestUser;
  let meera: TestUser;
  let kiran: TestUser;
  let noor: TestUser;

  // Asha -met- Ravi, Asha -met- Dev. Ravi -met- Meera, Ravi -met- Kiran, Ravi -met- Noor. Dev -met- Meera.
  beforeAll(async () => {
    asha = await createUser('Asha', { tags: ['डेटा'] });
    ravi = await createUser('Ravi', { tags: ['design'] });
    dev = await createUser('Dev', { tags: ['विकास', 'backend'] });
    meera = await createUser('Meera', { tags: ['विकास', 'क्षेत्र'] });
    kiran = await createUser('Kiran', { tags: ['विकास'] });
    noor = await createUser('Noor', { tags: ['வடிவமைப்பு'] });
    await meet(ravi, asha);
    await meet(dev, asha);
    await meet(meera, ravi);
    await meet(kiran, ravi);
    await meet(noor, ravi);
    await meet(meera, dev);
  });

  it('by tag: the direct contact by name, each mutual with a count, the tag as a chip', async () => {
    const result = await asha.api.searchNetwork({ tags: ['विकास'] });
    expect(result.tags).toEqual(['विकास']);
    expect(result.direct.map((d) => [d.first_name, d.matched_tags])).toEqual([['Dev', ['विकास']]]);
    // Ravi: Meera and Kiran. Dev: Meera. The same person through two mutuals counts for each.
    expect(Object.fromEntries(result.through.map((t) => [t.mutual.first_name, t.count]))).toEqual({ Ravi: 2, Dev: 1 });
    // Closest first (Dev met Asha last), whatever the counts.
    expect(result.through.map((t) => t.mutual.first_name)).toEqual(['Dev', 'Ravi']);
  });

  it('by the ask\'s words: the same people', async () => {
    const result = await asha.api.searchNetwork({ text: 'विकास' });
    expect(result.tags).toEqual(['विकास']);
    expect(result.direct.map((d) => d.first_name)).toEqual(['Dev']);
    expect(Object.fromEntries(result.through.map((t) => [t.mutual.first_name, t.count]))).toEqual({ Ravi: 2, Dev: 1 });
  });

  it('the old stored form matches nobody; a second hop never shows names or tags', async () => {
    expect(await asha.api.searchNetwork({ tags: ['वकस'] })).toEqual({ tags: [], direct: [], through: [] });
    const json = JSON.stringify(await asha.api.searchNetwork({ tags: ['क्षेत्र'] }));
    for (const hidden of [meera, kiran, noor]) {
      expect(json).not.toContain(hidden.id);
      expect(json).not.toContain(hidden.name);
    }
    expect(json).not.toContain('विकास'); // a hidden person's other tag never leaks
  });

  it('an ask tagged with marks keeps them and finds the vouch candidates who hold them', async () => {
    const id = await asha.api.createIntroRequest({ mutual_id: ravi.id, message: 'Who knows विकास?', tags: ['विकास', 'क्षेत्र'] });
    const mine = (await asha.api.getInbox()).find((r) => r.id === id);
    expect(mine?.tags).toEqual(['विकास', 'क्षेत्र']);
    const candidates = await ravi.api.getVouchCandidates(id);
    expect(candidates.map((c) => [c.first_name, c.matched_tags])).toEqual([
      ['Meera', ['विकास', 'क्षेत्र']],
      ['Kiran', ['विकास']],
      ['Noor', []],
    ]);
  });
});
