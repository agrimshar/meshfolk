import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { Text } from './Text';

/**
 * A line from meshfolk in a chat thread, not from a person (.mf-system): alignSelf
 * center, maxWidth 330, marginBottom 8, centred <Text variant="caption"
 * color="onSurfaceVariant">.
 * Copy, word for word: "Sam introduced you. Everyone here can see this chat." (top of
 * every group chat). "{Name} left the chat." when someone leaves.
 *
 * Used by: 18-HelloChat, 26-GroupChat, 33-GroupChatAgrim, 41-ChatMenu, 42-ChatMenuAgrim,
 * 57-GroupChatDark.
 */
export type SystemLineProps = {
  text: string;
};

export function SystemLine({ text }: SystemLineProps): ReactNode {
  const theme = useTheme();
  return (
    <Text
      variant="caption"
      color="onSurfaceVariant"
      align="center"
      style={{ alignSelf: 'center', maxWidth: 330, marginBottom: theme.space[2] }}
    >
      {text}
    </Text>
  );
}
