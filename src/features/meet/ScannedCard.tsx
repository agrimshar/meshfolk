import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Avatar, Button, StatusText, Text, TieScene } from '@/components';
import { useReducedMotion } from '@/lib/accessibility';
import { useFontScale, useTheme } from '@/theme';

import type { ScannerModel } from './hooks';

/**
 * Who I just scanned, on a card over the camera, which stays open: the two of us tied (TieScene, the
 * picture their phone shows too) over "You're connected with Priya", or, for someone I know, their
 * face beside "Good to see you again" and the day. Then "Next person", the one filled button, so a
 * table of six takes a few minutes. No code is read while the card shows. "Say hello" opens our chat.
 *
 * It rises 24px into the foot of the screen; with Reduce Motion it fades. The words are said when
 * it appears. The other person sees this too: nothing private on it.
 */
export function ScannedCard({ met, maxHeight }: { met: NonNullable<ScannerModel['met']>; maxHeight: number }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  /** The words get the room, so that both buttons stay in view on a small phone. */
  const largeText = useFontScale() > theme.layout.largeText;
  const { person, tie, next, chat, error } = met;

  const shown = useSharedValue(0);
  const rise = useSharedValue(reduceMotion ? 0 : theme.space[6]);
  useEffect(() => {
    const { durations, easings, springs } = theme.motion;
    shown.set(withTiming(1, { duration: reduceMotion ? durations.reduced : durations.standard, easing: easings.standard }));
    if (!reduceMotion) rise.set(withSpring(0, springs.popupPop));
  }, [shown, rise, reduceMotion, theme.motion]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateY: rise.get() }] }));

  return (
    <Animated.View style={[{ width: '100%', maxHeight }, style]}>
      <ScrollView
        style={{ flexGrow: 0, borderRadius: theme.radius.xl, backgroundColor: theme.colors.surfaceContainer }}
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
        alwaysBounceVertical={false}
      >
        {tie ? <TieScene {...tie} size="sm" delay={theme.motion.durations.connectedDropDelay} style={{ marginTop: theme.space[2] }} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[largeText ? 3 : 4] }}>
          {person.fresh ? null : <Avatar face={person.face} size={largeText ? 'md' : 'chain'} />}
          <View style={{ flex: 1, minWidth: 0, gap: theme.space[1] }}>
            <Text variant="popupTitle" accessibilityRole="header">
              {person.title}
            </Text>
            {person.line ? (
              <Text variant="bodySmall" color="onSurfaceVariant">
                {person.line}
              </Text>
            ) : null}
          </View>
        </View>
        <StatusText spokenOnly>{`${person.title}. ${person.line ?? ''}`}</StatusText>
        <StatusText tone="danger">{error}</StatusText>
        <View style={{ gap: theme.space[2] }}>
          <Button label={next.label} block onPress={next.onPress} />
          <Button
            label={chat.label}
            accessibilityLabel={chat.spoken}
            variant="text"
            block
            loading={chat.pending}
            onPress={chat.onPress}
          />
        </View>
      </ScrollView>
    </Animated.View>
  );
}
