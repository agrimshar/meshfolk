// Every haptic in the app goes through this file (handoff F16; it replaces the design
// README's "nothing else vibrates"). Web has none: every call does nothing. Haptics stay
// on with Reduce Motion. Nothing buzzes on scrolling, typing or opening a popup.
//
// select   a tab switch (a tab that is not selected yet): TabBarItem
//          a segmented control change (Inbox, Appearance): SegmentedControl
//          a setting switched on or off: Switch, ListRow
// light    a filled (primary) Button press: Button (Continue, Accept, Vouch, Ask, Send to
//          Sam, Say hello, Save)
//          a message sent: chat sendText
//          a tap on your own face in the bloom: NetworkGraph MeNode (handoff F9)
//          a petal or your face released after a pull: NetworkGraph usePullGesture
//          already connected: one light tap when the small popup opens (meet connected.ts
//          showAlready)
//          the mic starts listening: useSpeechInput (handoff F5)
//          bump armed: a tap on Bump (meet useBump); and the end of a bump that found no
//          match ("No match this time", or "Too many bumps")
// success  a vouch sent, an intro accepted: hapticOutcome (inbox hooks)
//          the profile saved: sentence, picture, a tag added on Your profile (profile hooks)
//          a report sent: when report_user (and "Also block") succeed, as "Report sent"
//          shows (safety useReport, F6)
//          a new connection (both phones): success, then two light taps 90 ms apart, with
//          the chime (meet celebrate.ts, called by showConnected)
// heavy    the bump itself: the accelerometer sample that crosses the threshold, before any
//          network call, on each phone from its own sensor (meet useBump)
// warning  Block, Delete account, Leave chat confirmed (safety, profile, chat hooks)
//          Delete chat confirmed (chat useChat deleteChat, F14); Remove from network
//          confirmed (safety useRemoveConnection, F20); Block from a direct chat goes
//          through useBlock like a profile's
// none     the Vouch toggle on a candidate row (ToggleButton, F26), the outlined Asked
//          pill and the disabled "Ask again at 9:40" (AskButton, F24), Cancel request and
//          its ink confirm (RequestPopup, F25): none is a primary Button, and a cancel is
//          not an outcome in the F16 table
//
// An outcome plays when the server confirms it. If the screen waits for the answer (a
// spinner, then the popup closes), call success() or warning() in that success callback.
// If the screen moves on at once and the action can wait in the offline queue (Vouch,
// Accept), use hapticOutcome(): it plays only within OUTCOME_WINDOW_MS of the press.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { outcomeDelay } from './hapticTiming';

const enabled = Platform.OS !== 'web';

/** expo-haptics can reject (no vibrator, a setting off): nothing to tell the person. */
function play(run: () => Promise<void>): void {
  if (enabled) run().catch(() => {});
}

export const haptics = {
  select: () => play(() => Haptics.selectionAsync()),
  light: () => play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  heavy: () => play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  success: () => play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};

/**
 * Call at the press; call the returned function when the server confirms. It plays `kind`
 * OUTCOME_GAP_MS after the press at the earliest, and not at all after OUTCOME_WINDOW_MS.
 */
export function hapticOutcome(kind: 'success' | 'warning'): () => void {
  const pressedAt = Date.now();
  return () => {
    const delay = outcomeDelay(pressedAt, Date.now());
    if (delay === null) return;
    if (delay === 0) haptics[kind]();
    else setTimeout(haptics[kind], delay);
  };
}
