import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';

/**
 * Under a message that failed to send (.mf-fail): alignSelf flex-end, margin -2px 4px 0 0,
 * a row with 6px gap: icons.notSent 18px and <Text variant="captionStrong"
 * color="error"> "Not sent. Tap to try again." The whole line is a button (label the
 * same words, minimum 48px touch area via hitSlop) that resends the message.
 *
 * Used by: 49-MessageFailed.
 */
export type NotSentNoticeProps = {
  onRetry: () => void;
};

/** Words and accessibility label, the same (49-MessageFailed). */
const label = 'Not sent. Tap to try again.';

export function NotSentNotice({ onRetry }: NotSentNoticeProps): ReactNode {
  const theme = useTheme();
  // The line is 18px tall; hitSlop brings the target to 48 (theme.layout.minTouch).
  const slop = Math.max(0, (theme.layout.minTouch - theme.icon.size.sm) / 2);
  return (
    <Pressable
      onPress={onRetry}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: slop, bottom: slop }}
      style={(state) => [
        {
          alignSelf: 'flex-end',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          marginTop: -2,
          marginRight: theme.space[1],
          marginBottom: 0,
          marginLeft: 0,
          opacity: state.pressed ? 0.7 : 1,
        },
        focusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      <Icon icon={icons.notSent} size="sm" color="error" />
      <Text variant="captionStrong" color="error">
        {label}
      </Text>
    </Pressable>
  );
}
