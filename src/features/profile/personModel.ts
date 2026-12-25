// The page of someone in my network, as pure rules: a connection I met, or a contact I was
// introduced to. One shape for both.
import type { ContactProfile, NetworkContact } from '@/lib/api.types';
import { errorCode } from '@/lib/errors';
import { formatTag } from '@/lib/tags';

export const personCopy = {
  back: 'Back',
  more: 'More',
  message: 'Message',
  /** The whole of it, with the name, is said: "Ask Sam for help". */
  ask: 'Ask for help',
  retry: 'Try again',
  openGroupChat: 'Open group chat',
  showCode: 'Show my code',
  /** On an empty private line about somebody I have not met: nothing about where. */
  introducedPrompt: (name: string) => `What do you want to remember about ${name}?`,
} as const;

/** Tags on someone's page: the ones I have too in the "match" tone, the rest "outline". */
export type ProfileTagVM = {
  tag: string;
  label: string;
  tone: 'match' | 'outline';
};

export function profileTags(tags: readonly string[], myTags: readonly string[]): ProfileTagVM[] {
  const mine = new Set(myTags);
  return tags.map((tag) => ({ tag, label: formatTag(tag), tone: mine.has(tag) ? 'match' : 'outline' }));
}

export type PersonVM = {
  id: string;
  firstName: string;
  face: number;
  /** Not met in person yet: the dashed ring, always with `introducedLine` or the story's last line. */
  weakTie: boolean;
  /** "Introduced by Sam"; null for a connection, and when Sam's account is gone. */
  introducedLine: string | null;
  /** What they can help with: "Come to Sam for", their sentence and their tags. Null when they gave neither. `waiting`: a sentence may still come. */
  help: { title: string; sentence: string | null; waiting: boolean; tags: ProfileTagVM[] } | null;
};

/** `loading`: `p` stands in until the server answers. The network list has no sentence, so its place is kept. */
export function personVM(p: ContactProfile, myTags: readonly string[], loading = false): PersonVM {
  const sentence = p.bio?.trim() || null;
  return {
    id: p.id,
    firstName: p.first_name,
    face: p.avatar,
    weakTie: p.kind === 'introduced',
    introducedLine: p.kind === 'introduced' && p.introduced_by_name ? `Introduced by ${p.introduced_by_name}` : null,
    help:
      sentence || p.tags.length > 0
        ? { title: `Come to ${p.first_name} for`, sentence, waiting: loading && p.kind === 'met' && !sentence, tags: profileTags(p.tags, myTags) }
        : null,
  };
}

/** A page to draw at once from the network list while get_profile loads, and when it cannot. */
export function profileFromNetwork(c: NetworkContact): ContactProfile {
  const same = {
    id: c.id,
    first_name: c.first_name,
    avatar: c.avatar,
    tags: c.tags,
    connected_at: c.connected_at,
    bio: null,
    intro_conversation_id: null,
    note: c.note,
  };
  return c.kind === 'met'
    ? // Until get_profile answers: true for almost everyone I met (both rows exist).
      { ...same, kind: 'met', introduced_by_name: null, can_introduce: true }
    : { ...same, kind: 'introduced', introduced_by_name: c.introduced_by_name, can_introduce: false };
}

export type PageStatus = 'loading' | 'ready' | 'unavailable' | 'error';

/**
 * What to draw. not_allowed wins over anything this phone knows: after a block the refetch fails
 * and the query keeps the old page, which must not be drawn. invalid_input (a malformed id) reads
 * the same way. Any other failure leaves the page as the network list has it, so a line that is
 * being written stays under the finger.
 */
export function pageOf(
  q: { data?: ContactProfile; isError: boolean; error: unknown },
  known: ContactProfile | undefined,
  validId: boolean,
): { status: PageStatus; data?: ContactProfile } {
  const code = q.isError ? errorCode(q.error) : null;
  if (!validId || code === 'not_allowed') return { status: 'unavailable' };
  const data = q.data ?? known;
  if (data) return { status: 'ready', data };
  if (!q.isError) return { status: 'loading' };
  return { status: code === 'invalid_input' ? 'unavailable' : 'error' };
}
