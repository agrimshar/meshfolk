import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { useQuietFill } from './ground';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A chip that puts its words into a field (fixes handoff F8: the example asks under the
 * Network search bar; fixes F23: the suggested asks in the Ask popup, up to 60 characters).
 * At least 48px tall, padding 8px 16px, the quiet fill of what it sits on, <Text variant="label">
 * (14/20, 500) in on-surface. Unlike a TagChip (36px) it is a button, and several stand in a column.
 * It is never wider than its row: a label that does not fit wraps.
 *
 * The label shows exactly as given (no formatTag): it is a phrase, not a tag. Role button; the accessibility label is the label.
 *
 * Used by: Network's search panel (no frame; fixes handoff F8), the Ask popup's suggested
 * asks (fixes F23).
 */
export type SuggestionChipProps = {
  label: string;
  onPress: () => void;
  /** False keeps a long label on one line, with an ellipsis. @default true */
  wrap?: boolean;
};

export function SuggestionChip({ label, onPress, wrap = true }: SuggestionChipProps): ReactNode {
  const theme = useTheme();
  const quietFill = useQuietFill();
  return (
    <Touchable
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        maxWidth: '100%',
        minHeight: theme.layout.minTouch,
        paddingHorizontal: theme.space[4],
        paddingVertical: theme.space[2],
        // Round ends up to 48px tall; a wrapped chip keeps this corner, so its words stay inside.
        borderRadius: theme.radius.lg,
        alignSelf: 'flex-start',
        justifyContent: 'center',
        backgroundColor: theme.colors[quietFill],
      }}
    >
      <Text variant="label" numberOfLines={wrap ? undefined : 1}>
        {label}
      </Text>
    </Touchable>
  );
}
