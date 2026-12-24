import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A small pill that is on or off: the Vouch toggle on a candidate row of the mutual's card
 * (fixes F26: pick up to 3 people). No frame draws it; it is Button size sm in its two looks.
 *
 * Shape: at least 48px tall (space-12), padding 0 16px, <Text variant="label"> (14/20); it
 * grows with the text.
 * - off: no fill, an inset 1.5px `on-surface` ring, on-surface label.
 * - on:  `primary` fill, on-primary label.
 * Both looks are the same size, so a pick never moves the row's text (at 320px a check icon
 * made the tag line so narrow that "Fundraising," broke before its comma). The state shows
 * as solid against outlined, not by hue, and screen readers get aria-checked.
 * No haptic (fixes F16: only a filled Button press buzzes; this toggle is not one).
 *
 * Accessibility: role checkbox. `label` is short because the row beside it says the rest; a
 * screen reader hears the control alone, so `accessibilityLabel` says the whole thing it does,
 * starting with the visible word: "Vouch for Agrim to Priya". Agrim is vouched for, not Priya.
 *
 * Used by: RequestCard (the mutual's candidates).
 */
export type ToggleButtonProps = {
  /** What it reads: "Vouch". */
  label: string;
  checked: boolean;
  onToggle: () => void;
  /** What turning it on does: "Vouch for Agrim to Priya". Defaults to `label`. */
  accessibilityLabel?: string;
};

export function ToggleButton({ label, checked, onToggle, accessibilityLabel }: ToggleButtonProps): ReactNode {
  const theme = useTheme();
  return (
    <Touchable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked }}
      style={[
        {
          alignSelf: 'flex-start',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: theme.space[12],
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[2],
          borderRadius: theme.radius.pill,
        },
        checked
          ? { backgroundColor: theme.colors.primary }
          : { boxShadow: `inset 0 0 0 ${theme.stroke.control}px ${theme.colors.onSurface}` },
      ]}
    >
      <Text variant="label" color={checked ? 'onPrimary' : 'onSurface'} align="center">
        {label}
      </Text>
    </Touchable>
  );
}
