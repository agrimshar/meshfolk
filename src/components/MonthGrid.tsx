import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View, type KeyDownEvent } from 'react-native';

import { useTheme, type TextVariant } from '@/theme';

import { addMonths, clampKey, dayKey, dayLong, dayParts, deviceLocale, inRange, monthTitle, monthWeeks, movedDay, regionOf, weekdayHeads, type DayKey } from './calendar';
import { clickOnSpace } from './focusVisible';
import { PencilLoop } from './hand/PencilLoop';
import { heading } from './heading';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { Text } from './Text';
import { focusRing } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * One month of a wall calendar, in our own code: the picked day is circled in pencil. Part of
 * <DateField>; use it alone where the month should stay open.
 *
 * - Head: the month as <Text variant="popupTitle"> (a header; a screen reader hears it change),
 *   then "Previous month" and "Next month", 48px each, off where `min` or `max` ends. Where the
 *   longest month does not fit on one line beside them, it is `bodyStrong`; where not even its
 *   first word does, the two buttons go under it.
 * - Seven columns under "Mo Tu We" ("M T W" where large text leaves no room for two letters),
 *   starting on the region's first day. A day is 48 tall and a
 *   seventh of the width: 48 from 336px of width on, 39 on a 320 screen, with no gap between.
 *   Digits are <Text variant="body">; where large text would run them together, a smaller style.
 * - Today has a dot under it. A day outside `min` and `max` is at 0.38 and cannot be pressed.
 * - Picked: a pencil loop (2px `accent` on `primaryContainer`) that draws itself, and a medium
 *   weight digit. Every day has a loop of its own.
 *
 * `value`, `min`, `max` are days such as "2026-12-24" (calendar.ts). `today` and `locale` are the
 * device's unless given.
 *
 * Screen readers: each day is a button, "Thursday, December 24, 2026", with "today" where it is,
 * and its selected state. Web: a grid with one Tab stop. Arrows move by day and week, Home and
 * End to the ends of the week, Page Up and Page Down by month; Enter and Space pick.
 */
export type MonthGridProps = {
  value: DayKey | null;
  onChange: (day: DayKey) => void;
  min?: DayKey;
  max?: DayKey;
  today?: DayKey;
  locale?: string;
  /** Web: take keyboard focus when it opens (DateField, after a key press). @default false */
  autoFocus?: boolean;
};

const web = Platform.OS === 'web';
/** The styles a day may have, largest first: plain, and medium weight for the picked day. */
const DIGITS = [
  ['body', 'bodyStrong'],
  ['bodySmall', 'label'],
  ['caption', 'captionStrong'],
] as const satisfies readonly (readonly [TextVariant, TextVariant])[];
/** Two digits of one width are 1.13 as wide as their font size, and take this much of a column at most. */
const DIGITS_WIDTH = 1.13;
const COLUMN_SHARE = 0.75;

/** The largest style whose two digits keep clear of the next day, at the person's text size. */
function useDigits(column: number) {
  const { type } = useTheme();
  const lines = [useLineHeight('body'), useLineHeight('bodySmall'), useLineHeight('caption')];
  const fits = DIGITS.findIndex(([plain], i) => {
    const { fontSize = 0, lineHeight = 1 } = type[plain];
    return ((lines[i] * fontSize) / lineHeight) * DIGITS_WIDTH <= column * COLUMN_SHARE;
  });
  // Before the first layout there is no width: the usual style.
  const i = column === 0 ? 0 : fits === -1 ? DIGITS.length - 1 : fits;
  return { plain: DIGITS[i][0], strong: DIGITS[i][1], line: lines[i] };
}

/** "September 2026", the longest, and its first word: how many times the font size they are wide at most. */
const LONGEST_MONTH = 7.6;
const LONGEST_WORD = 5.4;
/** Two letters of a weekday, the same way ("We"). */
const WEEKDAY_WIDTH = 1.6;

/** The month's style and the room its first word needs, and whether a weekday has room for two letters. */
function useHead(width: number) {
  const { type, layout, space } = useTheme();
  const lines = { popupTitle: useLineHeight('popupTitle'), bodyStrong: useLineHeight('bodyStrong'), caption: useLineHeight('caption') };
  const size = (variant: keyof typeof lines) => (lines[variant] * (type[variant].fontSize ?? 0)) / (type[variant].lineHeight ?? 1);
  const room = width - 2 * layout.minTouch - space[2];
  const variant = width === 0 || size('popupTitle') * LONGEST_MONTH <= room ? 'popupTitle' : 'bodyStrong';
  return {
    variant,
    word: space[2] + size(variant) * LONGEST_WORD,
    letters: width === 0 || size('caption') * WEEKDAY_WIDTH <= width / 7 ? 2 : 1,
  } as const;
}

/** React Native has no gridcell role; the web needs it inside a grid. */
const cellRole = web ? ({ role: 'gridcell' } as object) : null;

export function MonthGrid({ value, onChange, min, max, today = dayKey(new Date()), locale, autoFocus = false }: MonthGridProps) {
  const theme = useTheme();
  const { space } = theme;
  const region = useMemo(() => regionOf(locale ?? deviceLocale()), [locale]);
  /** The day the keyboard is on. Its month is the one that shows. */
  const [at, setAt] = useState(() => clampKey(value ?? today, min, max));
  const [width, setWidth] = useState(0);
  const digits = useDigits(width / 7);
  const head = useHead(width);
  /** Set by a key: once the day is drawn, focus follows it. */
  const follow = useRef(autoFocus);
  const cell = useRef<HTMLElement | null>(null);
  /** The day picked here, while this month was open: its loop draws itself. */
  const [picked, setPicked] = useState<DayKey | null>(null);

  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    cell.current?.focus();
  }, [at]);

  const weeks = monthWeeks(at, region.weekStart);
  const { year, month } = dayParts(at);
  const first = weeks[0].find((day) => day !== null) as DayKey;
  const go = (months: number) => setAt((day) => clampKey(addMonths(day, months), min, max));

  const onKeyDown = (e: KeyDownEvent) => {
    const next = movedDay(at, (e.nativeEvent as unknown as KeyboardEvent).key, region.weekStart);
    if (!next) return;
    e.preventDefault();
    const to = clampKey(next, min, max);
    if (to === at) return;
    follow.current = true;
    setAt(to);
  };

  const pick = (day: DayKey) => {
    setAt(day);
    setPicked(day);
    onChange(day);
  };

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Text variant={head.variant} {...heading(3)} aria-live="polite" style={{ flexGrow: 1, flexShrink: 1, flexBasis: head.word, paddingLeft: space[2] }}>
          {monthTitle(at)}
        </Text>
        <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
          <IconButton icon={icons.backChevron} variant="plain" accessibilityLabel="Previous month" disabled={!inRange(addMonths(first, -1).slice(0, 7), min?.slice(0, 7))} onPress={() => go(-1)} />
          <IconButton icon={icons.rowChevron} variant="plain" accessibilityLabel="Next month" disabled={!inRange(addMonths(first, 1).slice(0, 7), undefined, max?.slice(0, 7))} onPress={() => go(1)} />
        </View>
      </View>
      <View role={web ? 'grid' : undefined} aria-label={web ? monthTitle(at) : undefined} onKeyDown={web ? onKeyDown : undefined}>
        <View role={web ? 'row' : undefined} style={{ flexDirection: 'row', paddingVertical: space[1] }}>
          {weekdayHeads(region.weekStart).map(({ short, long }) => (
            <View key={long} role={web ? 'columnheader' : undefined} aria-label={long} accessible={false} importantForAccessibility="no-hide-descendants" style={{ flex: 1, alignItems: 'center' }}>
              <Text variant="caption" color="onSurfaceVariant" numberOfLines={1}>
                {short.slice(0, head.letters)}
              </Text>
            </View>
          ))}
        </View>
        {weeks.map((week, row) => (
          <View key={`${year}-${month}-${row}`} role={web ? 'row' : undefined} style={{ flexDirection: 'row' }}>
            {week.map((day, column) =>
              day ? (
                <Day
                  key={day}
                  day={day}
                  label={`${dayLong(day, region)}${day === today ? ', today' : ''}`}
                  width={width / 7}
                  digits={digits}
                  selected={day === value}
                  drawn={day === picked}
                  isToday={day === today}
                  disabled={!inRange(day, min, max)}
                  reachable={day === at}
                  cellRef={day === at ? cell : undefined}
                  onPress={() => pick(day)}
                />
              ) : (
                <View key={column} {...cellRole} style={{ flex: 1 }} />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function Day({
  day,
  label,
  width,
  digits,
  selected,
  drawn,
  isToday,
  disabled,
  reachable,
  cellRef,
  onPress,
}: {
  day: DayKey;
  label: string;
  width: number;
  digits: ReturnType<typeof useDigits>;
  selected: boolean;
  drawn: boolean;
  isToday: boolean;
  disabled: boolean;
  reachable: boolean;
  cellRef?: { current: HTMLElement | null };
  onPress: () => void;
}) {
  const theme = useTheme();
  const { line } = digits;
  const height = Math.max(theme.layout.minTouch, line + theme.space[2]);
  const loop = { width: Math.round(Math.min(width - 2, line * 1.8)), height: Math.round(Math.min(height - 4, line * 1.6)) };
  return (
    <Pressable
      ref={(node: unknown) => {
        if (cellRef) cellRef.current = node as HTMLElement | null;
      }}
      onPress={onPress}
      onKeyDown={web ? clickOnSpace : undefined}
      disabled={disabled}
      tabIndex={reachable ? 0 : -1}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-selected={selected}
      {...cellRole}
      style={(state) => [
        { flex: 1, height, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.sm },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: disabled ? theme.state.disabled : state.pressed ? theme.state.pressedQuiet : 1 },
      ]}
    >
      {selected && width > 0 ? (
        <View style={{ position: 'absolute', top: (height - loop.height) / 2, left: (width - loop.width) / 2 }}>
          <PencilLoop {...loop} seed={day} draw={drawn} />
        </View>
      ) : null}
      <Text variant={selected ? digits.strong : digits.plain} color={selected ? 'onPrimaryContainer' : 'onSurface'} tabular>
        {dayParts(day).day}
      </Text>
      {isToday ? (
        <View
          style={{ position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: theme.radius.pill, backgroundColor: theme.colors.accent }}
        />
      ) : null}
    </Pressable>
  );
}
