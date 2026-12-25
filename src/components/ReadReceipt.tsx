import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { Text } from './Text';

/**
 * The small line under a bubble (.mf-receipt): <Text variant="caption" color="onSurfaceVariant">
 * with digits of one width, 4px in from the bubble's edge.
 * - The read line, under your newest message only. It moves down to your latest message and
 *   never repeats: "Sending" or "Waiting to send" while it is on its way, then "Sent",
 *   "Read 12:41" (the clock of the device), "Read by Sam and Priya".
 * - The time of a message that was pressed: "12:41". `side="left"` under somebody else's.
 * The caller builds the words; this component only draws them.
 *
 * Used by: 13-DirectChat, 26-GroupChat, 41-ChatMenu, 57-GroupChatDark.
 */
export type ReadReceiptProps = {
  text: string;
  /** @default 'right' */
  side?: 'left' | 'right';
};

export function ReadReceipt({ text, side = 'right' }: ReadReceiptProps): ReactNode {
  const theme = useTheme();
  return (
    <Text
      variant="caption"
      color="onSurfaceVariant"
      align={side}
      tabular
      style={{
        alignSelf: side === 'right' ? 'flex-end' : 'flex-start',
        maxWidth: '80%',
        marginTop: theme.space[1.5],
        marginBottom: theme.space[1],
        marginHorizontal: theme.space[1],
      }}
    >
      {text}
    </Text>
  );
}
