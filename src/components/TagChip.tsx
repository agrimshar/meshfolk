import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';

import { formatTag } from '@/lib/tags';
import { useTheme, type ColorToken } from '@/theme';

import { useQuietFill } from './ground';
import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * A self-described tag (.mf-chip). At least 36px tall, padding 0 12px, round ends, 4px gap,
 * <Text variant="label"> (14/20, 500). A chip that can be pressed has a 48px target. It is
 * never wider than its row: a long tag, or large text, wraps inside it.
 * The label is formatTag(tag) from @/lib/tags: stored "angel-investing" shows
 * "Angel investing". Never a check mark, badge or "verified" on a chip.
 *
 * `tone`:
 * - default (.mf-chip): the quiet fill of what it sits on (ground.tsx), on-surface.
 *   Onboarding tags, popup suggestions.
 * - match (.mf-chip--match): `secondary-container`, on-secondary-container: greener than its
 *   neighbours, where the frames' `primary-container` was all but their colour. Tags a search
 *   matched (under the search bar) and shared tags on a profile.
 * - outline (.mf-chip--outline): `surface-container` with an inset 1px `outline` ring.
 *   Tags on Your profile and the not-shared tags on a profile.
 *
 * Behaviour:
 * - `onRemove` set (editable): icons.close at 18px after the label; the whole chip is
 *   the button; tapping removes at once, no confirm. Label "Remove {Tag}", so each chip of a
 *   row says which tag it takes away.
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

type Look = { bg?: ColorToken; fg: ColorToken; ring?: boolean };

const looks: Record<NonNullable<TagChipProps['tone']>, Look> = {
  default: { fg: 'onSurface' },
  match: { bg: 'secondaryContainer', fg: 'onSecondaryContainer' },
  outline: { bg: 'surfaceContainer', fg: 'onSurface', ring: true },
};

export function TagChip({ tag, tone = 'default', onRemove, onPress }: TagChipProps): ReactNode {
  const theme = useTheme();
  const quietFill = useQuietFill();
  const look = looks[tone];
  const label = formatTag(tag);

  const shape: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[1],
    maxWidth: '100%',
    paddingHorizontal: theme.space[3],
    paddingVertical: theme.space[2],
    // Round ends up to 48px tall; a wrapped chip keeps this corner, so its words stay inside.
    borderRadius: theme.radius.lg,
    alignSelf: 'flex-start',
    backgroundColor: theme.colors[look.bg ?? quietFill],
    boxShadow: look.ring ? `inset 0 0 0 ${theme.stroke.hairline}px ${theme.colors.outline}` : undefined,
  };

  const content = (
    <>
      <Text variant="label" color={look.fg} style={{ flexShrink: 1, minWidth: 0 }}>
        {label}
      </Text>
      {onRemove ? <Icon icon={icons.close} size="sm" color={look.fg} /> : null}
    </>
  );

  const action = onRemove ?? onPress;
  if (!action) return <View style={shape}>{content}</View>;

  return (
    <Touchable onPress={action} accessibilityLabel={onRemove ? `Remove ${label}` : `Add ${label}`} style={shape}>
      {content}
    </Touchable>
  );
}
