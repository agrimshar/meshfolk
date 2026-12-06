import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { clickOnSpace } from './focusVisible';
import { Text } from './Text';

/**
 * A small pill that is on or off: the Vouch toggle on a candidate row of the mutual's card
 * (fixes F26: pick up to 3 people). No frame draws it; it is Button size sm in its two looks.
 *
 * Shape: 48px tall (space-12, the smallest target), padding 0 16px, `radius-pill`,
 * <Text variant="label"> (14/20), one line.
 * - off: Button outline's look: no fill, an inset 1.5px `on-surface` ring, on-surface label.
 * - on:  Button primary's look: `primary` fill, on-primary label.
 * Both looks are the same size, so a pick never moves the row's text (at 320px a check icon
 * made the tag line so narrow that "Fundraising," broke before its comma). The state shows
 * as solid against outlined, not by hue, and screen readers get aria-checked.
 * Pressed: 0.85 opacity. Web keyboard focus: the accent ring; Space and Enter toggle.
 * No haptic (fixes F16: only a filled Button press buzzes; this toggle is not one).
 *
 * Accessibility: role checkbox with aria-checked (react-native-web ignores
 * accessibilityState), the label "Vouch for Priya" (`accessibilityLabel`).
 *
 * Used by: RequestCard (the mutual's candidates).
 */
export type ToggleButtonProps = {
  /** What it reads: "Vouch". */
  label: string;
  checked: boolean;
  onToggle: () => void;
  /** Says whom it is for: "Vouch for Priya". Defaults to `label`. */
  accessibilityLabel?: string;
};

export function ToggleButton({ label, checked, onToggle, accessibilityLabel }: ToggleButtonProps): ReactNode {
  const theme = useTheme();
  const fg = checked ? 'onPrimary' : 'onSurface';
  return (
    <Pressable
      onPress={onToggle}
      onKeyDown={Platform.OS === 'web' ? clickOnSpace : undefined}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked }}
      // aria-* as well: react-native-web ignores accessibilityState.
      aria-checked={checked}
      style={(state) => [
        { borderRadius: theme.radius.pill, alignSelf: 'flex-start' },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.85 : 1 },
      ]}
    >
      <View
        style={[
          {
            height: theme.space[12],
            paddingHorizontal: theme.space[4],
            borderRadius: theme.radius.pill,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          },
          checked
            ? { backgroundColor: theme.colors.primary }
            : { boxShadow: `inset 0 0 0 1.5px ${theme.colors.onSurface}` },
        ]}
      >
        <Text variant="label" color={fg} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
