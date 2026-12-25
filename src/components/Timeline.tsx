import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { useReducedMotion, useTheme } from '@/theme';

import { Avatar, avatarSizes } from './Avatar';
import { decorativeSvg } from './decorative';
import { LOOSE_END, looseEnd, threadThrough } from './hand/geometry';
import { Text } from './Text';
import { useLineHeight } from './useLineHeight';

/**
 * Days two people share, oldest first, on the thread of the Network drawing: "Met in person" /
 * "Nov 12", "Met again" / "Design Night". One bead per entry; under the last one the thread
 * ends loose, so a single line looks finished and the story can go on.
 *
 * Entry: `title` as <Text variant="bodyStrong">, `detail` (a day, a place) under it as <Text
 * variant="bodySmall" color="onSurfaceVariant">. Both wrap. 20px between entries, the words 12px
 * from a 32px rail.
 * - A full bead is something that happened in person or after it. `open`: before the two had met
 *   ("Sam introduced you"): an open bead, and the thread beside it is dotted until they met.
 * - `face`: a third person's face on the thread in place of the bead (32px), when the entry is
 *   about them. Their name is in the title.
 * - `draw`: the thread is drawn from the first bead down, once, and a new day draws on from the
 *   last one. The words are there from the start. With Reduce Motion it is simply there.
 *
 * The same `seed` (the person's id) always draws the same thread. Beads sit on the middle of
 * each first line at every text size. Screen readers: a list, each entry "{title}, {detail}".
 * It is the whole story, with no count of it. No entries: nothing.
 */
export type TimelineEntry = {
  id: string;
  /** "Met in person" */
  title: string;
  /** "Nov 12", "Design Night, Nov 20" */
  detail?: string;
  open?: boolean;
  face?: number;
};

export type TimelineProps = {
  /** Oldest first. */
  entries: readonly TimelineEntry[];
  /** The person's id. */
  seed: string;
  /** The list's name for screen readers: "Your story with Sam". */
  accessibilityLabel?: string;
  /** @default false */
  draw?: boolean;
};

const RAIL = avatarSizes.sm;
const X = RAIL / 2;
const BEAD = 5;
const DOTS = [0.5, 6];

export function Timeline({ entries, seed, accessibilityLabel, draw = false }: TimelineProps) {
  const theme = useTheme();
  const { colors, space, stroke } = theme;
  const line = useLineHeight('bodyStrong');
  /** Height of each entry, by id, without the space under it: on the web an entry reports a new height of what is in it, and nothing else. */
  const [heights, setHeights] = useState<Record<string, number>>({});
  const firstLine = (entry: TimelineEntry) => (entry.face === undefined ? line : Math.max(line, RAIL));

  const beads: (readonly [number, number])[] = [];
  if (entries.every((entry) => heights[entry.id] !== undefined)) {
    let top = 0;
    for (const entry of entries) {
      beads.push([X, top + firstLine(entry) / 2]);
      top += heights[entry.id] + space[5];
    }
  }
  const last = beads[beads.length - 1];
  const key = beads.map((bead) => bead[1]).join();
  // `key` stands for the beads: they are new arrays on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const gaps = useMemo(() => threadThrough(beads, seed), [key, seed]);
  const height = last ? last[1] + LOOSE_END + stroke.selected : 0;
  const reveal = useDrawing(height, draw);

  if (entries.length === 0) return null;
  const end = entries[entries.length - 1];
  const thread = { fill: 'none', stroke: colors.accent, strokeWidth: stroke.control, strokeLinecap: 'round' } as const;

  return (
    <View role="list" aria-label={accessibilityLabel}>
      {last ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width: RAIL, overflow: 'hidden' }, reveal]}>
          <Svg width={RAIL} height={height} viewBox={`0 0 ${RAIL} ${height}`} style={{ flexShrink: 0 }} {...decorativeSvg}>
            {gaps.map((gap, i) => (
              <Path key={entries[i].id} d={gap.d} {...thread} strokeDasharray={entries[i].open || entries[i + 1].open ? DOTS : undefined} />
            ))}
            <Path d={looseEnd(last, end.open || end.face !== undefined).d} {...thread} strokeDasharray={end.open ? DOTS : undefined} />
            {entries.map((entry, i) =>
              entry.face !== undefined ? null : entry.open ? (
                <Circle key={entry.id} cx={X} cy={beads[i][1]} r={BEAD - stroke.control / 2} fill={colors.primaryContainer} stroke={colors.accent} strokeWidth={stroke.control} />
              ) : (
                <Circle key={entry.id} cx={X} cy={beads[i][1]} r={BEAD} fill={colors.accent} />
              ),
            )}
          </Svg>
        </Animated.View>
      ) : null}
      {entries.map((entry, i) => {
        const isLast = i === entries.length - 1;
        const first = firstLine(entry);
        return (
          <View
            key={entry.id}
            role="listitem"
            accessible
            accessibilityLabel={entry.detail ? `${entry.title}, ${entry.detail}` : entry.title}
            onLayout={(e) => {
              const tall = e.nativeEvent.layout.height;
              setHeights((now) => (now[entry.id] === tall ? now : { ...now, [entry.id]: tall }));
            }}
            style={{
              flexDirection: 'row',
              gap: space[3],
              marginBottom: isLast ? 0 : space[5],
              minHeight: isLast ? first / 2 + LOOSE_END + stroke.selected : undefined,
            }}
          >
            <View style={{ width: RAIL, height: first, justifyContent: 'center' }}>
              {entry.face === undefined ? null : <Avatar face={entry.face} size="sm" halo="stack" />}
            </View>
            <View style={{ flex: 1, minWidth: 0, paddingTop: (first - line) / 2 }}>
              <Text variant="bodyStrong">{entry.title}</Text>
              {entry.detail ? (
                <Text variant="bodySmall" color="onSurfaceVariant">
                  {entry.detail}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A pixel of thread takes this long to draw, within the limits below. */
const MS_PER_PX = 5;

/** The thread down to `height`: all of it at once, or drawn there from where it ended. */
function useDrawing(height: number, draw: boolean) {
  const { durations, easings } = useTheme().motion;
  const reduced = useReducedMotion();
  const animate = draw && !reduced;
  const drawn = useSharedValue(0);
  const [startsAt] = useState(() => Date.now() + durations.standard);
  useEffect(() => {
    if (!animate || height === 0) return;
    const rest = Math.abs(height - drawn.get()) * MS_PER_PX;
    const duration = Math.min(2 * durations.progress, Math.max(durations.standard, rest));
    // Not while the page is still sliding in.
    drawn.set(withDelay(Math.max(0, startsAt - Date.now()), withTiming(height, { duration, easing: easings.standard })));
  }, [animate, height, drawn, startsAt, durations, easings]);
  return useAnimatedStyle(() => ({ height: animate ? drawn.get() : height }));
}
