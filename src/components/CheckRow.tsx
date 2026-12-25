import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A checkbox row (.mf-check). A row, 12px gap, at least 48px tall, <Text variant="body">; a long
 * label wraps. The box: 20px, radius 4, a 1.5px `control-outline` line; checked fills
 * `on-surface` with icons.accepted in `surface`, drawn at 20px (Icon size `close`, over
 * the whole box): its tick is then about 14px wide like the frame's, and as heavy as
 * Icon's fixed stroke allows (about 1.5px; the frame's native tick is about 2.8px).
 * Pressed: a wash behind the row. Role checkbox, checked state; Space and Enter toggle.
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
    <Touchable
      onPress={onToggle}
      feedback="row"
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: theme.layout.minTouch,
        paddingVertical: theme.space[2.5],
      }}
    >
      <View
        style={{
          width: BOX,
          height: BOX,
          borderRadius: theme.space[1],
          // Checked, the fill is the box, so no border: the tick gets the whole 20px.
          borderWidth: checked ? 0 : theme.stroke.control,
          borderColor: theme.colors.controlOutline,
          backgroundColor: checked ? theme.colors.onSurface : undefined,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon icon={icons.accepted} size="close" color="surface" /> : null}
      </View>
      <Text variant="body" style={{ flex: 1 }}>
        {label}
      </Text>
    </Touchable>
  );
}

const BOX = 20;
