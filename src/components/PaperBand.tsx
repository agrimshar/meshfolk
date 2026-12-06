import { useId } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { BAND_EDGE_DROP, BAND_EDGE_MID_Y, BAND_PATH, BAND_TOP, BAND_WIDTH, HATCH_PATH } from './paperBandArt';

/**
 * The torn paper band behind the top of a profile screen (frames 2.4, 2.5, 2.6). A flat
 * `theme.paper.band` shape with a torn lower edge and thin diagonal hatch lines
 * (`theme.paper.bandHatch`, 0.7 wide, round caps, group opacity `paper.bandHatchOpacity`)
 * clipped to the shape. Colours come from the theme, so it follows light and dark.
 *
 * Place it as the FIRST child of <Screen>, so the header and the content paint over it.
 * It is absolute, left 0 and right 0 (full bleed: an absolute child ignores Screen's
 * padding). The art is drawn in a 390 wide view box and stretched to any width
 * (preserveAspectRatio none). It never takes a touch (pointerEvents none) and is hidden
 * from accessibility.
 *
 * `tearY`: the y, from the top of the screen, of the torn edge at the horizontal centre
 * (the art's x 195, y 178.3). The screens set it so the edge crosses the avatar at 69% of
 * the avatar's height from its top: `tearY = avatarTop + avatarSize * 0.69`.
 *
 * `clipY`: the y, from the top of the screen, of the top edge of the screen's scroll view
 * (the bottom of the header: `frame.top(56) + space[12]`). Rounded to a whole pixel inside
 * (PixelRatio.roundToNearestPixel). The band is drawn twice from the same art, each copy
 * in its own absolute wrapper with overflow hidden:
 *   - the fixed strip, from the screen top down to `clipY`: the art at rest, never moves.
 *     The header zone always shows the band.
 *   - the moving part, from `clipY` to the screen bottom: the same art at rest (shifted up
 *     by `clipY` inside the wrapper), moved by translateY -scrollY. It starts 400 above the
 *     screen top, so an iOS pull-down (negative scroll) shows band, not ground.
 * At scroll 0 the two parts meet at `clipY` with no line, gap or doubled hatch. Scrolled,
 * the band under the content is cut at a straight edge at the header's bottom, the same
 * line that cuts the content; the torn edge never runs through the header.
 *
 * `scrollY`: the scroll offset of the screen's Animated.ScrollView (a Reanimated shared
 * value). When given, the moving part moves up with the content (on the UI thread).
 * Without it the band stays fixed.
 *
 * Used by: 14-Tags (Your profile), 11-PersonSheet, 27-IntroProfile and their dark frames.
 */
export type PaperBandProps = {
  tearY: number;
  clipY: number;
  scrollY?: SharedValue<number>;
};

function BandArt({ id, height, shift, top }: { id: string; height: number; shift: number; top: number }) {
  const { paper } = useTheme();
  return (
    <Svg
      width="100%"
      height={height}
      viewBox={`0 0 ${BAND_WIDTH} ${height}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', left: 0, right: 0, top }}
    >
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
  );
}

export function PaperBand({ tearY, clipY, scrollY }: PaperBandProps) {
  const key = useId().replace(/[^a-zA-Z0-9]/g, '');
  const cut = PixelRatio.roundToNearestPixel(clipY);
  const height = -BAND_TOP + tearY + BAND_EDGE_DROP + 3;
  const shift = -BAND_TOP + tearY - BAND_EDGE_MID_Y;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -(scrollY?.value ?? 0) }] }));
  const hidden = {
    pointerEvents: 'none',
    'aria-hidden': true,
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  } as const;
  return (
    <>
      <View {...hidden} style={[styles.part, { top: 0, height: cut }]}>
        <BandArt id={`bandFixed${key}`} height={height} shift={shift} top={BAND_TOP} />
      </View>
      <View {...hidden} style={[styles.part, { top: cut, bottom: 0 }]}>
        <Animated.View style={[styles.moving, style]}>
          <BandArt id={`bandMoving${key}`} height={height} shift={shift} top={BAND_TOP - cut} />
        </Animated.View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  part: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  moving: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
});
