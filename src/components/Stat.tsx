import { View } from 'react-native';

import { useTheme } from '@/theme';

import { pencilUnderline } from './hand/geometry';
import { decorativeSvg } from './decorative';
import { Text } from './Text';
import Svg, { Path } from 'react-native-svg';

/**
 * One number that is worth reading, with plain words for what it is: "7 days" / "An ask stays
 * open this long". For facts and time left. Never people counted, a score, a streak or a rank
 * (docs/product.md, "Rules that never bend").
 *
 * `value` in the serif `stat` size (40/44) with digits of one width, a pencil underline
 * under it in `accent`, then `label` as <Text variant="bodySmall" color="onSurfaceVariant">.
 * Left aligned. Side by side, give each `flex: 1` in a wrapping row. Screen readers hear one
 * line: "{value}. {label}".
 */
export type StatProps = {
  value: string | number;
  label: string;
};

const STROKE = { width: 72, height: 12 };

export function Stat({ value, label }: StatProps) {
  const { colors, space, stroke } = useTheme();
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`${value}. ${label}`}>
      <Text variant="stat" tabular>
        {value}
      </Text>
      <Svg {...STROKE} viewBox={`0 0 ${STROKE.width} ${STROKE.height}`} style={{ marginTop: space[1] }} {...decorativeSvg}>
        <Path d={pencilUnderline(STROKE.width, STROKE.height, label)} stroke={colors.accent} strokeWidth={stroke.selected} strokeLinecap="round" fill="none" />
      </Svg>
      <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[1.5] }}>
        {label}
      </Text>
    </View>
  );
}
