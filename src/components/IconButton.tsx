import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { focusRing } from './Button';
import { Glass } from './Glass';
import { Icon, type LucideIcon } from './Icon';

export type IconButtonVariant = 'glass' | 'plain' | 'solid' | 'close';

export type IconButtonProps = {
  /** From src/components/icons.ts. */
  icon: LucideIcon;
  /** Required: an icon alone must say what it does. "Back", "Close", "More", "Send", "Close camera", "Clear search". */
  accessibilityLabel: string;
  onPress: () => void;
  /**
   * - glass (.mf-iconbtn): 48px glass circle, on-surface icon. Back in chats, onboarding, All people, Past requests; More and Back on a Connection profile; Close camera.
   * - plain (.mf-iconbtn with no glass): 48px, transparent, on-surface icon. Back on Your profile and Introduced contact; More in a group chat header.
   * - solid (.mf-iconbtn--solid): 48px `accent` circle with the onAccent icon. The send button in the composer.
   * - close (.mf-popup__close, search clear): 40px, transparent, on-surface-variant icon at 20px.
   * @default 'glass'
   */
  variant?: IconButtonVariant;
  disabled?: boolean;
  /**
   * A disabled button is drawn at opacity 0.38. Set false to keep full colour: the empty Send in the composer
   * (frames 13, 18, 26, 33, 49). It still ignores presses and still reports disabled to assistive tech.
   * @default true
   */
  dimWhenDisabled?: boolean;
  /** Layout only (position, margins). */
  style?: StyleProp<ViewStyle>;
};

/**
 * A round button with one icon (.mf-iconbtn). Always 48px except `close` (40px, as drawn
 * in popups and the search bar; its hit slop brings the target to 48).
 */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'glass',
  disabled,
  dimWhenDisabled = true,
  style,
}: IconButtonProps) {
  const theme = useTheme();
  const size = variant === 'close' ? 40 : theme.space[12];
  const color: ColorToken =
    variant === 'solid' ? 'onAccent' : variant === 'close' ? 'onSurfaceVariant' : 'onSurface';
  const shape: ViewStyle = {
    width: size,
    height: size,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  };
  const glyph = <Icon icon={icon} size={variant === 'close' ? 'close' : 'md'} color={color} />;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={variant === 'close' ? 4 : 0}
      style={(state) => [
        { borderRadius: theme.radius.pill },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: disabled ? (dimWhenDisabled ? 0.38 : 1) : state.pressed ? 0.7 : 1 },
        style,
      ]}
    >
      {variant === 'glass' ? (
        <Glass radius={theme.radius.pill} style={shape}>
          {glyph}
        </Glass>
      ) : (
        <View style={[shape, variant === 'solid' ? { backgroundColor: theme.colors.accent } : null]}>{glyph}</View>
      )}
    </Pressable>
  );
}
