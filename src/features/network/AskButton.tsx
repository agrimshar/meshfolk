import { Button, icons, Text } from '@/components';
import { useTheme } from '@/theme';

import { useAskButton } from './useAsk';

/**
 * The way to ask a person for help beside their name (a search result, somebody a kept ask found), in
 * the state my limits put it in (useAskButton):
 * - ask:      "Ask Sam", filled, or tonal when `quiet`: one filled button stands out. onAsk().
 * - asked:    "Asked, waiting" with a check and no fill: it is done, and quieter than any ask beside
 *             it. onAsked(requestId) opens the request popup, where it can be stopped.
 * - cooldown: "Ask again at 9:40 PM", a line and no button, as on their page. The button is back by
 *             itself when the time comes.
 */
export type AskButtonProps = {
  mutual: { id: string; firstName: string };
  onAsk: () => void;
  onAsked: (requestId: string) => void;
  /** Not the first of its kind here: the ask is tonal. */
  quiet?: boolean;
};

export function AskButton({ mutual, onAsk, onAsked, quiet = false }: AskButtonProps) {
  const { space } = useTheme();
  const { state, label, accessibilityLabel } = useAskButton(mutual, 'search');
  const common = { label, accessibilityLabel, size: 'sm' } as const;
  if (state.kind === 'asked') {
    return (
      // Its check stands under the first letter of the line over it.
      <Button {...common} variant="text" icon={icons.accepted} onPress={() => onAsked(state.requestId)} style={{ alignSelf: 'flex-start', marginLeft: -space[4] }} />
    );
  }
  if (state.kind === 'cooldown') {
    return (
      <Text variant="caption" color="onSurfaceVariant" accessibilityLabel={accessibilityLabel}>
        {label}
      </Text>
    );
  }
  return <Button {...common} variant={quiet ? 'tonal' : 'primary'} onPress={onAsk} style={{ alignSelf: 'flex-start' }} />;
}
