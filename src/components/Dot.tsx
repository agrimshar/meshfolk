import { View } from 'react-native';

import { useTheme } from '@/theme';

export type DotProps = {
  /** Read by screen readers when the dot is the only sign of something new (Inbox segment: "New"). */
  accessibilityLabel?: string;
};

/**
 * The unread dot: 8px, `accent` (.mf-dot). The only badge in the app. No counts.
 * Used on the Inbox tab (TabBar) and on the Requests or Chats segment (SegmentedControl).
 */
export function Dot({ accessibilityLabel }: DotProps) {
  const theme = useTheme();
  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      style={{ width: 8, height: 8, borderRadius: theme.radius.pill, backgroundColor: theme.colors.accent }}
    />
  );
}
