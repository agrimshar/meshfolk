import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { icons } from './icons';
import { StatusText } from './StatusText';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';

export type ToastAction = {
  /** One word: "Undo". */
  label: string;
  onPress: () => void;
};

export type ToastProps = {
  /** One short line: "Removed Agrim.", "Unblocked. Scan in person to connect again." */
  message: string;
  /** Something did not work: an exclamation mark in place of the check. */
  problem?: boolean;
  /** One way back: "Undo". Never the only way to something. */
  action?: ToastAction;
  /** 0 to 1, from ToastProvider. */
  fade?: SharedValue<number>;
};

/**
 * A note after an action that needs no answer: a slip of ink, so nobody takes it for a card or a
 * button of the screen under it. `primary`, `radius.sm` (12), padding 12 by 16, a 20px check (or an
 * exclamation mark, `problem`) and the message in <Text variant="body" color="onPrimary">, which
 * wraps. An action stands at the end: its word underlined, 48px to press. No close button: it
 * leaves by itself. Announced when it appears (StatusText), with where to find the action.
 *
 * Never render it yourself (the gallery does): show it with useToast() from ToastProvider, which
 * places it, times it and moves it.
 */
export function Toast({ message, problem = false, action, fade }: ToastProps) {
  const { colors, layout, radius, space } = useTheme();
  const line = useLineHeight('body');
  const shown = useAnimatedStyle(() => ({ opacity: fade ? fade.get() : 1 }));
  return (
    <Animated.View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[2],
          maxWidth: '100%',
          minHeight: layout.minTouch,
          paddingLeft: space[4],
          paddingRight: action ? 0 : space[4],
          borderRadius: radius.sm,
          backgroundColor: colors.primary,
        },
        shown,
      ]}
    >
      <View style={{ alignSelf: 'flex-start', height: line, justifyContent: 'center', marginTop: space[3] }}>
        <Icon icon={problem ? icons.notSent : icons.accepted} size="close" color="onPrimary" />
      </View>
      <StatusText variant="body" color="onPrimary" style={{ flexShrink: 1, paddingVertical: space[3] }}>
        {message}
      </StatusText>
      {action ? (
        <>
          <Touchable
            onPress={action.onPress}
            feedback="quiet"
            accessibilityLabel={action.label}
            style={{ flexShrink: 0, minHeight: layout.minTouch, justifyContent: 'center', paddingLeft: space[2], paddingRight: space[4], borderRadius: radius.sm }}
          >
            <Text variant="bodyStrong" color="onPrimary" style={{ textDecorationLine: 'underline' }}>
              {action.label}
            </Text>
          </Touchable>
          <StatusText spokenOnly>{`${action.label} is at the bottom of the screen.`}</StatusText>
        </>
      ) : null}
    </Animated.View>
  );
}
