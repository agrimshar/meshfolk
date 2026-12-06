import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Text } from './Text';

/**
 * A radio choice (.mf-choice) in the Report popup. A row, 12px gap, minHeight 44 (with
 * hitSlop to 48), <Text variant="body">. A 1px `outline` top border except `first`.
 * The radio: 20px circle. Unselected: 1px `on-surface-variant` ring filled with
 * `surface-container` (the frame's native radio: a thin light ring, a light fill).
 * Selected: 2px `on-surface` ring with a 10px `on-surface` dot in the centre.
 * Role radio, checked = selected.
 *
 * Report reasons, word for word, mapped to reports.reason: "Spam or a scam" (spam),
 * "Harassment or threats" (harassment), "Pretending to be someone else" (impersonation),
 * "Something else" (other). The first is selected by default.
 *
 * Used by: 39-ReportSheet.
 */
export type ChoiceRowProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  first?: boolean;
};

export function ChoiceRow({ label, selected, onPress, first = false }: ChoiceRowProps): ReactNode {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      // aria-* (not accessibilityState): react-native-web ignores accessibilityState.
      aria-checked={selected}
      // 44px plus 2 above and below is the 48px target.
      hitSlop={{ top: 2, bottom: 2 }}
      style={(state) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          minHeight: 44,
          borderTopWidth: first ? 0 : 1,
          borderTopColor: theme.colors.outline,
        },
        focusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: theme.radius.pill,
          // ReportSheet.png: an unselected choice is a thin light ring on a light fill.
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? theme.colors.onSurface : theme.colors.onSurfaceVariant,
          backgroundColor: selected ? undefined : theme.colors.surfaceContainer,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? (
          <View style={{ width: 10, height: 10, borderRadius: theme.radius.pill, backgroundColor: theme.colors.onSurface }} />
        ) : null}
      </View>
      <Text variant="body" style={{ flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}
