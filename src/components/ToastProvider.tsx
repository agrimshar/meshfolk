import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion, useTheme } from '@/theme';

import { restoreFocusAfterPopup } from './focusVisible';
import { Toast, type ToastAction } from './Toast';
import { useFrameInsets } from './useFrameInsets';

export type ToastOptions = {
  /** One way back, for as long as the toast shows: `{ label: 'Undo', onPress: undo }`. Pressing it closes the toast. */
  action?: ToastAction;
};

export type ToastApi = {
  /**
   * Shows one line for durations.toast (4s), or durations.toastAction (8s) with an action. A new
   * toast replaces the one showing and restarts the time.
   */
  show: (message: string, options?: ToastOptions) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

/**
 * Show a toast from any screen or hook:
 *   const toast = useToast();
 *   toast.show('Removed Agrim.');
 *   toast.show('Chat deleted.', { action: { label: 'Undo', onPress: restore } });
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
 * Bottom: frame.bottom(layout.toastBottom), or above the keyboard and the composer when
 * a keyboard is up (iOS, Android; a web keyboard shrinks the page itself). Enters and
 * leaves in 240ms (fade and an 8px rise); with Reduce Motion a 120ms fade. It takes a tap
 * only on its action; the screen around it works as before. With an action it waits while the
 * pointer or keyboard focus is on it, and three times as long while a screen reader is on.
 * Toast announces it. Popups cover the window, so a toast never shows over an open popup.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const reduceMotion = useReducedMotion();
  const screenReader = useScreenReader();
  const keyboard = useKeyboardHeight();
  const { durations, easings } = theme.motion;
  const duration = reduceMotion ? durations.reduced : durations.standard;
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

  const id = toast?.id;
  const hold = toast?.action ? durations.toastAction * (screenReader ? SCREEN_READER_TIMES : 1) : durations.toast;
  useEffect(() => {
    if (id === undefined) return undefined;
    progress.set(withTiming(1, { duration, easing }));
    if (held) return undefined;
    const hide = setTimeout(() => progress.set(withTiming(0, { duration, easing })), hold);
    const clear = setTimeout(() => setToast(null), hold + duration);
    return () => {
      clearTimeout(hide);
      clearTimeout(clear);
    };
  }, [id, held, duration, easing, hold, progress]);

  const press = (action: ToastAction) => {
    setToast(null);
    progress.set(0);
    // Web: the button that had focus is gone.
    if (Platform.OS === 'web') setTimeout(() => restoreFocusAfterPopup(null), 0);
    action.onPress();
  };

  const rise = theme.space[2];
  const style = useAnimatedStyle(() => ({
    transform: reduceMotion ? [] : [{ translateY: (1 - progress.get()) * rise }],
  }));

  const api = useMemo(() => ({ show }), [show]);
  const bottom = Math.max(
    frame.bottom(theme.layout.toastBottom),
    keyboard > 0 ? keyboard + theme.layout.composerClearance : 0,
  );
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
            pointerEvents={action ? 'auto' : 'none'}
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            style={[{ maxWidth: '100%' }, style]}
          >
            <Toast
              key={toast.id}
              message={toast.message}
              action={action ? { label: action.label, onPress: () => press(action) } : undefined}
              fade={progress}
            />
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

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
