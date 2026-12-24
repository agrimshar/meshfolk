import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';
import { CardGround } from './ground';
import { TEAR_HEIGHT, TEAR_WIDTH, tornStrip } from './hand/geometry';

/**
 * A sheet of paper laid across a screen, torn where it ends: the panel for a part of a screen
 * that belongs together and wants the whole width (what you kept about a person, what was
 * found for an ask). It scrolls with the screen. It is not a bottom sheet: it never slides
 * over anything, and nothing drags it.
 *
 * - `torn`: the edges with a tear, 24px tall outside `children`'s own padding. The other edge is
 *   straight: use it where the sheet meets the end of the screen.
 * - `tone`: 'card' `surfaceContainer` (default), or 'band', the fill of the profile band. On a
 *   card tone, no Card and no ListSection inside: they have the same fill.
 * - `bleed`: cancels the Screen's side padding (its `padX`), so the paper reaches both sides; the
 *   same padding is put back inside, so the words keep the screen's margin.
 * The edge is the profile band's own, turned round, with a hairline along it. It stretches to any
 * width. Decorative; the sheet adds nothing for screen readers.
 */
export type PaperSheetProps = {
  children: ReactNode;
  /** @default 'both' */
  torn?: 'top' | 'bottom' | 'both';
  /** @default 'card' */
  tone?: 'card' | 'band';
  /** The Screen's padX. @default 16 */
  bleed?: 0 | 16 | 24;
  /** Margins, or `flex: 1` for a sheet that runs to the end of the screen. */
  style?: StyleProp<ViewStyle>;
};

export function PaperSheet({ children, torn = 'both', tone = 'card', bleed = 16, style }: PaperSheetProps) {
  const { colors, paper, space } = useTheme();
  const fill = tone === 'band' ? paper.band : colors.surfaceContainer;
  const padding = { paddingHorizontal: bleed, paddingTop: torn === 'bottom' ? space[6] : space[3], paddingBottom: torn === 'top' ? space[6] : space[3] };
  return (
    <View style={[{ marginHorizontal: -bleed }, style]}>
      {torn === 'bottom' ? null : <Tear edge="top" fill={fill} />}
      <View style={[{ backgroundColor: fill }, padding, torn === 'top' ? { flexGrow: 1 } : null]}>
        <CardGround>{children}</CardGround>
      </View>
      {torn === 'top' ? null : <Tear edge="bottom" fill={fill} />}
    </View>
  );
}

const strips = { top: tornStrip('top'), bottom: tornStrip('bottom') };

/** One torn strip. It runs 1px into the sheet, so no line of ground shows where they meet. */
function Tear({ edge, fill }: { edge: 'top' | 'bottom'; fill: string }) {
  const { colors, stroke } = useTheme();
  const { fill: shape, line } = strips[edge];
  return (
    <View pointerEvents="none" style={{ height: TEAR_HEIGHT, marginBottom: edge === 'top' ? -1 : 0, marginTop: edge === 'bottom' ? -1 : 0 }}>
      <Svg width="100%" height={TEAR_HEIGHT} viewBox={`0 0 ${TEAR_WIDTH} ${TEAR_HEIGHT}`} preserveAspectRatio="none" {...decorativeSvg}>
        <Path d={shape} fill={fill} />
        <Path d={line} fill="none" stroke={colors.outline} strokeWidth={stroke.hairline} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}
