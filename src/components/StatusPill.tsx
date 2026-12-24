import { View } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { useQuietFill } from './ground';
import { Icon, type LucideIcon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';

/**
 * A request's status as the requester sees it (.mf-status, .mf-status--live). Exactly
 * three values; decline, ignore and expiry are all "Closed", with no reason and no date.
 *
 * Shape: at least 28px tall, padding 4px 12px, pill, 6px gap, row, <Text variant="captionStrong">;
 * it grows with the text and never wraps.
 * - waiting:  live (`primary-container`, on-primary-container), icons.waiting 18px, "Waiting".
 * - accepted: the positive tone (`positive-container`), icons.accepted 18px, "Accepted".
 * - closed:   the quiet fill of what it sits on (ground.tsx), on-surface-variant, no icon, "Closed".
 * The word always says it; the colour only helps to find it in a list.
 * Accessibility: one text, the label ("Waiting").
 *
 * Used by: 21-InboxWaiting, 28-InboxDone, 30-InboxBusy, 46-PastRequests.
 */
export type StatusPillProps = {
  status: 'waiting' | 'accepted' | 'closed';
};

const looks: Record<StatusPillProps['status'], { label: string; bg?: ColorToken; fg: ColorToken; icon?: LucideIcon }> = {
  waiting: { label: 'Waiting', bg: 'primaryContainer', fg: 'onPrimaryContainer', icon: icons.waiting },
  accepted: { label: 'Accepted', bg: 'positiveContainer', fg: 'onPositiveContainer', icon: icons.accepted },
  closed: { label: 'Closed', fg: 'onSurfaceVariant' },
};

export function StatusPill({ status }: StatusPillProps) {
  const theme = useTheme();
  const quietFill = useQuietFill();
  const look = looks[status];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        flexShrink: 0,
        gap: theme.space[1.5],
        minHeight: 28,
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[1],
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors[look.bg ?? quietFill],
      }}
    >
      {look.icon ? <Icon icon={look.icon} size="sm" color={look.fg} /> : null}
      <Text variant="captionStrong" color={look.fg}>
        {look.label}
      </Text>
    </View>
  );
}
