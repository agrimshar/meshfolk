import { View } from 'react-native';

import WordmarkDark from '@/assets/brand/wordmark-dark.svg';
import WordmarkLight from '@/assets/brand/wordmark.svg';
import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';

/** Width over height of the lockup (assets/brand/wordmark.svg, 260.2 x 76.6). */
const ASPECT = 260.2 / 76.6;

export type WordmarkProps = {
  /** Drawn height in px; the width follows. 56 on Sign in: the letters come out near the 22px the frame drew. @default 56 */
  height?: number;
};

/**
 * The meshfolk logo: a hand-drawn pill holding the mark and "meshfolk" as outlines. Sign in
 * only. The owner's logo card (assets/brand/meshfolk-logo-card.svg) replaces the frame's
 * .mf-wordmark (a 26px disc and the name in type); `node scripts/make-wordmark.mjs` cuts
 * the two drawings from it.
 *
 * Light theme: ink pill, cream mark and letters, as on the card. Dark theme: the same two
 * colours swapped. The colours are the logo's own and stay in the SVG files, like the
 * monsters'. Left aligned at its natural width. Read as a picture named "meshfolk": the title of the
 * screen is its one heading.
 */
export function Wordmark({ height = 56 }: WordmarkProps) {
  const theme = useTheme();
  const Art = theme.scheme === 'dark' ? WordmarkDark : WordmarkLight;
  return (
    <View
      style={{ alignSelf: 'flex-start' }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="meshfolk"
    >
      <Art width={height * ASPECT} height={height} {...decorativeSvg} />
    </View>
  );
}
