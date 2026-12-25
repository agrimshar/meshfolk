import { useId, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * Your sentence on Your profile, tap to edit (.mf-edit-card): padding 16 48 16 16,
 * `radius-md`, `surface-container` with an inset 1px `outline` ring,
 * <Text variant="body">. icons.edit at 18px in on-surface-variant, absolute bottom 16
 * right 16 (the owner, 6 December: the frame draws it at the top). The whole card is a button: label = the sentence, hint "Edit" (the web reads the
 * pencil as its description). Opens the
 * "What can people come to you for?" popup (45).
 *
 * Used by: 14-Tags, 43-AvatarPicker, 44-AddTag, 45-EditSentence, 62-TagsDark.
 */
export type EditCardProps = {
  text: string;
  onPress: () => void;
};

export function EditCard({ text, onPress }: EditCardProps): ReactNode {
  const theme = useTheme();
  const hintId = useId();
  return (
    <Touchable
      onPress={onPress}
      accessibilityLabel={text}
      accessibilityHint="Edit"
      {...(Platform.OS === 'web' ? ({ 'aria-describedby': hintId } as object) : null)}
      style={{
        paddingVertical: theme.space[4],
        paddingLeft: theme.space[4],
        paddingRight: theme.space[12],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceContainer,
        boxShadow: `inset 0 0 0 ${theme.stroke.hairline}px ${theme.colors.outline}`,
      }}
    >
      <Text variant="body">{text}</Text>
      <View
        nativeID={hintId}
        role="img"
        aria-label="Edit"
        accessible={false}
        pointerEvents="none"
        style={{ position: 'absolute', bottom: theme.space[4], right: theme.space[4] }}
      >
        <Icon icon={icons.edit} size="sm" color="onSurfaceVariant" />
      </View>
    </Touchable>
  );
}
