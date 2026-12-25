import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { ThemeProvider, useTheme, type ColorToken } from '@/theme';

import { decorativeSvg } from './decorative';
import { signScenes, type SignFill } from './signScenes';
import { Text } from './Text';

export type SignSceneProps = {
  /** 0 to 19, from the server. */
  scene: number;
  /** 10 to 99, from the server. */
  number: number;
  /** "a teapot, and the number 47": what a screen reader says for the whole card. */
  label: string;
  /** The card's width. @default 240 */
  width?: number;
};

const fills: Record<SignFill, ColorToken> = {
  cream: 'plate',
  mist: 'tintMist',
  fog: 'tintFog',
  tan: 'tintTan',
  peach: 'tintPeach',
  pine: 'tintPine',
  slate: 'tintSlate',
  ink: 'onPlate',
};

const W = 200;
const H = 160;
const LINE = 4;

/**
 * The picture and the number that two phones show after a bump ("Same on both phones?"), on
 * one paper card: 20 little creatures of the monsters' world (signScenes.ts) in ink outlines on
 * their pale backing shape with its hatch lines.
 *
 * Two people hold their phones side by side to compare, and one may be in dark mode: the card is
 * paper in both schemes, so the two look the same. One image to a screen reader, with its name.
 */
export function SignScene(props: SignSceneProps) {
  return (
    <ThemeProvider scheme="light">
      <Card {...props} />
    </ThemeProvider>
  );
}

function Card({ scene, number, label, width = 240 }: SignSceneProps) {
  const theme = useTheme();
  return (
    <View
      accessible
      role="img"
      accessibilityLabel={label}
      style={{
        width,
        alignSelf: 'center',
        alignItems: 'center',
        padding: theme.space[3],
        gap: theme.space[1],
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.plate,
      }}
    >
      <Picture scene={scene} width={width - 2 * theme.space[3]} />
      <Text variant="numeral" color="onPlate" align="center">
        {number}
      </Text>
    </View>
  );
}

const Picture = memo(function Picture({ scene, width }: { scene: number; width: number }) {
  const { colors } = useTheme();
  const { parts, eyes } = signScenes[scene] ?? signScenes[0];
  return (
    <Svg width={width} height={(width * H) / W} viewBox={`0 0 ${W} ${H}`} fill="none" {...decorativeSvg}>
      <Path d={BACKING[scene % BACKING.length]} fill={colors.tintMist} />
      <Path d={HATCH} stroke={colors.tintSlate} strokeWidth={1.5} strokeLinecap="round" opacity={0.34} />
      <G stroke={colors.onPlate} strokeLinecap="round" strokeLinejoin="round">
        {parts.map((part, i) => (
          <Path key={i} d={part.d} fill={part.fill ? colors[fills[part.fill]] : 'none'} strokeWidth={part.line ?? LINE} />
        ))}
      </G>
      {eyes.map(([x, y, r = 7]) => (
        <G key={`${x} ${y}`}>
          <Circle cx={x} cy={y} r={r} fill={colors.plate} stroke={colors.onPlate} strokeWidth={r * 0.36} />
          <Circle cx={x + r * 0.15} cy={y + r * 0.1} r={r * 0.45} fill={colors.onPlate} />
        </G>
      ))}
    </Svg>
  );
});

/** Three backing shapes, cut by hand like the monsters'. */
const BACKING = [
  'M22 66Q30 24 78 22Q122 6 158 30Q192 50 184 94Q182 134 134 146Q82 158 42 138Q8 116 22 66Z',
  'M16 84Q18 40 58 30Q104 8 146 24Q186 34 188 80Q192 122 148 140Q104 154 58 146Q14 130 16 84Z',
  'M30 48Q58 16 104 20Q154 14 176 52Q196 92 168 128Q136 154 92 146Q42 150 22 114Q10 78 30 48Z',
];
const HATCH = 'M34 52L52 36M32 64L66 34M34 74L78 34M150 138L172 116M140 142L178 104M130 144L166 108';
