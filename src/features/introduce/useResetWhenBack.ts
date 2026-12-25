import { useEffect, useRef } from 'react';

import { useIsOnline } from '@/lib/online';

/** "You're offline" is over when I am back. Only what failed is cleared, never a call on its way. */
export function useResetWhenBack({ isError, reset }: { isError: boolean; reset: () => void }) {
  const online = useIsOnline();
  const failed = useRef(false);
  useEffect(() => {
    failed.current = isError;
  }, [isError]);
  useEffect(() => {
    if (online && failed.current) reset();
  }, [online, reset]);
}
