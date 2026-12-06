import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';

import { formatTag } from '@/lib/tags';
import { useTheme, type ColorToken } from '@/theme';

import { focusRing } from './Button';
import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';

/**
 * A self-described tag (.mf-chip). 36px tall, padding 0 12px, `radius-pill`, 4px gap,
 * <Text variant="label"> (14/20, 500). hitSlop 6 above and below (48px target).
 * The label is formatTag(tag) from @/lib/tags: stored "angel-investing" shows
 * "Angel investing". Never a check mark, badge or "verified" on a chip.
 *
 * `tone`:
 * - default (.mf-chip): `surface-container-high`, on-surface. Onboarding tags, popup
 *   suggestions.
 * - match (.mf-chip--match): `primary-container`, on-primary-container. Tags a search
 *   matched (under the search bar) and shared tags on a profile.
 * - outline (.mf-chip--outline): `surface-container` with an inset 1px `outline` ring.
 *   Tags on Your profile and the not-shared tags on a profile.
 *
 * Behaviour:
 * - `onRemove` set (editable): icons.close at 18px after the label; the whole chip is
 *   the button; tapping removes at once, no confirm. Label "Remove {Tag}".
 * - `onPress` set (suggestion): the chip is a button, label "Add {Tag}".
 * - neither: plain text, not focusable.
 *
 * Used by: 04-OnbTags, 10-SearchDirect, 11-PersonSheet, 12-PersonFromPeople, 14-Tags,
 * 17-Connected, 19-SearchIntro, 20-AskSheet, 27-IntroProfile, 34-IntroPriya,
 * 38-ProfileMenu, 39-ReportSheet, 40-BlockConfirm, 43-AvatarPicker, 44-AddTag,
 * 45-EditSentence, 53-SearchDirectDark, 55-ConnectedDark, 60-PersonSheetDark,
 * 61-AskSheetDark, 62-TagsDark, 63-IntroProfileDark.
 */
export type TagChipProps = {
  /** The stored, lowercase tag. */
  tag: string;
  /** @default 'default' */
  tone?: 'default' | 'match' | 'outline';
  onRemove?: () => void;
  onPress?: () => void;
};

type Look = { bg: ColorToken; fg: ColorToken; ring?: boolean };

const looks: Record<NonNullable<TagChipProps['tone']>, Look> = {
  default: { bg: 'surfaceContainerHigh', fg: 'onSurface' },
  match: { bg: 'primaryContainer', fg: 'onPrimaryContainer' },
  outline: { bg: 'surfaceContainer', fg: 'onSurface', ring: true },
};

export function TagChip({ tag, tone = 'default', onRemove, onPress }: TagChipProps): ReactNode {
  const theme = useTheme();
  const look = looks[tone];
  const label = formatTag(tag);

  const shape: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[1],
    minHeight: 36,
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.pill,
    alignSelf: 'flex-start',
    backgroundColor: theme.colors[look.bg],
    boxShadow: look.ring ? `inset 0 0 0 1px ${theme.colors.outline}` : undefined,
  };

  const content = (
    <>
      <Text variant="label" color={look.fg} numberOfLines={1}>
        {label}
      </Text>
      {onRemove ? <Icon icon={icons.close} size="sm" color={look.fg} /> : null}
    </>
  );

  const action = onRemove ?? onPress;
  if (!action) return <View style={shape}>{content}</View>;

  return (
    <Pressable
      onPress={action}
      accessibilityRole="button"
      accessibilityLabel={onRemove ? `Remove ${label}` : `Add ${label}`}
      // 36px tall plus 6 above and below is the 48px target.
      hitSlop={{ top: 6, bottom: 6 }}
      style={(state) => [
        shape,
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: state.pressed ? 0.85 : 1 },
      ]}
    >
      {content}
    </Pressable>
  );
}
