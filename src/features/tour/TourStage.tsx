import { useRef, type ReactNode } from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';

import { useTourStage } from './hooks';
import { inside, TAP_SLOP } from './model';
import { getPassHole } from './targets';

const native = Platform.OS !== 'web';

/**
 * Around the tab screens (app/(tabs)/_layout.tsx: <TourStage><TabSlot /></TourStage>).
 *
 * - Native: a tap that lands in a `pass` cut-out (it moved less than TAP_SLOP) moves the tour
 *   on. Touch events reach this view from any screen inside it, and the target still gets
 *   its own press. Web uses a click listener instead (Tour.tsx).
 * - While the tour shows, the screens leave the accessibility tree (aria-hidden: iOS
 *   accessibilityElementsHidden, Android no-hide-descendants, web aria-hidden), so a screen
 *   reader stays on the card. The tab bar is outside this view: iOS hides it through the
 *   tour's accessibilityViewIsModal; Android TalkBack can still reach it.
 */
export function TourStage({ children }: { children: ReactNode }) {
  const stage = useTourStage();
  const start = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = (e: GestureResponderEvent) => {
    start.current = e.nativeEvent.touches.length > 1 ? null : { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    const from = start.current;
    start.current = null;
    if (!from || !stage.hidden) return;
    const { pageX, pageY } = e.nativeEvent;
    if (Math.hypot(pageX - from.x, pageY - from.y) > TAP_SLOP) return;
    if (inside(getPassHole(), pageX, pageY)) stage.onPassTap();
  };

  return (
    <View
      style={{ flex: 1 }}
      aria-hidden={stage.hidden}
      onTouchStart={native ? onTouchStart : undefined}
      onTouchEnd={native ? onTouchEnd : undefined}
    >
      {children}
    </View>
  );
}
