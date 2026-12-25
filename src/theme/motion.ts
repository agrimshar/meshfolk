// Motion durations and curves. tokens.json has none; these come from the design README
// ("Motion and haptics"), the TabBar README and meshfolk.css. Use these names, never a
// raw number of milliseconds in a component.
//
// Reduce Motion (useReducedMotion from @/theme): replace every move with a `reduced` fade,
// hold lines still, keep haptics. Lists: useListMotion(). Anything else that moves by one of
// these names: moveTiming().
import { Platform } from 'react-native';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadingTransition,
  LinearTransition,
  ReduceMotion,
  type WithTimingConfig,
} from 'react-native-reanimated';

import { useReducedMotion } from './reducedMotion';

export const durations = {
  /** Standard move, ease out: popups open and close, status changes. README: "Standard move: 240ms". */
  standard: 240,
  /** Tabs cross-fade. README: "Tabs cross-fade in 120ms". */
  tabCrossFade: 120,
  /** TabBar glide: icon up and shrink, label rises, pill grows. TabBar README: 360ms. */
  tabGlide: 360,
  /** TabBar fades (pill and label opacity). TabBar README: 200ms. */
  tabFade: 200,
  /** TabBar icon colour change. meshfolk.css .mf-tab transition: 240ms. */
  tabColor: 240,
  /** A screen that opens on a tab plays the glide once after this delay. meshfolk.css .mf-tab--on animation delay. */
  tabEnterDelay: 80,
  /** The page of a scanned code: the two highfive monsters slide in with a spring over about this long. */
  connected: 480,
  /** QR code cross-fade to a new code. QRFrame README. */
  qrCrossFade: 240,
  /** Network: an accent ring leaves You this often. */
  bloomPulse: 2500,
  /** Typing dots: one loop, and the stagger between dots. meshfolk.css .mf-typing. */
  typingLoop: 1200,
  typingStagger: 150,
  /** Typing bubble disappears this long after the other person stops. Bubble README. */
  typingTimeout: 5000,
  /** MicButton: one loop of the accent ring while the mic listens (fixes handoff F5; not in the design files). */
  micPulse: 1200,
  /** decided: a toast stays this long, then fades (handoff F7, F20, F22). */
  toast: 4000,
  /** A toast with an action (Undo) stays longer: it has to be read, decided and reached. */
  toastAction: 8000,
  /** Scan: the brackets move in 8px and turn accent when a code is read (F11). */
  scanRead: 150,
  /** Connected: the picture starts this long after the card starts to open (F12). */
  connectedDropDelay: 80,
  /** decided: the guided tour's cut-out and card glide to the next step (handoff F17: 250ms). */
  tourGlide: 250,
  /** Network: a thread between two people I introduced draws itself, once: slow enough to follow the pencil. */
  threadDraw: 900,
  /** It waits this long after the map and what stands on it have come, so it is seen from its start. */
  threadWait: 840,
  /** Network: a new person takes a place. Their thread draws itself, and the next one starts this much later. */
  placeThread: 700,
  placeStagger: 160,
  /** Two people get connected (TieScene): the thread leaves both faces, meets, and closes the knot, at one speed. */
  tie: 640,
  /** A row, card, chip or bubble joins a list: it fades in and rises 8px (web: fades in). A toast too. */
  listIn: 200,
  /** It leaves: it fades where it is. Quicker than arriving, so the list feels answered. */
  listOut: 160,
  /** The rest of the list closes up or makes room, a segment's thumb slides. */
  reflow: 240,
  /** A progress bar or ring moves to its new value. */
  progress: 480,
  /** Skeleton: nothing shows this long, so a fast load never blinks; then one slow pulse of this length, down and up. */
  skeletonDelay: 200,
  skeletonPulse: 1800,
  /** With Reduce Motion on, every move becomes a fade of this length. */
  reduced: 120,
} as const;

export const easings = {
  /** "ease out" for standard moves. */
  standard: Easing.out(Easing.cubic),
  /** cubic-bezier(0.2, 0, 0, 1): the TabBar glide. */
  emphasized: Easing.bezier(0.2, 0, 0, 1),
  /** CSS "ease": fades. */
  fade: Easing.bezier(0.25, 0.1, 0.25, 1),
  /** Countdown ring drains linearly. */
  linear: Easing.linear,
} as const;

/** Spring for a dragged bloom petal snapping home. NetworkGraph README. */
export const springs = {
  petal: { stiffness: 60, damping: 5 },
  /** Connected: the card springs from 0.92 to 1 (F12). About 8% overshoot. */
  popupPop: { duration: 420, dampingRatio: 0.62 },
  /** The highfive drops 24px into place (F12); the other face of a tie comes in, and both settle after the tug of the knot (TieScene). */
  highfiveDrop: { duration: 480, dampingRatio: 0.7 },
} as const;

/** How far a new item rises (space-2). */
const LIST_RISE = 8;

/**
 * Web: it fades in where it stands. Reanimated takes a view that enters with first values of its own
 * out of the page's flow for good (`position: absolute`, a moment after it arrived).
 */
const arriving =
  Platform.OS === 'web'
    ? FadeIn.duration(durations.listIn).easing(easings.fade)
    : FadeInDown.duration(durations.listIn)
        .easing(easings.standard)
        .withInitialValues({ transform: [{ translateY: LIST_RISE }] });

const moving = {
  entering: arriving.reduceMotion(ReduceMotion.Never),
  exiting: FadeOut.duration(durations.listOut).easing(easings.fade).reduceMotion(ReduceMotion.Never),
  layout: LinearTransition.duration(durations.reflow).easing(easings.standard).reduceMotion(ReduceMotion.Never),
};

const still = {
  entering: FadeIn.duration(durations.reduced).easing(easings.fade).reduceMotion(ReduceMotion.Never),
  exiting: FadeOut.duration(durations.reduced).easing(easings.fade).reduceMotion(ReduceMotion.Never),
  layout: FadingTransition.duration(durations.reduced).reduceMotion(ReduceMotion.Never),
};

/**
 * How an item joins, leaves and moves in a list. Spread it on an `Animated.View` with a key:
 * `<Animated.View key={id} {...useListMotion()}>`. Inside a list that is on screen from the
 * start, wrap the items in Reanimated's `<LayoutAnimationConfig skipEntering>`, so only what
 * arrives later moves.
 */
export function useListMotion() {
  return useReducedMotion() ? still : moving;
}

export type Move = 'listIn' | 'listOut' | 'reflow' | 'progress' | 'standard';

/** `withTiming(value, moveTiming('progress', reduced))`. When `reduced`, animate opacity only: put the new position in place and fade it in. */
export function moveTiming(move: Move, reduced: boolean): WithTimingConfig {
  return {
    duration: reduced ? durations.reduced : durations[move],
    easing: reduced ? easings.fade : easings.standard,
    reduceMotion: ReduceMotion.Never,
  };
}
