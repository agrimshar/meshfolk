import { Pressable } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * A quiet inline action (.mf-linkbtn): a row, 6px gap, centred, padding 4px 8px, icon
 * 18px and <Text variant="label" color="onSurfaceVariant">. No fill, no border.
 * hitSlop so the touch area reaches 48px. Role button, label = `label`.
 *
 * The one use: icons.changeAvatar, "Change avatar", 8px under the avatar on Your
 * profile. Opens the "Pick your monster" popup.
 *
 * Used by: 14-Tags, 43-AvatarPicker, 44-AddTag, 45-EditSentence, 62-TagsDark.
 */
export type LinkButtonProps = {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
};

export function LinkButton({ icon, label, onPress }: LinkButtonProps) {
  const theme = useTheme();
  // 4px + one 20px line + 4px is 28px tall; hitSlop brings the target to 48px.
  const slop = (theme.layout.minTouch - (2 * theme.space[1] + (theme.type.label.lineHeight ?? 0))) / 2;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: slop, bottom: slop, left: theme.space[2], right: theme.space[2] }}
      style={(state) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: GAP,
          paddingVertical: theme.space[1],
          paddingHorizontal: theme.space[2],
          marginTop: theme.space[2],
          borderRadius: theme.radius.sm,
        },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.7 : 1 },
      ]}
    >
      <Icon icon={icon} size="sm" color="onSurfaceVariant" />
      <Text variant="label" color="onSurfaceVariant">
        {label}
      </Text>
    </Pressable>
  );
}

/** Gap between icon and label: 6px as drawn (there is no 6px space token). */
const GAP = 6;
