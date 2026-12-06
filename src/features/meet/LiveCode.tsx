import { useIsFocused } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Figure, QRFrame, Text } from '@/components';
import { useTourTarget } from '@/features/tour/targets';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import type { MyCodeModel } from './hooks';

/** QRFrame's own sizes (QRFrame.tsx): the peeker 64 tall overlapping the code by 26, the 240px code, the 20px timer row. */
const PEEKER = 64;
const PEEKER_OVERLAP = 26;
const CODE = 240;
const TIMER_ROW = 20;

/**
 * My live code on Meet: <QRFrame> while there is a code, and the same space held while the
 * next one loads (useMyCode drops a code one second before it expires and when it is scanned,
 * so `link` is null between codes).
 *
 * - Under QRFrame sits a copy of its layout with no code: the peeker, an empty square and the
 *   timer row. It keeps the space and the peeker still while no code is shown; the timer row
 *   holds the hook's error line when the code could not be made.
 * - Each code fades in over QRFrame's cross-fade time (Reduce Motion: the 120ms fade). An
 *   old code is never on screen: it leaves the moment the hook drops it.
 * - A screen reader hears "Your code. New code in 60 seconds." once, when the first code
 *   appears after Meet comes into view (web: a polite live region; the native announce is a
 *   no-op there).
 * - `size`: the code's side, 240 as drawn; less on a short window (meetLayout.ts), never
 *   under layout.meetCodeMin. The peeker and the timer row keep their sizes.
 */
export function LiveCode({ code, size = CODE, style }: { code: MyCodeModel; size?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const live = useAnnounceOnce(code.link !== null, code.announcement);
  // The guided tour (F17) points at the code square, not the peeker or the timer.
  const codeRef = useTourTarget('meetCode');

  return (
    <View style={[{ alignSelf: 'stretch', alignItems: 'center' }, style]}>
      <Figure scene="peeker-head" height={PEEKER} style={{ marginBottom: -PEEKER_OVERLAP }} />
      <View ref={codeRef} collapsable={false} testID="tour-meet-qr" style={{ width: size, height: size }} />
      <View style={{ marginTop: theme.space[4], minHeight: TIMER_ROW, justifyContent: 'center' }}>
        {code.error && !code.link ? (
          <Text variant="caption" color="error" align="center" accessibilityRole="alert">
            {code.error}
          </Text>
        ) : null}
      </View>
      {code.link ? (
        <FadeIn>
          <QRFrame link={code.link} secondsLeft={code.secondsLeft} size={size} />
        </FadeIn>
      ) : null}
      {Platform.OS === 'web' ? (
        <View aria-live="polite" style={visuallyHidden}>
          <Text>{live}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Lays QRFrame exactly over the held space and fades it in once, on mount. */
function FadeIn({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0);
  useEffect(() => {
    opacity.set(
      withTiming(1, {
        duration: reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.qrCrossFade,
        easing: theme.motion.easings.fade,
      }),
    );
  }, [opacity, reduceMotion, theme.motion.durations, theme.motion.easings.fade]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }, style]}>
      {children}
    </Animated.View>
  );
}

/**
 * Says `text` once when `shown` first turns true while the screen is in view; again only
 * after the screen has left and come back. Returns the web live-region text.
 */
function useAnnounceOnce(shown: boolean, text: string): string {
  const inView = useIsFocused();
  // The words said for this visit; null until the first code appears. Set during render
  // (React's "adjust state on a prop change"), so the text is frozen at that second.
  const [said, setSaid] = useState<string | null>(null);
  if (!inView && said !== null) setSaid(null);
  else if (inView && shown && said === null) setSaid(text);
  useEffect(() => {
    if (said && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  return said ?? '';
}

/** In the accessibility tree, not on screen. */
const visuallyHidden: ViewStyle = { position: 'absolute', left: -10000, width: 1, height: 1, overflow: 'hidden' };
