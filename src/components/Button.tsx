import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import AppleGlyph from '@/assets/brand/apple.svg';
import GoogleGlyph from '@/assets/brand/google.svg';
import { haptics } from '@/lib/haptics';
import { useTheme, type ColorToken, type Theme } from '@/theme';

import { isKeyboardFocus } from './focusVisible';
import { Glass } from './Glass';
import { Icon, type LucideIcon } from './Icon';
import { usePopupDefault } from './popupKeys';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'tonal' | 'ink' | 'outline' | 'text' | 'glass' | 'dangerText';

export type ButtonProps = {
  /** A verb, sentence case, two or three words at most: "Accept", "Vouch for Agrim". */
  label: string;
  onPress: () => void;
  /**
   * - primary (.mf-btn): the one filled button per screen or popup. Continue, Scan, Accept, Vouch, Ask Sam.
   * - tonal (.mf-btn--tonal): the second choice next to it. Ignore, Pass, Message on a profile.
   * - ink (.mf-btn--ink): confirm of an action that takes something away (Ignore, Block, Send report).
   * - outline (.mf-btn--outline): Continue with Google; the small Message pill on a search result.
   * - text (.mf-btn--text): the quiet way out. Not yet, Keep it, Cancel, Skip tour, Past requests.
   * - glass (.mf-btn--glass): over content. The "All people" pill.
   * - dangerText: the quiet way into a confirm that ends something of your own ("Cancel
   *   request" in the request popup, fixes F25). No fill, label in `error` (5.8:1 on the
   *   popup card in light, 9.1:1 in dark). Not drawn. No haptic, and Enter never presses it.
   *   Its confirm is `ink`, as for Block, Leave and Delete account.
   * @default 'primary'
   */
  variant?: ButtonVariant;
  /** md: 56px (space-14), label 16/24. sm (.mf-btn--sm): 48px (space-12), label 14/20, the smallest target allowed. @default 'md' */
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
  /** Shows a spinner instead of the icon and blocks presses. The label stays. */
  loading?: boolean;
  /**
   * A light haptic on press. On by default for `primary` (the filled button); off for every
   * other variant, so an ink confirm (Block, Leave chat) plays only its warning when the
   * server confirms. `false` turns it off on a primary, `true` on for another variant.
   */
  haptic?: boolean;
  /** Defaults to `label`. Set when the label alone is ambiguous ("Message Sam"). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Layout only: flex, margins, alignSelf, paddingHorizontal (Connection profile uses flex 1 / 1.15 with 12px padding). */
  style?: StyleProp<ViewStyle>;
};

type Look = { bg?: ColorToken; fg: ColorToken; ring?: ColorToken };

const looks: Record<ButtonVariant, Look> = {
  primary: { bg: 'primary', fg: 'onPrimary' },
  tonal: { bg: 'surfaceContainerHigh', fg: 'onSurface' },
  ink: { bg: 'inverseSurface', fg: 'inverseOnSurface' },
  outline: { fg: 'onSurface', ring: 'onSurface' },
  text: { fg: 'onSurfaceVariant' },
  glass: { fg: 'onSurface' },
  dangerText: { fg: 'error' },
};

/**
 * A pill that does one thing (.mf-btn and its modifiers). One `primary` per screen or popup.
 *
 * @example <Button label="Accept" onPress={accept} haptic />
 * @example <Button label="Ask Sam" size="sm" onPress={openAsk} haptic />
 * @example <Button label="Message" size="sm" variant="outline" onPress={openChat} accessibilityLabel="Message Sam" />
 * @example <Button label="Scan" icon={icons.scan} block onPress={openScan} />
 */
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
  const look = looks[variant];
  const fg: ColorToken = variant === 'text' && strong ? 'onSurface' : look.fg;
  const height = size === 'sm' ? theme.space[12] : theme.space[14];
  const padX = size === 'sm' ? theme.space[4] : theme.space[6];
  const inactive = disabled || loading;
  const buzz = haptic ?? variant === 'primary';
  const press = () => {
    if (buzz) haptics.light();
    onPress();
  };
  // In a popup, Enter on the card presses the filled button (Popup).
  usePopupDefault(variant === 'primary' && !inactive, press);

  const content = (
    <Content
      theme={theme}
      label={label}
      fg={fg}
      size={size}
      icon={icon}
      glyph={glyph}
      loading={loading}
    />
  );

  const shape: ViewStyle = {
    height,
    paddingHorizontal: padX,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    // Fill the pressable, which sizes itself (content width, `block`, or flex from `style`).
    alignSelf: 'stretch',
  };

  return (
    <Pressable
      onPress={press}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      // react-native-web drops `busy` from accessibilityState; set the attribute directly.
      aria-busy={loading || undefined}
      hitSlop={size === 'sm' ? 0 : undefined}
      style={(state) => [
        { borderRadius: theme.radius.pill, alignSelf: block ? 'stretch' : 'flex-start' },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: disabled ? 0.38 : state.pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {variant === 'glass' ? (
        <Glass radius={theme.radius.pill} style={shape}>
          {content}
        </Glass>
      ) : (
        <View
          style={[
            shape,
            look.bg ? { backgroundColor: theme.colors[look.bg] } : null,
            look.ring ? { boxShadow: `inset 0 0 0 1.5px ${theme.colors[look.ring]}` } : null,
          ]}
        >
          {content}
        </View>
      )}
    </Pressable>
  );
}

function Content({
  theme,
  label,
  fg,
  size,
  icon,
  glyph,
  loading,
}: {
  theme: Theme;
  label: string;
  fg: ColorToken;
  size: 'md' | 'sm';
  icon?: LucideIcon;
  glyph?: 'apple' | 'google';
  loading: boolean;
}) {
  let lead: ReactNode = null;
  if (loading) lead = <ActivityIndicator size="small" color={theme.colors[fg]} />;
  else if (icon) lead = <Icon icon={icon} color={fg} />;
  else if (glyph === 'apple') lead = <AppleGlyph width={18} height={20} color={theme.colors[fg]} />;
  else if (glyph === 'google') lead = <GoogleGlyph width={18} height={18} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
      {lead}
      <Text
        variant={size === 'sm' ? 'label' : 'bodyStrong'}
        color={fg}
        numberOfLines={1}
        // Native, larger text: a label too wide for its pill ("Ask Sam for help" at 124%) shrinks
        // to fit instead of losing its end, but never below its size at the default text size.
        adjustsFontSizeToFit={Platform.OS !== 'web'}
        minimumFontScale={Platform.OS !== 'web' ? 1 / theme.maxFontScale : undefined}
      >
        {label}
      </Text>
    </View>
  );
}

/**
 * Focus ring on web keyboard focus: 2px accent, 2px offset (meshfolk.css :focus-visible).
 * A mouse or touch press that focuses the element draws no ring (see focusVisible.ts).
 */
export function focusRing(theme: Theme, focused: boolean | undefined): ViewStyle | null {
  if (!focused || !isKeyboardFocus()) return null;
  return { outlineColor: theme.colors.accent, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 };
}
