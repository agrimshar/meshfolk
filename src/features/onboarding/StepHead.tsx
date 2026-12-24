import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton, icons, Progress } from '@/components';
import { useTheme } from '@/theme';

/**
 * The top of a step, one line: Back, how far along it is (Progress, a thread from bead to bead),
 * and one quiet way out at the end. Each is left out where there is none.
 */
export function StepHead({
  back,
  steps,
  end,
}: {
  back?: { label: string; onPress: () => void };
  steps: { step: number; of: number } | null;
  end?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4], minHeight: theme.space[12] }}>
      {back ? <IconButton icon={icons.back} accessibilityLabel={back.label} onPress={back.onPress} /> : null}
      <View style={{ flex: 1 }}>{steps ? <Progress {...steps} /> : null}</View>
      {end}
    </View>
  );
}
