import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './Button';
import { Glass } from './Glass';
import { Text } from './Text';

/**
 * A first-time tip (.mf-tip, .mf-tip__title, .mf-tip__foot): Glass strong, float,
 * `radius-md`, maxWidth 280, padding 16.
 * 1. `title`: <Text variant="bodyStrong">, 4px below.
 * 2. `body`: <Text variant="bodySmall" color="onSurfaceVariant">.
 * 3. Foot, 12px above: a row, space-between, centred: `step` as <Text variant="caption"
 *    color="onSurfaceVariant"> ("1 of 3"); then a row with 4px gap: Button text sm
 *    "Skip all" (onSkipAll), Button ink sm "Got it" (onGotIt).
 * Position (absolute, from the frames, through `style`): Network left 24, top 136
 * (frame top; add the extra top inset with useFrameInsets); Meet left 24, bottom 100;
 * Inbox left 24, bottom 116 (both frame bottoms, via useFrameInsets).
 * Copy, word for word: Network "These are your people" / "Only people you met in person
 * appear here. Tap one to message them." Meet "Your code is live" / "Show it in person,
 * or scan theirs. It changes every minute." Inbox "Answer on the card" / "Only the
 * people involved see your answer."
 *
 * A tip never blocks: everything behind stays tappable, and a tap anywhere dismisses it
 * (that logic lives in src/features/tips). Role "alert" is wrong here; use no role and
 * let the title be read first.
 *
 * Used by: 35-TipNetwork, 36-TipMeet, 37-TipInbox.
 */
export type TipProps = {
  title: string;
  body: string;
  /** "1 of 3". */
  step: string;
  onGotIt: () => void;
  onSkipAll: () => void;
  /** Absolute position only. */
  style?: StyleProp<ViewStyle>;
};

export function Tip({ title, body, step, onGotIt, onSkipAll, style }: TipProps): ReactNode {
  const theme = useTheme();
  return (
    <Glass
      strength="strong"
      float
      radius={theme.radius.md}
      style={[{ maxWidth: 280, padding: theme.space[4] }, style]}
    >
      <Text variant="bodyStrong" style={{ marginBottom: theme.space[1] }}>
        {title}
      </Text>
      <Text variant="bodySmall" color="onSurfaceVariant">
        {body}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: theme.space[3],
        }}
      >
        <Text variant="caption" color="onSurfaceVariant">
          {step}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
          <Button label="Skip all" variant="text" size="sm" onPress={onSkipAll} />
          <Button label="Got it" variant="ink" size="sm" onPress={onGotIt} />
        </View>
      </View>
    </Glass>
  );
}
