import { useEffect, useLayoutEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useReducedMotion, useTheme } from '@/theme';

import { awaitHandover } from './popupHandover';

/** iOS: extra wait after Popup's exit, so its Modal is gone before the next popup mounts. */
const HANDOVER_SLACK_MS = Platform.OS === 'ios' ? 60 : 0;

export type PopupSwitch<T> = {
  /** The popup to render now (null: render none). It stays set while its exit plays. */
  mounted: T | null;
  /** Pass to that popup's `visible`. */
  visible: boolean;
};

/**
 * Turns "which popup the screen wants open" into "which popup to mount, and whether it is
 * visible". Every screen with more than one popup, or with a popup that holds its own
 * state (a field, a choice), renders its popups through this.
 *
 * - `open` goes from null to A: A mounts and shows.
 * - `open` goes back to null: A hides at once and stays mounted for Popup's exit
 *   (`durations.standard`, or `reduced` with Reduce Motion), then unmounts. The next time it opens it is a new
 *   component, so a draft typed last time is gone.
 * - `open` goes from A to B (a menu that opens Report): A exits first, then B mounts.
 *   One popup at a time: iOS cannot present a second modal while the first is leaving. Elsewhere
 *   the page behind stays dimmed in between (popupHandover.ts).
 *
 * `keyOf` names a popup. Two values with the same key are the same popup (its props may
 * change while it is open). The default suits string unions ('menu' | 'report'); give a
 * function when `open` is an object, for example `(p) => `${p.kind}:${p.requestId}``.
 *
 * @example
 * const { mounted, visible } = usePopupSwitch(m.popup);
 * return (
 *   <>
 *     {mounted === 'menu' ? <MenuPopup visible={visible} onClose={m.closePopup} /> : null}
 *     {mounted === 'report' ? <ReportPopup visible={visible} onClose={m.closePopup} /> : null}
 *   </>
 * );
 */
export function usePopupSwitch<T>(open: T | null, keyOf: (popup: T) => string = String): PopupSwitch<T> {
  const theme = useTheme();
  const { reduced, standard } = theme.motion.durations;
  const exit = (useReducedMotion() ? reduced : standard) + HANDOVER_SLACK_MS;
  const [state, setState] = useState<PopupSwitch<T>>({ mounted: open, visible: open !== null });

  const same = open !== null && state.mounted !== null && keyOf(open) === keyOf(state.mounted);

  // State derived from `open`, adjusted while rendering (no effect needed, no extra paint).
  if (state.mounted === null && open !== null) {
    // Nothing on screen: mount what is wanted.
    setState({ mounted: open, visible: true });
  } else if (same && !state.visible) {
    // Asked for again while it was leaving: bring it back.
    setState({ mounted: state.mounted, visible: true });
  } else if (state.mounted !== null && !same && state.visible) {
    // Closed, or another popup is wanted: start this one's exit.
    setState({ mounted: state.mounted, visible: false });
  }

  // After the exit, unmount. If another popup is wanted, the next render mounts it.
  const leaving = state.mounted !== null && !state.visible;
  // Before the effects of the popup that leaves, which ask for it.
  const handover = leaving && open !== null;
  useLayoutEffect(() => (handover ? awaitHandover() : undefined), [handover]);
  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(() => setState({ mounted: null, visible: false }), exit);
    return () => clearTimeout(t);
  }, [leaving, exit]);

  // While the same popup stays open, hand back the newest value so its props stay fresh.
  return { mounted: same ? open : state.mounted, visible: state.visible };
}
