import { useEffect, useRef, type RefObject } from 'react';
import { Platform, type ViewInstance } from 'react-native';

/**
 * A chip that is pressed away takes the keyboard's focus with it, and the next Tab would start at
 * the top of the page. Put `ref` on a View around the chips and call `next(i)` as chip `i` goes:
 * whichever button then stands at `i` (or the last one) gets the focus. Web only; VoiceOver and
 * TalkBack move on by themselves. Say what happened as well (<StatusText spokenOnly>).
 *
 * @example const { ref, next } = useChipFocus();
 * <TagChip onRemove={() => { next(i); remove(tag); }} />
 */
export function useChipFocus(): { ref: RefObject<ViewInstance | null>; next: (index: number) => void } {
  const ref = useRef<ViewInstance>(null);
  const waiting = useRef<number | null>(null);
  useEffect(() => {
    const index = waiting.current;
    if (Platform.OS !== 'web' || index === null) return;
    const row = ref.current as unknown as HTMLElement | null;
    const active = document.activeElement;
    // Still on the chip: it goes with a later render (a save writes the cache a moment after the press).
    if (active && row?.contains(active)) return;
    waiting.current = null;
    // Something else took the focus.
    if (active && active !== document.body) return;
    const buttons = row?.querySelectorAll<HTMLElement>('button, [role="button"]');
    if (buttons?.length) buttons[Math.min(index, buttons.length - 1)].focus({ preventScroll: true });
  });
  return {
    ref,
    next: (index) => {
      waiting.current = index;
    },
  };
}
