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
} as const;
