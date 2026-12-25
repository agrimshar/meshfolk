// The moment two people are tied (TieScene), on both phones: one success haptic and the chime, when
// the knot closes and not before. Called by knotted() (connected.ts) for a new connection: connected,
// reconnected or upgraded. Reduce Motion keeps both; the finished picture comes with them. The web has
// no haptics.
import { haptics } from '@/lib/haptics';

import { playChime } from './chime';

export function celebrate(): void {
  haptics.success();
  void playChime();
}
