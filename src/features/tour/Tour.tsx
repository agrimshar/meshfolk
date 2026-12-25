import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useFrameInsets } from '@/components';
import { lastFocusOutsidePopup, restoreFocusAfterPopup, wrapTab } from '@/components/focusVisible';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { useTour, type TourModel } from './hooks';
import {
  HOLE_PAD,
  holeFor,
  inside,
  MEASURE_EVERY_MS,
  NO_TARGET_AFTER_MS,
  placeCard,
  revealDelta,
  scrimPath,
  tourKeyAction,
  type CardArea,
  type CardHeight,
  type CardPlace,
  type Rect,
} from './model';
import { getPassHole, measureTarget, measureView, scrollBy, scrollerState, setPassHole } from './targets';
import { TOUR_SENTENCE_ID, TourCard } from './TourCard';

const AnimatedPath = Animated.createAnimatedComponent(Path);

type ViewRef = ComponentRef<typeof View>;

/** Until the card has been laid out once: its height with a two-line sentence at 320px. */
const CARD_ESTIMATE: CardHeight = { all: 190, least: 140 };

/**
 * The guided tour (steps.ts), over the tabs and the tab bar. Mounted once, last
 * in app/(tabs)/_layout.tsx (after the TabList, so it draws above the tab bar). Not a
 * route and not a Modal: a Modal is its own window, and the cut-out must let a tap
 * through to the screen under it.
 *
 * - The scrim (colors.scrim) is one SVG path with a rounded cut-out (radius lg 24, the
 *   target plus 8px) and takes no touches. Four transparent bands around the cut-out
 *   take them, each with a tap gesture that does nothing: on Android a view with no
 *   gesture of its own would let the Network bloom's gestures under it fire.
 * - In the cut-out: a `pass` step leaves the target free (TourStage or, on web, a click
 *   listener sees the tap and moves on); a `catch` step lays a catcher there whose tap
 *   moves on instead of reaching the target.
 * - Targets (targets.ts) are measured with measureInWindow every MEASURE_EVERY_MS while
 *   the tour shows: after layout, on resize and rotation, with the keyboard, a scroll, or
 *   a target that mounts late. Meet scrolls so the target and the card fit, again only when
 *   the target moves in Meet's content (not when the person scrolls). Where both do not fit
 *   (large text) the card is as tall as the room beside its target, and its words scroll; in a
 *   window wider than high it stands beside the target (placeCard).
 *   No target after NO_TARGET_AFTER_MS: the card shows centred, no cut-out.
 * - Cut-out and card glide over durations.tourGlide (250ms, easings.standard); with Reduce
 *   Motion they jump. The tour fades in (standard 240ms; reduced 120ms), the scrim and the
 *   card each by itself, so the card's glass keeps its blur.
 * - Web keys (tourKeyAction): Enter Next, Escape Skip tour, Left Back, Right Next; Tab
 *   stays in the card. The tour hides while a popup is open. Android back: as Escape.
 * - Screen readers: web, the card is a dialog named by the title and described by the
 *   sentence, focused on each step; iOS, accessibilityViewIsModal; native, focus moves to
 *   the step's words on each step.
 */
export function Tour() {
  const tour = useTour();
  if (!tour.showing) return null;
  return <TourOverlay tour={tour} />;
}

/**
 * hole: in the overlay's coordinates, measured for `step` (null: not yet). origin: the overlay's top
 * left in the window (web: the phone column's).
 */
type Geometry = { hole: Rect | null; step: number | null; origin: { x: number; y: number } };

function TourOverlay({ tour }: { tour: TourModel }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const frame = useFrameInsets();
  const rootRef = useRef<ViewRef>(null);
  const cardRef = useRef<ViewRef>(null);
  const wordsRef = useRef<ViewRef>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [geometry, setGeometry] = useState<Geometry>({ hole: null, step: null, origin: { x: 0, y: 0 } });
  const [cardHeight, setCardHeight] = useState<CardHeight | null>(null);
  const cardHeightRef = useRef<CardHeight | null>(null);
  const actions = useRef(tour);
  useEffect(() => {
    actions.current = tour;
  });

  const tabBarTop = size.height - frame.bottom(theme.layout.tabBar.bottom) - theme.layout.tabBar.height;
  // Web: the scrim covers the whole window, not only the 480px phone column (as a popup's
  // does), and the card may stand beside the column; the cut-out moves by the column's place in the
  // window. Native: the overlay is the window.
  const win = useWindowDimensions();
  const web = Platform.OS === 'web';
  const { origin } = geometry;
  const area: CardArea = {
    top: insets.top + theme.space[2],
    bottom: size.height - insets.bottom - theme.space[2],
    tabBar: tabBarTop,
    left: (web ? -origin.x : 0) + frame.left + theme.space[4],
    right: (web ? win.width - origin.x : size.width) - frame.right - theme.space[4],
  };

  // ── Measure ───────────────────────────────────────────────────────────────────────────
  const measured = useRef<{ hole: Rect | null; origin: Rect | null }>({ hole: null, origin: null });
  const layout = useRef({ tabBarTop, area });
  useEffect(() => {
    layout.current = { tabBarTop, area };
  });
  const { stepIndex, onStepPath, targets, scroller, tap } = tour;
  /** Before the overlay knows its own size there is no tab bar to stay above, and no width for the words. */
  const laidOut = size.width > 0 && size.height > 0;
  useEffect(() => {
    if (!laidOut) return undefined;
    let alive = true;
    let busy = false;
    // Where the target sat in the scroll content, and the card's height, when Meet was last
    // scrolled for it. Scrolled again only when one changes (Meet's title grows once the
    // network has loaded), never because the person scrolled.
    let revealedFor = '';
    const startedAt = Date.now();
    const apply = (hole: Rect | null, origin: Rect) => {
      const before = measured.current.hole;
      const same =
        before === hole ||
        (before !== null &&
          hole !== null &&
          Math.abs(before.x - hole.x) < 0.5 &&
          Math.abs(before.y - hole.y) < 0.5 &&
          Math.abs(before.width - hole.width) < 0.5 &&
          Math.abs(before.height - hole.height) < 0.5);
      measured.current = { hole, origin };
      setPassHole(
        tap === 'pass' && hole ? { x: hole.x + origin.x, y: hole.y + origin.y, width: hole.width, height: hole.height } : null,
      );
      setGeometry((g) => {
        const moved = Math.abs(g.origin.x - origin.x) >= 0.5 || Math.abs(g.origin.y - origin.y) >= 0.5;
        if (same && g.step === stepIndex && !moved) return g;
        return { hole, step: stepIndex, origin: moved ? { x: origin.x, y: origin.y } : g.origin };
      });
    };
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const origin = await measureView(rootRef.current);
        if (!alive || !origin) return;
        const target = onStepPath ? await measureTarget(targets) : null;
        if (!alive) return;
        if (!target) {
          // Hold the last cut-out while the next tab and its target appear.
          setPassHole(null);
          if (Date.now() - startedAt >= NO_TARGET_AFTER_MS) apply(null, origin);
          return;
        }
        const { tabBarTop: bandBottom, area: cardArea } = layout.current;
        const local = { ...target, x: target.x - origin.x, y: target.y - origin.y };
        if (scroller) {
          const card = cardHeightRef.current;
          if (!card) return; // the card's size decides how far to scroll
          const state = await scrollerState(scroller);
          const whole = holeFor(local, HOLE_PAD, { top: -Infinity, bottom: Infinity });
          if (!alive) return;
          if (state && whole) {
            const { box, offset, max } = state;
            const key = `${Math.round(local.y + offset)}:${card.all}`;
            if (key !== revealedFor) {
              revealedFor = key;
              const view = { top: box.y - origin.y, bottom: Math.min(box.y - origin.y + box.height, bandBottom) };
              const delta = revealDelta(whole, card, cardArea, view, { min: -offset, max: max - offset });
              if (delta !== 0 && (await scrollBy(scroller, delta))) return; // measure again next tick
            }
          }
        }
        apply(holeFor(local, HOLE_PAD, { top: 0, bottom: bandBottom }), origin);
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), MEASURE_EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      setPassHole(null);
    };
  }, [laidOut, stepIndex, onStepPath, targets, scroller, tap]);

  // ── Place and animate ─────────────────────────────────────────────────────────────────
  const hx = useSharedValue(0);
  const hy = useSharedValue(0);
  const hw = useSharedValue(0);
  const hh = useSharedValue(0);
  const cardTop = useSharedValue(0);
  const cardLeft = useSharedValue(0);
  const opacity = useSharedValue(0);
  const placedOnce = useRef(false);

  const { hole } = geometry;
  // The next step's words are here before its target is measured: the card moves once, for both.
  const ready = geometry.step === stepIndex;
  const place: CardPlace = laidOut ? placeCard(hole, cardHeight ?? CARD_ESTIMATE, area) : { top: 0, side: 'centre' };
  // Beside its target the card has a place and a width of its own; else the column's, less 16px a side.
  const across = Math.max(0, size.width - frame.left - frame.right - 2 * theme.space[4]);
  const width = place.width ?? Math.min(across, theme.layout.phoneColumn);
  const left = place.left ?? frame.left + theme.space[4] + (across - width) / 2;
  const { top } = place;
  useEffect(() => {
    if (!ready || !laidOut) return;
    const { durations, easings } = theme.motion;
    const glide = !reduceMotion && placedOnce.current;
    const to = (v: SharedValue<number>, value: number) =>
      v.set(glide ? withTiming(value, { duration: durations.tourGlide, easing: easings.standard }) : value);
    if (hole) {
      to(hx, hole.x);
      to(hy, hole.y);
      to(hw, hole.width);
      to(hh, hole.height);
    } else {
      // No target: the cut-out closes into its own centre.
      to(hx, hx.get() + hw.get() / 2 || size.width / 2);
      to(hy, hy.get() + hh.get() / 2 || size.height / 2);
      to(hw, 0);
      to(hh, 0);
    }
    to(cardTop, top);
    to(cardLeft, left);
    if (!placedOnce.current) {
      placedOnce.current = true;
      opacity.set(withTiming(1, { duration: reduceMotion ? durations.reduced : durations.standard, easing: easings.fade }));
    }
    // The theme's motion and the shared values never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hole, ready, laidOut, top, left, size.width, size.height, reduceMotion]);

  // Fixed like the scrim: a card beside the column would make the column scroll sideways to it.
  const scrim = web ? { width: win.width, height: win.height, ox: origin.x, oy: origin.y } : { ...size, ox: 0, oy: 0 };
  const scrimProps = useAnimatedProps(() => ({
    d: scrimPath(scrim.width, scrim.height, hx.get() + scrim.ox, hy.get() + scrim.oy, hw.get(), hh.get(), theme.radius.lg),
  }));
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const cardStyle = useAnimatedStyle(() => ({ top: cardTop.get() + scrim.oy, left: cardLeft.get() + scrim.ox }));
  const topBand = useAnimatedStyle(() => ({ top: 0, left: 0, right: 0, height: Math.max(0, hy.get()) }));
  const bottomBand = useAnimatedStyle(() => ({ top: hy.get() + hh.get(), left: 0, right: 0, bottom: 0 }));
  const leftBand = useAnimatedStyle(() => ({ top: hy.get(), height: hh.get(), left: 0, width: Math.max(0, hx.get()) }));
  const rightBand = useAnimatedStyle(() => ({ top: hy.get(), height: hh.get(), left: hx.get() + hw.get(), right: 0 }));
  const catcherStyle = useAnimatedStyle(() => ({ top: hy.get(), left: hx.get(), width: hw.get(), height: hh.get() }));

  // ── Keys, focus, back, screen readers ─────────────────────────────────────────────────
  useWebKeys(cardRef, actions);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      actions.current.skip();
      return true;
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    // A keyboard left up (onboarding's last field) would cover the card.
    if (Platform.OS !== 'web') Keyboard.dismiss();
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const card = cardRef.current as unknown as HTMLElement | null;
      card?.focus({ preventScroll: true });
      return undefined;
    }
    const timer = setTimeout(() => {
      if (wordsRef.current) AccessibilityInfo.sendAccessibilityEvent(wordsRef.current, 'focus');
    }, theme.motion.durations.standard);
    return () => clearTimeout(timer);
  }, [stepIndex, theme.motion.durations.standard]);

  const onRootLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
  };
  const onCardHeight = (height: CardHeight) => {
    cardHeightRef.current = height;
    setCardHeight((h) => (h?.all === height.all && h.least === height.least ? h : height));
  };

  const webDialog =
    Platform.OS === 'web'
      ? ({ role: 'dialog', 'aria-modal': true, 'aria-label': tour.title, 'aria-describedby': TOUR_SENTENCE_ID, tabIndex: -1 } as object)
      : {};

  return (
    <Animated.View
      ref={rootRef}
      testID="tour"
      collapsable={false}
      pointerEvents="box-none"
      accessibilityViewIsModal
      onLayout={onRootLayout}
      style={StyleSheet.absoluteFill}
    >
      {laidOut ? (
        <Animated.View pointerEvents="none" style={[web ? WEB_FIXED : StyleSheet.absoluteFill, fade]}>
          <Svg width={scrim.width} height={scrim.height}>
            <AnimatedPath animatedProps={scrimProps} fill={theme.colors.scrim} fillRule="evenodd" />
          </Svg>
        </Animated.View>
      ) : null}
      <Band style={topBand} />
      <Band style={bottomBand} />
      <Band style={leftBand} />
      <Band style={rightBand} />
      {tap === 'catch' && hole ? <Catcher style={catcherStyle} onTap={tour.next} /> : <Catcher style={catcherStyle} off />}
      <Animated.View
        ref={cardRef}
        testID="tour-card"
        {...webDialog}
        // Until it stands at its place it cannot be seen, so it takes no press either.
        pointerEvents={geometry.step === null ? 'none' : 'auto'}
        style={[web ? WEB_FIXED : styles.abs, { width }, cardStyle]}
      >
        {laidOut ? (
          <TourCard
            count={tour.count}
            title={tour.title}
            sentence={tour.sentence}
            nextLabel={tour.nextLabel}
            backLabel={tour.backLabel}
            skipLabel={tour.skipLabel}
            fade={opacity}
            onNext={tour.next}
            onBack={tour.back}
            onSkip={tour.skip}
            wordsRef={wordsRef}
            height={place.height ?? null}
            onHeight={onCardHeight}
          />
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

/** A transparent part of the scrim that takes touches and does nothing with them. */
function Band({ style }: { style: ReturnType<typeof useAnimatedStyle> }) {
  const tap = useTapGesture({});
  return (
    <Animated.View style={[styles.abs, style]}>
      <GestureDetector gesture={tap}>
        <View style={StyleSheet.absoluteFill} />
      </GestureDetector>
    </Animated.View>
  );
}

/** Over the cut-out on a `catch` step: a tap moves the tour on and does not reach the target. */
function Catcher({ style, onTap, off }: { style: ReturnType<typeof useAnimatedStyle>; onTap?: () => void; off?: boolean }) {
  const tap = useTapGesture({ runOnJS: true, onActivate: () => onTap?.() });
  return (
    <Animated.View style={[styles.abs, style]} pointerEvents={off ? 'none' : 'auto'} testID={off ? undefined : 'tour-catcher'}>
      <GestureDetector gesture={tap}>
        <View style={StyleSheet.absoluteFill} />
      </GestureDetector>
    </Animated.View>
  );
}

/**
 * Web: the tour's keys, focus kept in the card, and a click in a `pass` cut-out. The key
 * listener sits on window in the capture phase, so it runs before Network's own document
 * listeners (`/`, Cmd+K, Escape). A popup over the tour (its card is another
 * [aria-modal]) keeps its own keys and focus.
 */
function useWebKeys(cardRef: RefObject<ViewRef | null>, actions: RefObject<TourModel>) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const card = () => cardRef.current as unknown as HTMLElement | null;
    const popupOver = () => Array.from(document.querySelectorAll('[aria-modal="true"]')).some((el) => el !== card());
    const opener = lastFocusOutsidePopup();

    const onKey = (e: KeyboardEvent) => {
      const el = card();
      if (!el || popupOver()) return;
      if (e.key === 'Tab') {
        if (!el.contains(document.activeElement)) {
          el.focus({ preventScroll: true });
          e.preventDefault();
        } else if (wrapTab(el, e.shiftKey)) e.preventDefault();
        return;
      }
      const active = document.activeElement;
      const onControl = active instanceof HTMLElement && active !== el && el.contains(active);
      const action = tourKeyAction(e, onControl);
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      if (action === 'next') actions.current.next();
      else if (action === 'back') actions.current.back();
      else if (action === 'skip') actions.current.skip();
    };
    const onFocusIn = (e: FocusEvent) => {
      const el = card();
      if (!el || popupOver()) return;
      if (e.target instanceof Node && !el.contains(e.target)) el.focus({ preventScroll: true });
    };
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return; // a key press, not a pointer
      // The card can lie over the cut-out (large text, or its first moment): its own buttons count once.
      if (e.target instanceof Node && card()?.contains(e.target)) return;
      if (inside(getPassHole(), e.clientX, e.clientY)) actions.current.next();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('click', onClick, true);
      setTimeout(() => restoreFocusAfterPopup(opener), 0);
    };
  }, [cardRef, actions]);
}

/** react-native-web passes `fixed` through; React Native's types do not list it. */
const WEB_FIXED = { position: 'fixed', left: 0, top: 0 } as unknown as ViewStyle;

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
