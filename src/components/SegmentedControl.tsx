import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Dot } from './Dot';
import { Icon, type LucideIcon } from './Icon';
import { clickOnSpace } from './focusVisible';
import { Text } from './Text';

/**
 * Inbox's two segments (.mf-seg, .mf-seg__item, .mf-seg__item--on). 16px below the
 * screen title.
 * Track: a row, 4px gap, padding 4, pill, `surface-container-high`.
 * Item: flex 1, height 40, pill, a row centred with 6px gap, <Text variant="label">.
 * - Off: on-surface-variant, no fill.
 * - On: `surface-container` fill, on-surface text.
 * - `dot`: a <Dot accessibilityLabel="New"/> after the label (inline, not absolute).
 * - `icon`: an <Icon size="sm"/> (18) before the label, on-surface when selected, else
 *   on-surface-variant (Your profile, Appearance: Sun, Moon, Contrast). The accessible name
 *   stays the label.
 * No animation between segments: the fill moves at once.
 * Accessibility: the track is role tablist with `accessibilityLabel`; each item is role
 * tab with selected state, label "{label}" or "{label}, new" with the dot.
 * kind "choice" (Your profile, Appearance): the track is role radiogroup, each item role radio with checked state.
 * A press on a segment that is not selected plays the select haptic. Web: Enter and Space select.
 *
 * In the frames: accessibilityLabel "Inbox", segments "Requests" and "Chats". The dot
 * sits on the segment that is not selected when it has something new.
 *
 * Used by: 21-InboxWaiting, 22-Inbox, 23-VouchConfirm, 24-InboxPriya, 25-IgnoreConfirm,
 * 28-InboxDone, 29-InboxEmpty, 30-InboxBusy, 31-InboxChats, 32-InboxChatsEmpty,
 * 37-TipInbox, 50-Offline, 56-InboxPriyaDark, 58-InboxEmptyDark, 64-InboxChatsEmptyDark,
 * 14-Tags (Appearance, not drawn).
 */
export type Segment<K extends string> = {
  key: K;
  label: string;
  dot?: boolean;
  icon?: LucideIcon;
};

export type SegmentedControlProps<K extends string> = {
  segments: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  accessibilityLabel: string;
  /**
   * 'tabs' switches what the screen shows (Inbox): tablist and tab, selected state.
   * 'choice' is a setting (Your profile, Appearance): radiogroup and radio, checked state.
   * Same look. @default 'tabs'
   */
  kind?: 'tabs' | 'choice';
};

/** Gap between the label and the dot: 6px as drawn (there is no 6px space token). */
const GAP = 6;

export function SegmentedControl<K extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
  kind = 'tabs',
}: SegmentedControlProps<K>): ReactNode {
  const theme = useTheme();
  const choice = kind === 'choice';
  return (
    <View
      accessibilityRole={choice ? 'radiogroup' : 'tablist'}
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
            onPress={() => {
              if (!selected) haptics.select();
              onChange(segment.key);
            }}
            onKeyDown={Platform.OS === 'web' ? clickOnSpace : undefined}
            accessibilityRole={choice ? 'radio' : 'tab'}
            // aria-* (not accessibilityState): react-native-web ignores accessibilityState.
            aria-selected={choice ? undefined : selected}
            aria-checked={choice ? selected : undefined}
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
            {segment.icon ? (
              <Icon icon={segment.icon} size="sm" color={selected ? 'onSurface' : 'onSurfaceVariant'} />
            ) : null}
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
