import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { Toast } from './Toast';
import { useFrameInsets } from './useFrameInsets';

export type ToastApi = {
  /** Shows one line for durations.toast (4s). A new toast replaces the one showing and restarts the time. */
  show: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

/**
 * Show a toast from any screen or hook:
 *   const toast = useToast();
 *   toast.show('Removed Agrim.');
 * One line, no action. After a popup action, call onClose() first, then show().
 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast() needs <ToastProvider> (src/shell/AppProviders.tsx).');
  return api;
}

/**
 * Holds the one toast of the app, inside the phone column (src/shell/AppProviders.tsx).
 * Bottom: frame.bottom(layout.toastBottom), or above the keyboard and the composer when
 * a keyboard is up (iOS, Android; a web keyboard shrinks the page itself). Enters and
 * leaves in 240ms (fade and an 8px rise); with Reduce Motion a 120ms fade. Never takes
 * a tap (pointerEvents none). Screen readers: the host is a polite live region
 * (role status: web, Android) and iOS gets an announcement.
 * Popups cover the window, so a toast never shows over an open popup.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const reduceMotion = useReducedMotion();
  const keyboard = useKeyboardHeight();
  const duration = reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard;
  const hold = theme.motion.durations.toast;
  const easing = theme.motion.easings.standard;
  const [message, setMessage] = useState<string | null>(null);
  // Counts show() calls, so the same text shown twice restarts the time.
  const [shown, setShown] = useState(0);
  const progress = useSharedValue(0);

  const show = useCallback((text: string) => {
    setMessage(text);
    setShown((n) => n + 1);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
  }, []);

  useEffect(() => {
    if (shown === 0) return undefined;
    progress.set(withTiming(1, { duration, easing }));
    const hide = setTimeout(() => progress.set(withTiming(0, { duration, easing })), hold);
    const clear = setTimeout(() => setMessage(null), hold + duration);
    return () => {
      clearTimeout(hide);
      clearTimeout(clear);
    };
  }, [shown, duration, easing, hold, progress]);

  const rise = theme.space[2];
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: reduceMotion ? [] : [{ translateY: (1 - progress.get()) * rise }],
  }));

  const api = useMemo(() => ({ show }), [show]);
  const bottom = Math.max(
    frame.bottom(theme.layout.toastBottom),
    keyboard > 0 ? keyboard + theme.layout.composerClearance : 0,
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <View
        pointerEvents="none"
        role="status"
        accessibilityLiveRegion="polite"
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
        {message ? (
          <Animated.View style={[{ maxWidth: '100%' }, style]}>
            <Toast message={message} />
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

/** Height of the on-screen keyboard on iOS and Android; 0 on web and when it is down. */
function useKeyboardHeight(): number {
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
