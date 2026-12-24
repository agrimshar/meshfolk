import { useIsFocused } from 'expo-router';
import { useEffect, useRef, type RefObject } from 'react';
import { AccessibilityInfo, Platform, type Text } from 'react-native';

/** The title: a ref and, on the web, a place focus can go that Tab does not stop at. */
export type TitleFocus = { ref: RefObject<TextHandle | null>; tabIndex?: -1 };
type TextHandle = React.ComponentRef<typeof Text>;

/** Native: after the push has moved the screen in, or VoiceOver takes focus back to the top. */
const SETTLE_MS = 400;

/**
 * Moves focus to a screen's title when the person arrives there, so a screen reader starts with
 * it and the next Tab goes to the first control. Again on a way back, and whenever `step`
 * changes (one screen with several steps). Spread it on the title. Nothing is raised and nothing
 * scrolls: a screen that opens on a text field uses the field's autoFocus instead.
 *
 * @example <Text variant="display" accessibilityRole="header" {...useTitleFocus()}>…</Text>
 */
export function useTitleFocus(step?: string | number, enabled = true): TitleFocus {
  const ref = useRef<TextHandle>(null);
  const here = useIsFocused();
  useEffect(() => {
    if (!here || !enabled) return undefined;
    if (Platform.OS === 'web') {
      (ref.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
      return undefined;
    }
    const timer = setTimeout(() => {
      if (ref.current) AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [here, enabled, step]);
  return Platform.OS === 'web' ? { ref, tabIndex: -1 } : { ref };
}
