import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type KeyDownEvent,
  type ScrollViewInstance,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isSendEnter } from '@/lib/keys';
import { useTheme } from '@/theme';

import { focusInto, lastFocusOutsidePopup, restoreFocusAfterPopup, wrapTab } from './focusVisible';
import { Glass } from './Glass';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { PopupKeysProvider, usePopupKeysRegistry } from './popupKeys';
import { Text } from './Text';
import { useWebKeyboardInset, useWebKeyboardScrollToEnd } from './useWebKeyboardInset';

export type PopupProps = {
  /** Shown or not. The popup plays its 240ms exit before it unmounts. */
  visible: boolean;
  /** Close without acting: the close button, a tap on the scrim, Android back, web Escape. */
  onClose: () => void;
  /** Serif title (.mf-popup__title). A question for a confirm ("Ignore this introduction?"). */
  title?: string;
  /** md: 24/30 (.mf-popup__title). lg: 26/32, used by "Ask Sam" and "You're connected with Priya". @default 'md' */
  titleSize?: 'md' | 'lg';
  /**
   * One or two sentences under the title (.mf-popup__body: 16/24, on-surface-variant,
   * 8px above, 24px below). Omit it and put text in `children` when a frame uses
   * different spacing (Ask, Connected: 6px above, 0 below).
   */
  body?: string;
  /** Above the title: the Ask chain, the Connected highfive figure. */
  header?: ReactNode;
  /** Between the body and the actions: fields, chips, menus, choices. Carry the frame's margins yourself. */
  children?: ReactNode;
  /** Stacked buttons (.mf-popup__actions: column, 8px gap). The action first, then the way out as a text button. */
  actions?: ReactNode;
  /** Show the close button (top right, 40px, "Close"). @default true */
  showClose?: boolean;
  /** Scrim tap and Android back close the popup. Turn off only while a send is in flight. @default true */
  dismissable?: boolean;
  /**
   * How the card arrives. standard: fade and 0.96 to 1 in 240ms. celebrate (Connected only,
   * F12): the same fade while the card springs from 0.92 to 1 (theme.motion.springs.popupPop).
   * Both leave the standard way. With Reduce Motion both are the 120ms fade. @default 'standard'
   */
  entrance?: 'standard' | 'celebrate';
  /**
   * A popup that changes in place (Report to "Report sent", fixes F6): give each state its own
   * key. When it changes while open, web focus goes back onto the card (the control that had
   * it is gone), so Enter presses the new state's filled button.
   */
  focusKey?: string;
};

/**
 * The only overlay in the app (.mf-popup over .mf-scrim). No bottom sheets, no
 * full-screen modals. A `glass-strong` card centred on the screen, 16px in from each
 * edge, `radius-xl`, 24px padding, over a `scrim`. The screen behind stays visible. A card taller than the window scrolls.
 *
 * Opens and closes in 240ms (fade + 0.96 to 1 scale, ease out). Connected opens with
 * `entrance="celebrate"` (fix F12). With Reduce Motion: a
 * 120ms fade. Accessible: dialog role, focus kept inside (iOS accessibilityViewIsModal,
 * web aria-modal), the title is a header, the close button says "Close".
 *
 * On-screen keyboard: the card sits in what is left above it and scrolls when it does not
 * fit; when the keyboard comes up the card scrolls to its end (the actions), then back to
 * the focused field if that hid it. Web: also each time the card grows while the keyboard
 * is up (the Ask draft appears). Native: KeyboardAvoidingView. Web (iOS Safari, where
 * the keyboard and Safari's bars do not shrink the window): the scroll area ends where they
 * begin (useWebKeyboardInset); the scrim still covers the whole window.
 *
 * Keyboard (web), nothing to wire: focus moves onto the card when it opens; Tab and
 * Shift+Tab stay inside (Close comes first, as drawn); Escape closes (react-native-web,
 * honours `dismissable`); Enter while the card itself has focus presses the popup's
 * `primary` Button (with none, Enter does nothing, so an ink confirm never fires from a
 * stray Enter); a single-line Field with no onSubmitEditing does the same. When it
 * closes, focus returns to what opened it, or to the top of the new screen if that is gone.
 *
 * Where popups live: in the screen that owns them, as components under
 * src/features/<feature>/popups/. The screen keeps which popup is open in state and
 * renders `<XPopup visible={open === 'x'} onClose={() => setOpen(null)} />`.
 * Popups are not routes. To navigate from a popup, call onClose() first, then
 * router.push(): navigation never happens under an open popup.
 *
 * @example
 * <Popup visible={open} onClose={close} title="That code has expired"
 *   body="Codes change every minute. Ask them to open Meet again, then scan the new one."
 *   actions={<Button label="Scan again" block onPress={scanAgain} />} />
 */
export function Popup({
  visible,
  onClose,
  title,
  titleSize = 'md',
  body,
  header,
  children,
  actions,
  showClose = true,
  dismissable = true,
  entrance = 'standard',
  focusKey,
}: PopupProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const duration = reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard;
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const pop = useSharedValue(1);
  const keys = usePopupKeysRegistry();
  const cardRef = useRef<HTMLElement | null>(null);

  // Mount on open (during render, so the first frame already has the popup); on close,
  // play the exit, then unmount.
  if (visible && !mounted) setMounted(true);
  useEffect(() => {
    if (visible) return undefined;
    progress.set(withTiming(0, { duration, easing: theme.motion.easings.standard }));
    const t = setTimeout(() => setMounted(false), duration);
    return () => clearTimeout(t);
  }, [visible, duration, progress, theme.motion.easings.standard]);

  useEffect(() => {
    if (!(mounted && visible)) return;
    progress.set(withTiming(1, { duration, easing: theme.motion.easings.standard }));
    if (entrance === 'celebrate' && !reduceMotion) {
      pop.set(withSequence(withTiming(0, { duration: 0 }), withSpring(1, theme.motion.springs.popupPop)));
    }
  }, [mounted, visible, duration, progress, pop, entrance, reduceMotion, theme.motion]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const cardStyle = useAnimatedStyle(() => {
    const scale = entrance === 'celebrate' && visible ? 0.92 + 0.08 * pop.get() : 0.96 + 0.04 * progress.get();
    return { opacity: progress.get(), transform: reduceMotion ? [] : [{ scale }] };
  });

  // Native: with the keyboard up, a tall popup (Report) no longer fits between the status bar
  // and the keyboard. It scrolls instead, and the keyboard brings its actions into view.
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const webKeyboard = useWebKeyboardInset();
  const keepEnd = useWebKeyboardScrollToEnd(scroll);
  useEffect(() => {
    if (!mounted || Platform.OS === 'web') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollToEnd({ animated: true }));
    const hidden = Keyboard.addListener('keyboardDidHide', () => scroll.current?.scrollTo({ y: 0, animated: true }));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [mounted]);

  // Web keyboard: when the popup opens, focus goes onto the card (or stays on an autoFocus
  // field inside it); when it closes, back to what opened it (focusVisible.ts). This runs
  // before react-native-web records what to restore, so its own restore has nothing to do.
  useLayoutEffect(() => {
    if (!mounted || Platform.OS !== 'web') return undefined;
    const opener = lastFocusOutsidePopup();
    focusInto(cardRef.current);
    return () => {
      setTimeout(() => restoreFocusAfterPopup(opener), 0);
    };
  }, [mounted]);

  // A popup that changed in place (focusKey): focus back onto the card. focusInto does
  // nothing while focus is still inside it.
  useEffect(() => {
    if (!mounted || focusKey === undefined || Platform.OS !== 'web') return;
    focusInto(cardRef.current);
    // Only a change of state moves focus; opening is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  if (!mounted) return null;

  const close = () => {
    if (dismissable) onClose();
  };

  const onCardKeyDown = (e: KeyDownEvent) => {
    const key = e.nativeEvent as unknown as KeyboardEvent;
    if (key.key === 'Tab') {
      if (wrapTab(e.currentTarget as unknown as HTMLElement, key.shiftKey)) e.preventDefault();
      return;
    }
    // Enter on the card itself (where focus lands on open) presses the filled button. On a
    // control, Enter does that control's own thing; in a multi-line field it makes a line.
    if (e.target === e.currentTarget && !key.repeat && isSendEnter(key) && keys.submit()) e.preventDefault();
  };

  const card = (
    <Animated.View
      style={[styles.cardWrap, { maxWidth: theme.layout.phoneColumn - 2 * theme.space[4] }, cardStyle]}
      role="dialog"
      aria-modal
      aria-label={title}
      tabIndex={-1}
      accessibilityViewIsModal
      ref={(node: unknown) => {
        cardRef.current = node as HTMLElement | null;
      }}
      onKeyDownCapture={Platform.OS === 'web' ? onCardKeyDown : undefined}
    >
      <Glass strength="strong" float radius={theme.radius.xl} style={{ padding: theme.space[6] }}>
        {/* First in the card, so it is the first Tab stop, as the frames draw it (mf-popup__close first). zIndex keeps it over the header. */}
        {showClose ? (
          <IconButton
            icon={icons.close}
            variant="close"
            accessibilityLabel="Close"
            onPress={onClose}
            style={{ position: 'absolute', top: theme.space[3], right: theme.space[3], zIndex: 1 }}
          />
        ) : null}
        {header}
        {title ? (
          <Text
            variant={titleSize === 'lg' ? 'screenTitle' : 'popupTitle'}
            accessibilityRole="header"
            style={{ paddingRight: theme.space[8] }}
          >
            {title}
          </Text>
        ) : null}
        {body ? (
          <Text
            variant="body"
            color="onSurfaceVariant"
            style={{ marginTop: theme.space[2], marginBottom: theme.space[6] }}
          >
            {body}
          </Text>
        ) : null}
        {children}
        {actions ? <View style={{ gap: theme.space[2] }}>{actions}</View> : null}
      </Glass>
    </Animated.View>
  );

  const scrim = (
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: theme.colors.scrim }, scrimStyle]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessible={false}
        importantForAccessibility="no"
        tabIndex={-1}
      />
    </Animated.View>
  );

  return (
    <PopupKeysProvider value={keys}>
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      {Platform.OS === 'web' ? (
        <KeyboardAvoidingView style={[styles.fill, webKeyboard > 0 ? { paddingBottom: webKeyboard } : null]}>
          {/* The card comes first so web focus lands on the dialog, not the scrim; zIndex keeps the scrim behind.
              It scrolls when it is taller than the window (Report at 320 by 568, or a phone keyboard up).
              With a keyboard up the padding above ends the scroll area at the keyboard; the scrim (absolute) still fills the window. */}
          <ScrollView
            ref={scroll}
            onContentSizeChange={keepEnd}
            style={[styles.fill, styles.webScroll]}
            contentContainerStyle={[
              styles.scrollCenter,
              { paddingHorizontal: theme.space[4], paddingVertical: theme.space[2] },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {card}
            {/* A tap beside the card closes like the scrim. After the card, so focus still lands on the dialog; zIndex keeps it under the card. */}
            <Pressable
              style={[StyleSheet.absoluteFill, styles.webBackdrop]}
              onPress={close}
              accessible={false}
              importantForAccessibility="no"
              tabIndex={-1}
            />
          </ScrollView>
          {scrim}
        </KeyboardAvoidingView>
      ) : (
        <>
          {scrim}
          {/* Centred between the status bar and the home indicator, or the keyboard when it is up. */}
          <View style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom }]} pointerEvents="box-none">
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.fill}
              pointerEvents="box-none"
            >
              <ScrollView
                ref={scroll}
                style={styles.fill}
                contentContainerStyle={[
                  styles.scrollCenter,
                  { paddingHorizontal: theme.space[4], paddingVertical: theme.space[2] },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {/* A tap beside the card, inside the scrolling area, closes like the scrim. */}
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={close}
                  accessible={false}
                  importantForAccessibility="no"
                />
                {card}
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        </>
      )}
    </Modal>
    </PopupKeysProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { zIndex: 0 },
  webScroll: { zIndex: 1 },
  webBackdrop: { zIndex: 0 },
  scrollCenter: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  // The card takes focus when the popup opens (web). It is not a control, so it shows no
  // focus ring: a zero-width solid outline replaces the browser's own.
  cardWrap: { width: '100%', zIndex: 1, outlineStyle: 'solid', outlineWidth: 0 },
});
