import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * The last chip in an editable set (.mf-chip--add): 36px tall as TagChip, padding 0 12px, round
 * ends, 4px gap, transparent, a 1.5px dashed `control-outline` border, icons.add at 18px then
 * "Add" as <Text variant="label">, on-surface. 48px target.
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
  const line = theme.stroke.control;
  return (
    <Touchable
      onPress={onPress}
      accessibilityLabel="Add a tag"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1],
        // As large as its neighbours: the border takes its width from the padding, and the height
        // holds where a screen draws 1.5px as 1.
        minHeight: (theme.type.label.lineHeight ?? 0) + theme.space[2] * 2,
        paddingHorizontal: theme.space[3] - line,
        paddingVertical: theme.space[2] - line,
        borderRadius: theme.radius.lg,
        alignSelf: 'flex-start',
        borderWidth: line,
        borderStyle: 'dashed',
        borderColor: theme.colors.controlOutline,
      }}
    >
      <Icon icon={icons.add} size="sm" />
      <Text variant="label">Add</Text>
    </Touchable>
  );
}
