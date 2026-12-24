import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Platform, View, type PressableInstance } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { moveTiming, useReducedMotion, useTheme } from '@/theme';

import { isKeyboardFocus } from './focusVisible';
import { CardGround } from './ground';
import { Icon, type LucideIcon } from './Icon';
import { icons } from './icons';
import { StatusText } from './StatusText';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useEscape } from './useEscape';

/**
 * The box of <DateField> and <TimeField>: a field that shows its value and opens under itself,
 * in the page, with no popup and no system wheel. Not exported from the index.
 *
 * - Box: `surfaceContainer`, `radius.md`, a 1.5px `controlOutline` line. It grows as it opens.
 * - Head, 64 tall at least, the whole of it a button: a 24px icon, `label` as <Text
 *   variant="caption" color="onSurfaceVariant"> over the value as <Text variant="body">
 *   (`placeholder` in on-surface-variant while empty), a chevron that turns.
 * - Under the box, 8px: `error` (<StatusText tone="danger">, announced) or else `hint`.
 *
 * Screen readers: "{label}, {value}", expanded or collapsed. After a pick it stays open until the
 * pencil loop is drawn, then closes and focus goes back to the head. Web: Escape closes only the
 * field, not a popup round it.
 */
export type PickerFieldProps = {
  label: string;
  icon: LucideIcon;
  /** What shows, and what a screen reader says when that is longer ("Thursday, December 24, 2026"). */
  value: { text: string; spoken?: string } | null;
  placeholder: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  /** Call `picked` after a choice. `byKey`: it was opened from the keyboard, so take focus. */
  children: (panel: { picked: () => void; byKey: boolean }) => ReactNode;
};

const web = Platform.OS === 'web';
/** The loop is drawn, and seen for a moment. */
const HOLD = 160;

export function PickerField({ label, icon, value, placeholder, hint, error, disabled = false, children }: PickerFieldProps) {
  const theme = useTheme();
  const { colors, radius, space, stroke } = theme;
  const id = useId();
  const head = useRef<PressableInstance>(null);
  const [open, setOpen] = useState<false | 'pointer' | 'key'>(false);
  /** Choices made since it opened. After each the field closes a moment later. */
  const [picks, setPicks] = useState(0);

  const close = useCallback(() => {
    setOpen(false);
    setPicks(0);
    if (web) (head.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, []);
  const hold = theme.motion.durations.standard + HOLD;
  useEffect(() => {
    if (picks === 0) return undefined;
    const timer = setTimeout(close, hold);
    return () => clearTimeout(timer);
  }, [picks, close, hold]);
  const escape = useEscape(open ? close : null);

  return (
    <View {...escape}>
      <View
        style={{
          borderRadius: radius.md,
          borderWidth: stroke.control,
          borderColor: colors.controlOutline,
          backgroundColor: colors.surfaceContainer,
        }}
      >
        <Touchable
          ref={head}
          onPress={() => {
            setPicks(0);
            setOpen(open ? false : isKeyboardFocus() ? 'key' : 'pointer');
          }}
          disabled={disabled}
          accessibilityLabel={`${label}, ${value ? (value.spoken ?? value.text) : placeholder}`}
          accessibilityState={{ expanded: open !== false, disabled }}
          aria-controls={open ? id : undefined}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            minHeight: 64,
            paddingVertical: space[2.5],
            paddingHorizontal: space[4],
            borderRadius: radius.md,
          }}
        >
          <Icon icon={icon} color="onSurfaceVariant" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="caption" color="onSurfaceVariant">
              {label}
            </Text>
            <Text variant="body" tabular color={value ? 'onSurface' : 'onSurfaceVariant'}>
              {value ? value.text : placeholder}
            </Text>
          </View>
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <Icon icon={icons.expand} color="onSurfaceVariant" />
          </View>
        </Touchable>
        {open ? (
          <Panel id={id}>{children({ picked: () => setPicks(picks + 1), byKey: open === 'key' })}</Panel>
        ) : null}
      </View>
      <StatusText tone="danger" style={{ marginTop: space[2] }}>
        {error}
      </StatusText>
      {hint && !error ? (
        <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: space[2] }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** What the field opens: under a hairline, fading in. The page makes room at once; the web scrolls to show it. */
function Panel({ id, children }: { id: string; children: ReactNode }) {
  const { colors, space, stroke } = useTheme();
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    if (web) document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    shown.set(withTiming(1, moveTiming('listIn', reduced)));
  }, [id, shown, reduced]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <Animated.View id={id} style={[{ padding: space[2], borderTopWidth: stroke.hairline, borderTopColor: colors.outline }, fade]}>
      <CardGround>{children}</CardGround>
    </Animated.View>
  );
}
