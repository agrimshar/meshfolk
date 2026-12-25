// Network, All people and search: copy and pure view models. Asking: askModel.ts.
import { meetCopy } from '@/features/meet/model';
import { touches } from '@/features/memory/search';
import type { DirectMatch, NetworkContact, SearchResult, ThroughMatch } from '@/lib/api.types';
import { countPeople, joinNames, tidy } from '@/lib/format';
import { formatTag } from '@/lib/tags';

import { MAX_ASK, mayKnow, midSentence, type AskTarget } from './askModel';
import { keptCopy } from './keptModel';

export type { AskTarget } from './askModel';

export const networkCopy = {
  title: 'Network',
  searchLabel: 'Search your network',
  searchPlaceholder: 'What do you need help with?',
  /** Where the longer one would be cut: a narrow phone, large text. */
  searchPlaceholderShort: 'Ask for help…',
  allPeople: 'All people',
  /** Nobody met yet: the way to the first one, and an ask that can wait for them. */
  empty: {
    // The last space does not break: on a narrow phone the second line is "goes here".
    title: 'Your first person goes\u00a0here',
    /** The same sentence as on Meet. */
    body: meetCopy.firstSub,
    /** On a short phone. */
    bodyShort: meetCopy.firstSubShort,
    showCode: 'Show my code',
    write: "Write down what you're looking for",
    kept: keptCopy.title,
  },
  throughLabel: 'Through your connections',
  directLabel: 'Already connected',
  message: 'Message',
  privacyCaption: 'Names stay private. Your connection picks who to introduce.',
  /** Nobody matches: never the end (docs/product.md, "An ask never hits a wall"). */
  noMatch: {
    title: 'No one matches yet',
    body: "Keep looking, and you'll hear when someone may be able to help.",
    askAnyone: 'Ask someone anyway',
    keep: 'Keep looking',
    see: keptCopy.title,
    /** Once these words are kept, in place of the body; `until`: "Until Feb 22". */
    keptUntil: (until: string) => `${keptCopy.kept.slice(0, -1)}, ${until.replace(/^U/, 'u')}.`,
  },
  /** Too many searches (rate_limited): the server rests, this phone still finds my own people. */
  resting: { title: 'That is a lot of searching', body: 'Try again in a while. The people you know still show up as you type.' },
  cancel: 'Cancel',
  /** True to supabase/functions/ai: it gets the words of the ask and a list of tags. Who fits, our own server finds. */
  aiLine: 'AI finds the tags behind your ask. Names in your network stay private.',
  /** The same place for someone who has not said yes to AI. */
  plainLine: 'First the people you know, then who of them may know someone.',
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

/** A longer gap than this between two changes is no typing: the person was thinking, or came back. */
const STILL_TYPING_MS = 1_500;
/** Nobody waits longer than this for a search; Return is always at once. */
const LONGEST_REST_MS = 1_200;

/** How far apart this person's letters come (ms): the last one counts for half. 0 before the second letter. */
export function typingGap(before: number, since: number): number {
  if (since > STILL_TYPING_MS) return before;
  return before === 0 ? since : (before + since) / 2;
}

/**
 * How long typing must rest before a search: `least`, and for someone who types slowly twice the time
 * they take for a letter. A fixed rest is shorter than their next letter, so every letter of a
 * sentence would be a search, and a few sentences would use up what the server allows in an hour.
 */
export const restBeforeSearch = (gap: number, least: number) => Math.min(Math.max(least, gap * 2), LONGEST_REST_MS);

/** Longer than this an example would be a paragraph on a chip. */
const EXAMPLE_MAX = 60;
const EXAMPLES = 3;

const unlikeBefore = (ask: string, i: number, all: readonly string[]) => all.findIndex((o) => o.toLowerCase() === ask.toLowerCase()) === i;

/**
 * Example asks, those that find somebody first: "Help with product design", from the tags of the one I
 * know best; up to two of my own from before (`mine`: those that found somebody, the newest first);
 * then the fixed ones, first any that a connection's tags answer. Never what people I have not met know.
 */
export function exampleAsks(mine: readonly string[], contacts: readonly NetworkContact[] = []): string[] {
  const tags = [...contacts].sort(byCloseness).flatMap((c) => c.tags.map(formatTag));
  const own = mine.map((ask) => tidy(ask).replace(/[.]$/, '')).filter((ask) => canSearch(ask) && ask.length <= EXAMPLE_MAX);
  const answered = (ask: string) => Number(tags.some((tag) => touches(ask, tag)));
  return [
    ...tags.slice(0, 1).map((tag) => `Help with ${midSentence(tag)}`),
    ...own.filter(unlikeBefore).slice(0, 2),
    ...[...networkCopy.examples].sort((a, b) => answered(b) - answered(a)),
  ]
    .filter(unlikeBefore)
    .slice(0, EXAMPLES);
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
};

/** With so few people there is room for what each can help with. */
const FEW = 3;

const byCloseness = (a: NetworkContact, b: NetworkContact) => (a.closeness_rank ?? Infinity) - (b.closeness_rank ?? Infinity);

/** Met contacts only, by closeness. Introduced contacts are never petals. */
export function bloom(contacts: readonly NetworkContact[]): Bloom {
  const met = contacts
    .filter((c) => c.kind === 'met')
    .sort(byCloseness)
    .map((c, _, all): BloomPerson => ({
      id: c.id,
      firstName: c.first_name,
      face: c.avatar,
      ...(all.length <= FEW && c.tags.length > 0 ? { helps: c.tags.slice(0, 2).map(formatTag) } : null),
    }));
  return { people: met };
}

/** Two people of my network whom I introduced to each other, whichever comes first. */
export const joinKey = ({ a, b }: { a: string; b: string }) => [a, b].sort().join(' ');

/** The threads on the map; those not in `seen` draw themselves. */
export const threads = (made: readonly { a: string; b: string }[], seen: readonly string[]) =>
  made.map(({ a, b }) => ({ a, b, fresh: !seen.includes(joinKey({ a, b })) }));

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

/** "Through your connections": "Sam may know 3 people who can help", and "Ask Sam". */
export type ThroughRowVM = {
  key: string;
  mutual: { id: string; firstName: string; face: number };
  /** Said and shown: it names the person I ask, and never who or what stands behind them. */
  title: string;
  /** How many covered faces are drawn: 1 to 3, however many there are. */
  covered: number;
  askTarget: AskTarget;
};

export type SearchVM = {
  chips: { tag: string; label: string }[];
  through: ThroughRowVM[];
};

const COVERED_MOST = 3;

/** What the server found: the tags behind the ask, and whom to ask. My own people are findMine() in people.ts. `ask`: the words in the field now. */
export function searchVM(result: SearchResult | undefined, ask: string): SearchVM {
  return {
    chips: (result?.tags ?? []).map((tag) => ({ tag, label: formatTag(tag) })),
    through: (result?.through ?? []).map((t) => {
      const mutual = { id: t.mutual.id, firstName: t.mutual.first_name, face: t.mutual.avatar };
      return {
        key: mutual.id,
        mutual,
        title: `${mutual.firstName} ${mayKnow(t.count)}`,
        covered: Math.min(t.count, COVERED_MOST),
        askTarget: { mutual, count: t.count, ask: tidy(ask), tags: [...(result?.tags ?? [])] },
      };
    }),
  };
}

/** Names while they are few, then a number. */
const named = (names: readonly string[]) => (names.length <= 3 ? joinNames(names) : countPeople(names.length));

/** The results in one sentence, for a screen reader: who fits themselves, then whom to ask. */
export function searchSpoken({ through, direct }: { through: readonly ThroughRowVM[]; direct: readonly { firstName: string }[] }): string {
  const [only, ...more] = through;
  const ways = !only ? '' : more.length === 0 ? only.title : `${named(through.map((row) => row.mutual.firstName))} may each know someone who can help`;
  if (direct.length === 0) return ways ? `${ways}.` : `${networkCopy.noMatch.title}. ${networkCopy.noMatch.body}`;
  const found = `Found ${named(direct.map((row) => row.firstName))}`;
  return ways ? `${found}, and ${ways}.` : `${found}.`;
}
