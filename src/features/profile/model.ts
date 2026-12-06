// Pure view models for Your profile (14, popups 43 to 45), a Connection profile (11, 12) and
// the Introduced contact screen (27, 34). Copy is word for word from the frames; lines marked
// "decided" are not drawn anywhere and were chosen here.
import type { ContactProfile, MyProfile, NetworkContact } from '@/lib/api.types';
import { charCount, metInPersonLine } from '@/lib/format';
import { MAX_TAG_LENGTH, MAX_TAGS, formatTag, normalizeTag } from '@/lib/tags';
import type { ThemePreference } from '@/theme/schemePreference';

/** The one sentence: 120 characters (profiles_bio_check). */
export const MAX_SENTENCE = 120;
/** First name: 40 characters (profiles_first_name_check). */
export const MAX_FIRST_NAME = 40;
/** "Add a tag" shows this many suggestions (frame 44 shows three). */
export const MAX_SUGGESTIONS = 3;

export const profileCopy = {
  title: 'Your profile',
  back: 'Back',
  changeAvatar: 'Change avatar',
  sentenceLabel: 'What people can come to you for',
  /** decided: Your profile with no sentence. The EditCard shows this; tapping it edits. */
  sentenceEmpty: 'Add one sentence.',
  tagsLabel: 'Your tags',
  signOut: 'Sign out',
  /** The row that opens the Blocked screen (fixes F7; frame 40: "You can unblock from Your profile."). */
  blockedLabel: 'Blocked',
  /** decided: the row under Sign out (not drawn; App Review 5.1.1(v)). */
  deleteAccount: 'Delete account',
  /** decided (handoff F1): the row above the sign-in method. */
  appearance: 'Appearance',
} as const;

/** decided (handoff F1, frame 2.5): the Appearance choices, in this order. System is the default. */
export const appearanceSegments = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
] as const satisfies readonly { key: ThemePreference; label: string }[];

/** The Delete account confirm, word for word from the fixes handoff (F4). */
export const deleteAccountCopy = {
  title: 'Delete your account?',
  body: "Your profile, connections and chats are removed. This can't be undone.",
  confirm: 'Delete account',
  cancel: 'Cancel',
} as const;

export const avatarCopy = {
  title: 'Pick your monster',
  body: 'This is how people see you everywhere in meshfolk.',
  save: 'Save',
  close: 'Close',
} as const;

export const sentenceCopy = {
  title: 'What can people come to you for?',
  fieldLabel: 'What can people come to you for',
  hint: 'One sentence. Your tags follow it.',
  save: 'Save',
  close: 'Close',
} as const;

export const addTagCopy = {
  title: 'Add a tag',
  fieldLabel: 'Tag',
  suggestionsLabel: 'Suggested from your sentence',
  submit: 'Add tag',
  close: 'Close',
  /** decided */
  duplicate: 'You already have that tag.',
  /** decided */
  tooMany: `You can have up to ${MAX_TAGS} tags. Remove one first.`,
} as const;

export const personCopy = {
  back: 'Back',
  more: 'More',
  message: 'Message',
} as const;

/** Frame 2.4: the title above a direct connection's sentence, "Come to Mae for". */
export function bioLabel(firstName: string): string {
  return `Come to ${firstName} for`;
}

export const introducedCopy = {
  back: 'Back',
  notConnectedTitle: 'Not connected yet',
  notConnectedSub: "You were introduced, not met. Scan each other's code in person to connect fully.",
  openChat: 'Open group chat',
} as const;

/** "Monster 1" to "Monster 8" (frame 43). face is 0 to 7. */
export function monsterLabel(face: number): string {
  return `Monster ${face + 1}`;
}

/** The 8 faces in "Pick your monster" order. */
export const FACES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/** A tag I can remove: TagChip onRemove (its label "Remove Data engineering" comes from the chip). */
export type EditableTagVM = {
  tag: string;
  label: string;
  removeLabel: string;
};

export function editableTags(tags: readonly string[]): EditableTagVM[] {
  return tags.map((tag) => ({ tag, label: formatTag(tag), removeLabel: `Remove ${formatTag(tag)}` }));
}

/** Tags on someone's profile: shared ones in the "match" tone, the rest "outline" (frames 11, 27). */
export type ProfileTagVM = {
  tag: string;
  label: string;
  tone: 'match' | 'outline';
};

export function profileTags(tags: readonly string[], myTags: readonly string[]): ProfileTagVM[] {
  const mine = new Set(myTags);
  return tags.map((tag) => ({ tag, label: formatTag(tag), tone: mine.has(tag) ? 'match' : 'outline' }));
}

/** "68 / 120" under the sentence field (frame 45). */
export function sentenceCounter(text: string): string {
  return charCount(text.length, MAX_SENTENCE);
}

/**
 * Suggestions for "Add a tag": the AI's tags first, then the local ones, without tags I
 * already have, at most three.
 */
export function suggestionList(
  ai: readonly string[] | null,
  fallback: readonly string[],
  current: readonly string[],
  max: number = MAX_SUGGESTIONS,
): string[] {
  const out: string[] = [];
  for (const raw of [...(ai ?? []), ...fallback]) {
    const tag = normalizeTag(raw);
    if (tag && !current.includes(tag) && !out.includes(tag)) out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

export type AddTagCheck = { tag: string | null; error: string | null };

/** What "Add tag" would add, or why it cannot. An empty field adds nothing and says nothing. */
export function checkNewTag(input: string, current: readonly string[]): AddTagCheck {
  const tag = normalizeTag(input);
  if (!tag) return { tag: null, error: null };
  if (current.includes(tag)) return { tag: null, error: addTagCopy.duplicate };
  if (current.length >= MAX_TAGS) return { tag: null, error: addTagCopy.tooMany };
  return { tag, error: null };
}

/**
 * update_profile writes the whole tag list. An edit made on this device's copy (`base` ->
 * `next`) is applied to the server's current list (`fresh`), so a tag added or removed on
 * another device since is kept: my removals leave, my additions join at the end, in order.
 */
export function mergeTagEdit(fresh: readonly string[], base: readonly string[], next: readonly string[]): string[] {
  const removed = new Set(base.filter((t) => !next.includes(t)));
  const kept = fresh.filter((t) => !removed.has(t));
  const added = next.filter((t) => !base.includes(t) && !kept.includes(t));
  return [...kept, ...added];
}

/** Typed tag text is capped at the stored length, in code points as the database counts. */
export function capTagInput(text: string): string {
  const chars = Array.from(text);
  return chars.length <= MAX_TAG_LENGTH ? text : chars.slice(0, MAX_TAG_LENGTH).join('');
}

/** Your profile's sentence card. */
export function sentenceCard(profile: Pick<MyProfile, 'bio'> | null): { text: string; empty: boolean } {
  const bio = profile?.bio?.trim();
  return bio ? { text: bio, empty: false } : { text: profileCopy.sentenceEmpty, empty: true };
}

/** The Connection profile of a met contact (11, 12). */
export type PersonVM = {
  firstName: string;
  face: number;
  /** "Met in person, Nov 12". */
  metLine: string;
  /** Their one sentence. Frames 11 and 12 draw a Sam without one; when set, show it under metLine. */
  bio: string | null;
  /** "Come to Sam for": the title above the sentence (frame 2.4). */
  bioLabel: string;
  tags: ProfileTagVM[];
  /** The NoteCard: "Sam can introduce you" / "Say what you need. Sam picks the right person." (F19). */
  note: { title: string; sub: string };
  /**
   * get_profile's can_introduce (F20): both connection rows exist. False after Sam removed me
   * from his network: show neither the NoteCard nor "Ask Sam for help".
   */
  canIntroduce: boolean;
  askLabel: string;
  messageLabel: string;
};

export function personVM(
  p: Pick<ContactProfile, 'first_name' | 'avatar' | 'tags' | 'connected_at'> & {
    bio?: string | null;
    can_introduce?: boolean;
  },
  myTags: readonly string[],
  now: Date = new Date(),
): PersonVM {
  const name = p.first_name;
  return {
    firstName: name,
    face: p.avatar,
    metLine: metInPersonLine(p.connected_at, now),
    bio: p.bio?.trim() ? p.bio.trim() : null,
    bioLabel: bioLabel(name),
    tags: profileTags(p.tags, myTags),
    // A met contact can be asked while both connection rows exist (can_introduce, F20); an
    // introduced contact never gets this screen. The name once per sentence (F19).
    note: { title: `${name} can introduce you`, sub: `Say what you need. ${name} picks the right person.` },
    canIntroduce: p.can_introduce ?? true,
    askLabel: `Ask ${name} for help`,
    messageLabel: personCopy.message,
  };
}

/** The Introduced contact screen (27, 34). */
export type IntroducedVM = {
  firstName: string;
  face: number;
  /** "Introduced by Sam"; null if Sam deleted their account (show no line). */
  introducedLine: string | null;
  tags: ProfileTagVM[];
  note: { title: string; sub: string };
  /** "Open group chat"; null when I left that chat (show no button). */
  openChatLabel: string | null;
};

export function introducedVM(
  p: Pick<ContactProfile, 'first_name' | 'avatar' | 'tags'> & {
    introduced_by_name: string | null;
    intro_conversation_id: string | null;
  },
  myTags: readonly string[],
): IntroducedVM {
  return {
    firstName: p.first_name,
    face: p.avatar,
    introducedLine: p.introduced_by_name ? `Introduced by ${p.introduced_by_name}` : null,
    tags: profileTags(p.tags, myTags),
    note: { title: introducedCopy.notConnectedTitle, sub: introducedCopy.notConnectedSub },
    openChatLabel: p.intro_conversation_id ? introducedCopy.openChat : null,
  };
}

/** A profile to draw at once from the network list while get_profile loads. */
export function profileFromNetwork(c: NetworkContact): ContactProfile {
  return c.kind === 'met'
    ? {
        id: c.id,
        first_name: c.first_name,
        avatar: c.avatar,
        kind: 'met',
        tags: c.tags,
        connected_at: c.connected_at,
        bio: null,
        introduced_by_name: null,
        intro_conversation_id: null,
        // Until get_profile answers: true for almost every met contact (both rows exist).
        can_introduce: true,
      }
    : {
        id: c.id,
        first_name: c.first_name,
        avatar: c.avatar,
        kind: 'introduced',
        tags: c.tags,
        connected_at: c.connected_at,
        bio: null,
        introduced_by_name: c.introduced_by_name,
        intro_conversation_id: null,
        can_introduce: false,
      };
}
