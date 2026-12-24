import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton, icons, Progress } from '@/components';
import { useTheme } from '@/theme';

/** The least room for the thread, before the way out goes under it. */
const THREAD = 96;

/**
 * The top of a step, one line: Back, how far along it is (Progress, a thread from bead to bead),
 * and one quiet way out at the end, a small text button whose words end at the edge. Each is left
 * out where there is none. Where the way out does not fit beside the thread (large text), it goes
 * under it.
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
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: theme.space[4], minHeight: theme.space[12] }}>
      {back ? <IconButton icon={icons.back} accessibilityLabel={back.label} onPress={back.onPress} /> : null}
      <View style={{ flexGrow: 1, flexBasis: steps ? THREAD : 0 }}>{steps ? <Progress {...steps} /> : null}</View>
      {end ? <View style={{ marginLeft: 'auto', marginRight: -theme.space[4], flexShrink: 1 }}>{end}</View> : null}
    </View>
  );
}
