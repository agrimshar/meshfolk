import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';
import { pencilLine } from './hand/geometry';
import { heading } from './heading';
import { Text } from './Text';

/**
 * Where a new day starts in a chat: the day between two short pencil strokes, centred, 8px
 * above and below. The words come from `chatDay(sentAt)` ("Today", "Yesterday", "Tuesday",
 * "Nov 12", "Nov 12, 2025"); `startsDay(sentAt, sentAtBefore)` says where one belongs. In the
 * inverted list it follows the first message of its day in the data, so it draws above it.
 *
 * Label: <Text variant="caption" color="onSurfaceVariant">, 12px from the strokes. A header for
 * screen readers, so a person can jump from day to day.
 */
export type DateDividerProps = {
  /** "Today", from chatDay(). */
  label: string;
};

const STROKE = { width: 32, height: 6 };

export function DateDivider({ label }: DateDividerProps) {
  const theme = useTheme();
  const line = (side: string) => (
    <Svg {...STROKE} viewBox={`0 0 ${STROKE.width} ${STROKE.height}`} {...decorativeSvg}>
      <Path d={pencilLine(STROKE.width, STROKE.height, label + side)} stroke={theme.colors.onSurfaceVariant} strokeWidth={theme.stroke.hairline} strokeLinecap="round" opacity={0.6} fill="none" />
    </Svg>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space[3], marginVertical: theme.space[2] }}>
      {line('left')}
      <Text variant="caption" color="onSurfaceVariant" align="center" {...heading(3)} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      {line('right')}
    </View>
  );
}
