import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { Platform, TextInput, View, type LayoutChangeEvent, type TextInputProps } from 'react-native';

import type { SpeechInput } from '@/lib/speech';
import { useFontScale, useTheme, type ColorToken } from '@/theme';

import { Button } from './Button';
import { useQuietFill } from './ground';
import { Icon } from './Icon';
import { icons } from './icons';
import { MicButton } from './MicButton';
import { usePopupKeys } from './popupKeys';
import { StatusText } from './StatusText';
import { Text } from './Text';
import { useLineHeight } from './useLineHeight';

/**
 * Where people type (.mf-field, .mf-field--line, .mf-field--draft in .mf-draft,
 * .mf-field__hint). No label above a field: the screen headline is the label, and
 * `accessibilityLabel` says it to screen readers. Never a red border.
 *
 * Shape: minHeight 56 (space-14), padding 16, `radius-md`, text <Text variant="body">
 * size (16/24) in on-surface, placeholder in on-surface-variant. While it has focus: a 2px
 * `on-surface` ring inside the edge.
 * Multiline: minHeight = rows x a line + 32, textAlignVertical top, grows with the text. A line
 * is 24px, more at large text, so `rows` always holds that many.
 *
 * `variant`:
 * - filled (.mf-field): the quiet fill of what it sits on (ground.tsx). Onboarding name and sentence (02, 03).
 * - line (.mf-field--line): `surface-container` with an inset 1.5px `control-outline` ring.
 *   In popups: Ask message (20, rows 4), Add a tag (44, single line), Edit sentence
 *   (45, rows 3), Report note (39, rows 2). With `drafted` it also shows the draft's
 *   pencil (same place and size; `on-surface-variant`, opacity 0.7) and paddingRight 48:
 *   the Ask message (20) is drafted text. Background, ring and text colour stay.
 *   In a popup, a single-line Field with no onSubmitEditing presses the popup's filled button on Return (returnKeyType "done").
 * - draft (.mf-field--draft in .mf-draft): `secondary-container` with
 *   on-secondary-container text, paddingRight 48, and icons.edit at 18px
 *   (on-secondary-container, opacity 0.7) absolute bottom 16 right 16 (the owner, 6 December: the pencil and the mic sit at the bottom right). While `drafted` is
 *   true the tint shows; the parent sets drafted=false on the first keystroke and the
 *   field becomes `filled`. The note of an introduction (23).
 *
 * Hint row (.mf-field__hint), under the field, 8px above, a row with 4px gap:
 * <Text variant="caption" color="onSurfaceVariant">{hint}</Text>; with `showCount`
 * the row is space-between with "{length} / {maxLength}" on the right ("68 / 120").
 * `error` replaces the hint text: a StatusText in the danger tone with its icon, announced. The
 * field itself is marked invalid and described by that line, so it is read again with the field.
 *
 * Voice input (`speech`, from useSpeechInput in src/lib/speech; fixes handoff F5, F23): the
 * MicButton sits inside the field on the right, absolute bottom 4 right 4 (space-1), on the last line, and the
 * text keeps paddingRight 56 (space-14) clear of its 48px target. It shows while
 * `speech.available`. While `speech.transcript` is not null (listening, stopping, tidying)
 * the field shows the transcript instead of `value`, in on-surface-variant, and cannot be
 * typed in; the counter hides. While tidying, the hint row reads `speech.copy.tidying`
 * ("Tidying…"). With a speech prop the hint text is a polite live region. With
 * `speech.blocked` (iOS, Android) a row under the hint holds <Text variant="caption"
 * color="onSurfaceVariant">"Microphone access is off"</Text> and a text Button (size sm)
 * "Open Settings". The pencil and the mic never share a field: with `drafted` the pencil
 * shows and the mic does not.
 *
 * Return on the web: a single line keeps the focus (react-native-web would drop it on the page),
 * unless `submitBehavior` says 'blurAndSubmit'.
 *
 * Accessibility labels from the frames, word for word: "First name",
 * "What can people come to you for", "Tag", "Your message to Sam, drafted for you. Edit
 * anything.", "Your note to Priya, drafted for you. Edit or clear it.",
 * "Anything else we should know (optional)".
 *
 * Used by: 02-OnbName, 03-OnbBio, 20-AskSheet, 23-VouchConfirm, 39-ReportSheet,
 * 44-AddTag, 45-EditSentence, 61-AskSheetDark.
 */
export type FieldProps = Pick<
  TextInputProps,
  | 'autoFocus'
  | 'autoCapitalize'
  | 'autoComplete'
  | 'autoCorrect'
  | 'keyboardType'
  | 'secureTextEntry'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'textContentType'
  | 'placeholder'
  | 'onBlur'
  | 'onFocus'
  | 'submitBehavior'
  | 'editable'
> & {
  /** The input itself, to move focus to it (the next field after Return). React 19: a plain prop. */
  ref?: Ref<TextInputRef>;
  value: string;
  onChangeText: (text: string) => void;
  accessibilityLabel: string;
  /** @default 'filled' */
  variant?: 'filled' | 'line' | 'draft';
  /** draft: the text is still the untouched draft. line: the text is drafted for the person (shows the pencil). */
  drafted?: boolean;
  multiline?: boolean;
  /** Visible lines for multiline. @default 1 */
  rows?: number;
  hint?: string;
  error?: string | null;
  maxLength?: number;
  /** Show "{length} / {maxLength}" at the right of the hint row. Needs maxLength. */
  showCount?: boolean;
  /** Voice input: useSpeechInput's result, whole. Draws the mic and its states (see above). */
  speech?: SpeechInput;
  /** One 48px IconButton (plain) at the right end, where the mic would sit: "Show password". */
  trailing?: ReactNode;
};

export type TextInputRef = ComponentRef<typeof TextInput>;

/** The least that keeps the pencil at 3:1 on its field in both schemes. */
const PENCIL_OPACITY = 0.7;

/**
 * Web only: a textarea does not grow with its text (iOS and Android multiline inputs do).
 * Measures the content after every change and returns the height to set, or undefined
 * on native. Shared with Composer.
 */
export function useWebAutoGrow(ref: RefObject<TextInputRef | null>, value: string, enabled: boolean) {
  const web = Platform.OS === 'web' && enabled;
  const [height, setHeight] = useState<number | undefined>(undefined);
  const [width, setWidth] = useState(0);
  const scale = useFontScale();

  useLayoutEffect(() => {
    if (!web) return;
    const node = ref.current as unknown as HTMLTextAreaElement | null;
    if (!node?.style) return;
    const inline = node.style.height;
    node.style.height = '0px';
    const next = node.scrollHeight;
    node.style.height = inline;
    setHeight(next);
  }, [web, ref, value, width, scale]);

  /** Pass to the input's onLayout: a new width can re-wrap the text. */
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  return { height: web ? height : undefined, onLayout };
}

export function Field({
  value,
  onChangeText,
  accessibilityLabel,
  variant = 'filled',
  drafted = false,
  multiline = false,
  rows = 1,
  hint,
  error,
  maxLength,
  showCount = false,
  autoFocus,
  autoCapitalize,
  autoComplete,
  autoCorrect,
  keyboardType,
  secureTextEntry,
  returnKeyType,
  onSubmitEditing,
  textContentType,
  placeholder,
  onBlur,
  onFocus,
  submitBehavior,
  editable,
  speech,
  trailing,
  ref,
}: FieldProps): ReactNode {
  const theme = useTheme();
  const quietFill = useQuietFill();
  const line = useLineHeight('body');
  const messageId = useId();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInputRef>(null);
  useImperativeHandle(ref, () => inputRef.current as TextInputRef, []);
  const popupKeys = usePopupKeys();
  // In a popup, a single-line field with no submit of its own presses the popup's filled button.
  const popupSubmit =
    popupKeys && !multiline && !onSubmitEditing
      ? () => {
          popupKeys.submit();
        }
      : undefined;
  // While the mic hears and tidies, the field shows the words instead of its value.
  const heard = speech?.transcript ?? null;
  const shown = heard ?? value;
  const grow = useWebAutoGrow(inputRef, shown, multiline);

  // A draft that has been edited is a plain filled field.
  const look: 'filled' | 'line' | 'draft' = variant === 'draft' && !drafted ? 'filled' : variant;
  const textColor: ColorToken =
    heard !== null ? 'onSurfaceVariant' : look === 'draft' ? 'onSecondaryContainer' : 'onSurface';
  // The pencil shows on a draft, and on a drafted line field (Ask message).
  const pencil: ColorToken | null =
    look === 'draft' ? 'onSecondaryContainer' : look === 'line' && drafted ? 'onSurfaceVariant' : null;
  const mic = speech && !pencil && speech.available ? speech : null;
  const minHeight = Math.max(theme.space[14], (multiline ? rows : 1) * line + 2 * theme.space[4]);
  const ring = focused
    ? `inset 0 0 0 ${theme.stroke.selected}px ${theme.colors.onSurface}`
    : look === 'line'
      ? `inset 0 0 0 ${theme.stroke.control}px ${theme.colors.controlOutline}`
      : undefined;

  const counting = showCount && maxLength !== undefined && heard === null;
  const tidying = speech?.phase === 'tidying' ? speech.copy.tidying : null;
  const wrong = tidying ? null : error || null;
  const message = tidying ?? wrong ?? hint;

  return (
    <View>
      <View
        style={{
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors[
            look === 'draft' ? 'secondaryContainer' : look === 'line' ? 'surfaceContainer' : quietFill
          ],
          boxShadow: ring,
        }}
      >
        <TextInput
          ref={inputRef}
          value={shown}
          onChangeText={onChangeText}
          editable={heard === null && editable !== false}
          accessibilityLabel={accessibilityLabel}
          {...explained(message ? messageId : undefined, wrong)}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          // Android draws both in its own teal otherwise.
          cursorColor={theme.colors[textColor]}
          selectionHandleColor={theme.colors[textColor]}
          multiline={multiline}
          maxLength={maxLength}
          autoFocus={autoFocus}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={autoCorrect}
          keyboardType={keyboardType}
          secureTextEntry={secureTextEntry}
          returnKeyType={returnKeyType ?? (popupSubmit ? 'done' : undefined)}
          onSubmitEditing={onSubmitEditing ?? popupSubmit}
          submitBehavior={submitBehavior}
          // react-native-web does not know submitBehavior: it reads this, and drops the focus on Enter unless told not to.
          blurOnSubmit={Platform.OS === 'web' && !multiline ? submitBehavior === 'blurAndSubmit' : undefined}
          textContentType={textContentType}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          maxFontSizeMultiplier={theme.maxFontScale}
          onLayout={multiline ? grow.onLayout : undefined}
          style={[
            theme.type.body,
            {
              color: theme.colors[textColor],
              minHeight,
              height: grow.height,
              padding: theme.space[4],
              paddingRight: pencil ? theme.space[12] : mic || trailing ? theme.space[14] : theme.space[4],
              borderRadius: theme.radius.md,
              // The ring around the field shows focus.
              outlineStyle: 'solid',
              outlineWidth: 0,
            },
            multiline ? { textAlignVertical: 'top' } : null,
          ]}
        />
        {pencil ? (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', bottom: theme.space[4], right: theme.space[4], opacity: PENCIL_OPACITY }}
          >
            <Icon icon={icons.edit} size="sm" color={pencil} />
          </View>
        ) : null}
        {mic ? (
          <MicButton
            phase={mic.phase}
            onPress={mic.toggle}
            label={mic.copy.dictate}
            stopLabel={mic.copy.stop}
            style={{ position: 'absolute', bottom: theme.space[1], right: theme.space[1] }}
          />
        ) : trailing ? (
          // Beside the one line, also where large text makes the field tall.
          <View style={{ position: 'absolute', top: multiline ? undefined : 0, bottom: multiline ? theme.space[1] : 0, right: theme.space[1], justifyContent: 'center' }}>{trailing}</View>
        ) : null}
      </View>
      {message || counting ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: counting ? 'space-between' : 'flex-start',
            gap: theme.space[2],
            marginTop: theme.space[2],
          }}
        >
          <View nativeID={messageId} style={{ flexShrink: 1 }}>
            {tidying || wrong ? (
              <StatusText tone={wrong ? 'danger' : 'quiet'}>{tidying ?? wrong}</StatusText>
            ) : message ? (
              <Text variant="caption" color="onSurfaceVariant">
                {message}
              </Text>
            ) : null}
          </View>
          {counting ? (
            <Text variant="caption" color="onSurfaceVariant" tabular style={{ flexShrink: 0 }}>
              {`${value.length} / ${maxLength}`}
            </Text>
          ) : null}
        </View>
      ) : null}
      {speech?.blocked ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: theme.space[2],
            marginTop: theme.space[1],
          }}
        >
          <Text variant="caption" color="onSurfaceVariant" style={{ flexShrink: 1 }}>
            {speech.copy.micOff}
          </Text>
          <Button variant="text" size="sm" label={speech.copy.openSettings} onPress={speech.openSettings} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * What a screen reader hears with the field: the line under it, and that it is wrong. The web
 * points at that line; iOS and Android get an error as the hint. React Native's types do not
 * know the web props.
 */
function explained(id: string | undefined, wrong: string | null): object {
  if (Platform.OS === 'web') return { 'aria-describedby': id, 'aria-invalid': wrong ? true : undefined };
  return { accessibilityHint: wrong ?? undefined };
}
