import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { CardGround } from './ground';

/**
 * A flat tonal card (.mf-card): `surface-container`, `radius-lg` (24), no border, no
 * shadow, no gradient. Never glass. Never a card inside a card; inside a card use
 * `surface-container-high` or `secondary-container` blocks with `radius-md`. Quiet fills inside
 * it (tonal buttons, chips) take the card's step (ground.tsx).
 *
 * `padding`:
 * - default: 24 all round (.mf-card).
 * - rows:    4 top and bottom, 24 left and right (.mf-card--rows): a group of PersonRows
 *            (Inbox compact rows, chats list, Past requests).
 * - search:  16 top, 24 sides, 8 bottom (SearchDirect.html inline style): search results.
 *
 * Margins come from the screen via `style` (Search results: marginTop 20; Inbox compact
 * card under the full request: marginTop 8; Chats: marginTop 20).
 *
 * Used by: 10-SearchDirect, 19-SearchIntro, 20-AskSheet, 21-InboxWaiting, 28-InboxDone,
 * 30-InboxBusy, 31-InboxChats, 46-PastRequests, 53-SearchDirectDark, 61-AskSheetDark.
 */
export type CardProps = {
  children: ReactNode;
  /** @default 'default' */
  padding?: 'default' | 'rows' | 'search';
  /** Margins only. */
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, padding = 'default', style }: CardProps) {
  const theme = useTheme();
  const { space } = theme;
  const pad = {
    default: { padding: space[6] },
    rows: { paddingVertical: space[1], paddingHorizontal: space[6] },
    search: { paddingTop: space[4], paddingHorizontal: space[6], paddingBottom: space[2] },
  } as const;
  return (
    <View style={[{ backgroundColor: theme.colors.surfaceContainer, borderRadius: theme.radius.lg }, pad[padding], style]}>
      <CardGround>{children}</CardGround>
    </View>
  );
}
