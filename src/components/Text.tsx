import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme, type ColorToken, type TextVariant } from '@/theme';

export type TextProps = Omit<RNTextProps, 'style'> & {
  /**
   * Type style. Token styles (tokens.json): display, numeral, title, heading, body,
   * bodyStrong, label, caption. Component styles (meshfolk.css): profileName,
   * screenTitle, popupTitle, wordmark, bodySmall, captionStrong, emptyBody, menuSub,
   * bloomName, chainMark. See src/theme/type.ts for which class each one matches.
   * @default 'body'
   */
  variant?: TextVariant;
  /** Colour token. Text is onSurface, secondary text onSurfaceVariant. @default 'onSurface' */
  color?: ColorToken;
  /** Left by default (design README: "Left align everything"). Centre only where the frame does. */
  align?: 'left' | 'center' | 'right';
  /**
   * Layout only: margins, flex, maxWidth. Never fontSize, fontFamily, lineHeight or color;
   * those come from `variant` and `color`.
   */
  style?: RNTextProps['style'];
};

/**
 * Themed text. Every string on screen goes through this component.
 *
 * - Fonts: Source Serif 4 600 for serif styles, Google Sans Flex 400/500 for sans.
 * - Dynamic Type and Android font scale apply up to 130%; above that the text stops
 *   growing and rows grow taller instead of truncating (design README, Type).
 * - Emphasis is weight (bodyStrong, label), never italics, never colour.
 *
 * @example <Text variant="display">Meet people in person.</Text>
 * @example <Text variant="body" color="onSurfaceVariant">Reach everyone they know, with a vouch.</Text>
 */
export function Text({ variant = 'body', color = 'onSurface', align, style, ...rest }: TextProps) {
  const theme = useTheme();
  return (
    <RNText
      maxFontSizeMultiplier={theme.maxFontScale}
      {...rest}
      style={[theme.type[variant], { color: theme.colors[color] }, align ? { textAlign: align } : null, style]}
    />
  );
}
