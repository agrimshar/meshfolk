// What a screen reader hears for a PersonRow. Pure.

export type PersonRowWords = {
  title: string;
  subtitle?: string;
  time?: string;
  /** The hook's own sentence, in place of title, subtitle and time. */
  accessibilityLabel?: string;
  unread?: boolean;
  muted?: boolean;
};

/**
 * "Sam, See you at the demo., 9:41", or the hook's sentence as it is. "New" comes first, because
 * it is why the row matters; "Muted" comes last. What the eye gets from a dot and an icon is
 * always in the words, whatever sentence the hook gives.
 */
export function personRowLabel({ title, subtitle, time, accessibilityLabel, unread, muted }: PersonRowWords): string {
  const words = accessibilityLabel ?? [title, subtitle, time].filter(Boolean).join(', ');
  if (!unread && !muted) return words;
  const sentence = /[.!?…]$/.test(words) ? words : `${words}.`;
  return [unread ? 'New.' : null, sentence, muted ? 'Muted.' : null].filter(Boolean).join(' ');
}
