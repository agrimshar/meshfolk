import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, View, type KeyDownEvent, type PressableInstance } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './Button';
import { Field, type TextInputRef } from './Field';
import { Icon } from './Icon';
import { icons } from './icons';
import { useOwnScreenInFront } from './openPopups';
import { StatusText } from './StatusText';
import { SuggestionChip } from './SuggestionChip';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useEscape } from './useEscape';
import { useLineHeight } from './useLineHeight';

/**
 * A line a person writes for nobody but themselves: where they met someone and what about. It
 * reads as a slip of ruled paper, is written on in place, says at all times who can see it, and
 * saves itself. Never a form: it never opens or takes focus by itself, and empty is fine. `opened`:
 * the person pressed "Write a private line" on the way here, so an empty one stands open at once.
 *
 * The slip: `surfaceContainer`, `radius.md`, 16px padding, a hairline under every line of words,
 * and a pencil at the end of the last one.
 * - empty: `prompt` in on-surface-variant. Written: the words in <Text variant="body">, all of
 *   them. Either way the whole slip is one button, "Your private line. {words or prompt}".
 * - editing: the same slip as a Field (variant line), the words in the same place. Then Save (a
 *   small tonal button: the filled one is the screen's) and Cancel. Web: Command or Control with
 *   Enter, and Escape, are Save.
 * Under it, level with the words: a small lock and "Only you see this". At the other end the count
 * while editing ("68 / 280"), "Saved" for a moment after. `line`, while there is one, stands below
 * and takes the place of "Saved": the two never show together.
 *
 * Only Cancel throws words away, and brings back what stood there when the field opened. Everything
 * else that ends the writing saves them: another screen in front, the note taken off the screen, the
 * app or the tab left (there the field is still open on the way back).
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
  /** What there is to say about the words that are kept: "Kept on this device. We'll save it online …". */
  line?: string | null;
  /** @default 'Where did you meet, and what did you talk about?' */
  prompt?: string;
  suggestion?: { label: string; text: string } | null;
  /** Stands open when it first appears, if nothing is written yet. @default false */
  opened?: boolean;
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
  line,
  prompt = 'Where did you meet, and what did you talk about?',
  suggestion,
  opened = false,
  maxLength = 280,
  rows = 2,
}: InlineNoteProps) {
  const { colors, radius, space } = useTheme();
  const lineHeight = useLineHeight('body');
  const saved = value ?? '';
  /** The words being written, or null while the slip is closed. */
  const [draft, setDraft] = useState<string | null>(opened && !saved ? '' : null);
  const [state, setState] = useState<'idle' | 'saving' | 'failed' | 'saved'>('idle');
  const slip = useRef<PressableInstance>(null);
  const field = useRef<TextInputRef>(null);
  /** Where writing goes on when the field opens. */
  const caret = useRef(0);
  /** The slip closed just now, so focus goes back to it. */
  const closed = useRef(false);
  /** What stood there when the field opened: Cancel brings it back. */
  const before = useRef(saved);
  /** The words `onSave` has, or null when it did not keep them. */
  const kept = useRef<string | null>(saved);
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
    if (!editing) {
      before.current = saved;
      kept.current = saved;
    }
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
  /** Hands the words on, each only once. Rejects when they could not be kept. */
  const keep = async (words: string) => {
    if (words === kept.current) return;
    kept.current = words;
    try {
      await onSave(words);
    } catch (e) {
      if (kept.current === words) kept.current = null;
      throw e;
    }
  };
  const save = async () => {
    if (draft === null || state === 'saving') return;
    const words = draft.trim();
    if (words === before.current && words === kept.current) return close('idle');
    setState('saving');
    try {
      await keep(words);
      close('saved');
    } catch {
      setState('failed');
    }
  };
  const cancel = () => {
    void keep(before.current).catch(() => undefined);
    close('idle');
  };

  /** Saves without closing: the words it kept, or null when nothing was open or it could not. */
  const leave = useRef<() => Promise<string | null>>(async () => null);
  useLayoutEffect(() => {
    leave.current = async () => {
      if (draft === null) return null;
      const words = draft.trim();
      return keep(words).then(() => words, () => null);
    };
  });
  const inFront = useOwnScreenInFront();
  useEffect(() => {
    if (inFront) return;
    // Not `close`: the focus is where the person is now.
    void leave.current().then((words) => setDraft((now) => (now?.trim() === words ? null : now)));
  }, [inFront]);
  useEffect(() => {
    const app = AppState.addEventListener('change', (now) => {
      if (now !== 'active') void leave.current();
    });
    return () => {
      app.remove();
      void leave.current();
    };
  }, []);

  const onKeyDown = (e: KeyDownEvent) => {
    const key = e.nativeEvent as unknown as KeyboardEvent;
    if (key.key === 'Enter' && (key.metaKey || key.ctrlKey)) {
      e.preventDefault();
      void save();
    }
  };
  const escape = useEscape(editing ? () => void save() : null);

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
            accessibilityLabel="Your private line"
          />
          <Rules />
        </View>
      ) : (
        <Touchable
          ref={slip}
          onPress={() => open(saved)}
          accessibilityLabel={`Your private line. ${saved || prompt}`}
          accessibilityHint={saved ? 'Edits it' : 'Writes it'}
          style={{ padding: space[4], borderRadius: radius.md, backgroundColor: colors.surfaceContainer }}
        >
          <Rules />
          <Text variant="body" color={saved ? 'onSurface' : 'onSurfaceVariant'} style={{ paddingRight: space[8] }}>
            {saved || prompt}
          </Text>
          {/* In the middle of the last line, so it stands on the rule as the words do. */}
          <View pointerEvents="none" style={{ position: 'absolute', right: space[4], bottom: space[4], height: lineHeight, justifyContent: 'center' }}>
            <Icon icon={icons.edit} size="sm" color="onSurfaceVariant" />
          </View>
        </Touchable>
      )}

      {suggestion && !saved && !draft ? (
        <View style={{ flexDirection: 'row', marginTop: space[3] }}>
          <SuggestionChip label={suggestion.label} onPress={() => open(suggestion.text)} />
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space[3], marginTop: space[2], marginHorizontal: space[4] }}>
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
          <StatusText tone="positive">{state === 'saved' && !line ? 'Saved' : null}</StatusText>
        )}
      </View>
      <StatusText tone="info" style={{ marginTop: space[1], marginHorizontal: space[4] }}>
        {line}
      </StatusText>

      {editing ? (
        <>
          <StatusText tone="danger" style={{ marginTop: space[2], marginHorizontal: space[4] }}>
            {state === 'failed' ? 'Not saved. Try again.' : null}
          </StatusText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] }}>
            <Button size="sm" variant="tonal" label="Save" accessibilityLabel="Save your private line" loading={state === 'saving'} onPress={() => void save()} />
            <Button size="sm" variant="text" label="Cancel" disabled={state === 'saving'} onPress={cancel} />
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
