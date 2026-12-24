import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View, type KeyDownEvent, type PressableInstance } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './Button';
import { Field, type TextInputRef } from './Field';
import { Icon } from './Icon';
import { icons } from './icons';
import { StatusText } from './StatusText';
import { SuggestionChip } from './SuggestionChip';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useEscape } from './useEscape';
import { useLineHeight } from './useLineHeight';

/**
 * A line a person writes for nobody but themselves: where they met someone and what about. It
 * reads as a slip of ruled paper, is written on in place, and says at all times who can see it.
 * Never a form: it never opens or takes focus by itself, and empty is fine.
 *
 * The slip: `surfaceContainer`, `radius.md`, 16px padding, a hairline under every line of words.
 * - empty: `prompt` in on-surface-variant, a pencil in the lower right corner.
 * - written: the words in <Text variant="body">, all of them, and the pencil.
 *   Either way the whole slip is one button, "Your private note. {words or prompt}".
 * - editing: the same slip as a Field (variant line), the words in the same place. Then Save (a
 *   small tonal button: the filled one is the screen's) and Cancel. Web: Command or Control
 *   with Enter saves; Escape closes it while nothing has changed, and never loses words: not
 *   even by closing a popup round it.
 * Under it, always: a small lock and "Only you see this". At the other end the count while
 * editing ("68 / 280"), "Saved" for a moment after.
 *
 * `onSave` gets the trimmed words ('' takes the note away) and resolves once they are kept, on
 * the phone or on the server: offline is not an error. If it throws, the field stays open with
 * the words in it and "Not saved. Try again.".
 *
 * `suggestion`: a chip under an empty note that puts `text` into the field to go on from, for
 * the next person met at the same place.
 */
export type InlineNoteProps = {
  /** The saved words, or '' or null. */
  value: string | null;
  onSave: (text: string) => Promise<unknown>;
  /** @default 'Where did you meet, and what did you talk about?' */
  prompt?: string;
  suggestion?: { label: string; text: string } | null;
  /** @default 280 */
  maxLength?: number;
  /** Lines the open field has room for. @default 2 */
  rows?: number;
};

const web = Platform.OS === 'web';
const SAVED_MS = 2400;

export function InlineNote({
  value,
  onSave,
  prompt = 'Where did you meet, and what did you talk about?',
  suggestion,
  maxLength = 280,
  rows = 2,
}: InlineNoteProps) {
  const { colors, radius, space } = useTheme();
  const saved = value ?? '';
  /** The words being written, or null while the slip is closed. */
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'failed' | 'saved'>('idle');
  const slip = useRef<PressableInstance>(null);
  const field = useRef<TextInputRef>(null);
  /** Where writing goes on when the field opens. */
  const caret = useRef(0);
  /** The slip closed just now, so focus goes back to it. */
  const closed = useRef(false);
  const editing = draft !== null;

  useEffect(() => {
    if (state !== 'saved') return undefined;
    const timer = setTimeout(() => setState('idle'), SAVED_MS);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (editing) {
      // Go on from the last word. Browsers put the caret before the first.
      const end = caret.current;
      if (web) (field.current as unknown as HTMLTextAreaElement | null)?.setSelectionRange(end, end);
      else field.current?.setSelection(end, end);
      return;
    }
    if (!closed.current) return;
    closed.current = false;
    if (web) (slip.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    else if (slip.current) AccessibilityInfo.sendAccessibilityEvent(slip.current, 'focus');
  }, [editing]);

  const open = (words: string) => {
    caret.current = words.length;
    setState('idle');
    setDraft(words);
    // From the chip under a field that is open already.
    field.current?.focus();
  };
  const close = (next: 'idle' | 'saved') => {
    closed.current = true;
    setState(next);
    setDraft(null);
  };
  const save = async () => {
    if (draft === null || state === 'saving') return;
    const words = draft.trim();
    if (words === saved) return close('idle');
    setState('saving');
    try {
      await onSave(words);
      close('saved');
    } catch {
      setState('failed');
    }
  };

  const onKeyDown = (e: KeyDownEvent) => {
    const key = e.nativeEvent as unknown as KeyboardEvent;
    if (key.key === 'Enter' && (key.metaKey || key.ctrlKey)) {
      e.preventDefault();
      void save();
    }
  };
  const escape = useEscape(
    editing
      ? () => {
          if (draft === saved) close('idle');
        }
      : null,
  );

  return (
    <View {...escape}>
      {editing ? (
        // Capture: a text field on the web keeps its keys to itself.
        <View onKeyDownCapture={web ? onKeyDown : undefined}>
          <Field
            ref={field}
            variant="line"
            multiline
            rows={rows}
            autoFocus
            value={draft}
            onChangeText={setDraft}
            maxLength={maxLength}
            editable={state !== 'saving'}
            placeholder={prompt}
            accessibilityLabel="Your private note"
          />
          <Rules />
        </View>
      ) : (
        <Touchable
          ref={slip}
          onPress={() => open(saved)}
          accessibilityLabel={`Your private note. ${saved || prompt}`}
          accessibilityHint={saved ? 'Edits it' : 'Writes it'}
          style={{ padding: space[4], borderRadius: radius.md, backgroundColor: colors.surfaceContainer }}
        >
          <Rules />
          <Text variant="body" color={saved ? 'onSurface' : 'onSurfaceVariant'} style={{ paddingRight: space[8] }}>
            {saved || prompt}
          </Text>
          <View pointerEvents="none" style={{ position: 'absolute', right: space[4], bottom: space[4] }}>
            <Icon icon={icons.edit} size="sm" color="onSurfaceVariant" />
          </View>
        </Touchable>
      )}

      {suggestion && !saved && !draft ? (
        <View style={{ flexDirection: 'row', marginTop: space[3] }}>
          <SuggestionChip label={suggestion.label} onPress={() => open(suggestion.text)} />
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space[3], marginTop: space[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1.5], flexGrow: 1 }}>
          <Icon icon={icons.private} size="sm" color="onSurfaceVariant" />
          <Text variant="caption" color="onSurfaceVariant">
            Only you see this
          </Text>
        </View>
        {editing ? (
          <Text variant="caption" color="onSurfaceVariant" tabular>
            {`${draft.length} / ${maxLength}`}
          </Text>
        ) : (
          <StatusText tone="positive">{state === 'saved' ? 'Saved' : null}</StatusText>
        )}
      </View>

      {editing ? (
        <>
          <StatusText tone="danger" style={{ marginTop: space[2] }}>
            {state === 'failed' ? 'Not saved. Try again.' : null}
          </StatusText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] }}>
            <Button size="sm" variant="tonal" label="Save" accessibilityLabel="Save your note" loading={state === 'saving'} onPress={() => void save()} />
            <Button size="sm" variant="text" label="Cancel" disabled={state === 'saving'} onPress={() => close('idle')} />
          </View>
        </>
      ) : null}
    </View>
  );
}

/** The rules of the paper: a hairline under each line of words, over the slip and under a finger. */
function Rules() {
  const { colors, space, stroke } = useTheme();
  const line = useLineHeight('body');
  const [height, setHeight] = useState(0);
  const count = Math.max(0, Math.round((height - 2 * space[4]) / line));
  return (
    <View
      aria-hidden
      pointerEvents="none"
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={{ position: 'absolute', top: 0, bottom: 0, left: space[4], right: space[4] }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{ position: 'absolute', left: 0, right: 0, top: space[4] + line * (i + 1) - stroke.hairline, height: stroke.hairline, backgroundColor: colors.outline }}
        />
      ))}
    </View>
  );
}
