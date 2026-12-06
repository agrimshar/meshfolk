// Is the device online? Backed by TanStack's onlineManager (NetInfo on native, browser
// events on web; see src/lib/query.ts), so it agrees with when queued actions resume.
import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
    () => true,
  );
}
