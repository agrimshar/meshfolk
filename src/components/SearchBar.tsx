import type { ReactNode } from 'react';
import { Pressable, TextInput } from 'react-native';

import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { focusRing } from './Button';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { icons } from './icons';

/**
 * The search bar (.mf-search): a glass pill (Glass regular, not float), 56px tall,
 * padding 0 8px 0 16px, 12px gap, in a row:
 * 1. icons.search, 24px, on-surface.
 * 2. TextInput, flex 1, body (16/24) on-surface, placeholder on-surface-variant,
 *    returnKeyType "search", calls `onSubmit` on submit.
 * 3. Trailing, by state:
 *    - value is empty and `myFace` is set (Network): a Pressable with 4px padding holding
 *      <Avatar size="sm" face={myFace} />, accessibilityLabel "Edit your tags", calling
 *      `onPressAvatar` (opens Your profile).
 *    - value is not empty and `onClear` is set: a 40 by 40 Pressable (pill radius, hit slop 4,
 *      pressed opacity 0.7) holding icons.close at 24px in on-surface-variant, "Clear search".
 *    - otherwise nothing (All people "Find by name" before typing).
 *
 * Placeholders and labels, word for word: Network: placeholder "What do you need help
 * with?", label "Search your network". All people: placeholder "Find by name", label
 * "Find someone by name".
 *
 * Used by: 06-Network, 07-NetworkMany, 08-People, 10-SearchDirect, 19-SearchIntro,
 * 20-AskSheet, 35-TipNetwork, 52-NetworkDark, 53-SearchDirectDark, 61-AskSheetDark.
 */
export type SearchBarProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  onSubmit?: () => void;
  onClear?: () => void;
  /** My avatar face, shown at the right while the field is empty (Network only). */
  myFace?: number;
  onPressAvatar?: () => void;
  autoFocus?: boolean;
};

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  onSubmit,
  onClear,
  myFace,
  onPressAvatar,
  autoFocus,
}: SearchBarProps): ReactNode {
  const theme = useTheme();
  const empty = value.length === 0;

  let trailing: ReactNode = null;
  if (empty && myFace !== undefined) {
    trailing = (
      <Pressable
        onPress={onPressAvatar}
        accessibilityRole="button"
        accessibilityLabel="Edit your tags"
        style={(state) => [
          { padding: theme.space[1], borderRadius: theme.radius.pill },
          focusRing(theme, (state as { focused?: boolean }).focused),
          { opacity: state.pressed ? 0.7 : 1 },
        ]}
      >
        <Avatar size="sm" face={myFace} />
      </Pressable>
    );
  } else if (!empty && onClear) {
    trailing = (
      <Pressable
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel="Clear search"
        hitSlop={4}
        style={(state) => [
          {
            width: 40,
            height: 40,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radius.pill,
          },
          focusRing(theme, (state as { focused?: boolean }).focused),
          { opacity: state.pressed ? 0.7 : 1 },
        ]}
      >
        <Icon icon={icons.close} color="onSurfaceVariant" />
      </Pressable>
    );
  }

  return (
    <Glass
      radius={theme.radius.pill}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: theme.space[14],
        paddingLeft: theme.space[4],
        paddingRight: theme.space[2],
      }}
    >
      <Icon icon={icons.search} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        accessibilityLabel={accessibilityLabel}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoFocus={autoFocus}
        maxFontSizeMultiplier={theme.maxFontScale}
        style={[
          theme.type.body,
          {
            flex: 1,
            minWidth: 0,
            padding: 0,
            color: theme.colors.onSurface,
            // The design draws no focus outline on the search bar.
            outlineStyle: 'solid',
            outlineWidth: 0,
          },
        ]}
      />
      {trailing}
    </Glass>
  );
}
