// The celebration when two people connect (F12), on both phones: one success haptic, then two
// light taps 90 ms apart, and the chime. Called by showConnected() (connected.ts) for a new
// connection: connected, reconnected or upgraded. Reduce Motion keeps all of it; it removes only
// the confetti (ConnectedPopup). The web has no haptics.
import { haptics } from '@/lib/haptics';
import { durations } from '@/theme';

import { playChime } from './chime';

export function celebrate(): void {
  haptics.success();
  setTimeout(() => haptics.light(), durations.celebrateTapGap);
  setTimeout(() => haptics.light(), 2 * durations.celebrateTapGap);
  void playChime();
}
