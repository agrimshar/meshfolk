import { Platform } from 'react-native';

// One popup that takes the place of another: a menu that goes on to Report. The page behind stays
// dimmed in between, or it would flash bright. usePopupSwitch says that the next one waits, the
// Popup that leaves keeps its scrim, and the one that comes starts with its scrim up.
let waiting = 0;
let kept = false;

/** iOS cannot present a second modal while the first is leaving, so there the scrim goes with it. */
const CAN_KEEP = Platform.OS !== 'ios';

/** The next popup waits for the one that leaves. Call what it gives back once that one is in the page. */
export function awaitHandover(): () => void {
  waiting += 1;
  return () => {
    waiting -= 1;
    kept = false;
  };
}

/** Asked by a popup as it leaves: true when its scrim stays up for the next one. */
export function keepScrim(): boolean {
  kept = CAN_KEEP && waiting > 0;
  return kept;
}

/** Is a scrim up that the popup which mounts now takes over? */
export function scrimIsUp(): boolean {
  return kept;
}
