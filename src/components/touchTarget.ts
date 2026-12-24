// How far a touch target reaches past a control that is drawn smaller than it. Pure.
import type { Insets } from 'react-native';

/** iOS and Android, as `hitSlop`: undefined when the control is already `min` wide and tall. */
export function reachPast(width: number, height: number, min: number): Insets | undefined {
  const x = Math.max(0, (min - width) / 2);
  const y = Math.max(0, (min - height) / 2);
  return x > 0 || y > 0 ? { top: y, bottom: y, left: x, right: x } : undefined;
}

/**
 * The web, as the `top`, `right`, `bottom` and `left` of an empty child: 0 when the control is
 * large enough, else as far outside it as it takes to reach `min`. The browser works it out from
 * the control's own size, so it follows text that grows.
 */
export const webReach = (min: number) => `min(0px, calc(50% - ${min / 2}px))`;
