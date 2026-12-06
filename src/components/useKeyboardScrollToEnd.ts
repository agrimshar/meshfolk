import { useEffect, type RefObject } from 'react';
import { Keyboard, Platform, type ScrollViewInstance } from 'react-native';

/**
 * Native only: scrolls a ScrollView to its end each time the keyboard comes up.
 *
 * For a form whose field sits at the foot of a ScrollView inside <Screen keyboard>
 * (onboarding name and sentence). The field takes focus while the ScrollView is still tall;
 * then the KeyboardAvoidingView shrinks it and the field ends up under the pinned button.
 * Scrolling to the end brings the field and its hint back above the button.
 * The KeyboardAvoidingView starts its own layout animation after the keyboard's, so at
 * keyboardDidShow the ScrollView is still a little too tall; the scroll waits for it to end.
 * Web: nothing (the browser keeps a focused field in view).
 */
export function useKeyboardScrollToEnd(ref: RefObject<ScrollViewInstance | null>) {
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      clearTimeout(timer);
      timer = setTimeout(() => ref.current?.scrollToEnd({ animated: true }), SETTLE_MS);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [ref]);
}

/** Time for the KeyboardAvoidingView's layout animation to finish after keyboardDidShow. */
const SETTLE_MS = 120;
