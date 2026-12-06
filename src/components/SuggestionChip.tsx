import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Text } from './Text';

/**
 * A chip that puts its words into a field (fixes handoff F8: the example asks under the
 * Network search bar). It looks like TagChip's default tone (.mf-chip): 36px tall,
 * padding 0 12px, `radius-pill`, `surface-container-high`, <Text variant="label"> (14/20,
 * 500) in on-surface, one line. hitSlop 6 above and below (48px target). Pressed: 0.85
 * opacity. Web keyboard focus: the accent focus ring.
 *
 * Unlike TagChip the label shows exactly as given (no formatTag): it is a phrase, not a
 * tag. Role button; the accessibility label is the label.
 *
 * With `wrap` (fixes F23: the suggested asks in the Ask popup, up to 60 characters) the
 * label wraps instead of ending in an ellipsis: paddingVertical 8, and the chip is never
 * wider than its row.
 *
 * Used by: Network's search panel (no frame; fixes handoff F8), the Ask popup's suggested
 * asks (fixes F23).
 */
export type SuggestionChipProps = {
  label: string;
  onPress: () => void;
  /** Wrap a long label (the Ask popup's suggested asks). @default false */
  wrap?: boolean;
};

export function SuggestionChip({ label, onPress, wrap = false }: SuggestionChipProps): ReactNode {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      // 36px tall plus 6 above and below is the 48px target.
      hitSlop={{ top: 6, bottom: 6 }}
      style={(state) => [
        {
          minHeight: 36,
          paddingHorizontal: theme.space[3],
          borderRadius: theme.radius.pill,
          alignSelf: 'flex-start',
          justifyContent: 'center',
          backgroundColor: theme.colors.surfaceContainerHigh,
        },
        wrap ? { maxWidth: '100%', paddingVertical: theme.space[2] } : null,
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.85 : 1 },
      ]}
    >
      <Text variant="label" numberOfLines={wrap ? undefined : 1}>
        {label}
      </Text>
    </Pressable>
  );
}
