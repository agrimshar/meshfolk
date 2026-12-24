import { View } from 'react-native';

import { useTheme } from '@/theme';

export type DotProps = {
  /** Read by screen readers. Only when nothing around the dot says it: a tab and a segment already add ", new" to their own name. */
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
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={{ width: theme.space[2], height: theme.space[2], borderRadius: theme.radius.pill, backgroundColor: theme.colors.accent }}
    />
  );
}
