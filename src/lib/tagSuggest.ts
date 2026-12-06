// Tags from a sentence without AI: the fallback for onboarding (step 3) and for the
// suggestions in "Add a tag" when the `ai` function is unavailable (no key, timeout, offline).
//
// How: a small vocabulary maps common words and phrases to tags ("raised two seed rounds" ->
// fundraising). If that finds fewer than 3, the longest plain words of the sentence fill up
// ("toronto"). Order follows the sentence. Pure, so it is unit tested.
//
// Words are letters and combining marks of any language (and digits, + and #), so
// "Développement web et café" gives "développement", never "d" or "veloppement", and
// "वेब विकास" gives "विकास" with its vowel signs. A word becomes a tag only whole: one longer
// than a tag may be, or one the stored form would change (a character outside the tag rule,
// a mark with no letter before it), is not used. Scripts written without spaces (Chinese,
// Japanese, Thai, Lao, Khmer, Burmese) have no word breaks to split on, so their runs are not
// used either: the vocabulary still matches, and the person adds the rest.
import { MAX_TAG_LENGTH, normalizeTag } from './tags';

/** Each tag with the word stems that suggest it. A stem matches the start of a word. */
const VOCABULARY: readonly (readonly [tag: string, stems: readonly string[]])[] = [
  ['fundraising', ['fundrais', 'seed round', 'seed rounds', 'raised', 'raising', 'series a', 'pre-seed']],
  ['angel-investing', ['angel']],
  ['venture-capital', ['venture', 'vc', 'vcs', 'investor']],
  ['startups', ['startup', 'founder', 'founding']],
  ['product-design', ['product design', 'designer']],
  ['design', ['design']],
  ['ux-research', ['user research', 'ux research', 'user interview']],
  ['branding', ['brand']],
  ['marketing', ['marketing', 'marketer']],
  ['growth', ['growth']],
  ['sales', ['sales', 'selling']],
  ['hiring', ['hiring', 'recruit']],
  ['data-engineering', ['data engineer', 'data pipeline', 'pipeline', 'etl']],
  ['data-science', ['data scien', 'analytics', 'statistic']],
  ['machine-learning', ['machine learning', 'ml', 'deep learning']],
  ['ai', ['ai', 'llm']],
  ['python', ['python']],
  ['javascript', ['javascript']],
  ['typescript', ['typescript']],
  ['react-native', ['react native']],
  ['react', ['react']],
  ['mobile', ['mobile', 'ios', 'android']],
  ['backend', ['backend', 'back end', 'postgres', 'database']],
  ['frontend', ['frontend', 'front end']],
  ['devops', ['devops', 'infra', 'kubernetes']],
  ['security', ['security', 'infosec']],
  ['product-management', ['product manag', 'roadmap']],
  ['legal', ['legal', 'lawyer', 'incorporat', 'contract']],
  ['finance', ['finance', 'financial', 'fintech']],
  ['accounting', ['accounting', 'bookkeep', 'tax']],
  ['writing', ['writing', 'writer', 'copywrit', 'editing']],
  ['storytelling', ['story', 'stories']],
  ['pitch-decks', ['pitch']],
  ['public-speaking', ['public speaking', 'speaking']],
  ['mentoring', ['mentor', 'coach', 'feedback', 'advice']],
  ['hackathons', ['hackathon']],
  ['community', ['community', 'communities']],
  ['events', ['event', 'meetup']],
  ['healthcare', ['health', 'medical', 'clinic']],
  ['education', ['teach', 'education', 'tutor']],
  ['climate', ['climate', 'sustainab']],
  ['crypto', ['crypto', 'blockchain', 'web3']],
  ['music', ['music']],
  ['photography', ['photo']],
  ['video', ['video', 'film']],
  ['real-estate', ['real estate', 'property']],
  ['open-source', ['open source']],
];

// When both match, the more specific tag wins ("product designer" is not also "design").
const IMPLIES: Readonly<Record<string, string>> = {
  'product-design': 'design',
  'ux-research': 'design',
  'react-native': 'react',
  'machine-learning': 'ai',
};

const STOP_WORDS = new Set(
  (
    'a about after again all also am an and any are as at be because been before being both but by can ' +
    'could did do does doing done for from get got had has have having he her here him his how i if in ' +
    'into is it its just know known knows like lot lots make me more most much my no not now of off on ' +
    'once only or other our out over own people person really same she should so some such than that ' +
    'the their them then there these they thing things this those through to too two three under up ' +
    'very want was way we well were what when where which while who whom why will with would you your ' +
    'yours help helping happy look looking work working years year good great honest happy someone ' +
    'anyone anything something every everyone'
  ).split(' '),
);

/** Lowercase words (letters and marks of any language, digits, + and #; "'s" dropped), in order. */
function words(sentence: string): string[] {
  return sentence
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’]s(?![\p{L}\p{M}\p{N}])/gu, '')
    .split(/[^\p{L}\p{M}\p{N}+#]+/u)
    .filter(Boolean);
}

/** Han, kana, Thai, Lao, Burmese, Khmer: scripts written without spaces between words. */
const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

/**
 * A word of the sentence that can be a tag as it is: 5 to 30 code points, and its stored form
 * is the word itself (a leading + or # aside, which the stored form drops).
 */
function fillWord(word: string, covered: ReadonlySet<string>): boolean {
  const length = Array.from(word).length;
  return (
    length >= 5 &&
    length <= MAX_TAG_LENGTH &&
    !STOP_WORDS.has(word) &&
    !/^\d+$/.test(word) &&
    normalizeTag(word) === word.replace(/^[+#]+/, '') &&
    !NO_SPACES.test(word) &&
    ![...covered].some((stem) => word.startsWith(stem))
  );
}

/**
 * Up to `max` tags (stored form) drawn from the sentence, never one from `exclude`.
 * Returns [] for an empty sentence.
 */
export function suggestTagsFromText(
  sentence: string,
  options: { max?: number; exclude?: readonly string[] } = {},
): string[] {
  const max = options.max ?? 6;
  const exclude = new Set(options.exclude ?? []);
  const tokens = words(sentence);
  if (tokens.length === 0) return [];
  const text = ` ${tokens.join(' ')} `;

  // Vocabulary hits, ordered by where they first appear in the sentence.
  const hits: { tag: string; at: number }[] = [];
  const covered = new Set<string>();
  for (const [tag, stems] of VOCABULARY) {
    let at = -1;
    for (const stem of stems) {
      // Short stems ("ml", "vc", "ai") must be a whole word; longer ones match a word's start.
      const needle = stem.length <= 3 ? ` ${stem} ` : ` ${stem}`;
      const index = text.indexOf(needle);
      if (index >= 0 && (at < 0 || index < at)) at = index;
    }
    if (at >= 0) {
      hits.push({ tag, at });
      for (const stem of stems) covered.add(stem.split(' ')[0]);
    }
  }
  hits.sort((a, b) => a.at - b.at);
  const implied = new Set(hits.map((h) => IMPLIES[h.tag]).filter(Boolean));

  const out: string[] = [];
  const add = (tag: string) => {
    const clean = normalizeTag(tag);
    if (clean && !exclude.has(clean) && !out.includes(clean) && out.length < max) out.push(clean);
  };
  for (const hit of hits) if (!implied.has(hit.tag)) add(hit.tag);

  // Too few: fill with the sentence's own longer words, longest first, kept in sentence order.
  if (out.length < Math.min(3, max)) {
    const unique = [...new Set(tokens.filter((w) => fillWord(w, covered)))];
    const size = (w: string) => Array.from(w).length;
    const longest = [...unique].sort((a, b) => size(b) - size(a)).slice(0, Math.min(3, max) - out.length);
    for (const w of unique) if (longest.includes(w)) add(w);
  }
  return out;
}
