import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, type View } from 'react-native';

import { focusAgain, focusTitle, hasFocus, setFrontScreen } from './focusVisible';
import { useOwnScreenInFront } from './openPopups';

type ScreenRef = RefObject<ComponentRef<typeof View> | null>;

/** Web: the person has been on a screen of this page. The first one keeps the browser's own start, the top of the page. */
let arrived = false;

/**
 * Web: where the keyboard focus goes when a screen comes to the front. The browser drops it on the
 * page body, because what had it is hidden now, and a screen reader stays silent.
 * - A new screen: its title (level 1), as soon as it is there.
 * - A way back: the control that had the focus when the person left, or the title if that is gone.
 * Something has the focus already (a field with autoFocus, the tab just pressed): left alone.
 *
 * <Screen> calls it for every screen: put the ref on the box around everything of the screen. On a
 * phone the system moves the focus, and useTitleFocus helps it.
 */
export function useScreenFocus(): ScreenRef {
  const ref: ScreenRef = useRef(null);
  const last = useRef<HTMLElement | null>(null);
  const inFront = useOwnScreenInFront();

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const screen = ref.current as unknown as HTMLElement | null;
    const remember = (e: FocusEvent) => {
      last.current = e.target as HTMLElement;
    };
    screen?.addEventListener('focusin', remember);
    return () => screen?.removeEventListener('focusin', remember);
  }, []);

  useEffect(() => {
    const screen = ref.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !inFront || !screen) return;
    setFrontScreen(screen);
    const first = !arrived;
    arrived = true;
    if (first || hasFocus() || focusAgain(last.current)) return;
    focusTitle();
  }, [inFront]);

  return ref;
}
