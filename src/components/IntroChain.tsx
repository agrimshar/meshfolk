import { useWindowDimensions, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { decorativeSvg } from './decorative';
import { CHAIN_FACE, CHAIN_LINK, chainFace } from './introChainSize';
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
 * Narrow screen (window under `layout.compactWidth`, 360): the faces are <Avatar size="md">
 * and the unknown disc 48px, so the chain is 200px instead of 248 and clears the popup's
 * close button at 320 (introChainSize.ts). At full size it needs 248px: on a 320px phone the
 * content is 240, the links shrank to 24px and the "?" sat 28px under the ×.
 * The whole row is one image for screen readers: "You, then {mutualName}, then someone
 * they know" (fixes handoff F19: a sentence names a person once; the frame's label named
 * Sam twice).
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
  const { width: windowWidth } = useWindowDimensions();
  const disc = chainFace(windowWidth, theme.layout.compactWidth);
  const faceSize = disc === CHAIN_FACE.full ? 'chain' : 'md';
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`You, then ${mutualName}, then someone they know`}
      style={{ flexDirection: 'row', alignItems: 'center', marginBottom: theme.space[4] }}
    >
      <Avatar face={myFace} size={faceSize} />
      <Link />
      <Avatar face={mutualFace} size={faceSize} />
      <Link />
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{
          width: disc,
          height: disc,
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
    <Svg width={CHAIN_LINK} height={1.5} viewBox={`0 0 ${CHAIN_LINK} 1.5`} {...decorativeSvg}>
      <Line
        x1={0}
        y1={0.75}
        x2={CHAIN_LINK}
        y2={0.75}
        stroke={theme.colors.onSurface}
        strokeWidth={1.5}
        strokeDasharray="4.5 3"
      />
    </Svg>
  );
}
