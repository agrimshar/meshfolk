import { Platform, type TextProps } from 'react-native';

/**
 * Makes a Text (or a View around one) a heading, so a screen reader can jump from one to the
 * next. Spread it. The title of a screen is level 1 and needs only accessibilityRole="header".
 * 2: a popup's title, a section label, the head of an empty state, a day in a chat. 3: a card under a section.
 * iOS and Android have no levels.
 *
 * @example <Text variant="label" {...heading(2)}>Needs an answer</Text>
 */
export function heading(level: 1 | 2 | 3): Pick<TextProps, 'accessibilityRole'> {
  // aria-level: react-native-web reads it, React Native's types do not know it.
  return Platform.OS === 'web' ? ({ accessibilityRole: 'header', 'aria-level': level } as object) : { accessibilityRole: 'header' };
}
