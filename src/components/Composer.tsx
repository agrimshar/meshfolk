import { useRef, useState, type ReactNode } from 'react';
import { Platform, TextInput, type LayoutChangeEvent, type TextInputKeyPressEvent } from 'react-native';

import { useTheme } from '@/theme';

import { useWebAutoGrow, type TextInputRef } from './Field';
import { Glass } from './Glass';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { useFrameInsets } from './useFrameInsets';

/**
 * The message composer (.mf-composer): a glass pill that floats over the thread.
 *
 * Position: absolute, left 16, right 16, bottom useFrameInsets().bottom(28)
 * (theme.layout.composerBottom). The thread ends theme.layout.composerClearance (108px)
 * above the bottom so the newest message sits 16px above the composer.
 *
 * Shape: Glass regular, float, padding 8, 8px gap, row, centred. While the text is one
 * line the radius is pill; when it wraps to more lines the radius becomes `radius-lg`.
 * 1. TextInput, flex 1, multiline, minHeight 48, maxHeight 120 (5 lines), padding 0 16px
 *    (12px vertical when multiline), body (16/24) on-surface, placeholder "Message"
 *    in on-surface-variant, accessibilityLabel "Message", maxLength 2000.
 * 2. IconButton variant "solid" icons.send "Send": while the trimmed text is empty it is
 *    disabled (a press does nothing, it reports disabled) but drawn at full colour, as the
 *    frames draw an empty "Message" field (13, 18, 26, 33, 49). On press calls
 *    onSend(trimmed text). The parent clears `value`. Web: the input keeps focus after Send,
 *    so the next message can be typed at once; native leaves the keyboard alone.
 * Web with a hardware keyboard (a fine pointer): Enter sends, Shift+Enter makes a new line.
 * With a touch keyboard, and on native, Enter makes a new line; the Send button sends.
 *
 * `onTyping` fires on every change; the chat hook throttles presence events to one per
 * 2s (Bubble README). The composer never shows AI starters.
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
  /** The composer's outer height in px (the glass pill), on first layout and each time it changes. */
  onHeightChange?: (height: number) => void;
};

export function Composer({ value, onChangeText, onSend, onTyping, autoFocus, onHeightChange }: ComposerProps): ReactNode {
  const theme = useTheme();
  const insets = useFrameInsets();
  const inputRef = useRef<TextInputRef>(null);
  const grow = useWebAutoGrow(inputRef, value, true);
  const [wrapped, setWrapped] = useState(false);
  const lastHeight = useRef<number | null>(null);

  const oneLine = theme.space[12];
  const trimmed = value.trim();

  const onLayout = (e: LayoutChangeEvent) => {
    grow.onLayout(e);
    // One line fills minHeight exactly; any taller means the text wrapped.
    setWrapped(e.nativeEvent.layout.height > oneLine);
  };

  const onRootLayout = (e: LayoutChangeEvent) => {
    const height = Math.round(e.nativeEvent.layout.height);
    if (height === lastHeight.current) return;
    lastHeight.current = height;
    onHeightChange?.(height);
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
    const key = e.nativeEvent as unknown as KeyboardEvent;
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing || !hasHardwareKeyboard()) return;
    // No new line: an empty draft stays empty, a written one is sent.
    e.preventDefault();
    send();
  };

  return (
    <Glass
      float
      onLayout={onRootLayout}
      radius={wrapped ? theme.radius.lg : theme.radius.pill}
      style={{
        position: 'absolute',
        left: theme.space[4],
        right: theme.space[4],
        bottom: insets.bottom(theme.layout.composerBottom),
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[2],
        padding: theme.space[2],
      }}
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
        accessibilityLabel="Message"
        multiline
        maxLength={2000}
        autoFocus={autoFocus}
        onKeyPress={Platform.OS === 'web' ? onKeyPress : undefined}
        maxFontSizeMultiplier={theme.maxFontScale}
        onLayout={onLayout}
        style={[
          theme.type.body,
          {
            flex: 1,
            minWidth: 0,
            minHeight: oneLine,
            maxHeight: 120,
            height: grow.height,
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[3],
            color: theme.colors.onSurface,
            // The design draws no focus outline on the composer.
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

/** Web: a mouse or trackpad is the main pointer, so a hardware keyboard is the likely way to type. */
function hasHardwareKeyboard(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
}
