import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { StatusPill, type StatusPillProps } from './StatusPill';
import { Text } from './Text';

/**
 * The right end of a request row (fixes F25, F27): a small time caption over the status
 * pill. No frame draws it; frames 21, 28, 30 and 46 put the date in the subtitle, which now
 * holds the ask.
 *
 * Shape: a column, right-aligned, 4px gap (space-1): <Text variant="caption"
 * color="onSurfaceVariant"> with `time` ("9:41", "Tue", "Nov 28": listTime in
 * src/lib/format.ts), then <StatusPill status>. 48px tall in all (16 + 4 + 28), inside the
 * row's 72. On a window under `layout.rowStackWidth` the row (PersonRow `stackOnNarrow`)
 * puts it under the text, at the right edge. From `layout.largeText` on the two stand side by
 * side there, the time first.
 *
 * Accessibility: hidden. The row's label says the status and the time in full
 * ("You asked Sam. Someone who knows fundraising. Waiting. 9:41 AM").
 *
 * Used by: the gallery only. Requests say it in words now (RequestRow in src/features/inbox).
 */
export type TimedStatusProps = StatusPillProps & {
  time: string;
};

export function TimedStatus({ status, time }: TimedStatusProps): ReactNode {
  const theme = useTheme();
  const large = useFontScale() >= theme.layout.largeText;
  return (
    <View
      style={
        large
          ? { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: theme.space[2] }
          : { alignItems: 'flex-end', gap: theme.space[1], flexShrink: 0 }
      }
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Text variant="caption" color="onSurfaceVariant" tabular>
        {time}
      </Text>
      {/* A row of its own: StatusPill sets alignSelf flex-start, which would undo the right edge. */}
      <View style={{ flexDirection: 'row' }}>
        <StatusPill status={status} />
      </View>
    </View>
  );
}
