import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { clickOnSpace } from './focusVisible';
import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';

/**
 * A checkbox row (.mf-check). A row, 12px gap, minHeight 44 (hitSlop to 48),
 * <Text variant="body">. The box: 20px, radius 4, 2px `on-surface` border; checked fills
 * `on-surface` with icons.accepted in `surface`, drawn at 20px (Icon size `close`, over
 * the whole box): its tick is then about 14px wide like the frame's, and as heavy as
 * Icon's fixed stroke allows (about 1.5px; the frame's native tick is about 2.8px).
 * Role checkbox, checked state.
 *
 * Used by: 39-ReportSheet.
 */
export type CheckRowProps = {
  label: string;
  checked: boolean;
  onToggle: () => void;
};

export function CheckRow({ label, checked, onToggle }: CheckRowProps): ReactNode {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      onKeyDown={Platform.OS === 'web' ? clickOnSpace : undefined}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      // aria-* (not accessibilityState): react-native-web ignores accessibilityState.
      aria-checked={checked}
      // 44px plus 2 above and below is the 48px target.
      hitSlop={{ top: 2, bottom: 2 }}
      style={(state) => [
        { flexDirection: 'row', alignItems: 'center', gap: theme.space[3], minHeight: 44 },
        focusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 4,
          // Checked, the fill is the border's colour, so no border: the tick gets the whole 20px.
          borderWidth: checked ? 0 : 2,
          borderColor: theme.colors.onSurface,
          backgroundColor: checked ? theme.colors.onSurface : undefined,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon icon={icons.accepted} size="close" color="surface" /> : null}
      </View>
      <Text variant="body" style={{ flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}
