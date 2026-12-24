import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { Glass } from './Glass';
import { useQuietFill } from './ground';
import { StatusText } from './StatusText';
import { Text } from './Text';
import { Touchable } from './Touchable';

export type ToastAction = {
  /** One word: "Undo". */
  label: string;
  onPress: () => void;
};

export type ToastProps = {
  /** One short line: "Removed Agrim.", "Unblocked. Scan in person to connect again." */
  message: string;
  /** One way back: "Undo". Never the only way to something. */
  action?: ToastAction;
  /** 0 to 1, from ToastProvider. */
  fade?: SharedValue<number>;
};

/**
 * A note after an action that needs no answer (not drawn; handoff F7, F20, F22). Glass
 * strong with float (a panel people read), radius lg (24), at least 48px tall
 * (layout.minTouch), 12px by 24px padding, the message in <Text variant="label"> on-surface,
 * left aligned. An action sits at the end as a quiet pill, 36px drawn and 48px to press. No
 * close button: it leaves by itself. Announced when it appears (StatusText), with where to
 * find the action.
 *
 * Never render it yourself (the gallery does): show it with useToast() from
 * ToastProvider, which places it, times it and fades it.
 */
export function Toast({ message, action, fade }: ToastProps) {
  const theme = useTheme();
  const shown = useAnimatedStyle(() => ({ opacity: fade ? fade.get() : 1 }));
  return (
    <Glass strength="strong" float radius={theme.radius.lg} fade={fade}>
      <Animated.View
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[4],
            minHeight: theme.layout.minTouch,
            paddingLeft: theme.space[6],
            paddingRight: action ? theme.space[1.5] : theme.space[6],
          },
          shown,
        ]}
      >
        <StatusText variant="label" color="onSurface" style={{ flexShrink: 1, paddingVertical: theme.space[3] }}>
          {message}
        </StatusText>
        {action ? (
          <>
            <ActionPill {...action} />
            <StatusText spokenOnly>{`${action.label} is at the bottom of the screen.`}</StatusText>
          </>
        ) : null}
      </Animated.View>
    </Glass>
  );
}

/** Its own component, so the fill is the one for this glass (ground.tsx). */
function ActionPill({ label, onPress }: ToastAction) {
  const theme = useTheme();
  const fill = useQuietFill();
  return (
    <Touchable
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        flexShrink: 0,
        justifyContent: 'center',
        minHeight: 36,
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[1.5],
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors[fill],
      }}
    >
      <Text variant="label">{label}</Text>
    </Touchable>
  );
}
