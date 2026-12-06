import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

/**
 * Words that came from someone else, inside a card (.mf-note, .mf-note__by): padding
 * 12px 16px, `radius-md`, `secondary-container`. First `by` as
 * <Text variant="captionStrong" color="onSurfaceVariant"> with 2px below ("Sam's note"),
 * then `text` as <Text variant="body" color="onSecondaryContainer">.
 *
 * Used by: 24-InboxPriya, 25-IgnoreConfirm, 37-TipInbox, 50-Offline, 56-InboxPriyaDark.
 */
export type NoteBlockProps = {
  by: string;
  text: string;
};

export function NoteBlock({ by, text }: NoteBlockProps) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.secondaryContainer,
      }}
    >
      <Text variant="captionStrong" color="onSurfaceVariant" style={{ marginBottom: 2 }}>
        {by}
      </Text>
      <Text variant="body" color="onSecondaryContainer">
        {text}
      </Text>
    </View>
  );
}
