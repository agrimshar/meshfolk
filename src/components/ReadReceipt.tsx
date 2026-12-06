import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { Text } from './Text';

/**
 * Receipt under your newest message only (.mf-receipt): alignSelf flex-end, margin
 * -2px 4px 4px 0, <Text variant="caption" color="onSurfaceVariant">. It moves down to
 * your latest message and never repeats.
 * Copy, word for word: "Sent", "Delivered", "Read 12:41" (direct chat, 24-hour local
 * time of read_at), "Read by Priya" / "Read by Sam and Priya" (group). The caller
 * builds the string; this component only draws it.
 *
 * Used by: 13-DirectChat, 26-GroupChat, 41-ChatMenu, 57-GroupChatDark.
 */
export type ReadReceiptProps = {
  text: string;
};

export function ReadReceipt({ text }: ReadReceiptProps): ReactNode {
  const theme = useTheme();
  return (
    <Text
      variant="caption"
      color="onSurfaceVariant"
      style={{
        alignSelf: 'flex-end',
        marginTop: -2,
        marginRight: theme.space[1],
        marginBottom: theme.space[1],
        marginLeft: 0,
      }}
    >
      {text}
    </Text>
  );
}
