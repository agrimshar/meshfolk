import { describe, expect, it } from 'vitest';

import { suggestTagsFromText } from './tagSuggest';
import { MAX_TAGS, cleanTags, formatTag, formatTagLine, isTagValid, normalizeTag } from './tags';

describe('formatTag', () => {
  it.each([
    ['angel-investing', 'Angel investing'],
    ['fundraising', 'Fundraising'],
    ['ml-hiring', 'ML hiring'],
    ['ux-research', 'UX research'],
    ['pytorch', 'PyTorch'],
    ['ios-development', 'iOS development'],
    ['data-engineering', 'Data engineering'],
    ['react-native', 'React Native'],
    ['javascript', 'JavaScript'],
    ['learning-spanish', 'Learning Spanish'],
    ['node.js', 'Node.js'],
    ['moving-to-new-york', 'Moving to New York'],
    ['nail-polish', 'Nail polish'],
    ['swift-replies', 'Swift replies'],
    // Words that every JavaScript object has something under.
    ['constructor', 'Constructor'],
    ['house-constructor', 'House constructor'],
    ['valueof', 'Valueof'],
  ])('%s -> %s', (tag, label) => {
    expect(formatTag(tag)).toBe(label);
  });

  it('writes a tag line with commas (frame 10)', () => {
    expect(formatTagLine(['product-design', 'branding', 'figma'])).toBe('Product design, Branding, Figma');
  });

  it('shows tags with combining marks as stored, words split at hyphens', () => {
    expect(formatTag('क्षेत्र-विकास')).toBe('क्षेत्र विकास');
    expect(formatTag('việt-nam')).toBe('Việt nam');
    expect(formatTagLine(['विकास', 'தமிழ்', 'עִבְרִית'])).toBe('विकास, தமிழ், עִבְרִית');
  });

  it('puts the capital on the first code point, never on half of one', () => {
    // Deseret: small 𐐼 (U+1043C) has the capital 𐐔 (U+10414), both outside the BMP.
    expect(formatTag('𐐼𐐯𐑅𐐨𐑉𐐯𐐻')).toBe('𐐔𐐯𐑅𐐨𐑉𐐯𐐻');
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

describe('normalizeTag in scripts with combining marks', () => {
  const mark = (cp: number) => String.fromCodePoint(cp);
  const marks = (text: string) => Array.from(text).filter((c) => /\p{M}/u.test(c)).length;

  // Typed as shown; every mark is kept. Arabic and Hebrew are compared in NFC, the stored form
  // (NFC puts stacked marks in one canonical order).
  it.each([
    ['Devanagari, vowel signs', 'विकास'],
    ['Devanagari, virama conjunct', 'क्षेत्र'],
    ['Bengali', 'শিক্ষা'],
    ['Tamil', 'தமிழ்'],
    ['Thai, a vowel above', 'ดนตรี'],
    ['Thai, a tone mark above', 'น้ำ'],
    ['Arabic with harakat', 'العَرَبِيَّة'],
    ['Hebrew with niqqud', 'עִבְרִית'],
  ])('%s: %s is stored whole', (_script, word) => {
    const stored = normalizeTag(word);
    expect(stored).toBe(word.normalize('NFC'));
    expect(marks(stored)).toBe(marks(word.normalize('NFC')));
    expect(marks(stored)).toBeGreaterThan(0);
    expect(isTagValid(stored)).toBe(true);
  });

  it('"विकास" is no longer "वकस", and words still join with one hyphen', () => {
    expect(normalizeTag('विकास')).not.toBe('वकस');
    expect(normalizeTag('  वेब   विकास ')).toBe('वेब-विकास');
    expect(cleanTags(['विकास', 'विकास', 'क्षेत्र'])).toEqual(['विकास', 'क्षेत्र']);
  });

  it('Vietnamese typed decomposed is the same tag as typed precomposed (NFC)', () => {
    const decomposed = 'Việt Nam'.normalize('NFD');
    expect(decomposed).not.toBe('Việt Nam');
    expect(normalizeTag(decomposed)).toBe('việt-nam');
    expect(normalizeTag('Việt Nam')).toBe('việt-nam');
    expect(normalizeTag('việt-nam')).toBe('việt-nam');
  });

  it('Latin with accents keeps them, precomposed or not', () => {
    expect(normalizeTag('Développement Web'.normalize('NFD'))).toBe('développement-web');
    expect(normalizeTag('ÉCOLE')).toBe('école');
    expect(normalizeTag('Ölförderung')).toBe('ölförderung');
  });

  it('a mark at the start is dropped (the first character must be a letter or digit)', () => {
    expect(normalizeTag(`${mark(0x93f)}क`)).toBe('क'); // a vowel sign with no letter before it
    expect(normalizeTag(`${mark(0x301)}abc`)).toBe('abc');
    expect(normalizeTag(`-${mark(0x94d)}+abc`)).toBe('abc');
    expect(normalizeTag(mark(0x301))).toBe('');
    // isTagValid (and the database) refuse it rather than repair it.
    expect(isTagValid(`${mark(0x93f)}क`)).toBe(false);
    expect(isTagValid(`${mark(0x301)}abc`)).toBe(false);
  });

  it('emoji stay out, with their variation selectors and keycaps, so no tag has an invisible twin', () => {
    expect(normalizeTag('💡 design')).toBe('design');
    expect(normalizeTag('design ❤️')).toBe('design'); // U+2764 U+FE0F: the selector goes too
    expect(normalizeTag('design❤️')).toBe('design');
    expect(normalizeTag('1️⃣')).toBe('1'); // keycap: 1, U+FE0F, U+20E3
    expect(normalizeTag('👩‍💻')).toBe('');
    expect(normalizeTag('👍🏽 ok')).toBe('ok');
    expect(isTagValid(`design${mark(0xfe0f)}`)).toBe(false);
    expect(isTagValid(`1${mark(0x20e3)}`)).toBe(false);
  });

  it('a cut at 30 code points never parts a mark from its letter', () => {
    // 27 + "विकास" (व ि क ा स) is 32 code points. The 31st is ा, the sign of क: क goes with it.
    expect(normalizeTag('a'.repeat(27) + 'विकास')).toBe('a'.repeat(27) + 'वि');
    // 29 + "कि": the 31st is ि, so क goes too.
    expect(normalizeTag('a'.repeat(29) + 'कि')).toBe('a'.repeat(29));
    // 28 + "क्ष": the cut falls after the virama, which stays with क (a half form, as typed).
    expect(normalizeTag('a'.repeat(28) + 'क्ष')).toBe('a'.repeat(28) + 'क्');
    for (const typed of ['a'.repeat(27) + 'विकास', 'क'.repeat(31), 'कि'.repeat(20)]) {
      const stored = normalizeTag(typed);
      expect(Array.from(stored).length).toBeLessThanOrEqual(30);
      expect(isTagValid(stored)).toBe(true);
    }
  });

  it('upper case of any script becomes lower case', () => {
    expect(normalizeTag('ΣΟΦΊΑ')).toBe('σοφία');
    expect(normalizeTag('ДИЗАЙН')).toBe('дизайн');
    expect(isTagValid('Abc')).toBe(false);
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

  it('words with combining marks are words, kept whole with their marks', () => {
    // "I teach web development": the two longest words, in sentence order.
    const sentence = 'मैं वेब विकास सिखाता हूँ';
    const tags = suggestTagsFromText(sentence);
    expect(tags).toEqual(['विकास', 'सिखाता']);
    wholeWords(sentence, tags);
    expect(suggestTagsFromText('אני מלמד עִבְרִית ותכנות')).toContain('עִבְרִית');
  });

  it('a word the stored form would change is not used (here a mark with no letter before it)', () => {
    const sentence = `Woodworking and ${String.fromCodePoint(0x301)}sourdough`;
    expect(suggestTagsFromText(sentence)).toEqual(['woodworking']);
  });

  it('scripts written without spaces give no run of words; the vocabulary still matches', () => {
    expect(suggestTagsFromText('我在多伦多教陶艺课程')).toEqual([]);
    expect(suggestTagsFromText('ฉันสอนการออกแบบเว็บไซต์')).toEqual([]);
    expect(suggestTagsFromText('我教 Python 和 design')).toEqual(['python', 'design']);
  });
});
