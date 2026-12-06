// Motion durations and curves. tokens.json has none; these come from the design README
// ("Motion and haptics"), the TabBar README and meshfolk.css. Use these names, never a
// raw number of milliseconds in a component.
//
// Reduce Motion (useReducedMotion from react-native-reanimated): replace every move with
// a `reduced` fade, hold lines still, keep haptics.
import { Easing } from 'react-native-reanimated';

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
  /** Connected: the two highfive monsters slide in with a spring over about this long. */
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
  /** Scan: the brackets move in 8px and turn accent when a code is read (F11). */
  scanRead: 150,
  /** Connected: the highfive drops in, and the confetti bursts, this long after the card starts to open (F12). */
  connectedDropDelay: 80,
  /** Connected: each confetti piece flies this long, then the confetti unmounts (F12). */
  confetti: 1600,
  /** Connected: the gap after the success haptic before each of the two light taps (F12). */
  celebrateTapGap: 90,
  /** decided: the guided tour's cut-out and card glide to the next step (handoff F17: 250ms). */
  tourGlide: 250,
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
  /** Connected: the highfive drops 24px into place (F12). */
  highfiveDrop: { duration: 480, dampingRatio: 0.7 },
} as const;
