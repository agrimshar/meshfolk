import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';

/**
 * The last chip in an editable set (.mf-chip--add): 36px, padding 0 12px, pill, 4px gap,
 * transparent, a 1.5px dashed `on-surface-variant` border, icons.add at 18px then
 * "Add" as <Text variant="label">, on-surface. hitSlop 6 above and below.
 * Role button, label "Add a tag". Opens the Add a tag popup (44) or, in onboarding (04),
 * the same popup.
 *
 * Used by: 04-OnbTags, 14-Tags, 43-AvatarPicker, 44-AddTag, 45-EditSentence, 62-TagsDark.
 */
export type AddChipProps = {
  onPress: () => void;
};

export function AddChip({ onPress }: AddChipProps): ReactNode {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Add a tag"
      // 36px tall plus 6 above and below is the 48px target.
      hitSlop={{ top: 6, bottom: 6 }}
      style={(state) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[1],
          minHeight: 36,
          paddingHorizontal: theme.space[3],
          borderRadius: theme.radius.pill,
          alignSelf: 'flex-start',
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: theme.colors.onSurfaceVariant,
        },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.85 : 1 },
      ]}
    >
      <Icon icon={icons.add} size="sm" />
      <Text variant="label">Add</Text>
    </Pressable>
  );
}
