import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { BAND_EDGE_DROP, BAND_EDGE_MID_Y, BAND_PATH, BAND_TOP, BAND_WIDTH, HATCH_PATH } from './paperBandArt';

/**
 * The torn paper band behind the top of a profile screen (frames 2.4, 2.5, 2.6). A flat
 * `theme.paper.band` shape with a torn lower edge and thin diagonal hatch lines
 * (`theme.paper.bandHatch`, 0.7 wide, round caps, group opacity `paper.bandHatchOpacity`)
 * clipped to the shape. Colours come from the theme, so it follows light and dark.
 *
 * It is absolute, left 0 and right 0 of its parent, and starts 400 above the parent's top
 * edge, so an iOS pull-down shows band, not ground. The art is drawn in a 390 wide view box
 * and stretched to any width (preserveAspectRatio none). It never takes a touch
 * (pointerEvents none) and is hidden from accessibility. It has no scroll code: it moves
 * with whatever holds it.
 *
 * Where to put it, always as the FIRST child so the header and the content paint over it:
 * - a profile that scrolls: inside the scroll content (src/features/profile/ProfileScroll.tsx
 *   does this), so the band, the header and the content move as one sheet and nothing
 *   stays at the top (owner, 2026-12-06: the header is not sticky);
 * - a state that does not scroll (loading, not available): a child of <Screen> (an absolute
 *   child ignores Screen's padding, so it is full bleed).
 *
 * `tearY`: the y, from the parent's top edge, of the torn edge at the horizontal centre
 * (the art's x 195, y 178.3). The screens set it so the edge crosses the avatar at 69% of
 * the avatar's height from its top: `tearY = avatarTop + avatarSize * 0.69`.
 *
 * Used by: 14-Tags (Your profile), 11-PersonSheet, 27-IntroProfile and their dark frames.
 */
export type PaperBandProps = {
  tearY: number;
};

export function PaperBand({ tearY }: PaperBandProps) {
  const { paper } = useTheme();
  const id = `band${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const height = -BAND_TOP + tearY + BAND_EDGE_DROP + 3;
  const shift = -BAND_TOP + tearY - BAND_EDGE_MID_Y;
  return (
    <View
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.band, { height }]}
    >
      <Svg width="100%" height={height} viewBox={`0 0 ${BAND_WIDTH} ${height}`} preserveAspectRatio="none">
        <Defs>
          <ClipPath id={id}>
            <Path d={BAND_PATH} />
          </ClipPath>
        </Defs>
        <G transform={`translate(0 ${shift})`}>
          <Path d={BAND_PATH} fill={paper.band} />
          <G clipPath={`url(#${id})`} opacity={paper.bandHatchOpacity}>
            <Path d={HATCH_PATH} stroke={paper.bandHatch} strokeWidth={0.7} strokeLinecap="round" fill="none" />
          </G>
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', left: 0, right: 0, top: BAND_TOP },
});
