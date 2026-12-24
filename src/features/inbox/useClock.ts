import { useEffect, useState } from 'react';

import { HOUR } from '@/lib/format';

import { nextDeadline } from './when';

/**
 * Now, for words like "Answer by 9:40 PM today": new every 30 s, and a moment after each of
 * `times` passes, when `onPassed` reads the list again (nothing tells the phone that a time ran out).
 */
export function useClock(times: readonly (string | null)[] = NO_TIMES, onPassed?: () => unknown): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  const next = nextDeadline(times, now);
  useEffect(() => {
    if (next === null || next - Date.now() > HOUR) return undefined;
    // A second late, so the server agrees.
    const t = setTimeout(() => {
      setNow(new Date());
      onPassed?.();
    }, Math.max(next - Date.now(), 0) + 1000);
    return () => clearTimeout(t);
  }, [next, onPassed]);
  return now;
}

const NO_TIMES: readonly null[] = [];
