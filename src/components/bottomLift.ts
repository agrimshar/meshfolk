/**
 * How far everything pinned to the bottom edge moves up on this phone (useFrameInsets).
 *
 * A home indicator is a thin line that may lie under our controls: only the part of it above the
 * frame's own 34px counts. Android's three buttons are 48px of controls, and nothing of ours may lie
 * under them. The lowest thing in the frames stands 24px above the edge, so on such a phone
 * everything moves up by the bar less 16px: at least 8px stay free, and all distances stay as drawn.
 */
export function bottomLift(inset: number, designInset: number): number {
  return inset > designInset ? inset - 16 : 0;
}
