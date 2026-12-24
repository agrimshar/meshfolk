import { useEffect, useRef, type RefObject } from 'react';
import { AccessibilityInfo, Platform, type Text } from 'react-native';

import { useOwnScreenInFront } from './openPopups';

/** The title: a ref and, on the web, a place focus can go that Tab does not stop at. */
export type TitleFocus = { ref: RefObject<TextHandle | null>; tabIndex?: -1 };
type TextHandle = React.ComponentRef<typeof Text>;

/** Native: after the push has moved the screen in, or VoiceOver takes focus back to the top. */
const SETTLE_MS = 400;

/**
 * Moves focus to a title when the person arrives at it, so a screen reader starts with it and the
 * next Tab goes to the first control. Spread it on the title. Again whenever `step` changes (one
 * screen with several steps, a card that opens in place) and each time `enabled` turns true.
 * Nothing is raised and nothing scrolls. On a way back nothing moves: the person goes on where
 * they left (on the web <Screen> sees to it).
 *
 * A screen whose title is a ScreenHeader with a back button needs none of this, and on the web no
 * screen does for its arrival. A screen that opens on a text field uses the field's autoFocus.
 *
 * @example <Text variant="display" accessibilityRole="header" {...useTitleFocus(step)}>…</Text>
 */
export function useTitleFocus(step: string | number = '', enabled = true): TitleFocus {
  const ref = useRef<TextHandle>(null);
  const at = useRef<string | number | null>(null);
  const here = useOwnScreenInFront();
  useEffect(() => {
    if (!enabled) at.current = null;
    if (!here || !enabled || at.current === step) return undefined;
    if (Platform.OS === 'web') {
      at.current = step;
      (ref.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
      return undefined;
    }
    const timer = setTimeout(() => {
      at.current = step;
      if (ref.current) AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [here, enabled, step]);
  return Platform.OS === 'web' ? { ref, tabIndex: -1 } : { ref };
}
