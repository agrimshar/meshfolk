import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { useFontScale, useReducedMotion, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button } from './Button';
import { useWebAutoGrow, type TextInputRef } from './Field';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { icons } from './icons';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * The search bar (.mf-search): a glass pill (Glass regular, not float), 56px tall (a line of
 * text and 16px above and below, so more at large text),
 * padding 0 8px 0 16px, 12px gap, in a row:
 * 1. icons.search, 24px, on-surface.
 * 2. TextInput, flex 1, body (16/24) on-surface, placeholder on-surface-variant,
 *    returnKeyType "search", calls `onSubmit` on submit.
 * 3. Trailing, by state:
 *    - value is empty and `myFace` is set (not passed by Network, which opens Your profile from
 *      your face in the bloom): a Pressable with 4px padding holding
 *      <Avatar size="sm" face={myFace} />, accessibilityLabel "Edit your tags", calling
 *      `onPressAvatar` (opens Your profile).
 *    - value is not empty and `onClear` is set: a 40 by 40 Touchable (pill radius, a 48px
 *      target) holding icons.close at 24px in on-surface-variant, "Clear search".
 *    - otherwise nothing (All people "Find by name" before typing).
 *
 * `ask` set (Network, fixes handoff F8): the bar that opens on focus.
 * - The field is multi-line: it wraps and grows to 3 lines (bar 56 to 104px tall), then
 *   scrolls. The bar has 16px padding above and below and the field none, so scrolled
 *   text is cut at the field's edge; the bar's full height still focuses the field.
 *   Return (Enter on web, outside IME composition) submits and blurs; it never adds a
 *   new line. While the field is one line the radius is pill; taller, `radius-lg`. The
 *   icon and the trailing items sit in 56px slots centred on the first line.
 * - Collapsed (`ask.expanded` false): after the field, unless `ask.ai` is false, icons.ai (Sparkles) 20px in
 *   `accent`, centred in a 40 by 40 Pressable (pill radius, hit slop 4, pressed opacity
 *   0.7): a tap focuses the field, which opens the bar. Its centre is 28px from the bar's
 *   right edge, as the search icon's is from the left. Screen readers and the keyboard skip
 *   it: the field is the control. Then the avatar (as above). No clear button.
 * - Expanded: the avatar and Sparkles go; a text Button "Cancel" (size sm) fades in over
 *   theme.motion.durations.standard with easings.standard (Reduce Motion: a `reduced`
 *   fade). It calls `ask.onCancel`.
 * - Focusing the field calls `ask.onFocus`. `inputRef` lets the screen focus it.
 *
 * Placeholders and labels, word for word: Network: placeholder "What do you need help with?" (on
 * a narrow phone or at large text "Ask for help…"), label "Search your network". All people: placeholder "Find by name", label
 * "Find someone by name".
 *
 * Used by: 06-Network, 07-NetworkMany, 08-People, 10-SearchDirect, 19-SearchIntro,
 * 20-AskSheet, 35-TipNetwork, 52-NetworkDark, 53-SearchDirectDark, 61-AskSheetDark.
 */
export type SearchBarProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  onSubmit?: () => void;
  onClear?: () => void;
  /** My avatar face, shown at the right while the field is empty (Network only). */
  myFace?: number;
  onPressAvatar?: () => void;
  autoFocus?: boolean;
  /** Network: the bar that opens on focus (fixes handoff F8). See above. */
  ask?: {
    expanded: boolean;
    onFocus: () => void;
    onCancel: () => void;
    /** "Cancel". */
    cancelLabel: string;
    /** The person said yes to AI: Sparkles at the end of the closed bar. @default true */
    ai?: boolean;
  };
  /** The text field, so the screen can focus, blur or clear it. */
  inputRef?: RefObject<TextInputRef | null>;
};

/** The field grows to this many lines, then scrolls. */
const MAX_LINES = 3;
/** The trailing buttons (Sparkles, Clear search): 40 by 40. */
const TRAILING = 40;

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  onSubmit,
  onClear,
  myFace,
  onPressAvatar,
  autoFocus,
  ask,
  inputRef,
}: SearchBarProps): ReactNode {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const ownRef = useRef<TextInputRef>(null);
  const ref = inputRef ?? ownRef;
  const multiline = ask !== undefined;
  const grow = useWebAutoGrow(ref, value, multiline);
  const [wrapped, setWrapped] = useState(false);
  const empty = value.length === 0;
  const line = useLineHeight('body');
  /** Large text next to "Cancel" needs the icon's room more than the icon. */
  const iconless = useFontScale() >= theme.layout.largeText && ask?.expanded === true;
  /** Above and below the field, so one line makes the bar 56px tall. */
  const inset = theme.space[4];
  const barHeight = Math.max(theme.space[14], line + 2 * inset);

  const avatar =
    empty && myFace !== undefined ? (
      <Touchable
        onPress={onPressAvatar}
        accessibilityLabel="Edit your tags"
        style={{ padding: theme.space[1], borderRadius: theme.radius.pill }}
      >
        <Avatar size="sm" face={myFace} />
      </Touchable>
    ) : null;

  // `ask`: a slot as tall as the one-line bar, centred on the field's first line. Its
  // negative margins cancel the bar's padding, so the slot's own bounds hold the touches.
  const slot = { height: barHeight, marginVertical: -inset, justifyContent: 'center' as const };

  let trailing: ReactNode = null;
  if (ask) {
    const fade = FadeIn.duration(reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard)
      .easing(theme.motion.easings.standard)
      .reduceMotion(ReduceMotion.Never);
    trailing = ask.expanded ? (
      <Animated.View key="cancel" entering={fade} style={slot}>
        <Button label={ask.cancelLabel} variant="text" size="sm" onPress={ask.onCancel} />
      </Animated.View>
    ) : (
      <Animated.View
        key="collapsed"
        entering={fade}
        style={[slot, { flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }]}
      >
        {ask.ai === false ? null : (
          <Pressable
            accessible={false}
            aria-hidden
            tabIndex={-1}
            onPress={() => ref.current?.focus()}
            hitSlop={4}
            style={({ pressed }) => ({
              width: TRAILING,
              height: TRAILING,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.pill,
              opacity: pressed ? theme.state.pressedQuiet : 1,
            })}
          >
            <Icon icon={icons.ai} size="ai" color="accent" />
          </Pressable>
        )}
        {avatar}
      </Animated.View>
    );
  } else if (avatar) {
    trailing = avatar;
  } else if (!empty && onClear) {
    trailing = (
      <Touchable
        onPress={onClear}
        feedback="quiet"
        accessibilityLabel="Clear search"
        style={{
          width: TRAILING,
          height: TRAILING,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.radius.pill,
        }}
      >
        <Icon icon={icons.close} color="onSurfaceVariant" />
      </Touchable>
    );
  }

  const onFieldLayout = (e: LayoutChangeEvent) => {
    grow.onLayout(e);
    // Taller than one line: the text wrapped.
    setWrapped(e.nativeEvent.layout.height > line + 1);
  };

  const field = (
    <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        accessibilityLabel={accessibilityLabel}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        onFocus={ask?.onFocus}
        autoFocus={autoFocus}
        maxFontSizeMultiplier={theme.maxFontScale}
        multiline={multiline}
        // Return submits and blurs instead of adding a line: native reads submitBehavior,
        // react-native-web reads blurOnSubmit (it skips Enter while an IME is composing).
        submitBehavior={multiline ? 'blurAndSubmit' : undefined}
        blurOnSubmit={multiline ? true : undefined}
        onLayout={multiline ? onFieldLayout : undefined}
        style={[
          theme.type.body,
          {
            minWidth: 0,
            padding: 0,
            color: theme.colors.onSurface,
            // The design draws no focus outline on the search bar.
            outlineStyle: 'solid',
            outlineWidth: 0,
          },
          multiline
            ? {
                // No padding inside the field: text that scrolls past 3 lines is cut at
                // the field's edge, not in the bar's padding.
                minHeight: line,
                maxHeight: line * MAX_LINES,
                height: grow.height,
                // Android: the first line at the top, where a one-line field puts it.
                textAlignVertical: 'top',
              }
            : { flex: 1 },
        ]}
      />
  );

  return (
    <Glass
      radius={multiline && wrapped ? theme.radius.lg : theme.radius.pill}
      style={{
        flexDirection: 'row',
        alignItems: multiline ? 'flex-start' : 'center',
        gap: iconless ? 0 : theme.space[3],
        minHeight: barHeight,
        paddingLeft: theme.space[4],
        paddingRight: theme.space[2],
        paddingVertical: multiline ? inset : 0,
      }}
    >
      {iconless ? null : multiline ? (
        <View style={slot}>
          <Icon icon={icons.search} />
        </View>
      ) : (
        <Icon icon={icons.search} />
      )}
      {multiline ? (
        // The whole height of the bar focuses the field, as a one-line field's padding would.
        <Pressable
          accessible={false}
          tabIndex={-1}
          onPress={() => ref.current?.focus()}
          style={{ flex: 1, minWidth: 0, marginVertical: -inset, paddingVertical: inset }}
        >
          {field}
        </Pressable>
      ) : (
        field
      )}
      {trailing}
    </Glass>
  );
}

