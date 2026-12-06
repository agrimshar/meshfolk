import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Dot } from './Dot';
import { Text } from './Text';

/**
 * Inbox's two segments (.mf-seg, .mf-seg__item, .mf-seg__item--on). 16px below the
 * screen title.
 * Track: a row, 4px gap, padding 4, pill, `surface-container-high`.
 * Item: flex 1, height 40, pill, a row centred with 6px gap, <Text variant="label">.
 * - Off: on-surface-variant, no fill.
 * - On: `surface-container` fill, on-surface text.
 * - `dot`: a <Dot accessibilityLabel="New"/> after the label (inline, not absolute).
 * No animation between segments: the fill moves at once.
 * Accessibility: the track is role tablist with `accessibilityLabel`; each item is role
 * tab with selected state, label "{label}" or "{label}, new" with the dot.
 *
 * In the frames: accessibilityLabel "Inbox", segments "Requests" and "Chats". The dot
 * sits on the segment that is not selected when it has something new.
 *
 * Used by: 21-InboxWaiting, 22-Inbox, 23-VouchConfirm, 24-InboxPriya, 25-IgnoreConfirm,
 * 28-InboxDone, 29-InboxEmpty, 30-InboxBusy, 31-InboxChats, 32-InboxChatsEmpty,
 * 37-TipInbox, 50-Offline, 56-InboxPriyaDark, 58-InboxEmptyDark, 64-InboxChatsEmptyDark.
 */
export type Segment<K extends string> = {
  key: K;
  label: string;
  dot?: boolean;
};

export type SegmentedControlProps<K extends string> = {
  segments: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  accessibilityLabel: string;
};

/** Gap between the label and the dot: 6px as drawn (there is no 6px space token). */
const GAP = 6;

export function SegmentedControl<K extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<K>): ReactNode {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        gap: theme.space[1],
        padding: theme.space[1],
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.surfaceContainerHigh,
      }}
    >
      {segments.map((segment) => {
        const selected = segment.key === value;
        return (
          <Pressable
            key={segment.key}
            onPress={() => onChange(segment.key)}
            accessibilityRole="tab"
            // aria-* (not accessibilityState): react-native-web ignores accessibilityState.
            aria-selected={selected}
            accessibilityLabel={segment.dot ? `${segment.label}, new` : segment.label}
            style={(state) => [
              {
                flex: 1,
                minHeight: 40,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: GAP,
                borderRadius: theme.radius.pill,
                backgroundColor: selected ? theme.colors.surfaceContainer : undefined,
              },
              focusRing(theme, (state as { focused?: boolean }).focused),
            ]}
          >
            <Text variant="label" color={selected ? 'onSurface' : 'onSurfaceVariant'} numberOfLines={1}>
              {segment.label}
            </Text>
            {segment.dot ? <Dot accessibilityLabel="New" /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
