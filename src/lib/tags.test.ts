import { describe, expect, it } from 'vitest';

import { suggestTagsFromText } from './tagSuggest';
import { MAX_TAGS, cleanTags, formatTag, formatTagLine, normalizeTag } from './tags';

describe('formatTag', () => {
  it.each([
    ['angel-investing', 'Angel investing'],
    ['fundraising', 'Fundraising'],
    ['ml-hiring', 'ML hiring'],
    ['ux-research', 'UX research'],
    ['pytorch', 'PyTorch'],
    ['ios-development', 'iOS development'],
    ['data-engineering', 'Data engineering'],
  ])('%s -> %s', (tag, label) => {
    expect(formatTag(tag)).toBe(label);
  });

  it('writes a tag line with commas (frame 10)', () => {
    expect(formatTagLine(['product-design', 'branding', 'figma'])).toBe('Product design, Branding, Figma');
  });
});

describe('normalizeTag and cleanTags', () => {
  it('stores what people type in lowercase, hyphenated form', () => {
    expect(normalizeTag(' Angel Investing ')).toBe('angel-investing');
    expect(normalizeTag('Data   pipelines!')).toBe('data-pipelines');
    expect(normalizeTag('---')).toBe('');
  });
  it('caps a tag at 30 characters without a trailing hyphen', () => {
    const tag = normalizeTag('a'.repeat(29) + ' b');
    expect(tag.length).toBeLessThanOrEqual(30);
    expect(tag.endsWith('-')).toBe(false);
  });
  it('keeps letters of any language and + # . as the database and the ai function do', () => {
    expect(normalizeTag('Développement Web')).toBe('développement-web');
    expect(normalizeTag('Café')).toBe('café');
    expect(normalizeTag('Cafe\u0301')).toBe('café'); // a decomposed é becomes one letter
    expect(normalizeTag('日本語')).toBe('日本語');
    expect(normalizeTag('C++')).toBe('c++');
    expect(normalizeTag('Node.js')).toBe('node.js');
    expect(normalizeTag('C#')).toBe('c#');
  });
  it('starts with a letter or digit, as the database requires', () => {
    expect(normalizeTag('#hash')).toBe('hash');
    expect(normalizeTag('.NET')).toBe('net');
    expect(normalizeTag('+-+')).toBe('');
    expect(normalizeTag('<img src=x>')).toBe('img-srcx');
  });
  it('counts characters, not UTF-16 units, at the 30 limit', () => {
    const tag = normalizeTag('𠀀'.repeat(31));
    expect(Array.from(tag)).toHaveLength(30);
    expect(tag).toBe('𠀀'.repeat(30));
  });
  it('drops duplicates and empties, keeps order, caps at 12', () => {
    expect(cleanTags(['Python', 'python', '', 'SQL'])).toEqual(['python', 'sql']);
    const many = Array.from({ length: 20 }, (_, i) => `tag${i}`);
    expect(cleanTags(many)).toHaveLength(MAX_TAGS);
  });
});

describe('suggestTagsFromText (the fallback when AI is unavailable)', () => {
  it('finds the frame 03 tags in their sentence', () => {
    const tags = suggestTagsFromText('I have raised two seed rounds and I know a lot of angel investors in Toronto.');
    expect(tags).toContain('fundraising');
    expect(tags).toContain('angel-investing');
  });
  it('finds the frame 14 tags in Agrim\'s sentence', () => {
    const tags = suggestTagsFromText('Help with data pipelines, and honest feedback on hackathon projects.');
    expect(tags).toContain('data-engineering');
    expect(tags).toContain('hackathons');
  });
  it('never matches a short stem inside a word ("ai" in "aim")', () => {
    expect(suggestTagsFromText('My aim is to paint murals')).not.toContain('ai');
  });
  it('leaves out excluded tags and stays within max', () => {
    const tags = suggestTagsFromText('Fundraising, startups, design, marketing and hiring for product teams', {
      max: 3,
      exclude: ['fundraising'],
    });
    expect(tags).not.toContain('fundraising');
    expect(tags.length).toBeLessThanOrEqual(3);
  });
  it('returns [] for an empty sentence and something for any real one', () => {
    expect(suggestTagsFromText('   ')).toEqual([]);
    expect(suggestTagsFromText('Woodworking and sourdough baking').length).toBeGreaterThan(0);
  });
});

describe('suggestTagsFromText in any language (whole words only)', () => {
  /** Every suggestion is one whole word of the sentence, or a vocabulary tag. */
  const wholeWords = (sentence: string, tags: string[], vocabulary: string[] = []) => {
    const words = sentence.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}+#]+/u);
    for (const tag of tags) expect(words.includes(tag) || vocabulary.includes(tag), tag).toBe(true);
  };

  it('"Développement web et café" gives "développement", never a cut word', () => {
    const sentence = 'Développement web et café';
    const tags = suggestTagsFromText(sentence);
    expect(tags).toEqual(['développement']);
    wholeWords(sentence, tags);
    // The same sentence typed with combining accents (NFD) gives the same tag.
    expect(suggestTagsFromText(sentence.normalize('NFD'))).toEqual(['développement']);
  });

  it('accented words fill up after the vocabulary, in sentence order', () => {
    const sentence = 'Je suis développeuse mobile à Montréal';
    expect(suggestTagsFromText(sentence)).toEqual(['mobile', 'développeuse', 'montréal']);
    const german = 'Ich helfe bei Buchhaltung und Steuern für Startups in München';
    const tags = suggestTagsFromText(german);
    expect(tags).toEqual(['startups', 'buchhaltung', 'steuern']);
    wholeWords(german, tags, ['startups']);
  });

  it('Cyrillic and Greek words are words', () => {
    expect(suggestTagsFromText('Помогаю с дизайном и брендингом')).toEqual(['помогаю', 'дизайном', 'брендингом']);
    expect(suggestTagsFromText('Βοηθάω με σχεδιασμό ιστοσελίδων')).toEqual(['βοηθάω', 'σχεδιασμό', 'ιστοσελίδων']);
  });

  it('never cuts a word: one longer than 30 characters is not used', () => {
    const sentence = 'Ich arbeite bei der Donaudampfschifffahrtsgesellschaftskapitän';
    const tags = suggestTagsFromText(sentence);
    expect(tags).toEqual(['arbeite']);
    wholeWords(sentence, tags);
  });

  it('counts characters, not UTF-16 units: a 16-letter word outside the BMP is kept whole', () => {
    const word = '𐐨𐐯𐑅𐐨𐑉𐐯𐐻𐐨𐐯𐑅𐐨𐑉𐐯𐐻𐐨𐐯'.slice(0, 32); // 16 Deseret letters, 32 units
    expect(Array.from(word)).toHaveLength(16);
    expect(suggestTagsFromText(`I know ${word}`)).toEqual([word]);
  });

  it('a word the stored form would change (a combining mark it drops) is not used', () => {
    // Devanagari vowel signs are marks; the stored form drops them ("विकास" -> "वकस").
    expect(suggestTagsFromText('मैं वेब विकास सिखाता हूँ')).toEqual([]);
  });

  it('scripts written without spaces give no run of words; the vocabulary still matches', () => {
    expect(suggestTagsFromText('我在多伦多教陶艺课程')).toEqual([]);
    expect(suggestTagsFromText('ฉันสอนการออกแบบเว็บไซต์')).toEqual([]);
    expect(suggestTagsFromText('我教 Python 和 design')).toEqual(['python', 'design']);
  });
});
