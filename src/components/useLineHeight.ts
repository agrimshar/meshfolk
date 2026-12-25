import { Platform } from 'react-native';

import { useFontScale, useTheme, type TextVariant } from '@/theme';

/**
 * How tall one line of a text style is on screen, at the person's text size. For drawings
 * that line up with words: a bead beside a first line, the rules of note paper, a loop round
 * a day. The web's theme has the text size in it already; a phone adds it as it draws.
 */
export function useLineHeight(variant: TextVariant): number {
  const theme = useTheme();
  const scale = useFontScale();
  const line = theme.type[variant].lineHeight ?? 0;
  return Platform.OS === 'web' ? line : line * Math.min(scale, theme.fontScaleCaps[variant]);
}
