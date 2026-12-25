import type { ReactNode } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useFontScale, useTheme, type Theme } from '@/theme';

import { clickOnSpace } from './focusVisible';
import { Icon, type LucideIcon } from './Icon';
import { icons } from './icons';
import { IconTile } from './IconTile';
import { SwitchTrack } from './Switch';
import { Text } from './Text';
import { focusRing } from './Touchable';

/**
 * One row of a <ListSection>. What it does follows from its props:
 * - `on` and `onChange`: the whole row is the switch (role switch).
 * - `onPress`: the whole row is a button. `chevron` when it opens a screen, none when it acts
 *   here ("Sign out").
 * - neither: it only says something ("Signed in with email").
 *
 * A row, 16px sides, 12px above and below, 56 tall at least, 12px gaps:
 * 1. `icon` on a 32px <IconTile>, or `leading` (an <Avatar size="sm">, a brand mark) in a 32px
 *    column, so the words line up. From 160% text on the tile gives its place to the words.
 * 2. `label` as <Text variant="body">, `sub` under it as <Text variant="bodySmall"
 *    color="onSurfaceVariant">. Both wrap, neither is cut.
 * 3. `value` (<Text variant="body" color="onSurfaceVariant">, digits of one width) at the end of
 *    the label's line, or under the label when both do not fit there: a narrow screen, large text.
 * 4. The switch or the chevron, centred.
 * `danger`: tile and label in the danger tone, for what cannot be undone ("Delete account").
 * `disabled`: opacity 0.38, except a `sub` that says why.
 * Pressed: a flat wash over the whole row (`state.pressedLayer`). The focus ring sits inside,
 * because the card cuts off what is outside.
 *
 * Screen readers hear "{label}, {value}. {sub}" as one control.
 */
export type ListRowProps = {
  label: string;
  sub?: string;
  icon?: LucideIcon;
  /** In place of `icon`: at most 32px wide. */
  leading?: ReactNode;
  value?: string;
  danger?: boolean;
  disabled?: boolean;
} & (
  | { onPress?: undefined; chevron?: undefined; on?: undefined; onChange?: undefined }
  | { onPress: () => void; chevron?: boolean; on?: undefined; onChange?: undefined }
  | { on: boolean; onChange: (on: boolean) => void; onPress?: undefined; chevron?: undefined }
);

/** From here on a 320 screen would break words in the middle beside a tile and a switch. */
const HUGE_TEXT = 1.6;

export function ListRow({ label, sub, icon, leading, value, danger = false, disabled = false, onPress, chevron, on, onChange }: ListRowProps) {
  const theme = useTheme();
  const { colors, space, state: states, stroke } = theme;
  const column = theme.icon.tile.sm.box;
  const huge = useFontScale() >= HUGE_TEXT;
  const tile = huge ? undefined : icon;
  const inset = space[4] + (tile || leading ? column + space[3] : 0);
  const dim = disabled ? { opacity: states.disabled } : null;
  const spoken = `${value ? `${label}, ${value}` : label}${sub ? `. ${sub}` : ''}`;

  const shape: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: theme.space[14],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
  };

  const content = (
    <>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: inset, right: 0, height: stroke.hairline, backgroundColor: colors.outline }}
      />
      {tile ? (
        <View style={dim}>
          <IconTile icon={tile} tone={danger ? 'danger' : undefined} />
        </View>
      ) : leading ? (
        <View style={[{ width: column, minHeight: column, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }, dim]}>{leading}</View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* The value stands at the end of the label's line, or under the label when it does not fit there. */}
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space[3] }, dim]}>
          <Text variant="body" color={danger ? 'danger' : 'onSurface'} style={{ flexGrow: 1, flexShrink: 1 }}>
            {label}
          </Text>
          {value ? (
            <Text variant="body" color="onSurfaceVariant" tabular style={{ flexShrink: 1 }}>
              {value}
            </Text>
          ) : null}
        </View>
        {sub ? (
          <Text variant="bodySmall" color="onSurfaceVariant">
            {sub}
          </Text>
        ) : null}
      </View>
      {on !== undefined ? (
        <View style={dim}>
          <SwitchTrack on={on} />
        </View>
      ) : null}
      {chevron ? (
        <View style={dim}>
          <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
        </View>
      ) : null}
    </>
  );

  if (on === undefined && !onPress) {
    return (
      <View accessible accessibilityLabel={spoken} style={shape}>
        {content}
      </View>
    );
  }

  const toggles = on !== undefined;
  return (
    <Pressable
      onPress={() => {
        if (on === undefined) return onPress?.();
        haptics.select();
        onChange?.(!on);
      }}
      onKeyDown={toggles && Platform.OS === 'web' ? clickOnSpace : undefined}
      disabled={disabled}
      accessibilityRole={toggles ? 'switch' : 'button'}
      accessibilityLabel={spoken}
      accessibilityState={toggles ? { checked: on, disabled } : { disabled }}
      // aria-* as well: react-native-web ignores accessibilityState.
      aria-checked={toggles ? on : undefined}
      style={(state) => [shape, { backgroundColor: state.pressed ? states.pressedLayer : undefined }, insetFocusRing(theme, (state as { focused?: boolean }).focused)]}
    >
      {content}
    </Pressable>
  );
}

/** The focus ring drawn inside a row, where a card's rounded edge would cut the usual one. */
function insetFocusRing(theme: Theme, focused: boolean | undefined): ViewStyle | null {
  const ring = focusRing(theme, focused);
  return ring && { ...ring, outlineOffset: -4, borderRadius: theme.radius.lg };
}
