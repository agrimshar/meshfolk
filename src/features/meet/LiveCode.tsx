import { useIsFocused } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Figure, Icon, icons, QRFrame, StatusText, Text, type LucideIcon } from '@/components';
import { useTourTarget } from '@/features/tour/targets';
import { useReducedMotion } from '@/lib/accessibility';
import { useFontScale, useTheme } from '@/theme';

import type { MyCodeModel } from './useMyCode';
import { CODE_BELOW, peeker } from './meetLayout';

/**
 * My live code on Meet, `size` wide (meetLayout.ts), with a monster looking over its edge.
 *
 * - The code: <QRFrame>, while there is one. Its plate stands empty while the first or the next one
 *   loads (useMyCode drops a code one second before it ends and when it is used, so `link` is null
 *   between codes): the monster always has an edge to look over, and nothing blinks. When none could
 *   be made, a dashed frame says why and what happens next; at large text it grows with its words.
 * - The monster ducks when a code goes and comes up with the next one: the one thing that moves on
 *   this screen, once a minute or when somebody used my code. With Reduce Motion it stays put.
 *   `peeker` false (a short window): no monster, so that the code is larger.
 * - Each code fades in over QRFrame's cross-fade time. An old code is never on screen.
 * - A screen reader hears once what is on screen and what to do with it, when the first code
 *   appears after Meet comes into view (web: a polite live region).
 * - `over` lies on the code square (the bump, while it looks for the other phone).
 */
export function LiveCode({ code, size, peeker: peeks = true, over }: { code: MyCodeModel; size: number; peeker?: boolean; over?: ReactNode }) {
  const theme = useTheme();
  const live = useAnnounceOnce(code.link !== null, code.announcement);
  // The guided tour (F17) points at the code square, not the monster or the timer.
  const codeRef = useTourTarget('meetCode');
  const above = peeks ? peeker(size).above : 0;
  // A square of the code's size is too small for the reason why there is none.
  const wide = useFontScale() > theme.layout.largeText || !peeks;

  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'center' }}>
      {peeks ? <Peeker size={size} up={code.link !== null} /> : null}
      <View
        ref={codeRef}
        collapsable={false}
        testID="tour-meet-qr"
        style={{ width: code.error && wide ? '100%' : size, minHeight: size }}
      >
        <NoCode reason={code.link ? null : code.error} icon={wide ? null : code.offline ? icons.offline : icons.notSent} />
      </View>
      <View style={{ height: CODE_BELOW }} />
      {code.link ? (
        <FadeIn top={above}>
          <QRFrame link={code.link} secondsLeft={code.secondsLeft} size={size} peeker={false} />
        </FadeIn>
      ) : null}
      {over ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: above, width: size, height: size }}>
          {over}
        </View>
      ) : null}
      {Platform.OS === 'web' ? (
        <View aria-live="polite" style={{ position: 'absolute', left: -theme.layout.phoneColumn * 20, width: 1, height: 1, overflow: 'hidden' }}>
          <Text>{live}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** No code to show: its empty plate, or a dashed frame with the reason. A new one comes by itself. */
function NoCode({ reason, icon }: { reason: string | null; icon: LucideIcon | null }) {
  const theme = useTheme();
  return (
    <View
      style={[
        { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.space[4], gap: theme.space[3] },
        { borderRadius: theme.radius.lg, borderWidth: theme.stroke.selected },
        reason
          ? { borderStyle: 'dashed', borderColor: theme.colors.controlOutline }
          : { borderColor: theme.colors.onSurface, backgroundColor: theme.colors.plate },
      ]}
    >
      {reason && icon ? <Icon icon={icon} color="onSurfaceVariant" /> : null}
      <StatusText variant="body" align="center" urgent>
        {reason}
      </StatusText>
    </View>
  );
}

/** The monster over the top edge. Its box ends where the code begins, so what is lower is hidden behind the code. */
function Peeker({ size, up }: { size: number; up: boolean }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { height, above } = peeker(size);
  const ducked = useSharedValue(reduceMotion ? 0 : 1);
  useEffect(() => {
    if (reduceMotion) ducked.set(0);
    else if (up) ducked.set(withSpring(0, theme.motion.springs.popupPop));
    else ducked.set(withTiming(1, { duration: theme.motion.durations.standard, easing: theme.motion.easings.standard }));
  }, [ducked, up, reduceMotion, theme.motion]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: ducked.get() * above }] }));
  return (
    <View style={{ height: above, overflow: 'hidden' }}>
      <Animated.View style={style}>
        <Figure scene="peeker-head" height={height} />
      </Animated.View>
    </View>
  );
}

/** Lays QRFrame exactly over the held room and fades it in once, on mount. */
function FadeIn({ top, children }: { top: number; children: ReactNode }) {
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
  const place: ViewStyle = { position: 'absolute', top, left: 0, right: 0, alignItems: 'center' };
  return <Animated.View style={[place, style]}>{children}</Animated.View>;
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
