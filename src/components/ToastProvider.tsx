import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion, useTheme } from '@/theme';

import { restoreFocusAfterPopup } from './focusVisible';
import { StatusText } from './StatusText';
import { Toast, type ToastAction } from './Toast';
import { setToastTop, useHighestFloor } from './toastPlace';
import { useFrameInsets } from './useFrameInsets';

export type ToastOptions = {
  /** One way back, for as long as the toast shows: `{ label: 'Undo', onPress: undo }`. Pressing it closes the toast. */
  action?: ToastAction;
  /** It did not work ("Couldn't copy that."): an exclamation mark in place of the check. */
  problem?: boolean;
};

export type ToastApi = {
  /**
   * Shows one line for durations.toast (4s), or durations.toastAction (8s) with an action. A new
   * toast replaces the one showing and restarts the time.
   */
  show: (message: string, options?: ToastOptions) => void;
  /**
   * Says one line to a screen reader and shows nothing: for an action whose end the eye sees (the
   * card is gone, the row is there) and the ear does not. "Passed.", "You're looking again."
   */
  say: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

/**
 * Show a toast from any screen or hook:
 *   const toast = useToast();
 *   toast.show('Removed Agrim.');
 *   toast.show('Chat deleted.', { action: { label: 'Undo', onPress: restore } });
 *   toast.say('Passed.');
 * One line, at most one action. After a popup action, call onClose() first, then show().
 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast() needs <ToastProvider> (src/shell/AppProviders.tsx).');
  return api;
}

type Shown = ToastOptions & { id: number; message: string };

/**
 * Holds the one toast of the app, inside the phone column (src/shell/AppProviders.tsx).
 *
 * It lies on nothing (toastPlace.ts): 12px over the tab bar or the composer, whichever floats at
 * the foot, else 28px from the bottom, and above the keyboard while one is up (iOS, Android; a web
 * keyboard shrinks the page itself). What scrolls under it ends 12px over it meanwhile (<Screen>,
 * <TabScrollView>, useTabListEdges). It fades in and rises 8px (`listIn`), and fades out
 * (`listOut`); with Reduce Motion a 120ms fade. With an action it waits while the pointer or the
 * keyboard focus is on it, and three times as long while a screen reader is on.
 * Toast announces it. Popups cover the window, so a toast never shows over an open popup.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const reduceMotion = useReducedMotion();
  const screenReader = useScreenReader();
  const keyboard = useKeyboardHeight();
  const { durations, easings } = theme.motion;
  const floor = useHighestFloor();
  const [said, setSaid] = useState<string | null>(null);
  const arrive = reduceMotion ? durations.reduced : durations.listIn;
  const leave = reduceMotion ? durations.reduced : durations.listOut;
  const easing = easings.standard;
  const [toast, setToast] = useState<Shown | null>(null);
  // The pointer or the keyboard is on the action: it stays until they leave.
  const [held, setHeld] = useState(false);
  const progress = useSharedValue(0);

  const show = useCallback((message: string, options?: ToastOptions) => {
    setHeld(false);
    // A new id each time, so the same words shown twice restart the time and are said again.
    setToast((last) => ({ ...options, message, id: (last?.id ?? 0) + 1 }));
  }, []);

  const say = useCallback((message: string) => setSaid(message), []);
  useEffect(() => {
    // Empty again after a moment, so the same words are news the next time.
    if (said === null) return undefined;
    const clear = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(clear);
  }, [said]);

  const id = toast?.id;
  const hold = toast?.action ? durations.toastAction * (screenReader ? SCREEN_READER_TIMES : 1) : durations.toast;
  // Nothing to reach on a toast without an action: it may well appear under a pointer that rests there.
  const waits = held && toast?.action !== undefined;
  useEffect(() => {
    if (id === undefined) return undefined;
    progress.set(withTiming(1, { duration: arrive, easing }));
    if (waits) return undefined;
    const hide = setTimeout(() => progress.set(withTiming(0, { duration: leave, easing })), hold);
    const clear = setTimeout(() => setToast(null), hold + leave);
    return () => {
      clearTimeout(hide);
      clearTimeout(clear);
    };
  }, [id, waits, arrive, leave, easing, hold, progress]);

  const press = (action: ToastAction) => {
    setToast(null);
    progress.set(0);
    // Web: the button that had focus is gone.
    if (Platform.OS === 'web') setTimeout(() => restoreFocusAfterPopup(null), 0);
    action.onPress();
  };

  // How tall the slip is, once it is drawn: what scrolls under it ends over it.
  const [height, setHeight] = useState(0);
  const gap = theme.space[3];
  const still = floor.still > 0 ? floor.still + gap : frame.bottom(theme.layout.toastBottom);
  const onKeyboard = floor.onKeyboard > 0 || keyboard > 0 ? keyboard + floor.onKeyboard + gap : 0;
  const bottom = Math.max(floor.still === 0 && onKeyboard > 0 ? 0 : still, onKeyboard);
  const shows = toast !== null;
  useEffect(() => {
    setToastTop(shows && height > 0 ? bottom + height : 0);
  }, [shows, height, bottom]);

  const rise = theme.space[2];
  const style = useAnimatedStyle(() => ({
    transform: reduceMotion ? [] : [{ translateY: (1 - progress.get()) * rise }],
  }));

  const api = useMemo(() => ({ show, say }), [show, say]);
  const action = toast?.action;

  return (
    <ToastContext.Provider value={api}>
      {children}
      <View
        pointerEvents="box-none"
        style={[
          StyleSheet.absoluteFill,
          {
            zIndex: 1,
            justifyContent: 'flex-end',
            alignItems: 'center',
            paddingBottom: bottom,
            paddingHorizontal: theme.space[4],
          },
        ]}
      >
        {toast ? (
          <Animated.View
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
            style={[{ maxWidth: '100%' }, style]}
          >
            <Toast
              key={toast.id}
              message={toast.message}
              problem={toast.problem}
              action={action ? { label: action.label, onPress: () => press(action) } : undefined}
              fade={progress}
            />
          </Animated.View>
        ) : null}
      </View>
      <StatusText spokenOnly>{said}</StatusText>
    </ToastContext.Provider>
  );
}

/** How long a line of `say` stays in the page for a screen reader to take it. */
const SAID_MS = 1500;

/** How much longer an action waits for someone who has to find it by ear. */
const SCREEN_READER_TIMES = 3;

/** VoiceOver or TalkBack is on. The web cannot tell. */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/** Height of the on-screen keyboard on iOS and Android; 0 on web and when it is down. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(showEvent, (e) => setHeight(e.endCoordinates.height));
    const hidden = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return height;
}
