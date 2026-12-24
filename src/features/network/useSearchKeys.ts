// The ways out of the open search bar, and the keys into it.
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { BackHandler, Platform } from 'react-native';

import type { TextInputRef } from '@/components';

/**
 * While the search bar is open, Android back and Escape on web close it instead of leaving
 * Network. Off while the Ask popup is open: back and Escape close the popup first.
 */
export function useSearchExit(active: boolean, exit: () => void) {
  const exitRef = useRef(exit);
  useEffect(() => {
    exitRef.current = exit;
  });

  useFocusEffect(
    useCallback(() => {
      if (!active || Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        exitRef.current();
        return true;
      });
      return () => sub.remove();
    }, [active]),
  );

  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exitRef.current();
    };
    // Capture: react-native-web's TextInput stops keydown from bubbling.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [active]);
}

/**
 * Web only: `/` (outside any text field) or Cmd+K / Ctrl+K focuses the
 * search bar, which opens it. On while Network is the focused screen and no popup is open.
 */
export function useSearchShortcuts(enabled: boolean, inputRef: RefObject<TextInputRef | null>) {
  const focused = useIsFocused();
  useEffect(() => {
    if (!enabled || !focused || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const commandK = e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target);
      if (!commandK && !slash) return;
      // Keeps "/" out of the field and stops the browser's own Cmd+K / Ctrl+K.
      e.preventDefault();
      inputRef.current?.focus();
    };
    // Capture: react-native-web's TextInput stops keydown from bubbling.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [enabled, focused, inputRef]);
}

/** A field that takes typed text: "/" there is a character, not the shortcut. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Leaving Network (another tab, a pushed screen) with the bar open and
 * no text closes it, so the scrim is not waiting on return. With text the search stays.
 */
export function useCloseWhenLeft(openAndEmpty: boolean, close: () => void) {
  const latest = useRef({ openAndEmpty, close });
  useEffect(() => {
    latest.current = { openAndEmpty, close };
  });
  useFocusEffect(
    useCallback(
      () => () => {
        if (latest.current.openAndEmpty) latest.current.close();
      },
      [],
    ),
  );
}
