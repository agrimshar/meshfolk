import { View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { decorativeSvg } from './decorative';
import { Text } from './Text';

/**
 * You, the mutual, and an unknown third person, linked (.mf-chain .mf-chain--lg,
 * .mf-chain__link, .mf-chain__unknown). Header of the "Ask Sam" popup.
 *
 * A row, aligned to the start, no gap, 16px below:
 * <Avatar size="chain" face={myFace}/>, a link, <Avatar size="chain" face={mutualFace}/>,
 * a link, then the unknown disc.
 * - Link: 28px wide, a 1.5px dashed `on-surface` line, vertically centred.
 * - Unknown: 64px circle, `primary-container`, 1.5px dashed `on-surface` border, a "?"
 *   centred in <Text variant="chainMark">. Hidden from screen readers.
 * The whole row is one image for screen readers: "You, then {mutualName}, then someone
 * {mutualName} knows".
 *
 * Used by: 20-AskSheet, 61-AskSheetDark.
 */
export type IntroChainProps = {
  myFace: number;
  mutualFace: number;
  mutualName: string;
};

export function IntroChain({ myFace, mutualFace, mutualName }: IntroChainProps) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`You, then ${mutualName}, then someone ${mutualName} knows`}
      style={{ flexDirection: 'row', alignItems: 'center', marginBottom: theme.space[4] }}
    >
      <Avatar face={myFace} size="chain" />
      <Link />
      <Avatar face={mutualFace} size="chain" />
      <Link />
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{
          width: 64,
          height: 64,
          borderRadius: theme.radius.pill,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: theme.colors.onSurface,
          backgroundColor: theme.colors.primaryContainer,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="chainMark" align="center">
          ?
        </Text>
      </View>
    </View>
  );
}

/** .mf-chain__link: 28px wide, a 1.5px dashed `on-surface` line. */
function Link() {
  const theme = useTheme();
  return (
    <Svg width={28} height={1.5} viewBox="0 0 28 1.5" {...decorativeSvg}>
      <Line
        x1={0}
        y1={0.75}
        x2={28}
        y2={0.75}
        stroke={theme.colors.onSurface}
        strokeWidth={1.5}
        strokeDasharray="4.5 3"
      />
    </Svg>
  );
}
