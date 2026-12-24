import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A radio choice (.mf-choice) in the Report popup. A row, 12px gap, at least 48px tall,
 * <Text variant="body">; a long label wraps. A 1px `outline` top border except `first`.
 * The radio: 20px circle. Unselected: a 1.5px `control-outline` ring filled with
 * `surface-container` (the frame's native radio: a thin ring, a light fill).
 * Selected: 2px `on-surface` ring with a 10px `on-surface` dot in the centre.
 * Pressed: a wash behind the row. Role radio, checked = selected; Space and Enter select. Put
 * the rows in a View with role radiogroup and the question as its label.
 *
 * Report reasons, word for word, mapped to reports.reason: "Spam or a scam" (spam),
 * "Harassment or threats" (harassment), "Pretending to be someone else" (impersonation),
 * "Something else" (other). The first is selected by default.
 *
 * With `sub` (the Remove popup, fixes handoff F20): the label in <Text variant="bodyStrong">
 * and `sub` under it in <Text variant="menuSub" color="onSurfaceVariant">, paddingVertical 12,
 * the radio level with the label (as MenuItem's icon). Name "{label}. {sub}". "Only from my network" / "You stop seeing Agrim. Agrim still sees you
 * and can message you."; "For both of us" / "You leave each other's networks. Agrim isn't
 * told, but you'll be gone from theirs. Scan in person to reconnect."
 *
 * Used by: 39-ReportSheet, the Remove popup (not drawn).
 */
export type ChoiceRowProps = {
  label: string;
  /** A second line under the label (the Remove popup). */
  sub?: string;
  selected: boolean;
  onPress: () => void;
  first?: boolean;
};

export function ChoiceRow({ label, sub, selected, onPress, first = false }: ChoiceRowProps): ReactNode {
  const theme = useTheme();
  const { colors, radius, space, stroke } = theme;
  return (
    <Touchable
      onPress={onPress}
      feedback="row"
      accessibilityRole="radio"
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      accessibilityState={{ checked: selected }}
      style={{
        justifyContent: 'center',
        minHeight: theme.layout.minTouch,
        paddingVertical: sub ? space[3] : space[2.5],
        borderTopWidth: first ? 0 : stroke.hairline,
        borderTopColor: colors.outline,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View
          style={{
            width: RADIO,
            height: RADIO,
            borderRadius: radius.pill,
            borderWidth: selected ? stroke.selected : stroke.control,
            borderColor: selected ? colors.onSurface : colors.controlOutline,
            backgroundColor: selected ? undefined : colors.surfaceContainer,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {selected ? (
            <View style={{ width: RADIO / 2, height: RADIO / 2, borderRadius: radius.pill, backgroundColor: colors.onSurface }} />
          ) : null}
        </View>
        <Text variant={sub ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>
          {label}
        </Text>
      </View>
      {sub ? (
        <Text variant="menuSub" color="onSurfaceVariant" style={{ marginLeft: RADIO + space[3] }}>
          {sub}
        </Text>
      ) : null}
    </Touchable>
  );
}

const RADIO = 20;
