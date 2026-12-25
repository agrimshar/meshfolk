import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { Dot } from './Dot';
import { Icon } from './Icon';
import { icons } from './icons';
import { personRowLabel } from './personRowLabel';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * One person or one chat in a list (.mf-row). 72px tall at least, 12px over and under, 12px
 * between its parts, a hairline on top of every row but the `first`.
 *
 * 1. `leading`: an <Avatar>, or an <AvatarStack> for a group.
 * 2. The words. `title` in bodyStrong. `subtitle` in bodySmall, on `subtitleLines` lines, then an
 *    ellipsis. `note` between them: what this row is ("Sam introduced you"), one line. `aside` under
 *    them, two lines at most: my own line about this person, with a lock before it (`mine`), or a
 *    plain one ("Met in October").
 *    A chat also has `time` at the end of the title's first line, and marks at the end of the subtitle's:
 *    a dot when `unread` (and the subtitle in `label`), the bell when `muted`. Never a count.
 * 3. `trailing`: 'chevron' for a row that opens something, or a small <Button>.
 *
 * Large text (`layout.largeText` on): the time, the marks and a button go under the words, so the
 * name keeps the width, and the subtitle may take two lines more.
 *
 * Press: `onPress` makes the whole row one button. `onPressMain` only the face and the words, beside
 * a trailing button of its own. With neither, a row with an `accessibilityLabel` reads as that one line.
 * A screen reader hears "{title}, {subtitle}, {time}" or `accessibilityLabel`; "New" is always put
 * in front and "Muted" after it (personRowLabel). `note` and `aside` are not: put them into
 * `accessibilityLabel`.
 */
export type PersonRowProps = {
  leading: ReactNode;
  title: string;
  /** What this row is, under the title: "Sam introduced you". Put it into `accessibilityLabel` too. */
  note?: string;
  subtitle?: string;
  /** `danger`: the subtitle says that something went wrong. @default undefined */
  subtitleTone?: 'danger';
  /** Lines the subtitle may take before its ellipsis. @default 1 */
  subtitleLines?: number;
  /** One line more, under the subtitle. `mine`: only I read it, so it has a lock. Put it into `accessibilityLabel` too. */
  aside?: { text: string; mine: boolean };
  trailing?: 'chevron' | ReactNode;
  onPress?: () => void;
  /** Press on the face and the words only, when `trailing` is a Button. `onPress` wins over it. */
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
};

const ROW_MIN = 72;

export function PersonRow({
  leading,
  title,
  note,
  subtitle,
  subtitleTone,
  subtitleLines = 1,
  aside,
  trailing,
  onPress,
  onPressMain,
  accessibilityLabel,
  unread = false,
  time,
  muted = false,
  first = false,
}: PersonRowProps) {
  const theme = useTheme();
  const label = personRowLabel({ title, subtitle, time, accessibilityLabel, unread, muted });
  const large = useFontScale() >= theme.layout.largeText;
  const nameLine = useLineHeight('bodyStrong');
  const asideLine = useLineHeight('bodySmall');

  const rowStyle = {
    flexDirection: 'row',
    flexWrap: large ? 'wrap' : 'nowrap',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: ROW_MIN,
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
      numberOfLines={large ? subtitleLines + 2 : subtitleLines}
    >
      {subtitle}
    </Text>
  ) : null;

  const main = (
    <View
      style={{ flex: 1, minWidth: 0 }}
      // Without a press target, the title and subtitle read as one line (or the frame's own
      // sentence). A trailing Button stays a separate, reachable control. In `onPressMain`
      // mode the Pressable around the face and the text carries the label.
      accessible={mainOnly ? undefined : readAsOne}
      accessibilityLabel={readAsOne ? label : undefined}
    >
      {when && !large ? <LineWithEnd end={when} height={nameLine}>{name}</LineWithEnd> : name}
      {note ? (
        <Text variant="caption" color="onSurfaceVariant" numberOfLines={large ? 3 : 1}>
          {note}
        </Text>
      ) : null}
      {marks && !large ? <LineWithEnd end={marks} height={asideLine}>{words}</LineWithEnd> : words}
      {aside ? (
        <View style={{ flexDirection: 'row', gap: theme.space[1.5] }}>
          {aside.mine ? (
            <View style={{ height: asideLine, justifyContent: 'center' }}>
              <Icon icon={icons.private} size="sm" color="onSurfaceVariant" />
            </View>
          ) : null}
          <Text variant="bodySmall" color={aside.mine ? 'onSurface' : 'onSurfaceVariant'} numberOfLines={large ? 4 : 2} style={{ flexShrink: 1 }}>
            {aside.text}
          </Text>
        </View>
      ) : null}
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
    ) : trailing && large ? (
      // A line of its own (width 100%), its content at the right edge.
      <View style={{ width: '100%', alignItems: 'flex-end' }}>{trailing}</View>
    ) : trailing ? (
      <View style={{ flexGrow: 0, flexShrink: 0 }}>{trailing}</View>
    ) : null;

  if (mainOnly) {
    return (
      <View style={rowStyle}>
        <Touchable
          onPress={onPressMain}
          feedback="row"
          accessibilityLabel={label}
          style={{
            // Large text: a line of its own, as wide as the row, so the control goes under it.
            ...(large && end && trailing !== 'chevron' ? { flexBasis: '100%', flexGrow: 1, flexShrink: 1 } : { flex: 1 }),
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

/** Text that takes what is left beside something small at the end of its first line. `height`: of one line. */
function LineWithEnd({ children, end, height }: { children: ReactNode; end: ReactNode; height: number }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      <View style={{ height, justifyContent: 'center' }}>{end}</View>
    </View>
  );
}
