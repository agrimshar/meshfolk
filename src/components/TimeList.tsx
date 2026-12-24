import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, View, type KeyDownEvent } from 'react-native';

import { useTheme } from '@/theme';

import { deviceLocale, movedIndex, regionOf, timeChoices, timeLabel, type TimeKey } from './calendar';
import { clickOnSpace } from './focusVisible';
import { PencilLoop } from './hand/PencilLoop';
import { Text } from './Text';
import { focusRing } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * The times of a day in a list that scrolls, the picked one circled in pencil. Part of
 * <TimeField>.
 *
 * Every `step` minutes (30) inside `min` and `max`; a value between two steps is in the list too.
 * Rows are 48 tall and more with larger text, <Text variant="body" tabular>, "2:30 PM" or "14:30"
 * as the region has it. Five and a half rows show, so it is plain that it scrolls. It opens with
 * the value in the second row; with no value, at nine in the morning.
 *
 * Screen readers: each time is a button (web: an option of a listbox) with its selected state. Web:
 * one Tab stop, the arrow keys, Home, End, Page Up and Page Down move, Enter and Space pick.
 */
export type TimeListProps = {
  value: TimeKey | null;
  onChange: (time: TimeKey) => void;
  min?: TimeKey;
  max?: TimeKey;
  /** Minutes. @default 30 */
  step?: number;
  /** The list's name for screen readers. */
  accessibilityLabel: string;
  locale?: string;
  /** Web: take keyboard focus when it opens. @default false */
  autoFocus?: boolean;
};

const web = Platform.OS === 'web';
const VISIBLE_ROWS = 5.5;
const MORNING = '09:00';

export function TimeList({ value, onChange, min, max, step = 30, accessibilityLabel, locale, autoFocus = false }: TimeListProps) {
  const theme = useTheme();
  const region = useMemo(() => regionOf(locale ?? deviceLocale()), [locale]);
  const times = useMemo(() => timeChoices({ step, min, max, keep: value }), [step, min, max, value]);
  const row = Math.max(theme.layout.minTouch, useLineHeight('body') + theme.space[4]);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const focused = useRef<HTMLElement | null>(null);
  const follow = useRef(autoFocus);

  /** The time the keyboard is on. */
  const [at, setAt] = useState(() => value ?? times.find((time) => time >= MORNING) ?? times[times.length - 1]);
  const [picked, setPicked] = useState<TimeKey | null>(null);
  const index = Math.max(0, times.indexOf(at));

  const start = useRef(false);
  const scrollToStart = () => {
    if (start.current) return;
    start.current = true;
    list.current?.scrollTo({ y: Math.max(0, (index - 1) * row), animated: false });
  };

  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    focused.current?.focus();
  }, [at]);

  const onKeyDown = (e: KeyDownEvent) => {
    const next = movedIndex(index, (e.nativeEvent as unknown as KeyboardEvent).key, times.length);
    if (next === null) return;
    e.preventDefault();
    follow.current = next !== index;
    setAt(times[next]);
  };

  return (
    <View
      role={web ? ('listbox' as 'list') : undefined}
      aria-label={web ? accessibilityLabel : undefined}
      onKeyDown={web ? onKeyDown : undefined}
      style={{ height: Math.min(times.length, VISIBLE_ROWS) * row }}
    >
      <ScrollView ref={list} nestedScrollEnabled onLayout={scrollToStart} role={web ? 'presentation' : undefined}>
        {times.map((time, i) => {
          const selected = time === value;
          return (
            <Pressable
              key={time}
              ref={(node: unknown) => {
                if (i === index) focused.current = node as HTMLElement | null;
              }}
              onPress={() => {
                setAt(time);
                setPicked(time);
                onChange(time);
              }}
              onKeyDown={web ? clickOnSpace : undefined}
              tabIndex={i === index ? 0 : -1}
              accessibilityRole="button"
              accessibilityLabel={timeLabel(time, region)}
              accessibilityState={{ selected }}
              aria-selected={selected}
              {...(web ? { role: 'option' as const } : null)}
              style={(state) => [
                { height: row, justifyContent: 'center', borderRadius: theme.radius.sm },
                insetRing(focusRing(theme, (state as { focused?: boolean }).focused)),
                { opacity: state.pressed ? theme.state.pressedQuiet : 1 },
              ]}
            >
              <TimeText time={time} label={timeLabel(time, region)} selected={selected} drawn={time === picked} />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Inside the row: the list cuts off what is outside. */
const insetRing = (ring: ReturnType<typeof focusRing>) => ring && { ...ring, outlineOffset: -2 };

function TimeText({ time, label, selected, drawn }: { time: TimeKey; label: string; selected: boolean; drawn: boolean }) {
  // Room for the loop round the words, at every text size: 12 at the sides, 8 above and below.
  const line = useLineHeight('body');
  const [box, setBox] = useState({ width: 0, height: 0 });
  return (
    <View
      onLayout={(e) => setBox({ width: Math.round(e.nativeEvent.layout.width), height: Math.round(e.nativeEvent.layout.height) })}
      style={{ alignSelf: 'flex-start', paddingVertical: Math.min(line / 3, 8), paddingHorizontal: line / 2 }}
    >
      {selected && box.width > 0 ? (
        <View style={{ position: 'absolute', top: 0, left: 0 }}>
          <PencilLoop {...box} seed={time} draw={drawn} />
        </View>
      ) : null}
      <Text variant={selected ? 'bodyStrong' : 'body'} color={selected ? 'onPrimaryContainer' : 'onSurface'} tabular>
        {label}
      </Text>
    </View>
  );
}
