import type { StyleProp, ViewStyle } from 'react-native';

import { Button } from '@/components';

import { useAskButton } from './useAsk';

/**
 * The way to ask a person for help, in the state my limits put it in. One piece for both places:
 * - where 'search': the trailing pill of a "Through your connections" row (Button sm).
 * - where 'profile': "Ask Sam for help" on a Connection profile (Button md; the caller
 *   gives the row's flex).
 *
 * States (useAskButton, from getAskStatus):
 * - ask:      the filled button, "Ask Sam" / "Ask Sam for help", light haptic. onAsk().
 * - asked:    an outlined "Asked" pill, label "Asked Sam", no haptic. onAsked(requestId)
 *             opens the request popup, where it can be cancelled.
 * - cooldown: "Ask again at 9:40", disabled (filled, 0.38 opacity), label "Ask Sam again
 *             at 9:40 PM today". It turns back into Ask by itself when the time comes.
 */
export type AskButtonProps = {
  mutual: { id: string; firstName: string };
  where: 'search' | 'profile';
  onAsk: () => void;
  onAsked: (requestId: string) => void;
  /** Not the first of its kind here: the ask is tonal, so one filled button stands out. */
  quiet?: boolean;
  /** Layout only (the profile's flex). */
  style?: StyleProp<ViewStyle>;
};

export function AskButton({ mutual, where, onAsk, onAsked, quiet, style }: AskButtonProps) {
  const m = useAskButton(mutual, where);
  const { state } = m;
  return (
    <Button
      label={m.label}
      accessibilityLabel={m.accessibilityLabel}
      variant={quiet && m.variant === 'primary' ? 'tonal' : m.variant}
      size={where === 'search' ? 'sm' : 'md'}
      disabled={m.disabled}
      haptic={m.variant === 'primary'}
      onPress={() => (state.kind === 'asked' ? onAsked(state.requestId) : onAsk())}
      style={style}
    />
  );
}
