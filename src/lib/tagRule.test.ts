// The tag rule against its own lists, against the rule it replaced, and against its two other
// copies (the `ai` function's file and the migration), on every code point where that is cheap.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { MAX_TAG_LENGTH, TAG_LETTERS_AND_DIGITS, TAG_MARKS, isTagValid, normalizeTag } from './tagRule';

/** Every Unicode scalar value (no surrogates). */
function* codePoints() {
  for (let cp = 0; cp <= 0x10ffff; cp += 1) if (cp < 0xd800 || cp > 0xdfff) yield cp;
}

const inRanges = (ranges: readonly (readonly [number, number])[]) => {
  const set = new Set<number>();
  for (const [first, last] of ranges) for (let cp = first; cp <= last; cp += 1) set.add(cp);
  return set;
};
const LETTERS = inRanges(TAG_LETTERS_AND_DIGITS);
const MARKS = inRanges(TAG_MARKS);

/** The rule before marks (src/lib/tags.ts until 20261205000800), kept to prove nothing valid changed. */
function legacyNormalizeTag(input: string): string {
  const tag = input
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}+#.-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^[-+#.]+|-$/g, '');
  return Array.from(tag).slice(0, 30).join('').replace(/-$/, '');
}

/** Deterministic strings mixing many scripts, marks, emoji, punctuation and white space. */
function corpus(count: number): string[] {
  let seed = 0x5eed;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pools = [
    'abcxyzABCXYZ0189', 'éüñçÉÜÑ', 'विकासक्षेत्रशिक्षा', 'শিক্ষাবাংলা', 'தமிழ்கல்வி', 'ดนตรีน้ำกิน',
    'العَرَبِيَّة', 'עִבְרִית', 'Việt Nam'.normalize('NFD'), 'ΣΟΦΊΑσοφία', 'ДИЗАЙНдизайн', '日本語ラーメン',
    '가나다', '\u{1100}\u{1161}\u{11a8}', '𐐔𐐼𐑅', '①²½Ⅻⅻ', '+#.-_ \t', '!?,;:"\'()[]{}<>/\\|@$%^&*=~`',
    '💡❤️👩‍💻👍🏽1️⃣', '\u{301}\u{308}\u{94d}\u{93f}\u{fe0f}\u{20e3}\u{200d}\u{200c}', 'İıẞß',
  ].map((pool) => Array.from(pool));
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const length = 1 + Math.floor(next() * 40);
    let text = '';
    for (let j = 0; j < length; j += 1) {
      const pool = pools[Math.floor(next() * pools.length)];
      text += pool[Math.floor(next() * pool.length)];
    }
    out.push(text);
  }
  return out;
}

describe('the tag rule', () => {
  it('the app, the ai function and the newest migration hold the same lists (scripts/tag-chars.mjs --check)', () => {
    const script = fileURLToPath(new URL('../../scripts/tag-chars.mjs', import.meta.url));
    const out = execFileSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
    expect(out).toMatch(/agree/);
  });

  it('isTagValid follows the lists on every code point, first and later', () => {
    const wrong: string[] = [];
    for (const cp of codePoints()) {
      const c = String.fromCodePoint(cp);
      const first = LETTERS.has(cp);
      const later = first || MARKS.has(cp) || '+#.'.includes(c);
      if (isTagValid(c) !== first) wrong.push(`first U+${cp.toString(16)}`);
      if (isTagValid(`a${c}`) !== later) wrong.push(`later U+${cp.toString(16)}`);
    }
    expect(wrong).toEqual([]);
  });

  it('every tag valid under the old rule is still valid and normalizes to itself', () => {
    // Single characters, at the start, after a letter, before a letter and after a hyphen.
    const changed: string[] = [];
    let checked = 0;
    const check = (tag: string) => {
      if (!tag || legacyNormalizeTag(tag) !== tag) return;
      checked += 1;
      if (normalizeTag(tag) !== tag || !isTagValid(tag)) changed.push(tag);
    };
    for (const cp of codePoints()) {
      const c = String.fromCodePoint(cp);
      if (!/[\p{L}\p{N}+#.]/u.test(c)) continue; // the old rule kept nothing else
      check(c);
      check(`a${c}`);
      check(`${c}a`);
      check(`a-${c}`);
    }
    for (const typed of corpus(20000)) check(legacyNormalizeTag(typed));
    for (const tag of ['angel-investing', 'c++', 'node.js', 'c#', 'café', '日本語', '𠀀'.repeat(30), 'a'.repeat(30)]) check(tag);
    expect(changed).toEqual([]);
    expect(checked).toBeGreaterThan(500_000); // the old valid tags really were tried
  });

  it('normalizeTag gives a valid tag or nothing, at most 30 code points, and keeps its own results', () => {
    const bad: string[] = [];
    for (const typed of corpus(20000)) {
      const tag = normalizeTag(typed);
      if (tag && !isTagValid(tag)) bad.push(`invalid ${JSON.stringify(typed)} -> ${JSON.stringify(tag)}`);
      if (Array.from(tag).length > MAX_TAG_LENGTH) bad.push(`long ${JSON.stringify(tag)}`);
      if (normalizeTag(tag) !== tag) bad.push(`unstable ${JSON.stringify(tag)}`);
    }
    for (const cp of codePoints()) {
      const tag = normalizeTag(`a${String.fromCodePoint(cp)}`);
      if (!isTagValid(tag) || normalizeTag(tag) !== tag) bad.push(`U+${cp.toString(16)}`);
    }
    expect(bad).toEqual([]);
  });
});
