import type { StyleProp, ViewStyle } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { Glass } from './Glass';
import { Icon, type LucideIcon } from './Icon';
import { Touchable } from './Touchable';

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
   * A disabled button is dimmed (`state.disabled`). Set false to keep full colour: the empty Send in the composer
   * (frames 13, 18, 26, 33, 49). It still ignores presses and still reports disabled to assistive tech.
   * @default true
   */
  dimWhenDisabled?: boolean;
  /** Layout only (position, margins). */
  style?: StyleProp<ViewStyle>;
};

/**
 * A round button with one icon (.mf-iconbtn). 48px, except `close`: 40px as drawn in popups and
 * the search bar, with a 48px target. It keeps its size when text grows; on iOS a long press
 * then shows the icon's name large.
 */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'glass',
  disabled = false,
  dimWhenDisabled = true,
  style,
}: IconButtonProps) {
  const theme = useTheme();
  const close = variant === 'close';
  const size = close ? theme.space[10] : theme.space[12];
  const color: ColorToken = variant === 'solid' ? 'onAccent' : close ? 'onSurfaceVariant' : 'onSurface';
  const shape: ViewStyle = {
    width: size,
    height: size,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  };
  const glyph = <Icon icon={icon} size={close ? 'close' : 'md'} color={color} />;

  return (
    <Touchable
      onPress={onPress}
      disabled={disabled}
      dimWhenDisabled={dimWhenDisabled}
      feedback={variant === 'glass' ? 'glass' : 'quiet'}
      accessibilityLabel={accessibilityLabel}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={accessibilityLabel}
      style={[shape, variant === 'solid' ? { backgroundColor: theme.colors.accent } : null, style]}
    >
      {variant === 'glass' ? (
        <Glass radius={theme.radius.pill} style={shape}>
          {glyph}
        </Glass>
      ) : (
        glyph
      )}
    </Touchable>
  );
}
