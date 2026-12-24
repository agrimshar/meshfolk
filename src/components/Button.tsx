import { Children, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';

import AppleGlyph from '@/assets/brand/apple.svg';
import GoogleGlyph from '@/assets/brand/google.svg';
import { haptics } from '@/lib/haptics';
import { useFontScale, useTheme, type ColorToken } from '@/theme';

import { Glass } from './Glass';
import { useQuietFill } from './ground';
import { Icon, type LucideIcon } from './Icon';
import { usePopupDefault } from './popupKeys';
import { Text } from './Text';
import { Touchable } from './Touchable';

export { focusRing } from './Touchable';

export type ButtonVariant = 'primary' | 'tonal' | 'ink' | 'danger' | 'outline' | 'text' | 'glass' | 'dangerText';

export type ButtonProps = {
  /** A verb, sentence case, two or three words at most: "Accept", "Vouch for Agrim". */
  label: string;
  onPress: () => void;
  /**
   * - primary (.mf-btn): the one filled button per screen or popup. Continue, Scan, Accept, Vouch, Ask Sam.
   * - tonal (.mf-btn--tonal): the second choice next to it. Ignore, Pass, Message on a profile.
   *   One step darker than what it sits on (ground.tsx).
   * - ink (.mf-btn--ink): confirm of an answer that closes something for others: Ignore, Pass, Send report.
   * - danger: confirm of an action that takes something of your own away for good: Block, Leave
   *   chat, Delete account, Remove. Brick fill, so it never looks like Accept or Continue. The
   *   verb says what it does; the colour only underlines it. No haptic, and Enter never presses it.
   * - outline (.mf-btn--outline): Continue with Google; the small Message pill on a search result.
   * - text (.mf-btn--text): the quiet way out. Not yet, Keep it, Cancel, Skip tour, Past requests.
   * - glass (.mf-btn--glass): over content. The "All people" pill.
   * - dangerText: the quiet way into a confirm that ends something of your own ("Cancel
   *   request" in the request popup, fixes F25). No fill, label in `danger`. Not drawn. No
   *   haptic, and Enter never presses it.
   * @default 'primary'
   */
  variant?: ButtonVariant;
  /** md: at least 56px (space-14), label 16/24. sm (.mf-btn--sm): at least 48px (space-12), label 14/20. A label that does not fit wraps and the button grows. @default 'md' */
  size?: 'md' | 'sm';
  /** Leading Lucide icon (24px), from src/components/icons.ts. */
  icon?: LucideIcon;
  /** Leading brand glyph for sign in: Apple (currentColor, 18x20) or Google (its own colours, 18x18). */
  glyph?: 'apple' | 'google';
  /** Fill the width (.mf-btn--block). */
  block?: boolean;
  /** text variant only: label in on-surface instead of on-surface-variant ("Continue with email" on Sign in). */
  strong?: boolean;
  disabled?: boolean;
  /** Shows a spinner instead of the icon and does nothing when pressed. The label, the colour and the keyboard focus stay. */
  loading?: boolean;
  /**
   * A light haptic on press. On by default for `primary` (the filled button); off for every
   * other variant, so a danger confirm (Block, Leave chat) plays only its warning when the
   * server confirms. `false` turns it off on a primary, `true` on for another variant.
   */
  haptic?: boolean;
  /** Defaults to `label`. Set when the label alone is ambiguous ("Message Sam"). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Layout only: flex, margins, alignSelf, paddingHorizontal (in place of 24, 16 for sm, 12 with flex). Two side by side: <ButtonRow>. */
  style?: StyleProp<ViewStyle>;
};

type Look = { bg?: ColorToken; fg: ColorToken; ring?: ColorToken };

const looks: Record<ButtonVariant, Look> = {
  primary: { bg: 'primary', fg: 'onPrimary' },
  tonal: { fg: 'onSurface' },
  ink: { bg: 'inverseSurface', fg: 'inverseOnSurface' },
  danger: { bg: 'danger', fg: 'onDanger' },
  outline: { fg: 'onSurface', ring: 'onSurface' },
  text: { fg: 'onSurfaceVariant' },
  glass: { fg: 'onSurface' },
  dangerText: { fg: 'danger' },
};

/**
 * A pill that does one thing (.mf-btn and its modifiers). One `primary` per screen or popup.
 * From 72px tall (a wrapped label, large text) its ends stop growing rounder (`radius-xl`), so
 * the words never meet the curve.
 *
 * @example <Button label="Accept" onPress={accept} haptic />
 * @example <Button label="Ask Sam" size="sm" onPress={openAsk} haptic />
 * @example <Button label="Message" size="sm" variant="outline" onPress={openChat} accessibilityLabel="Message Sam" />
 * @example <Button label="Scan" icon={icons.scan} block onPress={openScan} />
 */
/** The mark keeps its size where the words need the room, as an Icon does. */
const wholeGlyph = { flexShrink: 0 } as const;

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  glyph,
  block = false,
  strong = false,
  disabled = false,
  loading = false,
  haptic,
  accessibilityLabel,
  accessibilityHint,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const quietFill = useQuietFill();
  const look = looks[variant];
  const bg = variant === 'tonal' ? quietFill : look.bg;
  const fg: ColorToken = variant === 'text' && strong ? 'onSurface' : look.fg;
  const small = size === 'sm';
  const buzz = haptic ?? variant === 'primary';
  const press = () => {
    if (buzz) haptics.light();
    onPress();
  };
  // In a popup, Enter on the card presses the filled button (Popup).
  usePopupDefault(variant === 'primary' && !disabled && !loading, press);

  let lead: ReactNode = null;
  if (loading) lead = <ActivityIndicator size="small" color={theme.colors[fg]} />;
  else if (icon) lead = <Icon icon={icon} color={fg} />;
  else if (glyph === 'apple') lead = <AppleGlyph width={18} height={20} color={theme.colors[fg]} style={wholeGlyph} />;
  else if (glyph === 'google') lead = <GoogleGlyph width={18} height={18} style={wholeGlyph} />;

  const content = (
    <>
      {lead}
      <Text variant={small ? 'label' : 'bodyStrong'} color={fg} align="center" style={{ flexShrink: 1, minWidth: 0 }}>
        {label}
      </Text>
    </>
  );

  const shape: ViewStyle = {
    minHeight: small ? theme.space[12] : theme.space[14],
    // A button that shares its row has less room at its ends, so a word like "Message" stays whole on a narrow phone.
    paddingHorizontal: StyleSheet.flatten(style)?.flex ? theme.space[3] : small ? theme.space[4] : theme.space[6],
    paddingVertical: theme.space[3],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space[2],
  };
  const place: ViewStyle = { alignSelf: block ? 'stretch' : 'flex-start', maxWidth: '100%', borderRadius: theme.radius.xl };

  return (
    <Touchable
      onPress={press}
      disabled={disabled}
      busy={loading}
      feedback={variant === 'glass' ? 'glass' : 'filled'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      style={
        variant === 'glass'
          ? [place, style]
          : [
              shape,
              place,
              bg ? { backgroundColor: theme.colors[bg] } : null,
              look.ring ? { boxShadow: `inset 0 0 0 ${theme.stroke.control}px ${theme.colors[look.ring]}` } : null,
              style,
            ]
      }
    >
      {variant === 'glass' ? (
        <Glass radius={theme.radius.xl} style={shape}>
          {content}
        </Glass>
      ) : (
        content
      )}
    </Touchable>
  );
}

/**
 * Two buttons that answer one question, side by side at one height ("Ignore", "Accept"), 8px
 * apart. From `layout.largeText` on (on a narrow phone, from any larger text) they stack in the
 * same order, so no word is broken.
 *
 * `fit`: as wide as their words, for two labels of different length ("Message", "Ask Sam for
 * help"). The first never wraps. Its buttons take `flexGrow: 1, flexShrink: 1` in place of flex.
 *
 * @example
 * <ButtonRow>
 *   <Button label="Ignore" variant="tonal" block style={{ flex: 1 }} onPress={ignore} />
 *   <Button label="Accept" block style={{ flex: 1 }} onPress={accept} />
 * </ButtonRow>
 */
export function ButtonRow({ children, fit = false, style }: { children: ReactNode; fit?: boolean; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const fontScale = useFontScale();
  const { width } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.largeText || (fontScale > 1 && width < theme.layout.compactWidth);
  return (
    <View style={[{ flexDirection: stacked ? 'column' : 'row', gap: theme.space[2] }, style]}>
      {/* Each button sits in a row of its own, so its `flex: 1` is always its width, never a share of the height. */}
      {Children.map(children, (button, i) => {
        const width: ViewStyle = fit ? { flexGrow: 1, flexShrink: i === 0 ? 0 : 1 } : { flex: 1 };
        return button ? <View style={[{ flexDirection: 'row' }, stacked ? null : width]}>{button}</View> : null;
      })}
    </View>
  );
}
