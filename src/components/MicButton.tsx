import { useEffect, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '@/lib/accessibility';
import type { SpeechPhase } from '@/lib/speech';
import { useTheme } from '@/theme';

import { focusRing } from './Button';
import { Icon } from './Icon';
import { icons } from './icons';

/**
 * The mic inside a text field: say it instead of typing it (fixes handoff F5, F23). Not
 * drawn in the frames. Field draws it when it gets `speech` (useSpeechInput): absolute,
 * bottom 4 and right 4 (space-1) inside the field, so the 24px icon sits on the last text line.
 *
 * A 48px round touch target (space-12), no fill, no border:
 * - idle: icons.mic (Lucide Mic, 24px, 1.75 stroke) in on-surface-variant. Label `label` ("Dictate").
 * - starting: icons.stop (Lucide Square) in on-surface. Label `stopLabel` ("Stop dictation").
 * - listening: icons.stop in on-surface inside a 2px `accent` ring on the 48px circle. The
 *   ring pulses on the UI thread: opacity 1 to 0.35 and scale 1 to 1.08 and back, one loop
 *   per durations.micPulse (1200ms), easings.standard. Reduce Motion: the ring holds still
 *   at full opacity.
 * - stopping, tidying: icons.mic in on-surface-variant at opacity 0.38, disabled, busy.
 * - off: nothing.
 * Pressed: opacity 0.7. Role button; accessibilityState { disabled, busy }. Web: the accent
 * focus ring of every pressable (focusRing).
 *
 * Used by: Field (`speech`): onboarding sentence (03-OnbBio), Edit your sentence
 * (45-EditSentence), the Ask field (20-AskSheet, F23).
 */
export type MicButtonProps = {
  phase: SpeechPhase;
  onPress: () => void;
  /** At rest: "Dictate" (speechCopy.dictate). */
  label: string;
  /** While starting and listening: "Stop dictation" (speechCopy.stop). */
  stopLabel: string;
  /** Layout only (position). */
  style?: StyleProp<ViewStyle>;
};

const RING_WIDTH = 2;
/** The ring at the far end of a pulse. */
const PULSE_OPACITY = 0.35;
const PULSE_SCALE = 1.08;

export function MicButton({ phase, onPress, label, stopLabel, style }: MicButtonProps): ReactNode {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  const listening = phase === 'listening';
  const stopShown = phase === 'starting' || listening;
  const busy = phase === 'stopping' || phase === 'tidying';
  const { micPulse } = theme.motion.durations;
  const { standard } = theme.motion.easings;

  useEffect(() => {
    if (!listening || reduceMotion) {
      cancelAnimation(pulse);
      pulse.set(0);
      return undefined;
    }
    pulse.set(withRepeat(withTiming(1, { duration: micPulse / 2, easing: standard }), -1, true));
    return () => cancelAnimation(pulse);
  }, [listening, reduceMotion, micPulse, standard, pulse]);

  const ring = useAnimatedStyle(() => ({
    opacity: 1 - (1 - PULSE_OPACITY) * pulse.get(),
    transform: [{ scale: 1 + (PULSE_SCALE - 1) * pulse.get() }],
  }));

  if (phase === 'off') return null;
  const size = theme.space[12];
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={stopShown ? stopLabel : label}
      accessibilityState={{ disabled: busy, busy }}
      style={(state) => [
        { width: size, height: size, borderRadius: theme.radius.pill, alignItems: 'center', justifyContent: 'center' },
        focusRing(theme, (state as { focused?: boolean }).focused),
        { opacity: busy ? 0.38 : state.pressed ? 0.7 : 1 },
        style,
      ]}
    >
      {listening ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              borderRadius: theme.radius.pill,
              borderWidth: RING_WIDTH,
              borderColor: theme.colors.accent,
            },
            ring,
          ]}
        />
      ) : null}
      <Icon icon={stopShown ? icons.stop : icons.mic} color={stopShown ? 'onSurface' : 'onSurfaceVariant'} />
    </Pressable>
  );
}
