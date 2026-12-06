import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { Glass } from './Glass';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { Text } from './Text';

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
};

/**
 * The only overlay in the app (.mf-popup over .mf-scrim). No bottom sheets, no
 * full-screen modals. A `glass-strong` card centred on the screen, 16px in from each
 * edge, `radius-xl`, 24px padding, over a `scrim`. The screen behind stays visible.
 *
 * Opens and closes in 240ms (fade + 0.96 to 1 scale, ease out). With Reduce Motion: a
 * 120ms fade. Accessible: dialog role, focus kept inside (iOS accessibilityViewIsModal,
 * web aria-modal), the title is a header, the close button says "Close".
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
}: PopupProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const duration = reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard;
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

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
    if (mounted && visible) progress.set(withTiming(1, { duration, easing: theme.motion.easings.standard }));
  }, [mounted, visible, duration, progress, theme.motion.easings.standard]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: reduceMotion ? [] : [{ scale: 0.96 + 0.04 * progress.get() }],
  }));

  // Native: with the keyboard up, a tall popup (Report) no longer fits between the status bar
  // and the keyboard. It scrolls instead, and the keyboard brings its actions into view.
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (!mounted || Platform.OS === 'web') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollToEnd({ animated: true }));
    const hidden = Keyboard.addListener('keyboardDidHide', () => scroll.current?.scrollTo({ y: 0, animated: true }));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [mounted]);

  if (!mounted) return null;

  const close = () => {
    if (dismissable) onClose();
  };

  const card = (
    <Animated.View
      style={[styles.cardWrap, { maxWidth: theme.layout.phoneColumn - 2 * theme.space[4] }, cardStyle]}
      role="dialog"
      aria-modal
      aria-label={title}
      tabIndex={-1}
      accessibilityViewIsModal
    >
      <Glass strength="strong" float radius={theme.radius.xl} style={{ padding: theme.space[6] }}>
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
        {showClose ? (
          <IconButton
            icon={icons.close}
            variant="close"
            accessibilityLabel="Close"
            onPress={onClose}
            style={{ position: 'absolute', top: theme.space[3], right: theme.space[3] }}
          />
        ) : null}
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
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      {Platform.OS === 'web' ? (
        <KeyboardAvoidingView style={styles.fill}>
          {/* The card comes first so web focus lands on the dialog, not the scrim; zIndex keeps the scrim behind. */}
          <View style={[styles.center, { paddingHorizontal: theme.space[4] }]} pointerEvents="box-none">
            {card}
          </View>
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
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', zIndex: 1 },
  scrim: { zIndex: 0 },
  scrollCenter: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  // The card takes focus when the popup opens (web). It is not a control, so it shows no
  // focus ring: a zero-width solid outline replaces the browser's own.
  cardWrap: { width: '100%', outlineStyle: 'solid', outlineWidth: 0 },
});
