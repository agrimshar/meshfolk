import { createContext, use, type ReactNode } from 'react';

import type { ColorToken } from '@/theme';

/**
 * What a quiet fill sits on. Tonal buttons, segment tracks, chips and closed pills are one step
 * darker than their ground: `fillOnGround` on the paper, `surfaceContainerHigh` on a card or a
 * popup. A surface says so once (<CardGround> around its children) and everything inside asks
 * useQuietFill(). On the paper nothing is needed.
 */
const OnCard = createContext(false);

/** Put it around the children of a card, popup or panel (`surfaceContainer`, strong glass). */
export function CardGround({ children }: { children: ReactNode }) {
  return <OnCard value>{children}</OnCard>;
}

/** The colour of a quiet fill here. Text on it: onSurface, onSurfaceVariant or a tone. */
export function useQuietFill(): Extract<ColorToken, 'fillOnGround' | 'surfaceContainerHigh'> {
  return use(OnCard) ? 'surfaceContainerHigh' : 'fillOnGround';
}
