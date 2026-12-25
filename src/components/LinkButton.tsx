import { useTheme } from '@/theme';

import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A quiet inline action (.mf-linkbtn): a row, 6px gap, centred, padding 4px 8px, icon
 * 18px and <Text variant="label" color="onSurfaceVariant">. No fill, no border.
 * 28px tall with a 48px target. A long label wraps. Role button, label = `label`.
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
  return (
    <Touchable
      onPress={onPress}
      feedback="quiet"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1.5],
        maxWidth: '100%',
        paddingVertical: theme.space[1],
        paddingHorizontal: theme.space[2],
        marginTop: theme.space[2],
        borderRadius: theme.radius.sm,
      }}
    >
      <Icon icon={icon} size="sm" color="onSurfaceVariant" />
      <Text variant="label" color="onSurfaceVariant" style={{ flexShrink: 1, minWidth: 0 }}>
        {label}
      </Text>
    </Touchable>
  );
}
