import { Children, type ReactNode } from 'react';
import { Platform, StyleSheet, Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme, type ColorToken, type TextVariant } from '@/theme';

export type TextProps = Omit<RNTextProps, 'style'> & {
  /**
   * Type style. Serif, one ladder: `stat` 40, `hero` 34, `screenTitle` 28 (screens, a
   * person's name, empty states), `popupTitle` 24 (popups, large sections). Sans:
   * `sectionHead` 20 over a group of rows or cards, heading 18, body and bodyStrong 16,
   * label and bodySmall 14, caption and captionStrong 12, `tabLabel` 12.
   * The component styles emptyBody, menuSub, bloomName and chainMark, and the older names
   * (display, title, numeral, profileName, wordmark) are in src/theme/tokens.extended.ts.
   * @default 'body'
   */
  variant?: TextVariant;
  /**
   * Colour token. Text is onSurface, secondary text onSurfaceVariant. A tone (positive,
   * caution, danger, info) always comes with a word or icon that says the same. Which colour
   * may sit on which fill: src/theme/contrast.ts. @default 'onSurface'
   */
  color?: ColorToken;
  /** Left by default (design README: "Left align everything"). Centre only where the frame does. */
  align?: 'left' | 'center' | 'right';
  /** Digits of one width, so a time or a counter does not jitter as it changes. For times, timers, counters and stats. The words around them keep their own spacing. For plain words and numbers, not nested Text. @default false */
  tabular?: boolean;
  /**
   * Layout only: margins, flex, maxWidth. Never fontSize, fontFamily, lineHeight or color;
   * those come from `variant` and `color`.
   */
  style?: RNTextProps['style'];
};

const web = Platform.OS === 'web';

const tabularStyle: RNTextProps['style'] = { fontVariant: ['tabular-nums'] };

/**
 * Web: the whole line in one piece, or a screen reader stops at every number in it. The font's
 * tabular set also widens the space, by this much of the font size: taken off again.
 */
const tabularLine = { ...tabularStyle, wordSpacing: '-0.0975em' } as RNTextProps['style'];

/**
 * Web: text that takes the room its row gives it (`flex`, `flexShrink`) breaks a word that is longer than
 * that room, as it does on a phone. A browser keeps such a box as wide as its longest word: a name of
 * forty letters without a space ran out of its row, under the edge of the screen.
 */
const breaksLongWords = { minWidth: 0 } as const;
const takesRoomGiven = (style: RNTextProps['style']) => {
  const { flex, flexShrink } = StyleSheet.flatten(style) ?? {};
  return Boolean(flex || flexShrink);
};

/** Web: a header that names no level (`heading()` does) is the title. A heading role without one counts as level 2. */
const titleLevel = { 'aria-level': 1 } as object;

/** iOS and Android read nested text as one line. Only the digits: the tabular set also widens spaces and commas. */
function tabularDigits(children: ReactNode): ReactNode {
  const parts = Children.toArray(children);
  if (!parts.every((part) => typeof part === 'string' || typeof part === 'number')) return children;
  return parts
    .join('')
    .split(/(\d+)/)
    .map((part, i) =>
      i % 2 === 1 ? (
        <RNText key={i} style={tabularStyle}>
          {part}
        </RNText>
      ) : (
        part
      ),
    );
}

/**
 * Themed text. Every string on screen goes through this component.
 *
 * - Fonts: Source Serif 4 600 for serif styles, Google Sans Flex 400/500 for sans.
 * - Text follows the person's text size (Dynamic Type, Android font size, the browser's font
 *   size) up to its role's cap: 2.0 for text people read, 1.8 for sans heads, 1.5 for serif
 *   titles, 1.2 for a tab label (`theme.fontScaleCaps`). Rows grow taller instead of
 *   truncating: give a box around text `minHeight`, never `height`.
 * - Emphasis is weight (bodyStrong, label), never italics, never colour.
 *
 * @example <Text variant="hero">Meet people in person.</Text>
 * @example <Text variant="body" color="onSurfaceVariant">Then ask who they can introduce you to.</Text>
 * @example <Text variant="caption" tabular>New code in 42s</Text>
 */
export function Text({ variant = 'body', color = 'onSurface', align, tabular = false, style, children, ...rest }: TextProps) {
  const theme = useTheme();
  return (
    <RNText
      maxFontSizeMultiplier={theme.fontScaleCaps[variant]}
      {...(web && rest.accessibilityRole === 'header' ? titleLevel : null)}
      {...rest}
      style={[
        theme.type[variant],
        { color: theme.colors[color] },
        align ? { textAlign: align } : null,
        tabular && web ? tabularLine : null,
        web && takesRoomGiven(style) ? breaksLongWords : null,
        style,
      ]}
    >
      {tabular && !web ? tabularDigits(children) : children}
    </RNText>
  );
}
