import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { Dot } from './Dot';
import { Icon } from './Icon';
import { icons } from './icons';
import { personRowLabel } from './personRowLabel';
import { Text } from './Text';
import { Touchable } from './Touchable';

/**
 * One person, request or chat as a list row (.mf-row, .mf-row__main, .mf-row__title,
 * .mf-row__sub, .mf-row__sub--one, .mf-row__act, .mf-row__link).
 *
 * Shape: a row, centred vertically, 12px gap, minHeight 72 (64 when `compact`),
 * paddingVertical 12. A 1px `outline` top border on every row except `first`.
 * 1. `leading`: <Avatar size="md" .../> (weak tie: weakTie) or <AvatarStack> (group chat).
 * 2. Main column, flex 1, minWidth 0: `title` as <Text variant="bodyStrong">;
 *    `subtitle` as <Text variant="bodySmall" color="onSurfaceVariant">, one line with
 *    ellipsis when `subtitleOneLine` (default true); `subtitleLines` (request rows: 2, so
 *    "Someone who knows fundraising" shows whole, fixes F25; Already connected rows of an
 *    introduced person: 2) sets the lines before the ellipsis instead.
 * 3. `trailing`:
 *    - 'chevron': icons.rowChevron 24px in on-surface-variant (plain lists: All people,
 *      chats, compact requests).
 *    - a node: rendered as is, flex none. <Button size="sm" .../> ("Ask Sam" primary
 *      with haptic, "Message" outline, "Vouch" primary with haptic) or <StatusPill/>.
 * `note` (group chats: "Sam introduced you"): a quiet line between the title and the subtitle, in
 * <Text variant="caption" color="onSurfaceVariant">, one line. Not in the default label.
 * `time` (chats: "9:41 PM", "Tue"): <Text variant="caption" color="onSurfaceVariant"> at the end of
 * the title's line. `unread`: the subtitle in <Text variant="label"> on-surface, a Dot at the end
 * of its line, and "New" first in what a screen reader hears; never a count. `muted`: icons.mute at
 * 18px before the dot, "Muted" spoken last. A subtitle with neither runs the whole width.
 * Large text (`layout.largeText` on): a button, a pill and the time go under the text, so the
 * name keeps the width; a one-line subtitle may take three.
 * `wrapTrailing` (fixes F24, search rows only): the text keeps at least 56px; when the row
 * is too narrow for both (a 320px phone with "Ask again at 12:40"), the trailing control
 * moves under the text, right-aligned, 12px below (flexWrap; the row gap). Default false:
 * one line, as drawn. Rows with `onPressMain` do not wrap.
 * `stackOnNarrow` (fixes F25 and F27 at 320px, request rows with <TimedStatus>): when the
 * window is narrower than `layout.rowStackWidth` (375, more with larger text), the trailing sits on its own line
 * under the text, right-aligned, 12px below (the row gap), and the text takes the whole
 * width beside the face, so "You asked Sam" keeps one line. At 375 and wider: one line, as
 * drawn. Every row of a list switches at the same width, so a list never mixes the two.
 * Press: with `onPress` the whole row is a Touchable (role button, a wash behind the row);
 * a trailing Button keeps its own press. With `onPressMain` (and no `onPress`) only the
 * face and the text are a Touchable (.mf-row__link: flex 1, same label, ring and wash) and the trailing control sits beside it as its own button: two separate buttons,
 * not nested. Accessibility label defaults to
 * "{title}, {subtitle}"; search rows pass the design's sentence, naming the person once
 * (fixes F19): "Sam knows 2 people who can help. Ask for an introduction."
 *
 * Row copy from the frames:
 * - Through your connections: title "Dev", subtitle "2 people can help" / "1 person can
 *   help", trailing Button sm "Ask Dev". (Decision 24: never wraps.)
 * - Already connected: title "Sam", subtitle formatTagLine(tags) on one line, or "Introduced
 *   by Sam" on up to 2 lines (`subtitleLines={2}`: beside the pill a 320px phone has about
 *   78px), trailing Button sm outline "Message" (label "Message Sam").
 * - Candidate (in RequestCard): compact, title "Priya", subtitle formatTagLine(tags),
 *   trailing Button sm primary "Vouch" (label "Vouch for Priya").
 * - Your request: title "You asked Sam", subtitle the ask on up to 2 lines, trailing
 *   <TimedStatus status="waiting" time="9:41"/>, `stackOnNarrow` (frames 21, 28, 30, 46 put
 *   "Fundraising. Today" and a bare <StatusPill/> there; fixes F25 moved the time).
 * - Compact request: title "Maya asks for an intro" / "Dev vouches for Jia", subtitle
 *   "1 hour ago", trailing 'chevron'.
 * - Chat: leading AvatarStack for groups, title "Priya and Sam", subtitle the last message
 *   ("Priya: Happy to. Thursday morning works."), trailing 'chevron'.
 * - All people: title "Sam", subtitle formatTagLine(tags), trailing 'chevron'; introduced
 *   contacts: Avatar weakTie and subtitle "Introduced by Sam".
 *
 * Used by: 08-People, 10-SearchDirect, 19-SearchIntro, 20-AskSheet, 21-InboxWaiting,
 * 22-Inbox, 23-VouchConfirm, 28-InboxDone, 30-InboxBusy, 31-InboxChats, 46-PastRequests,
 * 53-SearchDirectDark, 61-AskSheetDark.
 */
export type PersonRowProps = {
  leading: ReactNode;
  title: string;
  /** What this row is, under the title: "Sam introduced you". Put it into `accessibilityLabel` too. */
  note?: string;
  subtitle?: string;
  /** @default true */
  subtitleOneLine?: boolean;
  /** `danger`: the subtitle says that something went wrong. @default undefined */
  subtitleTone?: 'danger';
  /** Lines the subtitle may take before its ellipsis; wins over `subtitleOneLine` (request rows: 2). */
  subtitleLines?: number;
  trailing?: 'chevron' | ReactNode;
  onPress?: () => void;
  /** Press on the face and the text only (.mf-row__link); the trailing control stays its own button. Use it instead of `onPress` when `trailing` is a Button (search results, frames 10 and 53). If `onPress` is also given, `onPress` wins. */
  onPressMain?: () => void;
  /** Replaces "{title}, {subtitle}, {time}". "New" and "Muted" are always added. */
  accessibilityLabel?: string;
  /** Something here has not been seen: stronger words, a dot, "New". @default false */
  unread?: boolean;
  /** When it last changed, short: listTime in src/lib/format.ts. */
  time?: string;
  /** Its notifications are off. @default false */
  muted?: boolean;
  /** No top divider (the first row in a group). */
  first?: boolean;
  /** minHeight 64: candidate rows inside a RequestCard. */
  compact?: boolean;
  /** Let `trailing` move under the text when both do not fit on one line (search rows; not with `onPressMain`). @default false */
  wrapTrailing?: boolean;
  /** Under `layout.rowStackWidth` of window width the trailing sits under the text, right-aligned (request rows). @default false */
  stackOnNarrow?: boolean;
};

export function PersonRow({
  leading,
  title,
  note,
  subtitle,
  subtitleOneLine = true,
  subtitleTone,
  subtitleLines,
  trailing,
  onPress,
  onPressMain,
  accessibilityLabel,
  unread = false,
  time,
  muted = false,
  first = false,
  compact = false,
  wrapTrailing = false,
  stackOnNarrow = false,
}: PersonRowProps) {
  const theme = useTheme();
  const label = personRowLabel({ title, subtitle, time, accessibilityLabel, unread, muted });
  const { width: windowWidth } = useWindowDimensions();
  const scale = useFontScale();
  const large = scale >= theme.layout.largeText;
  // Fixes F25 at 320px: on a narrow screen the trailing (time over status) goes under the text.
  // Larger text needs the same room sooner.
  const stacked = large || (stackOnNarrow && windowWidth < theme.layout.rowStackWidth * scale);
  const lines = subtitleLines ?? (subtitleOneLine ? 1 : undefined);

  const rowStyle = {
    flexDirection: 'row',
    flexWrap: wrapTrailing || stacked ? 'wrap' : 'nowrap',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: compact ? 64 : 72,
    paddingVertical: theme.space[3],
    borderTopWidth: first ? 0 : theme.stroke.hairline,
    borderTopColor: theme.colors.outline,
  } as const;

  // onPressMain: the face and the text are the press target; `onPress` wins if both are set.
  const mainOnly = !onPress && onPressMain !== undefined;
  const readAsOne = !onPress && !mainOnly && (accessibilityLabel !== undefined || unread || muted);

  const when = time ? (
    <Text variant="caption" color="onSurfaceVariant" tabular>
      {time}
    </Text>
  ) : null;
  const marks =
    unread || muted ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1.5], minHeight: theme.icon.size.sm }}>
        {muted ? <Icon icon={icons.mute} size="sm" color="onSurfaceVariant" /> : null}
        {unread ? <Dot /> : null}
      </View>
    ) : null;
  const name = <Text variant="bodyStrong">{title}</Text>;
  const words = subtitle ? (
    <Text
      variant={unread ? 'label' : 'bodySmall'}
      color={subtitleTone ?? (unread ? 'onSurface' : 'onSurfaceVariant')}
      numberOfLines={lines && large ? lines + 2 : lines}
    >
      {subtitle}
    </Text>
  ) : null;

  const main = (
    <View
      style={{ flex: 1, minWidth: wrapTrailing ? theme.space[14] : 0 }}
      // Without a press target, the title and subtitle read as one line (or the frame's own
      // sentence). A trailing Button stays a separate, reachable control. In `onPressMain`
      // mode the Pressable around the face and the text carries the label.
      accessible={mainOnly ? undefined : readAsOne}
      accessibilityLabel={readAsOne ? label : undefined}
    >
      {when && !large ? <LineWithEnd end={when}>{name}</LineWithEnd> : name}
      {note ? (
        <Text variant="caption" color="onSurfaceVariant" numberOfLines={large ? 3 : 1}>
          {note}
        </Text>
      ) : null}
      {marks && !large ? <LineWithEnd end={marks}>{words}</LineWithEnd> : words}
      {large && (when || marks) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2], marginTop: theme.space[1] }}>
          {when}
          {marks}
        </View>
      ) : null}
    </View>
  );

  const end =
    trailing === 'chevron' ? (
      <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
    ) : trailing && stacked ? (
      // A line of its own (width 100%), its content at the right edge.
      <View style={{ width: '100%', alignItems: 'flex-end' }}>{trailing}</View>
    ) : trailing ? (
      <View style={{ flexGrow: 0, flexShrink: 0, marginLeft: wrapTrailing ? 'auto' : undefined }}>{trailing}</View>
    ) : null;

  if (mainOnly) {
    return (
      <View style={rowStyle}>
        <Touchable
          onPress={onPressMain}
          feedback="row"
          accessibilityLabel={label}
          style={{
            // Stacked: a line of its own, as wide as the row, so the control goes under it.
            ...(stacked && end && trailing !== 'chevron' ? { flexBasis: '100%', flexGrow: 1, flexShrink: 1 } : { flex: 1 }),
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[3],
          }}
        >
          {leading}
          {main}
        </Touchable>
        {end}
      </View>
    );
  }

  if (!onPress) {
    return (
      <View style={rowStyle}>
        {leading}
        {main}
        {end}
      </View>
    );
  }

  return (
    <Touchable onPress={onPress} feedback="row" accessibilityLabel={label} style={rowStyle}>
      {leading}
      {main}
      {end}
    </Touchable>
  );
}

/** A line of text that takes what is left beside something small at its end. */
function LineWithEnd({ children, end }: { children: ReactNode; end: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {end}
    </View>
  );
}
