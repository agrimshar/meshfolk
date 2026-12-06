import { Pressable, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * A row at the foot of Your profile (.mf-setting): 12px gap, paddingVertical 12, a 1px
 * `outline` top border, <Text variant="body">.
 * - With `caption` (not pressable): a column, label then <Text variant="caption"
 *   color="onSurfaceVariant">. "Signed in with Apple" / "Use the same method on every device".
 * - With `icon` and `onPress`: a row, icon 24px then label. icons.signOut "Sign out".
 *
 * Used by: 14-Tags, 43-AvatarPicker, 44-AddTag, 45-EditSentence, 62-TagsDark.
 */
export type SettingRowProps = {
  label: string;
  caption?: string;
  icon?: LucideIcon;
  onPress?: () => void;
};

export function SettingRow({ label, caption, icon, onPress }: SettingRowProps) {
  const theme = useTheme();
  const shape: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
  };

  const content = (
    <>
      {icon ? <Icon icon={icon} /> : null}
      {caption ? (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="body">{label}</Text>
          <Text variant="caption" color="onSurfaceVariant">
            {caption}
          </Text>
        </View>
      ) : (
        <Text variant="body" style={{ flexShrink: 1 }}>
          {label}
        </Text>
      )}
    </>
  );

  if (!onPress) return <View style={shape}>{content}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={caption ? `${label}. ${caption}` : label}
      style={(state) => [
        shape,
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.7 : 1 },
      ]}
    >
      {content}
    </Pressable>
  );
}
