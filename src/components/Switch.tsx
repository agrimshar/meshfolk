import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { moveTiming, useReducedMotion, useTheme } from '@/theme';

import { Icon } from './Icon';
import { icons } from './icons';
import { Touchable } from './Touchable';

/**
 * A setting that is on or off and takes effect at once. In a list use <ListRow on onChange>:
 * there the whole row is the switch. This one stands alone, beside its own words.
 *
 * Track 52 by 32, thumb 16 off and 24 on, inside a 52 by 48 target.
 * - off: no fill, a 1.5px `controlOutline` line, the thumb in the same colour at the start.
 * - on: `accent` fill, the thumb in `onAccent` at the end with a check: place and mark say
 *   it, not the colour alone.
 * The thumb slides in 240ms and stretches on the way, like a pulled petal. Reduce Motion: it
 * is there at once and fades in. Select haptic on each change.
 *
 * Role switch with checked state; `accessibilityLabel` is the setting's name ("Messages"),
 * never "on" or "off". Web: Space and Enter. Disabled: opacity 0.38; say why beside it.
 */
export type SwitchProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

export function Switch({ value, onValueChange, accessibilityLabel, disabled = false }: SwitchProps) {
  const { radius } = useTheme();
  return (
    <Touchable
      onPress={() => {
        haptics.select();
        onValueChange(!value);
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      style={{ alignSelf: 'flex-start', borderRadius: radius.pill }}
    >
      <SwitchTrack on={value} />
    </Touchable>
  );
}

const TRACK = { width: 52, height: 32 };
const THUMB = { off: 16, on: 24 };
/** From the track's edge to the thumb: 8 off, 4 on. */
const REST = { off: 8, on: 4 };
/** How much longer the thumb gets halfway. */
const STRETCH = 8;

/** The drawing alone, for a row that is the switch itself (ListRow). Hidden from screen readers. */
export function SwitchTrack({ on }: { on: boolean }) {
  const { colors, radius, stroke } = useTheme();
  const reduced = useReducedMotion();
  const place = useSharedValue(on ? 1 : 0);
  const seen = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const to = on ? 1 : 0;
    if (reduced) {
      place.set(to);
      seen.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, moveTiming('standard', true))));
    } else place.set(withTiming(to, moveTiming('standard', false)));
  }, [on, reduced, place, seen]);

  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(place.get(), [0, 1], ['transparent', colors.accent]),
    borderColor: interpolateColor(place.get(), [0, 1], [colors.controlOutline, colors.accent]),
  }));
  const thumb = useAnimatedStyle(() => {
    const p = place.get();
    const size = THUMB.off + (THUMB.on - THUMB.off) * p;
    const width = size + STRETCH * Math.sin(Math.PI * p);
    const start = REST.off + THUMB.off / 2;
    const end = TRACK.width - REST.on - THUMB.on / 2;
    return {
      width,
      height: size,
      left: start + (end - start) * p - width / 2 - stroke.control,
      top: (TRACK.height - size) / 2 - stroke.control,
      backgroundColor: interpolateColor(p, [0, 1], [colors.controlOutline, colors.onAccent]),
      opacity: seen.get(),
    };
  });
  const check = useAnimatedStyle(() => ({ opacity: Math.max(0, place.get() * 2 - 1) }));

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexShrink: 0 }}>
      <Animated.View style={[TRACK, { borderRadius: radius.pill, borderWidth: stroke.control }, track]}>
        <Animated.View style={[{ position: 'absolute', borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' }, thumb]}>
          <Animated.View style={check}>
            <Icon icon={icons.accepted} size="sm" color="accent" />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
