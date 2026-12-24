import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type Insets,
  type KeyDownEvent,
  type LayoutChangeEvent,
  type PressableInstance,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { layout, space, useTheme, type Theme } from '@/theme';

import { clickOnEnter, clickOnSpace, isKeyboardFocus } from './focusVisible';
import { reachPast, webReach } from './touchTarget';

export type TouchableProps = Omit<PressableProps, 'children' | 'style' | 'disabled'> & {
  children?: ReactNode;
  /** The control's own shape and layout. Give a box around text `minHeight`, never `height`. No `overflow: 'hidden'`: it cuts the touch target and the focus ring. */
  style?: StyleProp<ViewStyle>;
  /**
   * What a press looks like:
   * - filled: the shape dims a little (`state.pressed`). Buttons, chips.
   * - quiet: a bare icon or line of text dims more (`state.pressedQuiet`).
   * - row: a wash behind a row (`state.pressedLayer`), 12px past both ends; its words stay sharp.
   * - glass: the same wash over a <Glass> shape. Glass must not dim: below full opacity it stops
   *   blurring (Glass). The wash takes the `borderRadius` in `style`.
   * @default 'filled'
   */
  feedback?: 'filled' | 'quiet' | 'row' | 'glass';
  disabled?: boolean;
  /** A disabled control is drawn at `state.disabled`. False keeps its full colour (Send with nothing to send). @default true */
  dimWhenDisabled?: boolean;
  /**
   * It works on the last press: presses do nothing and a screen reader hears "busy, dimmed", but it
   * keeps its full colour and, on the web, the keyboard focus, which a disabled element would drop.
   */
  busy?: boolean;
  ref?: Ref<PressableInstance>;
};

/**
 * Anything a person presses, under every control in this folder. It draws nothing of its own and
 * takes care of what each control would otherwise repeat:
 * - a target of at least 48 by 48 (`layout.minTouch`) around a smaller shape, on the web too,
 *   where hitSlop does nothing: an empty child reaches past the shape, so the shape keeps its
 *   size and its place. Pass no hitSlop. Two targets that overlap are not 48px: 36px chips need 12px between lines.
 * - the pressed, disabled and busy looks, and the focus ring after a key press.
 * - role `button` unless you give another, and `accessibilityState` as aria-* as well, which is
 *   what react-native-web reads. Space presses a tab, radio, checkbox or switch, as Enter does; Enter presses a link.
 *
 * Every other Pressable prop passes through. The caller gives the name (`accessibilityLabel`).
 *
 * @example <Touchable accessibilityLabel="Undo" onPress={undo} style={{ borderRadius: radius.pill }}>…</Touchable>
 */
export function Touchable({
  children,
  style,
  feedback = 'filled',
  disabled = false,
  dimWhenDisabled = true,
  busy = false,
  accessibilityRole = 'button',
  accessibilityState,
  hitSlop,
  onLayout,
  onKeyDown,
  onPress,
  ref,
  ...rest
}: TouchableProps) {
  const theme = useTheme();
  const [reach, setReach] = useState<Insets>();
  const washes = feedback === 'row' || feedback === 'glass';
  const pressOnKey = Platform.OS !== 'web' || accessibilityRole === 'button' ? null : accessibilityRole === 'link' ? clickOnEnter : clickOnSpace;

  const measure = (e: LayoutChangeEvent) => {
    onLayout?.(e);
    const { width, height } = e.nativeEvent.layout;
    const next = reachPast(width, height, theme.layout.minTouch);
    setReach((now) => (now?.top === next?.top && now?.left === next?.left ? now : next));
  };

  const node = useRef<PressableInstance>(null);
  useImperativeHandle(ref, () => node.current as PressableInstance, []);
  // Web: react-native-web turns aria-disabled into a real `disabled`, and the browser then blurs the
  // element. So a busy control gets the attribute alone.
  useEffect(() => {
    if (Platform.OS !== 'web' || disabled) return;
    const element = node.current as unknown as HTMLElement | null;
    if (busy) element?.setAttribute('aria-disabled', 'true');
    else element?.removeAttribute('aria-disabled');
  }, [busy, disabled]);

  return (
    <Pressable
      ref={node}
      aria-busy={busy || accessibilityState?.busy}
      aria-checked={accessibilityState?.checked}
      aria-expanded={accessibilityState?.expanded}
      aria-selected={accessibilityState?.selected}
      {...rest}
      onPress={busy ? undefined : onPress}
      disabled={Platform.OS === 'web' ? disabled : disabled || busy}
      accessibilityRole={accessibilityRole}
      hitSlop={hitSlop ?? reach}
      onLayout={Platform.OS === 'web' ? onLayout : measure}
      onKeyDown={
        pressOnKey
          ? (e: KeyDownEvent) => {
              onKeyDown?.(e);
              pressOnKey(e);
            }
          : onKeyDown
      }
      style={(state) => [
        style,
        focusRing(theme, (state as { focused?: boolean }).focused),
        disabled
          ? dimWhenDisabled && { opacity: theme.state.disabled }
          : state.pressed && !busy && !washes && { opacity: feedback === 'quiet' ? theme.state.pressedQuiet : theme.state.pressed },
      ]}
    >
      {(state) => (
        <>
          {webTarget ? <View style={webTarget.reach} /> : null}
          {feedback === 'row' && state.pressed ? (
            <View
              pointerEvents="none"
              style={[styles.wash, { borderRadius: theme.radius.sm, backgroundColor: theme.state.pressedLayer }]}
            />
          ) : null}
          {children}
          {feedback === 'glass' && state.pressed ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { borderRadius: StyleSheet.flatten(style)?.borderRadius, backgroundColor: theme.state.pressedLayer },
              ]}
            />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * The focus ring of the web, 2px accent with a 2px gap (meshfolk.css :focus-visible). A mouse or
 * touch press that focuses the element draws none (focusVisible.ts). For a Pressable or a field
 * that is not a Touchable.
 */
export function focusRing(theme: Theme, focused: boolean | undefined): ViewStyle | null {
  if (!focused || !isKeyboardFocus()) return null;
  return ringStyle(theme);
}

/**
 * The same ring for a pill around a text field (SearchBar, Composer): drawn while the field has the
 * focus and a key brought it there. A tap or a click into it draws none, nor does typing after one.
 * Spread `field` on the TextInput, put `ring` on the pill.
 */
export function useFieldRing(): { ring: ViewStyle | null; field: { onFocus: () => void; onBlur: () => void } } {
  const theme = useTheme();
  const [byKey, setByKey] = useState(false);
  return {
    ring: byKey ? ringStyle(theme) : null,
    field: { onFocus: () => setByKey(Platform.OS === 'web' && isKeyboardFocus()), onBlur: () => setByKey(false) },
  };
}

const ringStyle = (theme: Theme): ViewStyle => ({
  outlineColor: theme.colors.accent,
  outlineWidth: theme.stroke.selected,
  outlineStyle: 'solid',
  outlineOffset: 2,
});

const WEB_REACH = webReach(layout.minTouch);

const webTarget =
  Platform.OS === 'web'
    ? StyleSheet.create({
        // CSS that React Native's types do not know.
        reach: { position: 'absolute', top: WEB_REACH, right: WEB_REACH, bottom: WEB_REACH, left: WEB_REACH } as unknown as ViewStyle,
      })
    : null;

const styles = StyleSheet.create({
  wash: { position: 'absolute', top: 0, bottom: 0, left: -space[3], right: -space[3] },
});
