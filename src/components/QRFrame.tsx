import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { CountdownRing } from './CountdownRing';
import { Figure } from './Figure';
import { QRCode } from './QRCode';
import { Text } from './Text';

/**
 * The live code on Meet (.mf-peek, .mf-peek__who, .mf-qr, .mf-qr__timer). Centred,
 * 40px below the screen title.
 *
 * A column, centred:
 * 1. <Figure scene="peeker-head" height={64}/> with marginBottom -26, drawn behind the
 *    code (zIndex 0; the code zIndex 1), so the monster peeks over its top edge.
 * 2. <QRCode value={link}/> at `size` (240 as drawn; Meet passes what its window has room for,
 *    never under layout.meetCodeMin, see src/features/meet/meetLayout.ts). When `link`
 *    changes, cross-fade the old code out and the new one in over 240ms
 *    (durations.qrCrossFade; Reduce Motion: 120ms fade). The screen never shows an expired
 *    code.
 * 3. 16px below, the timer: a row, 8px gap, centred: <CountdownRing
 *    fraction={secondsLeft / 60}/> and <Text variant="captionStrong"
 *    color="onSurfaceVariant" tabular>New code in 42s</Text>. A screen reader gets one label,
 *    "New code in 42 seconds", and only when it comes there: role timer says nothing by itself.
 *
 * The Meet screen owns the token, the 60s timer, the swap when someone scans it
 * (Realtime), and full screen brightness while Meet is focused (expo-brightness,
 * restored on blur). Never write "secure", "verified" or "proves" near the code.
 *
 * Used by: 05-MeetFirst, 15-Meet, 17-Connected, 36-TipMeet, 54-MeetDark,
 * 55-ConnectedDark.
 */
export type QRFrameProps = {
  /** connectUrl(token). */
  link: string;
  /** 0 to 60. */
  secondsLeft: number;
  /** The code's side. @default 240 */
  size?: number;
  /** Off where the screen draws its own (Meet: it ducks between codes). @default true */
  peeker?: boolean;
};

const CODE_SIZE = 240;

/** A code on screen. `id` counts the codes this frame has shown; id 0 is there from mount. */
type Shown = { link: string; id: number };

export function QRFrame({ link, secondsLeft, size = CODE_SIZE, peeker = true }: QRFrameProps): ReactNode {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const duration = reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.qrCrossFade;

  // A new link replaces the code on screen. The old code stays for the cross-fade, then goes.
  // (State is set during render so the first frame with the new link already fades.)
  const [front, setFront] = useState<Shown>({ link, id: 0 });
  const [leaving, setLeaving] = useState<Shown | null>(null);
  if (link !== front.link) {
    setLeaving(front);
    setFront({ link, id: front.id + 1 });
  }
  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(() => setLeaving(null), duration);
    return () => clearTimeout(t);
  }, [leaving, duration]);

  return (
    <View style={{ alignSelf: 'center', alignItems: 'center' }}>
      {peeker ? <Figure scene="peeker-head" height={64} style={{ marginBottom: -26, zIndex: 0 }} /> : null}
      <View style={{ width: size, height: size, zIndex: 1 }}>
        {leaving ? <CodeLayer key={leaving.id} link={leaving.link} fade="out" duration={duration} size={size} /> : null}
        <CodeLayer key={front.id} link={front.link} fade={front.id === 0 ? 'none' : 'in'} duration={duration} size={size} />
      </View>
      <View
        accessible
        accessibilityRole="timer"
        accessibilityLabel={`New code in ${secondsLeft} ${secondsLeft === 1 ? 'second' : 'seconds'}`}
        style={{ marginTop: theme.space[4] }}
      >
        <View aria-hidden style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space[2] }}>
          <CountdownRing fraction={secondsLeft / 60} />
          <Text variant="captionStrong" color="onSurfaceVariant" tabular>
            {`New code in ${secondsLeft}s`}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** One code, stacked on the others in the same square. `out` is hidden from screen readers. */
function CodeLayer({ link, fade, duration, size }: { link: string; fade: 'none' | 'in' | 'out'; duration: number; size: number }) {
  const theme = useTheme();
  const opacity = useSharedValue(fade === 'in' ? 0 : 1);

  useEffect(() => {
    if (fade === 'none') return;
    opacity.set(withTiming(fade === 'in' ? 1 : 0, { duration, easing: theme.motion.easings.fade }));
  }, [fade, duration, opacity, theme.motion.easings.fade]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden={fade === 'out'}
      importantForAccessibility={fade === 'out' ? 'no-hide-descendants' : 'auto'}
      style={[StyleSheet.absoluteFill, style]}
    >
      <QRCode value={link} size={size} />
    </Animated.View>
  );
}
