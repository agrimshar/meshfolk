import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { heading } from './heading';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * A small flat card that says one thing about a relationship (.mf-note-card): a row,
 * 12px gap, centred, padding 16, `radius-md`, `surface-container`, no border (design
 * decision "no card borders"; fixes handoff F19 removes the frames' inset `outline` ring).
 * `outlined` brings the ring back: an inset 1px `outline` ring (boxShadow), as EditCard
 * draws it (frames 2.4 and 2.6). `leading` is drawn in place of the icon (frame 2.4: three
 * overlapping discs); the screen hides decoration from accessibility itself.
 * Icon 24px in on-surface-variant. Then a column: `title` as <Text variant="label">
 * (14/20, 500), a heading, `sub` as <Text variant="caption" color="onSurfaceVariant"> 2px below. Not
 * pressable.
 *
 * Copy, word for word:
 * - Connection profile (11; fixes handoff F19): icons.introduce, "Sam can introduce you" /
 *   "Say what you need. Sam picks the right person." Only while Sam can introduce me.
 * - Introduced contact (27, 34): icons.notConnected, "Not connected yet" / "You were
 *   introduced, not met. Scan each other's code in person to connect fully."
 *
 * Used by: 11-PersonSheet, 12-PersonFromPeople, 27-IntroProfile, 34-IntroPriya,
 * 38-ProfileMenu, 39-ReportSheet, 40-BlockConfirm, 60-PersonSheetDark,
 * 63-IntroProfileDark.
 */
export type NoteCardProps = {
  icon: LucideIcon;
  title: string;
  sub: string;
  /** Inset 1px `outline` ring. @default false (flat) */
  outlined?: boolean;
  /** Drawn in place of the icon. */
  leading?: ReactNode;
};

export function NoteCard({ icon, title, sub, outlined, leading }: NoteCardProps) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceContainer,
        boxShadow: outlined ? `inset 0 0 0 ${theme.stroke.hairline}px ${theme.colors.outline}` : undefined,
      }}
    >
      {leading ?? <Icon icon={icon} color="onSurfaceVariant" />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" {...heading(2)}>
          {title}
        </Text>
        <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: 2 }}>
          {sub}
        </Text>
      </View>
    </View>
  );
}
