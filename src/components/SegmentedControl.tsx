import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useWindowDimensions, View, type LayoutRectangle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { moveTiming, useFontScale, useReducedMotion, useTheme, type Theme } from '@/theme';

import { Dot } from './Dot';
import { useQuietFill } from './ground';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';
import { useRovingKeys } from './useRovingKeys';

/**
 * Inbox's two segments (.mf-seg, .mf-seg__item, .mf-seg__item--on). 16px below the
 * screen title.
 * Track: a row, 4px gap, padding 4, pill, the quiet fill of what it sits on (ground.tsx).
 * Item: flex 1, at least 40px tall in the 48px track (its target is 48), a row centred with 6px
 * gap, <Text variant="label">.
 * - Off: on-surface-variant, no fill.
 * - On: on-surface text on the thumb, a pill lighter than the track in both schemes
 *   (`surface-container`; `secondary-container` in dark) with a 1.5px `control-outline` line.
 *   The line, not the two fills, is what makes the choice plain (3:1 in both schemes).
 * - `dot`: a <Dot/> after the label (inline, not absolute).
 * - `icon`: an <Icon size="sm"/> (18) before the label, on-surface when selected, else
 *   on-surface-variant (Your profile, Appearance: Sun, Moon, Contrast). The accessible name
 *   stays the label.
 * The thumb slides to the new segment in 240ms (`reflow`). Reduce Motion: it is there at once
 * and fades in.
 * As soon as one label needs a second line at this width and text size, the segments stand under
 * each other: a line in the middle of a pill is never cut by its curve.
 * Accessibility: the track is role tablist with `accessibilityLabel`; each item is role
 * tab with selected state, label "{label}" or "{label}, new" with the dot.
 * kind "choice" (Your profile, Appearance): the track is role radiogroup, each item role radio with checked state.
 * A press on a segment that is not selected plays the select haptic. Web: Enter and Space select,
 * Tab reaches the selected one, the arrow keys go to the others (useRovingKeys).
 *
 * In the frames: accessibilityLabel "Inbox", segments "Requests" and "Chats". The dot
 * sits on the segment that is not selected when it has something new.
 *
 * Used by: 21-InboxWaiting, 22-Inbox, 23-VouchConfirm, 24-InboxPriya, 25-IgnoreConfirm,
 * 28-InboxDone, 29-InboxEmpty, 30-InboxBusy, 31-InboxChats, 32-InboxChatsEmpty,
 * 37-TipInbox, 50-Offline, 56-InboxPriyaDark, 58-InboxEmptyDark, 64-InboxChatsEmptyDark,
 * 14-Tags (Appearance, not drawn).
 */
export type Segment<K extends string> = {
  key: K;
  label: string;
  dot?: boolean;
  icon?: LucideIcon;
};

export type SegmentedControlProps<K extends string> = {
  segments: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  accessibilityLabel: string;
  /**
   * 'tabs' switches what the screen shows (Inbox): tablist and tab, selected state.
   * 'choice' is a setting (Your profile, Appearance): radiogroup and radio, checked state.
   * Same look. @default 'tabs'
   */
  kind?: 'tabs' | 'choice';
};

export function SegmentedControl<K extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
  kind = 'tabs',
}: SegmentedControlProps<K>): ReactNode {
  const theme = useTheme();
  const { layout, radius, space } = theme;
  const quietFill = useQuietFill();
  const fontScale = useFontScale();
  const { width } = useWindowDimensions();
  // Where each segment is drawn, so the thumb knows where to go.
  const [boxes, setBoxes] = useState<Record<string, LayoutRectangle>>({});
  const box = boxes[value];
  const choice = kind === 'choice';
  const line = useLineHeight('label');
  // The window and text size at which a label took two lines beside the others.
  const room = `${width} ${fontScale}`;
  const [wrappedAt, setWrappedAt] = useState('');
  const stacked = wrappedAt === room;
  const pick = (key: K) => {
    if (key !== value) haptics.select();
    onChange(key);
  };
  const { group, tabIndex } = useRovingKeys(segments, value, pick);
  const corner = stacked ? radius.lg : radius.pill;

  return (
    <View
      {...group}
      accessibilityRole={choice ? 'radiogroup' : 'tablist'}
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: stacked ? 'column' : 'row',
        gap: space[1],
        padding: space[1],
        borderRadius: corner,
        backgroundColor: theme.colors[quietFill],
      }}
    >
      {box ? <Thumb box={box} segment={value} corner={corner - space[1]} /> : null}
      {segments.map((segment) => {
        const selected = segment.key === value;
        const color = selected ? 'onSurface' : 'onSurfaceVariant';
        return (
          <Touchable
            key={segment.key}
            tabIndex={tabIndex(segment.key)}
            onPress={() => pick(segment.key)}
            onLayout={(e) => {
              const next = e.nativeEvent.layout;
              setBoxes((now) => (sameBox(now[segment.key], next) ? now : { ...now, [segment.key]: next }));
            }}
            feedback="quiet"
            accessibilityRole={choice ? 'radio' : 'tab'}
            accessibilityState={choice ? { checked: selected } : { selected }}
            accessibilityLabel={segment.dot ? `${segment.label}, new` : segment.label}
            style={[
              {
                flex: stacked ? undefined : 1,
                // With the 4px gap, stacked targets are 48px and do not overlap.
                minHeight: stacked ? layout.minTouch - space[1] : space[10],
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: space[1.5],
                paddingHorizontal: space[2],
                paddingVertical: space[2],
                borderRadius: corner - space[1],
              },
              // Until the thumb knows its place (the first frame, a page drawn on the server).
              selected && !box ? thumbLook(theme) : null,
            ]}
          >
            {segment.icon ? <Icon icon={segment.icon} size="sm" color={color} /> : null}
            <Text
              variant="label"
              color={color}
              align="center"
              onLayout={(e) => {
                if (e.nativeEvent.layout.height > line * 1.5) setWrappedAt(room);
              }}
              style={{ flexShrink: 1, minWidth: 0 }}
            >
              {segment.label}
            </Text>
            {segment.dot ? <Dot /> : null}
          </Touchable>
        );
      })}
    </View>
  );
}

const thumbLook = ({ colors, scheme, stroke }: Theme) => ({
  backgroundColor: scheme === 'dark' ? colors.secondaryContainer : colors.surfaceContainer,
  boxShadow: `inset 0 0 0 ${stroke.control}px ${colors.controlOutline}`,
});

function sameBox(a: LayoutRectangle | undefined, b: LayoutRectangle): boolean {
  return a !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** The pill under the selected segment. A new `segment` moves it; a new size of the same one (the window, the text size) just puts it there. */
function Thumb({ box, segment, corner }: { box: LayoutRectangle; segment: string; corner: number }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const x = useSharedValue(box.x);
  const y = useSharedValue(box.y);
  const opacity = useSharedValue(1);
  const at = useRef(segment);

  useEffect(() => {
    const moved = at.current !== segment;
    at.current = segment;
    if (moved && !reduced) {
      x.set(withTiming(box.x, moveTiming('reflow', false)));
      y.set(withTiming(box.y, moveTiming('reflow', false)));
      return;
    }
    x.set(box.x);
    y.set(box.y);
    if (moved) {
      opacity.set(0);
      opacity.set(withTiming(1, moveTiming('reflow', true)));
    }
  }, [box, segment, reduced, x, y, opacity]);

  const place = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateX: x.get() }, { translateY: y.get() }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', top: 0, left: 0, width: box.width, height: box.height, borderRadius: corner },
        thumbLook(theme),
        place,
      ]}
    />
  );
}
