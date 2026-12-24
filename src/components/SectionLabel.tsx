import { useTheme } from '@/theme';

import { heading } from './heading';
import { Text } from './Text';

/**
 * A section label (.mf-section): <Text variant="label" color="onSurfaceVariant">
 * (14/20, 500). A heading, so a screen reader can jump from group to group.
 *
 * `spacing` sets the margins drawn in the frames:
 * - list:      24px top, 8px left/right, 12px bottom. Inbox ("Needs an answer", "Your
 *              requests"), Past requests ("November").
 * - cardFirst: 0 top, 4px bottom. The first label inside a search results Card
 *              ("Through your connections").
 * - card:      16px top, 4px bottom. A later label in the same Card ("Already connected").
 * - popup:     0 top, 8px bottom. Inside a popup ("Suggested from your sentence").
 *
 * Used by: 10-SearchDirect, 19-SearchIntro, 20-AskSheet, 21-InboxWaiting, 22-Inbox,
 * 23-VouchConfirm, 24-InboxPriya, 25-IgnoreConfirm, 28-InboxDone, 30-InboxBusy,
 * 37-TipInbox, 44-AddTag, 46-PastRequests, 50-Offline, 53-SearchDirectDark,
 * 56-InboxPriyaDark, 61-AskSheetDark.
 */
export type SectionLabelProps = {
  text: string;
  spacing: 'list' | 'cardFirst' | 'card' | 'popup';
};

export function SectionLabel({ text, spacing }: SectionLabelProps) {
  const theme = useTheme();
  const { space } = theme;
  const margins = {
    list: { marginTop: space[6], marginHorizontal: space[2], marginBottom: space[3] },
    cardFirst: { marginTop: 0, marginBottom: space[1] },
    card: { marginTop: space[4], marginBottom: space[1] },
    popup: { marginTop: 0, marginBottom: space[2] },
  } as const;
  return (
    <Text variant="label" color="onSurfaceVariant" {...heading(spacing === 'popup' ? 3 : 2)} style={margins[spacing]}>
      {text}
    </Text>
  );
}
