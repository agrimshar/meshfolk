// Tags are stored and sent lowercase and hyphenated ("angel-investing"), as the AI
// functions return them. They are shown in sentence case ("Angel investing")
// everywhere (design decision 24). These functions are the only conversion.
//
// What a tag may hold (letters, digits and combining marks of any script, + # . and hyphens)
// is the tag rule in ./tagRule.ts, which the database and the `ai` function hold too.
import { MAX_TAG_LENGTH, isTagValid, normalizeTag } from './tagRule.ts';

export { MAX_TAG_LENGTH, isTagValid, normalizeTag };

/** At most 12 tags per person, 30 code points each (handoff, security requirement 9). */
export const MAX_TAGS = 12;

// Words that sentence case would spoil. The frames write "ML hiring", "ML research",
// "PyTorch", "SQL", "UX research". Anything not listed here follows plain sentence case, so a word
// that is also an ordinary one ("polish", "go", "swift", "it") is left out.
// A Map: a tag can be any word, and an object already has something under "constructor".
const KEEP_CASE: ReadonlyMap<string, string> = new Map(
  [
    // Letters that are read one by one.
    'AI API APIs AR AWS B2B B2C CEO CFO CMO COO CPO CRM CSS CTO CV DJ EMDR ERP ESG EU GCP GDPR GIS GPU GTM HR HTML HVAC IoT IP IPO',
    'IVF KYC LLC LLM LLMs LGBTQ MBA ML MVP NFT NGO NGOs NLP PCB PDF PhD PR QA RPG SaaS SDK SDR SEM SEO SQL TV UI UK UX VC VCs VFX VR XR',
    // Names of things, as their makers write them.
    'AutoCAD ChatGPT DevOps GitHub GitLab GraphQL HubSpot iOS iPad iPhone JavaScript LaTeX LinkedIn MacBook macOS MATLAB MongoDB MySQL',
    'Next.js Node.js OpenAI PHP PostgreSQL PowerPoint PyTorch SwiftUI TensorFlow TikTok TypeScript WebGL WhatsApp WordPress YouTube',
    // Names that keep their capital inside a tag: "Learning Spanish", "Cooking in Lisbon".
    'Airtable Android Arduino Azure Blender Canva Django Docker Excel Figma Firebase Flutter Instagram Java Kotlin Kubernetes Laravel',
    'Linux Photoshop Python Rails React Salesforce Shopify Supabase Vue Webflow Zapier',
    'Africa African America American Arabic Asia Asian Berlin Brazil Brazilian British Cantonese China Chinese Czech Danish Dutch Egypt',
    'English Europe European Finnish France French German Germany Greek Hebrew Hindi Hungarian India Indian Indonesian Irish Italian Italy',
    'Japan Japanese Korea Korean Latin Lisbon London Mandarin Mexican Mexico Nigeria Nigerian Norwegian Paris Persian Portugal Portuguese',
    'Romanian Russian Scottish Spain Spanish Swahili Swedish Swiss Tamil Thai Tokyo Turkish Ukraine Ukrainian Urdu Vietnamese Welsh',
  ].flatMap((line) => line.split(' ').map((word) => [word.toLowerCase(), word] as const)),
);
/** Two words that are one name. */
const KEEP_NAMES: readonly (readonly [RegExp, string])[] = [
  [/\bReact native\b/i, 'React Native'],
  [/\bGoogle ads\b/i, 'Google Ads'],
  [/\bNew york\b/i, 'New York'],
  [/\bSan francisco\b/i, 'San Francisco'],
  [/\bLos angeles\b/i, 'Los Angeles'],
  [/\bSouth africa/i, 'South Africa'],
];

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
    .map((word) => KEEP_CASE.get(word) ?? word);
  const text = KEEP_NAMES.reduce((all, [name, written]) => all.replace(name, written), words.join(' '));
  if (!words[0] || KEEP_CASE.has(words[0].toLowerCase())) return text;
  const first = Array.from(text)[0];
  return first.toUpperCase() + text.slice(first.length);
}

/** Does this label begin with a name, whose capital stays in the middle of a sentence too ("Help with Spanish")? */
export function beginsWithName(label: string): boolean {
  const first = label.split(' ')[0] ?? '';
  return KEEP_CASE.get(first.toLowerCase()) === first || KEEP_NAMES.some(([, written]) => label.startsWith(written));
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
