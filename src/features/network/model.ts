// Network, All people and search: copy and pure view models. Asking: askModel.ts.
import { touches, type FoundIn } from '@/features/memory/search';
import type { DirectMatch, NetworkContact, SearchResult, ThroughMatch } from '@/lib/api.types';
import { countPeople, joinNames, peopleCanHelp, tidy } from '@/lib/format';
import { routes } from '@/lib/routes';
import { formatTag, formatTagLine } from '@/lib/tags';

import { MAX_ASK, type AskTarget } from './askModel';

export type { AskTarget } from './askModel';

export const networkCopy = {
  title: 'Network',
  searchLabel: 'Search your network',
  searchPlaceholder: 'What do you need help with?',
  /** Where the longer one would be cut: a narrow phone, large text. */
  searchPlaceholderShort: 'Ask for help…',
  /** The avatar next to the title while I have met nobody. */
  profileLabel: 'Your profile',
  allPeople: 'All people',
  /** Nobody met yet: the way to the first one, and an ask that can wait for them. */
  empty: {
    title: 'Your people show up here once you meet',
    showCode: 'Show my code',
    write: "Write down what you're looking for",
    kept: 'Asks you keep',
  },
  throughLabel: 'Through your connections',
  directLabel: 'Already connected',
  message: 'Message',
  privacyCaption: 'Names stay private. Your contact picks who to introduce.',
  /** Nobody matches: never the end (docs/product.md, "An ask never hits a wall"). */
  noMatch: {
    title: 'No one matches yet',
    body: 'Keep looking, and you hear when someone may be able to help.',
    askAnyone: 'Ask someone anyway',
    keep: 'Keep looking',
    see: 'Asks you keep',
    /** Once these words are kept, in place of the body; `until`: "Until Feb 22". */
    keptUntil: (until: string) => `Kept ${until.replace(/^U/, 'u')}. You hear when someone may be able to help.`,
  },
  cancel: 'Cancel',
  aiLine: 'AI reads your ask and finds who in your network can help. Names stay private.',
  /** The same place for someone who has not said yes to AI. */
  plainLine: 'First the people you know, then how many more they can introduce you to.',
  examples: ['Someone who knows fundraising', 'Feedback on a design', 'Help moving apartments'],
  /** Next to the matched chips while AI refines. */
  refining: 'Refining',
} as const;

/**
 * What the search field keeps of a change: one line (a pasted line break becomes a space;
 * Return submits and never types one), at most MAX_ASK characters.
 */
export function askInput(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').slice(0, MAX_ASK);
}

/** Kana, Chinese characters and Hangul: two of them are a whole word already. */
const WHOLE_SYLLABLE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;
const weight = (text: string) => [...text].length + (text.match(WHOLE_SYLLABLE)?.length ?? 0);

/** Search for this text (already tidy) as soon as typing rests? */
export const isSearch = (text: string) => weight(text) >= 3;

/** Two letters may be a word ("AI", "UI") or the start of one: they wait a little longer. One letter is never searched. */
export const isShortSearch = (text: string) => weight(text) === 2 && /[\p{L}\p{N}]/u.test(text);

export const canSearch = (text: string) => isSearch(text) || isShortSearch(text);

/** Longer than this an example would be a paragraph on a chip. */
const EXAMPLE_MAX = 60;
const EXAMPLES = 3;

/** Example asks: up to two of my own from before, the newest first, then the fixed ones. Never what others know. */
export function exampleAsks(mine: readonly string[]): string[] {
  const own = mine.map((ask) => tidy(ask).replace(/[.]$/, '')).filter((ask) => canSearch(ask) && ask.length <= EXAMPLE_MAX);
  const all = [...own.filter((ask, i) => own.findIndex((o) => o.toLowerCase() === ask.toLowerCase()) === i).slice(0, 2), ...networkCopy.examples];
  return all.filter((ask, i) => all.findIndex((o) => o.toLowerCase() === ask.toLowerCase()) === i).slice(0, EXAMPLES);
}

/**
 * Is `text` the ask `before`, typed on or partly taken back? Its results then stay on screen until
 * the new ones come. Any other text starts with none: half of all asks begin with "Who knows", and
 * somebody found for one must not stand there as an answer to the next.
 */
export function isSameAsk(before: string, text: string): boolean {
  const [a, b] = [before.toLowerCase(), text.toLowerCase()];
  return a !== '' && b !== '' && (a.startsWith(b) || b.startsWith(a));
}

/** AI's tags for a second search; none when the first search matched them all already. */
export function tagsToAdd(aiTags: readonly string[], found: readonly string[]): readonly string[] {
  return aiTags.some((tag) => !found.includes(tag)) ? aiTags : [];
}

/** A person on the bloom (NetworkGraph's `people` prop). `line`: what they can help with, while there are few. */
export type BloomPerson = { id: string; firstName: string; face: number; helps?: string[] };

export type Bloom = {
  /** Everyone I met, closest first: pass as <NetworkGraph people>. */
  people: BloomPerson[];
  /** The 8 closest (the petals). */
  petals: BloomPerson[];
  /** How many more I met beyond the petals (the ribbon; never shown as a number). */
  ribbonCount: number;
};

export const PETALS = 8;
/** With so few people there is room for what each can help with. */
const FEW = 3;

/** Met contacts only, by closeness. Introduced contacts are never petals. */
export function bloom(contacts: readonly NetworkContact[]): Bloom {
  const met = contacts
    .filter((c) => c.kind === 'met')
    .sort((a, b) => (a.closeness_rank ?? Infinity) - (b.closeness_rank ?? Infinity))
    .map((c, _, all): BloomPerson => ({
      id: c.id,
      firstName: c.first_name,
      face: c.avatar,
      ...(all.length <= FEW && c.tags.length > 0 ? { helps: c.tags.slice(0, 2).map(formatTag) } : null),
    }));
  return { people: met, petals: met.slice(0, PETALS), ribbonCount: Math.max(0, met.length - PETALS) };
}

/** Two people of my network whom I introduced to each other, whichever comes first. */
export const joinKey = ({ a, b }: { a: string; b: string }) => [a, b].sort().join(' ');

/** The threads on the map; those not in `seen` draw themselves. */
export const threads = (made: readonly { a: string; b: string }[], seen: readonly string[]) =>
  made.map(({ a, b }) => ({ a, b, fresh: !seen.includes(joinKey({ a, b })) }));

/** One person in All people or a search's "Already connected". */
export type PersonRowVM = {
  id: string;
  firstName: string;
  face: number;
  /** Introduced, not met: the dashed ring (Avatar weakTie). */
  weakTie: boolean;
  /** Met: their tags, "Product design, Branding, Figma". Introduced: "Introduced by Sam". */
  subtitle: string;
  accessibilityLabel: string;
  /** Where tapping the row (or the name) goes: /person/<id> or /intro/<id>. */
  href: string;
};

function introducedLine(name: string | null): string | null {
  return name ? `Introduced by ${name}` : null;
}

export function personRow(
  p: Pick<NetworkContact, 'id' | 'first_name' | 'avatar' | 'tags' | 'kind' | 'introduced_by_name'>,
): PersonRowVM {
  const weakTie = p.kind === 'introduced';
  const subtitle = (weakTie ? introducedLine(p.introduced_by_name) : null) ?? formatTagLine(p.tags);
  return {
    id: p.id,
    firstName: p.first_name,
    face: p.avatar,
    weakTie,
    subtitle,
    accessibilityLabel: subtitle ? `${p.first_name}. ${subtitle}` : p.first_name,
    href: weakTie ? routes.intro(p.id) : routes.person(p.id),
  };
}

/** Why somebody is among the found: their tags that match, or else their first ones. Two at most, so the line is not cut off. */
export function whyTags(tags: readonly string[], query: string, matched: readonly string[] = []): string[] {
  const hit = tags.filter((t) => matched.includes(t) || touches(formatTag(t), query));
  return (hit.length > 0 ? hit : tags).slice(0, 2);
}

/** One matched tag that is the very word I typed tells me nothing. */
export const isEcho = (chips: SearchVM['chips'], ask: string) =>
  chips.length === 1 && chips[0]?.label.toLowerCase() === tidy(ask).toLowerCase();

/**
 * Keyword results first, AI-refined results added when they arrive (Journey 2). Rows that
 * are already on screen never move: refined results only add rows, add chips, raise a
 * count, or add matched tags. So the list stays usable while it refines.
 */
export function mergeSearch(
  keyword: SearchResult | undefined,
  refined: SearchResult | undefined,
): SearchResult | undefined {
  if (!refined) return keyword;
  if (!keyword) return refined;
  const tags = [...keyword.tags, ...refined.tags.filter((t) => !keyword.tags.includes(t))];

  const refinedDirect = new Map(refined.direct.map((d) => [d.id, d]));
  const direct: DirectMatch[] = keyword.direct.map((d) => {
    const r = refinedDirect.get(d.id);
    if (!r) return d;
    return { ...d, matched_tags: [...d.matched_tags, ...r.matched_tags.filter((t) => !d.matched_tags.includes(t))] };
  });
  for (const r of refined.direct) if (!keyword.direct.some((d) => d.id === r.id)) direct.push(r);

  const refinedThrough = new Map(refined.through.map((t) => [t.mutual.id, t]));
  const through: ThroughMatch[] = keyword.through.map((t) => {
    const r = refinedThrough.get(t.mutual.id);
    return r && r.count > t.count ? { ...t, count: r.count } : t;
  });
  for (const r of refined.through) if (!keyword.through.some((t) => t.mutual.id === r.mutual.id)) through.push(r);

  return { tags, direct, through };
}

/** "Through your connections": "Sam" over "1 person can help", and an "Ask Sam" pill. */
export type ThroughRowVM = {
  key: string;
  mutual: { id: string; firstName: string; face: number };
  title: string;
  subtitle: string;
  askLabel: string;
  accessibilityLabel: string;
  askTarget: AskTarget;
};

/** "Already connected": name, why they are here, a "Message" button. */
export type DirectRowVM = PersonRowVM & {
  /** My own words get two lines; tags one. */
  lines: 1 | 2;
  messageLabel: string;
};

export type SearchVM = {
  chips: { tag: string; label: string }[];
  through: ThroughRowVM[];
  direct: DirectRowVM[];
};

/** One of my people found on this phone, by name, tag or my line about them. */
export type MineFound = { row: PersonRowVM & { lines: 1 | 2 }; in: FoundIn };

/** My own people first, as this phone found them, then those only the server's tags found. `ask`: the words in the field now. */
export function searchVM(result: SearchResult | undefined, ask: string, mine: readonly MineFound[] = []): SearchVM {
  const known = new Set(mine.map((m) => m.row.id));
  const theirs = (result?.direct ?? []).filter((d) => !known.has(d.id));
  return {
    chips: (result?.tags ?? []).map((tag) => ({ tag, label: formatTag(tag) })),
    direct: [
      ...mine.map(({ row }) => ({ ...row, messageLabel: networkCopy.message })),
      ...theirs.map((d) => ({
        ...personRow({ ...d, tags: whyTags(d.tags, ask, d.matched_tags) }),
        lines: 1 as const,
        messageLabel: networkCopy.message,
      })),
    ],
    through: (result?.through ?? []).map((t) => {
      const name = t.mutual.first_name;
      const mutual = { id: t.mutual.id, firstName: name, face: t.mutual.avatar };
      return {
        key: t.mutual.id,
        mutual,
        title: name,
        subtitle: peopleCanHelp(t.count),
        askLabel: `Ask ${name}`,
        accessibilityLabel: `${name} knows ${countPeople(t.count)} who can help.`,
        askTarget: { mutual, count: t.count, ask: tidy(ask), tags: [...(result?.tags ?? [])] },
      };
    }),
  };
}

/** Names while they are few, then a number. */
const named = (names: readonly string[]) => (names.length <= 3 ? joinNames(names) : countPeople(names.length));

/** The results in one sentence, for a screen reader: who fits themselves, then whom to ask. */
export function searchSpoken({ through, direct }: Pick<SearchVM, 'through' | 'direct'>): string {
  const [only, ...more] = through;
  const ways = !only
    ? ''
    : more.length === 0
      ? only.accessibilityLabel.replace(/\.$/, '')
      : `${named(through.map((row) => row.title))} each know someone who can help`;
  if (direct.length === 0) return ways ? `${ways}.` : `${networkCopy.noMatch.title}, but you can ask someone anyway or keep looking.`;
  const found = `Found ${named(direct.map((row) => row.firstName))}`;
  return ways ? `${found}, and ${ways}.` : `${found}.`;
}
