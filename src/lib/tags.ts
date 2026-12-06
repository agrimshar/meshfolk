// Tags are stored and sent lowercase and hyphenated ("angel-investing"), as the AI
// functions return them. They are shown in sentence case ("Angel investing")
// everywhere (design decision 24). These functions are the only conversion.

/** At most 12 tags per person, 30 characters each (handoff, security requirement 9). */
export const MAX_TAGS = 12;
export const MAX_TAG_LENGTH = 30;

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

/** "angel-investing" -> "Angel investing"; "ml-hiring" -> "ML hiring". Display only; never send the result. */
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
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * What a person typed or the AI returned -> the stored form: "Angel Investing " ->
 * "angel-investing", "Café" -> "café", "C++" -> "c++". The database's rule
 * (private.tags_valid), which the `ai` function also follows: letters of any language, digits
 * and + # . in lowercase, words joined by single hyphens, starting with a letter or digit,
 * at most 30 characters.
 */
export function normalizeTag(input: string): string {
  const tag = input
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}+#.-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^[-+#.]+|-$/g, '');
  // Counted in characters, as the database counts: never cut a letter outside the BMP in two.
  return Array.from(tag).slice(0, MAX_TAG_LENGTH).join('').replace(/-$/, '');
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
