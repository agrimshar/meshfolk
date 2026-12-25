import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from '../decorative';
import { hatchedBlob } from './geometry';

/** The pencil lines behind a monster: 1.5 wide at this opacity (every scene in assets/monsters). */
const HATCH = { width: 1.2, opacity: 0.34 };

/**
 * The soft blob and pencil hatching that stand behind every monster, here behind an icon or a
 * face (`children`, centred). Colours are the scenes' own as tokens: `primaryContainer` and
 * `tintSlate`. Decorative.
 */
export function HatchedBlob({ width, height, seed, children }: { width: number; height: number; seed: string; children?: ReactNode }) {
  const { colors } = useTheme();
  const { blob, hatch } = useMemo(() => hatchedBlob(width, height, seed), [width, height, seed]);
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={StyleSheet.absoluteFill} {...decorativeSvg}>
        <Path d={blob} fill={colors.primaryContainer} />
        <Path d={hatch} stroke={colors.tintSlate} strokeWidth={HATCH.width} strokeLinecap="round" opacity={HATCH.opacity} />
      </Svg>
      {/* A View: on the web a bare icon would be painted under the drawing. */}
      <View>{children}</View>
    </View>
  );
}
