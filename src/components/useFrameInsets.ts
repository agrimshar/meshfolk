import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { bottomLift } from './bottomLift';

/**
 * Turns a distance measured in the 390x844 design frame into a device distance.
 *
 * The frames assume a 47px status bar and a 34px home indicator. A frame value is kept
 * as drawn, and a phone that needs more room gets more:
 *   top(56)    -> 56 on web, 71 on an iPhone 17 Pro (62px inset): the part above 47px is added
 *   bottom(28) -> 28 on web and over a home indicator, 60 over Android's three buttons (bottomLift.ts)
 * Use it for anything pinned to the top or bottom edge: Screen padding, the tab bar,
 * the composer, the All people pill, the tour card.
 */
export function useFrameInsets() {
  const insets = useSafeAreaInsets();
  const { designInsets } = useTheme().layout;
  const extraTop = Math.max(0, insets.top - designInsets.top);
  const extraBottom = bottomLift(insets.bottom, designInsets.bottom);
  return {
    top: (framePx: number) => framePx + extraTop,
    bottom: (framePx: number) => framePx + extraBottom,
    left: insets.left,
    right: insets.right,
  };
}
