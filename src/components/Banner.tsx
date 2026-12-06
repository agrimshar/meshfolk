import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * A status banner (.mf-banner): a row, 8px gap, centred, padding 10px 16px,
 * `radius-md`, `inverse-surface`, icon 18px and <Text variant="label"> in
 * inverse-on-surface. Role status (announced when it appears).
 *
 * The only banner: offline (50). Show it when useIsOnline() from @/lib/online is false,
 * 16px under the Inbox segments: icons.offline, "You're offline. Your answers send when
 * you're back."
 *
 * Used by: 50-Offline.
 */
export type BannerProps = {
  icon: LucideIcon;
  text: string;
};

export function Banner({ icon, text }: BannerProps) {
  const theme = useTheme();
  return (
    <View
      role="status"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[2],
        paddingVertical: BANNER_PAD_Y,
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.inverseSurface,
      }}
    >
      <Icon icon={icon} size="sm" color="inverseOnSurface" />
      <Text variant="label" color="inverseOnSurface" style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/** .mf-banner: padding 10px 16px. There is no 10px space token. */
const BANNER_PAD_Y = 10;
