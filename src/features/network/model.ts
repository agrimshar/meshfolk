// Network, All people, search and the Ask popup: copy and pure view models.
import type { DirectMatch, NetworkContact, SearchResult, ThroughMatch } from '@/lib/api.types';
import { countPeople, joinNames, peopleCanHelp, tidy } from '@/lib/format';
import { routes } from '@/lib/routes';
import { formatTag, formatTagLine } from '@/lib/tags';

export const networkCopy = {
  /** Network (06, 07, 09). */
  title: 'Network',
  searchLabel: 'Search your network',
  searchPlaceholder: 'What do you need help with?',
  clearSearch: 'Clear search',
  /** The avatar at the right of the search bar (Network.html). */
  avatarLabel: 'Edit your tags',
  /** The avatar next to the title on the empty Network (NetworkEmpty.html). */
  profileLabel: 'Your profile',
  allPeople: 'All people',
  graphLabel: 'Your network: the people you met, and one line for each of everyone else',
  you: 'You',
  empty: { title: 'No connections yet', body: "Meet someone in person and scan each other's code." },
  /** Search results (10, 19). */
  throughLabel: 'Through your connections',
  directLabel: 'Already connected',
  message: 'Message',
  privacyCaption: 'Names stay private. Your contact picks who to introduce.',
  /** Not drawn: decided here. */
  noResults: { title: 'No one matches yet', body: 'Try other words, or meet more people in person.' },
  /** All people (08). */
  peopleTitle: 'People',
  peopleBack: 'Back to Network',
  findLabel: 'Find someone by name',
  findPlaceholder: 'Find by name',
  /** Not drawn: decided here. */
  noNameMatch: 'Nobody by that name.',
} as const;

export const askCopy = {
  close: 'Close',
  /** Placeholder when there is no ask to draft from (an ask from a profile). Not drawn. */
  placeholder: 'What do you need help with?',
} as const;

/** A person on the bloom (NetworkGraph's `people` prop). */
export type BloomPerson = { id: string; firstName: string; face: number };

export type Bloom = {
  /** Everyone I met, closest first: pass as <NetworkGraph people>. */
  people: BloomPerson[];
  /** The 8 closest (the petals). */
  petals: BloomPerson[];
  /** How many more I met beyond the petals (the ribbon; never shown as a number). */
  ribbonCount: number;
};

export const PETALS = 8;

/** Met contacts only, by closeness. Introduced contacts are never petals. */
export function bloom(contacts: readonly NetworkContact[]): Bloom {
  const met = contacts
    .filter((c) => c.kind === 'met')
    .sort((a, b) => (a.closeness_rank ?? Infinity) - (b.closeness_rank ?? Infinity))
    .map((c) => ({ id: c.id, firstName: c.first_name, face: c.avatar }));
  return { people: met, petals: met.slice(0, PETALS), ribbonCount: Math.max(0, met.length - PETALS) };
}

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

/** All people, in the server's order (met by closeness, then introduced), filtered by name. */
export function peopleRows(contacts: readonly NetworkContact[], query: string): PersonRowVM[] {
  const q = query.trim().toLowerCase();
  const rows = contacts.map(personRow);
  if (!q) return rows;
  const starts = rows.filter((r) => r.firstName.toLowerCase().startsWith(q));
  const contains = rows.filter((r) => !r.firstName.toLowerCase().startsWith(q) && r.firstName.toLowerCase().includes(q));
  return [...starts, ...contains];
}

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

/** Who the Ask popup is for. Built by the search rows and the Connection profile. */
export type AskTarget = {
  mutual: { id: string; firstName: string; face: number };
  /** "Sam knows 1 person who can help": the count from search; null from a profile. */
  count: number | null;
  /** The ask as typed in search; '' from a profile. */
  ask: string;
  /** The search's chips (stored form); [] from a profile. */
  tags: string[];
};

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

/** "Already connected": name, tags, an outlined "Message" pill. */
export type DirectRowVM = PersonRowVM & { messageLabel: string };

export type SearchVM = {
  chips: { tag: string; label: string }[];
  through: ThroughRowVM[];
  direct: DirectRowVM[];
};

export function searchVM(result: SearchResult | undefined, ask: string): SearchVM {
  if (!result) return { chips: [], through: [], direct: [] };
  return {
    chips: result.tags.map((tag) => ({ tag, label: formatTag(tag) })),
    through: result.through.map((t) => {
      const name = t.mutual.first_name;
      const mutual = { id: t.mutual.id, firstName: name, face: t.mutual.avatar };
      return {
        key: t.mutual.id,
        mutual,
        title: name,
        subtitle: peopleCanHelp(t.count),
        askLabel: `Ask ${name}`,
        accessibilityLabel: `${name} knows ${countPeople(t.count)} who can help. Ask ${name} for an introduction.`,
        askTarget: { mutual, count: t.count, ask: tidy(ask), tags: [...result.tags] },
      };
    }),
    direct: result.direct.map((d) => ({ ...personRow(d), messageLabel: networkCopy.message })),
  };
}

/** The Ask popup's line under the title (frame 20). */
export function askCountLine(mutualName: string, count: number | null): string {
  const picks = `${mutualName} picks who to introduce.`;
  return count === null ? picks : `${mutualName} knows ${countPeople(count)} who can help. ${picks}`;
}

/**
 * "Fundraising" -> "fundraising", "Développement web" -> "développement web" for use
 * mid-sentence; acronyms ("ML hiring", "iOS") stay. Letters of any language; counted in
 * characters, so a letter outside the BMP is never cut in two.
 */
export function midSentence(label: string): string {
  const first = label.split(' ')[0] ?? '';
  const head = Array.from(first)[0] ?? '';
  return Array.from(first).length > 1 && /^\p{Lu}[\p{Ll}\p{M}\p{N}]*$/u.test(first)
    ? head.toLowerCase() + label.slice(head.length)
    : label;
}

/**
 * The drafted request when AI is unavailable: plain, two sentences, editable.
 * With chips: "Hi Sam, I am looking for someone who knows fundraising and startups. Would you
 * introduce me to someone you know?" With only the ask: "Hi Sam, would you introduce me to
 * someone who can help with this? I need a lawyer." With neither (an ask from a profile):
 * just the greeting, for the person to finish.
 */
export function fallbackIntroDraft(ask: string, mutualName: string, tags: readonly string[]): string {
  if (tags.length > 0) {
    const topic = joinNames(tags.slice(0, 3).map((t) => midSentence(formatTag(t))));
    return `Hi ${mutualName}, I am looking for someone who knows ${topic}. Would you introduce me to someone you know?`;
  }
  const cleaned = tidy(ask);
  if (cleaned) {
    const sentence = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    const ended = /[.?!]$/.test(sentence) ? sentence : `${sentence}.`;
    return `Hi ${mutualName}, would you introduce me to someone who can help with this? ${ended}`;
  }
  return `Hi ${mutualName}, `;
}
