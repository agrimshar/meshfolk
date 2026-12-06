// Tags are stored and sent lowercase and hyphenated ("angel-investing"), as the AI
// functions return them. They are shown in sentence case ("Angel investing")
// everywhere (design decision 24). These functions are the only conversion.
//
// What a tag may hold (letters, digits and combining marks of any script, + # . and hyphens)
// is the tag rule in ./tagRule.ts, which the database and the `ai` function hold too.
import { MAX_TAG_LENGTH, isTagValid, normalizeTag } from './tagRule';

export { MAX_TAG_LENGTH, isTagValid, normalizeTag };

/** At most 12 tags per person, 30 code points each (handoff, security requirement 9). */
export const MAX_TAGS = 12;

// Words that sentence case would spoil. The frames write "ML hiring", "ML research",
// "PyTorch", "SQL", "UX research". Anything not listed here follows plain sentence case.
const KEEP_CASE: Readonly<Record<string, string>> = {
  ai: 'AI',
  api: 'API',
  apis: 'APIs',
  aws: 'AWS',
  b2b: 'B2B',
  b2c: 'B2C',
  ceo: 'CEO',
  cto: 'CTO',
  css: 'CSS',
  gcp: 'GCP',
  html: 'HTML',
  ios: 'iOS',
  llm: 'LLM',
  llms: 'LLMs',
  ml: 'ML',
  nlp: 'NLP',
  pytorch: 'PyTorch',
  saas: 'SaaS',
  seo: 'SEO',
  sql: 'SQL',
  ui: 'UI',
  ux: 'UX',
  vc: 'VC',
  vcs: 'VCs',
};

/**
 * "angel-investing" -> "Angel investing"; "ml-hiring" -> "ML hiring"; "क्षेत्र-विकास" -> "क्षेत्र विकास"
 * (marks stay as stored). Display only; never send the result. The capital goes on the first
 * code point, so a letter outside the BMP ("𐐼" -> "𐐔") is never cut in two.
 */
export function formatTag(tag: string): string {
  const words = tag
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => KEEP_CASE[word] ?? word);
  const text = words.join(' ');
  if (!words[0] || KEEP_CASE[words[0].toLowerCase()]) return text;
  const first = Array.from(text)[0];
  return first.toUpperCase() + text.slice(first.length);
}

/**
 * Tags as one comma-separated line, each in sentence case:
 * ["product-design", "branding", "figma"] -> "Product design, Branding, Figma"
 * (SearchDirect.html). Used for the subtitle under a name in rows. Decisions 20 and 24:
 * comma separated, sentence case everywhere.
 */
export function formatTagLine(tags: readonly string[]): string {
  return tags.map(formatTag).join(', ');
}

/** Normalise, drop empties and duplicates, keep the order, cap at MAX_TAGS. */
export function cleanTags(tags: readonly string[], max: number = MAX_TAGS): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}
