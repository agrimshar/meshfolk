import { Pressable, View, type ViewStyle } from 'react-native';

import AppleGlyph from '@/assets/brand/apple.svg';
import GoogleGlyph from '@/assets/brand/google.svg';
import { useTheme, type ColorToken } from '@/theme';

import { focusRing } from './Button';
import { Icon, type LucideIcon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';

/**
 * A row at the foot of Your profile (.mf-setting): 12px gap, paddingVertical 12, a 1px
 * `outline` top border, <Text variant="body">. Every row has a 24px icon column, so the
 * labels line up (fixes handoff F4).
 * - Leading, in the 24px column: `icon` (a Lucide icon at 24px), or `glyph` (a sign-in
 *   brand mark: Google is the multicolour G of "Continue with Google" at 20x20, never
 *   recoloured; Apple is the Apple mark at 18x20 filled with the label's colour, so it
 *   flips with the theme). Brand marks are SVG files in assets/brand.
 * - With `caption` (not pressable): a column, label then <Text variant="caption"
 *   color="onSurfaceVariant">. "Signed in with Google" / "Use the same method on every
 *   device", with glyph "google" (Apple: glyph "apple"; email: icons.signInEmail).
 * - With `onPress`: the whole row is one button. icons.signOut "Sign out".
 * - `danger`: icon and label in `error`. icons.deleteAccount "Delete account" (F4).
 * - `value` and `chevron`: a row that opens a screen. `value` sits at the right in
 *   <Text variant="body" color="onSurfaceVariant">, then icons.rowChevron 24px in
 *   on-surface-variant. icons.block "Blocked", value "2" (F7). Accessibility label
 *   "{label}, {value}".
 *
 * Used by: 14-Tags, 43-AvatarPicker, 44-AddTag, 45-EditSentence, 62-TagsDark.
 */
export type SettingRowProps = {
  label: string;
  caption?: string;
  /** A Lucide icon from src/components/icons.ts, 24px. */
  icon?: LucideIcon;
  /** A sign-in brand mark in the icon column instead of `icon`. */
  glyph?: 'apple' | 'google';
  /** Icon and label in `error` (Delete account). */
  danger?: boolean;
  /** Secondary text at the right ("2"). */
  value?: string;
  /** A chevron at the right: the row opens a screen. */
  chevron?: boolean;
  onPress?: () => void;
};

/** The Google G at 20x20 and the Apple mark at 18x20 (its drawn size) in the 24px column. */
const GLYPH = { google: { width: 20, height: 20 }, apple: { width: 18, height: 20 } } as const;

export function SettingRow({ label, caption, icon, glyph, danger = false, value, chevron = false, onPress }: SettingRowProps) {
  const theme = useTheme();
  const fg: ColorToken = danger ? 'error' : 'onSurface';
  const shape: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
  };

  let lead = null;
  if (icon) lead = <Icon icon={icon} color={fg} />;
  else if (glyph === 'google') lead = <GoogleGlyph {...GLYPH.google} />;
  else if (glyph === 'apple') lead = <AppleGlyph {...GLYPH.apple} color={theme.colors[fg]} />;

  const content = (
    <>
      {lead ? (
        <View
          aria-hidden
          style={{ width: theme.icon.size.md, height: theme.icon.size.md, alignItems: 'center', justifyContent: 'center' }}
        >
          {lead}
        </View>
      ) : null}
      {caption ? (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="body" color={fg}>
            {label}
          </Text>
          <Text variant="caption" color="onSurfaceVariant">
            {caption}
          </Text>
        </View>
      ) : (
        <Text variant="body" color={fg} style={{ flex: 1, minWidth: 0 }}>
          {label}
        </Text>
      )}
      {value ? (
        <Text variant="body" color="onSurfaceVariant">
          {value}
        </Text>
      ) : null}
      {chevron ? <Icon icon={icons.rowChevron} color="onSurfaceVariant" /> : null}
    </>
  );

  if (!onPress) return <View style={shape}>{content}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={caption ? `${label}. ${caption}` : value ? `${label}, ${value}` : label}
      style={(state) => [
        shape,
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.7 : 1 },
      ]}
    >
      {content}
    </Pressable>
  );
}
