import { View } from 'react-native';

import { toneColors, useTheme, type ColorToken, type Tone } from '@/theme';

import type { LucideIcon } from './Icon';
import { StatusText } from './StatusText';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A status banner (.mf-banner): a row, 8px gap, centred, padding 10px 16px, `radius-md`,
 * `inverse-surface`, icon 18px and <Text variant="label"> in inverse-on-surface. For something
 * that is true of the whole screen and lasts. What just happened and is over is a toast; what is
 * wrong with one field or button is a StatusText next to it. Announced when it appears and when
 * its words change (StatusText).
 *
 * `tone` gives it the quiet pair of a tone in place of the dark fill.
 * `action`: one way onward at the end ("Try again"), under the words when they need the room.
 *
 * Offline (50): show it when useIsOnline() from @/lib/online is false, 16px under the Inbox
 * segments: icons.offline, "You're offline. Your answers send when you're back."
 *
 * Used by: 50-Offline.
 */
export type BannerProps = {
  icon: LucideIcon;
  text: string;
  /** @default the dark `inverse-surface` fill of the frame */
  tone?: Tone;
  action?: { label: string; onPress: () => void };
};

export function Banner({ icon, text, tone, action }: BannerProps) {
  const theme = useTheme();
  const fill: ColorToken = tone ? toneColors[tone].container : 'inverseSurface';
  const ink: ColorToken = tone ? toneColors[tone].onContainer : 'inverseOnSurface';
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: theme.space[4],
        rowGap: theme.space[2],
        paddingVertical: theme.space[2.5],
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors[fill],
      }}
    >
      <StatusText
        tone={tone}
        icon={icon}
        variant="label"
        color={ink}
        style={{ gap: theme.space[2], flexShrink: 1, flexGrow: action ? 1 : 0 }}
      >
        {text}
      </StatusText>
      {action ? (
        <Touchable
          onPress={action.onPress}
          accessibilityLabel={action.label}
          style={{
            justifyContent: 'center',
            minHeight: 36,
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[1.5],
            borderRadius: theme.radius.lg,
            boxShadow: `inset 0 0 0 ${theme.stroke.control}px ${theme.colors[ink]}`,
          }}
        >
          <Text variant="label" color={ink}>
            {action.label}
          </Text>
        </Touchable>
      ) : null}
    </View>
  );
}
