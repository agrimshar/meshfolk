import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, TextInput, useWindowDimensions, type LayoutChangeEvent, type TextInputKeyPressEvent } from 'react-native';

import { isSendEnter } from '@/lib/keys';
import { useTheme } from '@/theme';

import { useWebAutoGrow, type TextInputRef } from './Field';
import { Glass } from './Glass';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { useToastFloor } from './toastPlace';
import { useFieldRing } from './Touchable';
import { useFrameInsets } from './useFrameInsets';
import { useLineHeight } from './useLineHeight';

/**
 * The message composer (.mf-composer): a glass pill that floats over the thread.
 *
 * Position: absolute, left 16, right 16, bottom useFrameInsets().bottom(28)
 * (theme.layout.composerBottom). The thread ends theme.layout.composerClearance (108px)
 * above the bottom so the newest message sits 16px above the composer.
 *
 * Shape: Glass regular, float, padding 8, 8px gap, row, centred. While the text is one
 * line the radius is pill; when it wraps to more lines the radius becomes `radius-lg` and Send
 * stays at the foot, beside the last line.
 * 1. TextInput, flex 1, multiline, padding 12px 16px, one line tall (48) and growing to four
 *    (120), then it scrolls. Both follow the text size; at most a third of the window.
 *    body (16/24) on-surface, placeholder "Message"
 *    in on-surface-variant, accessibilityLabel "Message", maxLength 2000.
 * 2. IconButton variant "solid" icons.send "Send": while the trimmed text is empty it is
 *    disabled (a press does nothing, it reports disabled) but drawn at full colour, as the
 *    frames draw an empty "Message" field (13, 18, 26, 33, 49). On press calls
 *    onSend(trimmed text). The parent clears `value`. Web: the input keeps focus after Send,
 *    so the next message can be typed at once; native leaves the keyboard alone.
 * Web: Enter sends and Shift+Enter makes a new line, also with a phone's on-screen keyboard
 * (its Return key reads "send"; a new line cannot be typed there). A field reached with Tab draws the
 * focus ring round the pill. The Enter that confirms
 * IME characters (Japanese, Chinese, Korean) never sends (src/lib/keys.ts). Native: Return
 * makes a new line; the Send button sends.
 *
 * `onTyping` fires on every change; the chat hook throttles presence events to one per
 * 2s (Bubble README). Suggested first words are the thread's (src/features/chat/ChatStarters.tsx).
 * `onHeightChange` reports the outer (glass pill) height, rounded, on first layout and each
 * time it changes (the input grows with the text, up to its cap).
 *
 * Used by: 13-DirectChat, 18-HelloChat, 26-GroupChat, 33-GroupChatAgrim, 41-ChatMenu,
 * 42-ChatMenuAgrim, 49-MessageFailed, 57-GroupChatDark.
 */
export type ComposerProps = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (text: string) => void;
  onTyping?: () => void;
  /** HelloChat.html starts with "Hi Priya, great to meet you!" filled in. */
  autoFocus?: boolean;
  /** Each time this goes up the field takes the keyboard, its cursor after the words: somebody put words into it. @default 0 */
  focusCount?: number;
  /** The composer's outer height in px (the glass pill), on first layout and each time it changes. */
  onHeightChange?: (height: number) => void;
};

/** The input grows to this many lines, then scrolls. */
const MAX_LINES = 4;

export function Composer({ value, onChangeText, onSend, onTyping, autoFocus, focusCount = 0, onHeightChange }: ComposerProps): ReactNode {
  const theme = useTheme();
  const insets = useFrameInsets();
  const inputRef = useRef<TextInputRef>(null);
  const grow = useWebAutoGrow(inputRef, value, true);
  const [wrapped, setWrapped] = useState(false);
  const { ring, field } = useFieldRing();
  const [height, setHeight] = useState(0);
  useToastFloor(height > 0 ? insets.bottom(theme.layout.composerBottom) + height : 0, true);

  const line = useLineHeight('body');
  const { height: windowHeight } = useWindowDimensions();
  const lines = (count: number) => Math.ceil(count * line) + 2 * theme.space[3];
  const oneLine = Math.max(theme.layout.minTouch, lines(1));
  const tallest = Math.max(lines(2), Math.min(lines(MAX_LINES), windowHeight / 3));
  const trimmed = value.trim();

  useEffect(() => {
    if (focusCount === 0) return;
    const input = inputRef.current;
    input?.focus();
    if (Platform.OS !== 'web') return;
    // A browser leaves the cursor where it was: at the start of a field that was empty.
    const field = input as unknown as HTMLTextAreaElement | null;
    field?.setSelectionRange(field.value.length, field.value.length);
  }, [focusCount]);

  const onLayout = (e: LayoutChangeEvent) => {
    grow.onLayout(e);
    // One line fills minHeight, give or take a pixel of rounding; half a line more means the text wrapped.
    setWrapped(e.nativeEvent.layout.height > oneLine + line / 2);
  };

  const onRootLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.height);
    if (next === height) return;
    setHeight(next);
    onHeightChange?.(next);
  };

  const send = () => {
    if (trimmed.length === 0) return;
    onSend(trimmed);
    // Web: the press moved focus to the Send button. Give it back to the input.
    if (Platform.OS === 'web') inputRef.current?.focus();
    // iOS keeps a multiline input at its grown height when `value` is emptied from outside;
    // clearing it natively lets it shrink back to one line.
    else inputRef.current?.clear();
  };

  const onKeyPress = (e: TextInputKeyPressEvent) => {
    // On web the native event is the browser's KeyboardEvent.
    if (!isSendEnter(e.nativeEvent as unknown as KeyboardEvent)) return;
    // No new line: an empty draft stays empty, a written one is sent.
    e.preventDefault();
    send();
  };

  return (
    <Glass
      float
      onLayout={onRootLayout}
      radius={wrapped ? theme.radius.lg : theme.radius.pill}
      style={[
        {
          position: 'absolute',
          left: theme.space[4],
          right: theme.space[4],
          bottom: insets.bottom(theme.layout.composerBottom),
          flexDirection: 'row',
          alignItems: wrapped ? 'flex-end' : 'center',
          gap: theme.space[2],
          padding: theme.space[2],
        },
        ring,
      ]}
    >
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(text) => {
          onChangeText(text);
          onTyping?.();
        }}
        placeholder="Message"
        placeholderTextColor={theme.colors.onSurfaceVariant}
        cursorColor={theme.colors.onSurface}
        selectionHandleColor={theme.colors.onSurface}
        accessibilityLabel="Message"
        multiline
        maxLength={2000}
        autoFocus={autoFocus}
        {...field}
        onKeyPress={Platform.OS === 'web' ? onKeyPress : undefined}
        enterKeyHint={Platform.OS === 'web' ? 'send' : undefined}
        maxFontSizeMultiplier={theme.fontScaleCaps.body}
        onLayout={onLayout}
        style={[
          theme.type.body,
          {
            flex: 1,
            minWidth: 0,
            minHeight: oneLine,
            maxHeight: tallest,
            height: grow.height,
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[3],
            color: theme.colors.onSurface,
            // The ring is round the pill.
            outlineStyle: 'solid',
            outlineWidth: 0,
          },
        ]}
      />
      <IconButton
        icon={icons.send}
        variant="solid"
        accessibilityLabel="Send"
        disabled={trimmed.length === 0}
        dimWhenDisabled={false}
        onPress={send}
      />
    </Glass>
  );
}
