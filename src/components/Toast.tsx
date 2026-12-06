import { useTheme } from '@/theme';

import { Glass } from './Glass';
import { Text } from './Text';

export type ToastProps = {
  /** One short line: "Removed Agrim.", "Unblocked. Scan in person to connect again." */
  message: string;
};

/**
 * A note after an action that needs no answer (not drawn; handoff F7, F20, F22). Glass
 * strong with float (a panel people read), radius lg (24), at least 48px tall
 * (layout.minTouch), 12px by 24px padding, <Text variant="label"> on-surface, left
 * aligned, at most 2 lines. No action, no close button.
 *
 * Never render it yourself (the gallery does): show it with useToast() from
 * ToastProvider, which places it, times it and announces it.
 */
export function Toast({ message }: ToastProps) {
  const theme = useTheme();
  return (
    <Glass
      strength="strong"
      float
      radius={theme.radius.lg}
      style={{
        minHeight: theme.layout.minTouch,
        justifyContent: 'center',
        paddingVertical: theme.space[3],
        paddingHorizontal: theme.space[6],
      }}
    >
      <Text variant="label" numberOfLines={2}>
        {message}
      </Text>
    </Glass>
  );
}
