import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type KeyDownEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isSendEnter } from '@/lib/keys';
import { useReducedMotion, useTheme } from '@/theme';

import { focusInto, lastFocusOutsidePopup, restoreFocusAfterPopup, wrapTab } from './focusVisible';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { heading } from './heading';
import { icons } from './icons';
import { useCountsAsPopup, useOwnScreenInFront, usePopupsHeld } from './openPopups';
import { footerIsPinned } from './popupFit';
import { keepScrim, scrimIsUp } from './popupHandover';
import { PopupKeysProvider, usePopupKeysRegistry } from './popupKeys';
import { StatusText } from './StatusText';
import { Text } from './Text';
import { useWebKeyboardInset, useWebKeyboardScrollToEnd } from './useWebKeyboardInset';

export type PopupProps = {
  /** Shown or not. The popup plays its 240ms exit before it unmounts. */
  visible: boolean;
  /** Close without acting: the close button, a tap on the scrim, Android back, web Escape, the VoiceOver escape gesture. */
  onClose: () => void;
  /** Serif title (.mf-popup__title). A question for a confirm ("Ignore this introduction?"). */
  title?: string;
  /** What a screen reader calls a popup with no `title`: its first line. */
  accessibilityLabel?: string;
  /** md: popupTitle, 24/30 (.mf-popup__title). lg: screenTitle, 28/34, used by "Ask Sam" and "You're connected with Priya". @default 'md' */
  titleSize?: 'md' | 'lg';
  /**
   * One or two sentences under the title (.mf-popup__body: 16/24, on-surface-variant,
   * 8px above, 24px below). A screen reader reads it with the title. Omit it and put text in
   * `children` when a frame uses different spacing (Ask, Connected: 6px above, 0 below).
   */
  body?: string;
  /** Above the title: the Ask chain, the Connected highfive figure. */
  header?: ReactNode;
  /** Between the body and the actions: fields, chips, menus, choices. Carry the frame's margins yourself. */
  children?: ReactNode;
  /** What went wrong with the action, right above it, announced. It stays in view while the text scrolls. */
  error?: string | null;
  /** Stacked buttons (.mf-popup__actions: column, 8px gap). The action first, then the way out as a text button. */
  actions?: ReactNode;
  /** Show the close button (top right, 48px, "Close"). @default true */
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
   * key. When it changes while open, focus goes back to the start (the control that had it is
   * gone): the title on a phone, the card on the web, so Enter presses the new filled button.
   */
  focusKey?: string;
  /**
   * Turns true when something opened at the end of `children` (the month of Take a break): the
   * inside scrolls down to it, so it is seen where the popup is too tall for the window.
   */
  showEnd?: boolean;
};

/**
 * The only overlay in the app (.mf-popup over .mf-scrim). No bottom sheets, no
 * full-screen modals. A `glass-strong` card centred on the screen, 16px in from each
 * edge, `radius-xl`, 24px padding, over a `scrim`. The screen behind stays visible.
 *
 * Opens and closes in 240ms (fade + 0.96 to 1 scale, ease out). Connected opens with
 * `entrance="celebrate"` (fix F12). With Reduce Motion: a 120ms fade. A popup that opens another
 * (usePopupSwitch) hands it the scrim, so the page behind does not flash bright.
 *
 * Too tall for the window (large text, a small phone, a keyboard up): the header, title, body
 * and `children` scroll inside the card, and the actions stay where they are, in reach. When the
 * actions themselves leave no room to read, they scroll with the rest. There is only ever one thing
 * that scrolls. A hairline means there is more: over the actions, or over an arrow at the foot of a
 * card without actions, until its end is reached; and, once scrolled, under the close button, whose
 * strip nothing shows through.
 *
 * Screen readers: a dialog named by its title and described by its `body`. On a phone, focus
 * moves to the title once the card has arrived; it stays inside the popup, and the VoiceOver
 * escape gesture closes it. The title is a header; the close button says "Close".
 *
 * On-screen keyboard: the card sits in what is left above it. When the keyboard comes up the
 * inside scrolls to its end, then back to the focused field if that hid it. Web: also each time
 * the inside grows while the keyboard is up (the Ask draft appears). Native:
 * KeyboardAvoidingView, on Android too: its window draws under the keyboard. Web (iOS Safari, where the keyboard and Safari's bars do not shrink the
 * window): the room for the card ends where they begin (useWebKeyboardInset); the scrim still
 * covers the whole window.
 *
 * Keyboard (web), nothing to wire: focus moves onto the card when it opens; Tab and
 * Shift+Tab stay inside (Close comes first, as drawn); Escape closes (react-native-web,
 * honours `dismissable`); Enter while the card itself has focus presses the popup's
 * `primary` Button (with none, Enter does nothing, so a danger or ink confirm never fires from
 * a stray Enter); a single-line Field with no onSubmitEditing does the same. When it
 * closes, focus returns to what opened it, or to the top of the new screen if that is gone.
 *
 * Where popups live: in the screen that owns them, as components under
 * src/features/<feature>/popups/. The screen keeps which popup is open in state and
 * renders `<XPopup visible={open === 'x'} onClose={() => setOpen(null)} />`.
 * Popups are not routes. To navigate from a popup, call onClose() first, then
 * router.push(): navigation never happens under an open popup. Where one comes from outside (a
 * tapped notification, an opened link), the popup leaves with its screen and comes back with it.
 *
 * @example
 * <Popup visible={open} onClose={close} title="That code has expired"
 *   body="Codes change every minute. Ask them to open Meet again, then scan the new one."
 *   actions={<Button label="Scan again" block onPress={scanAgain} />} />
 */
export function Popup({
  visible: wanted,
  onClose,
  title,
  accessibilityLabel,
  titleSize = 'md',
  body,
  header,
  children,
  error,
  actions,
  showClose = true,
  dismissable = true,
  entrance = 'standard',
  focusKey,
  showEnd = false,
}: PopupProps) {
  const held = usePopupsHeld();
  const inFront = useOwnScreenInFront();
  const visible = wanted && inFront && !held;
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const duration = reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard;
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  // The page behind may be dimmed already, by the popup this one takes the place of.
  const [takesOver] = useState(scrimIsUp);
  const dim = useSharedValue(takesOver ? 1 : 0);
  const pop = useSharedValue(1);
  const keys = usePopupKeysRegistry();
  const bodyId = useId();
  const cardRef = useRef<ViewRef>(null);
  const startRef = useRef<ViewRef>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const fit = usePopupFit();

  // Mount on open (during render, so the first frame already has the popup); on close,
  // play the exit, then unmount.
  if (visible && !mounted) setMounted(true);
  useCountsAsPopup(mounted);
  useEffect(() => {
    if (visible) return undefined;
    const leave = withTiming(0, { duration, easing: theme.motion.easings.standard });
    progress.set(leave);
    // The next popup waits: the scrim stays until that one stands in its place, which unmounts this one.
    if (keepScrim()) return undefined;
    dim.set(leave);
    const t = setTimeout(() => setMounted(false), duration);
    return () => clearTimeout(t);
  }, [visible, duration, progress, dim, theme.motion.easings.standard]);

  useEffect(() => {
    if (!(mounted && visible)) return;
    progress.set(withTiming(1, { duration, easing: theme.motion.easings.standard }));
    dim.set(withTiming(1, { duration, easing: theme.motion.easings.standard }));
    // Brought back while it was leaving: what had the focus may be gone.
    if (Platform.OS === 'web') focusInto(element(cardRef.current));
    if (entrance === 'celebrate' && !reduceMotion) {
      pop.set(withSequence(withTiming(0, { duration: 0 }), withSpring(1, theme.motion.springs.popupPop)));
    }
  }, [mounted, visible, duration, progress, dim, pop, entrance, reduceMotion, theme.motion]);

  const fade = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const scrimFade = useAnimatedStyle(() => ({ opacity: dim.get() }));
  // Only the scale is on the card: the glass and what is on it fade side by side (Glass, `fade`).
  const cardScale = useAnimatedStyle(() => {
    const scale = entrance === 'celebrate' && visible ? 0.92 + 0.08 * pop.get() : 0.96 + 0.04 * progress.get();
    return { transform: reduceMotion ? [] : [{ scale }] };
  });

  const insets = useSafeAreaInsets();
  const webKeyboard = useWebKeyboardInset();
  const keepEnd = useWebKeyboardScrollToEnd(scroll);
  /** Set until the inside has its new height. */
  const endWanted = useRef(false);
  useEffect(() => {
    endWanted.current = showEnd;
  }, [showEnd]);
  useEffect(() => {
    if (!mounted || Platform.OS === 'web') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollToEnd({ animated: true }));
    const hidden = Keyboard.addListener('keyboardDidHide', () => scroll.current?.scrollTo({ y: 0, animated: true }));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [mounted]);

  // Phones: once the card has arrived, and again when it changes in place, the screen reader
  // starts at the title. Before that VoiceOver would still be on what opened it.
  useEffect(() => {
    if (!mounted || !visible || Platform.OS === 'web') return undefined;
    const timer = setTimeout(() => {
      if (startRef.current) AccessibilityInfo.sendAccessibilityEvent(startRef.current, 'focus');
    }, duration);
    return () => clearTimeout(timer);
  }, [mounted, visible, duration, focusKey]);

  // Phones: more than fits shows its scroll bar for a moment, next to the hairline.
  useEffect(() => {
    if (!visible || !fit.overflows || Platform.OS === 'web') return undefined;
    const timer = setTimeout(() => scroll.current?.flashScrollIndicators(), duration);
    return () => clearTimeout(timer);
  }, [visible, fit.overflows, duration, scroll]);

  // Web keyboard: when the popup opens, focus goes onto the card (or stays on an autoFocus
  // field inside it); when it closes, back to what opened it (focusVisible.ts). This runs
  // before react-native-web records what to restore, so its own restore has nothing to do.
  useLayoutEffect(() => {
    if (!mounted || Platform.OS !== 'web') return undefined;
    const opener = lastFocusOutsidePopup();
    const card = element(cardRef.current);
    const release = onlyDialog(card);
    focusInto(card);
    return () => {
      release();
      setTimeout(() => restoreFocusAfterPopup(opener), 0);
    };
  }, [mounted]);

  // A popup that changed in place (focusKey): focus back onto the card. focusInto does
  // nothing while focus is still inside it.
  useEffect(() => {
    if (!mounted || focusKey === undefined || Platform.OS !== 'web') return;
    focusInto(element(cardRef.current));
    // Only a change of state moves focus; opening is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  // Web: react-native-web shows a Modal in an effect after its first paint. The one that takes over
  // is shown before it: React runs the effects at once when a layout effect sets a state.
  const [, showNow] = useState(false);
  useLayoutEffect(() => {
    // The second render is the point: it pulls the Modal's effect before the paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (takesOver && Platform.OS === 'web') showNow(true);
  }, [takesOver]);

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

  const name = title ?? accessibilityLabel;
  const pad = theme.space[6];

  const footer =
    actions || error ? (
      <View
        onLayout={fit.onFooterLayout}
        style={[
          styles.footer,
          { paddingHorizontal: fit.pinned ? pad : 0, paddingBottom: fit.pinned ? pad : 0 },
          fit.pinned && fit.overflows
            ? { paddingTop: theme.space[3], borderTopWidth: theme.stroke.hairline, borderTopColor: theme.colors.outline }
            : null,
        ]}
      >
        <StatusText tone="danger" style={{ marginBottom: theme.space[4] }}>
          {error}
        </StatusText>
        {actions ? <View style={{ gap: theme.space[2] }}>{actions}</View> : null}
      </View>
    ) : null;
  const pinnedFooter = fit.pinned ? footer : null;

  const card = (
    <Animated.View
      style={[styles.card, { maxWidth: theme.layout.phoneColumn - 2 * theme.space[4] }, cardScale]}
      role="dialog"
      aria-modal
      aria-label={name}
      {...describedBy(body ? bodyId : undefined)}
      tabIndex={-1}
      accessibilityViewIsModal
      onAccessibilityEscape={close}
      ref={cardRef}
      onKeyDownCapture={Platform.OS === 'web' ? onCardKeyDown : undefined}
    >
      <Glass strength="strong" float radius={theme.radius.xl} fade={progress} style={styles.shrink}>
        <Animated.View style={[styles.shrink, fade]}>
          {/* First in the card, so it is the first Tab stop, as the frames draw it (mf-popup__close first). zIndex keeps it over what scrolls. */}
          {showClose ? (
            <IconButton
              icon={icons.close}
              variant="close"
              accessibilityLabel="Close"
              onPress={onClose}
              style={{
                position: 'absolute',
                top: theme.space[2],
                right: theme.space[2],
                zIndex: 2,
              }}
            />
          ) : null}
          {showClose && fit.overflows && fit.scrolled ? <Edge at="top" /> : null}
          <ScrollView
            ref={scroll}
            onLayout={fit.onViewportLayout}
            onContentSizeChange={(_, height) => {
              fit.onContentHeight(height);
              keepEnd();
              if (endWanted.current) scroll.current?.scrollToEnd({ animated: !reduceMotion });
              endWanted.current = false;
            }}
            onScroll={fit.onScroll}
            scrollEventThrottle={32}
            style={[styles.scroller, fit.overflows ? scrollRoom : styles.unclipped]}
            contentContainerStyle={{ padding: pad, paddingBottom: pinnedFooter ? 0 : pad }}
            alwaysBounceVertical={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={Platform.OS !== 'web'}
            // Web: arrow keys scroll what has focus, and some popups have nothing else in here that takes it.
            {...(Platform.OS === 'web' && fit.overflows ? { tabIndex: 0 as const, role: 'group' as const, 'aria-label': name } : null)}
          >
            {header}
            {title ? (
              <View
                ref={startRef}
                accessible
                accessibilityLabel={title}
                {...heading(2)}
                // Clear of the X, which stands beside the header when there is one.
                style={{ paddingRight: header ? 0 : theme.space[8] }}
              >
                <Text variant={titleSize === 'lg' ? 'screenTitle' : 'popupTitle'}>{title}</Text>
              </View>
            ) : null}
            {body ? (
              <Text
                nativeID={bodyId}
                variant="body"
                color="onSurfaceVariant"
                style={{ marginTop: theme.space[2], marginBottom: theme.space[6] }}
              >
                {body}
              </Text>
            ) : null}
            {children}
            {fit.pinned ? null : footer}
          </ScrollView>
          {pinnedFooter ?? (fit.overflows && !fit.atEnd ? <Edge at="bottom" /> : null)}
        </Animated.View>
      </Glass>
    </Animated.View>
  );

  const scrim = (
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: theme.colors.scrim }, scrimFade]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessible={false}
        importantForAccessibility="no"
        tabIndex={-1}
      />
    </Animated.View>
  );

  // Where the card sits: the window, less the bars and the keyboard. Taps beside the card reach the scrim.
  const room = (
    <View
      pointerEvents="box-none"
      onLayout={fit.onRoomLayout}
      style={[styles.room, { paddingHorizontal: theme.space[4], paddingVertical: theme.space[2] }]}
    >
      {card}
    </View>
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
          <View style={[styles.fill, webKeyboard > 0 ? { paddingBottom: webKeyboard } : null]}>
            {/* The card comes first so web focus lands on the dialog, not the scrim; zIndex keeps the scrim
                behind. With a keyboard up the padding ends the room at the keyboard; the scrim (absolute)
                still fills the window. */}
            {room}
            {scrim}
          </View>
        ) : (
          <>
            {scrim}
            {/* Centred between the status bar and the home indicator, or the keyboard when it is up. */}
            <View style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom }]} pointerEvents="box-none">
              <KeyboardAvoidingView
                behavior="padding"
                style={styles.fill}
                pointerEvents="box-none"
              >
                {room}
              </KeyboardAvoidingView>
            </View>
          </>
        )}
      </Modal>
    </PopupKeysProvider>
  );
}

/** How tall the strips are that what scrolls goes under: the close button with its margin, the arrow. */
const EDGE = { top: 56, bottom: 28 } as const;

/** Web: a control that takes the focus is scrolled clear of both. React Native has no such style. */
const scrollRoom = (Platform.OS === 'web' ? { scrollPaddingTop: EDGE.top, scrollPaddingBottom: EDGE.bottom } : null) as ViewStyle | null;

/** The end of the card that what scrolls goes under: at the top once it has moved, at the foot until its end. */
function Edge({ at }: { at: 'top' | 'bottom' }) {
  const { colors, glass, radius, stroke } = useTheme();
  const top = at === 'top';
  return (
    <View
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.edge,
        { height: EDGE[at], backgroundColor: glass.flat.strong, borderColor: colors.outline },
        top
          ? { top: 0, borderBottomWidth: stroke.hairline, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }
          : { bottom: 0, borderTopWidth: stroke.hairline, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
      ]}
    >
      {top ? null : <Icon icon={icons.moreBelow} size="sm" color="onSurfaceVariant" />}
    </View>
  );
}

/**
 * How the card fits its room. `overflows`: what is in it is taller than what shows, so it
 * scrolls. `pinned`: the footer stays put below what scrolls (popupFit.ts). `scrolled` and `atEnd`:
 * is there more above, and nothing more below.
 */
function usePopupFit() {
  const theme = useTheme();
  const [room, setRoom] = useState(0);
  const [footer, setFooter] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const heightOf = (e: LayoutChangeEvent) => Math.round(e.nativeEvent.layout.height);
  return {
    overflows: viewport > 0 && content > viewport + 1,
    pinned: footerIsPinned(room - 2 * theme.space[2], footer),
    scrolled,
    atEnd,
    onScroll: ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
      setScrolled(contentOffset.y > 1);
      setAtEnd(contentOffset.y + layoutMeasurement.height >= contentSize.height - 1);
    },
    onRoomLayout: (e: LayoutChangeEvent) => setRoom(heightOf(e)),
    onFooterLayout: (e: LayoutChangeEvent) => setFooter(heightOf(e)),
    onViewportLayout: (e: LayoutChangeEvent) => setViewport(heightOf(e)),
    onContentHeight: (height: number) => setContent(Math.round(height)),
  };
}

type ViewRef = ComponentRef<typeof View>;

/** Web: a View is its element. */
function element(view: ViewRef | null): HTMLElement | null {
  return view as unknown as HTMLElement | null;
}

/**
 * Web: react-native-web's Modal is a dialog too, with no name, around ours. A screen reader
 * would enter two. The outer one keeps its box and loses its role, each time it is given back
 * (it is after it opens, and when a popup over it closes).
 */
function onlyDialog(card: HTMLElement | null): () => void {
  const outer = card?.parentElement?.closest('[aria-modal]');
  if (!outer) return () => {};
  const strip = () => {
    if (outer.getAttribute('role') === 'dialog') outer.setAttribute('role', 'presentation');
    if (outer.hasAttribute('aria-modal')) outer.removeAttribute('aria-modal');
  };
  strip();
  const watcher = new MutationObserver(strip);
  watcher.observe(outer, { attributes: true, attributeFilter: ['role', 'aria-modal'] });
  return () => watcher.disconnect();
}

/** Web only: React Native's types do not know it. On a phone the title has focus and the body comes next. */
const describedBy = (id: string | undefined): object => (Platform.OS === 'web' && id ? { 'aria-describedby': id } : {});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { zIndex: 0 },
  room: { flex: 1, justifyContent: 'center', alignItems: 'center', zIndex: 1 },
  // Everything from the card down to the scroller may shrink, so a tall card stops at the room's edges.
  shrink: { flexShrink: 1 },
  // The card takes focus when the popup opens (web). It is not a control, so it shows no
  // focus ring: a zero-width solid outline replaces the browser's own.
  card: { width: '100%', flexShrink: 1, outlineStyle: 'solid', outlineWidth: 0 },
  scroller: { flexGrow: 0, flexShrink: 1 },
  // While nothing scrolls nothing is cut: the Connected confetti and focus rings may pass the edge.
  unclipped: { overflow: 'visible' },
  footer: { flexShrink: 0 },
  edge: { position: 'absolute', left: 0, right: 0, zIndex: 1, alignItems: 'center', justifyContent: 'center' },
});
