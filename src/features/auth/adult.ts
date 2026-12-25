// "I'm 18 or older", ticked on Sign in or on the form that makes an account. Kept on this device
// until the name step sends it with the new account: Google leaves the page and comes back, and an
// address may have to be confirmed first. Signing out forgets it (clearLocalStores).
import { useEffect, useState } from 'react';

import { createStore } from '@/lib/store';

export const adultStore = createStore<boolean>(false, { persistKey: 'adult' });

/**
 * Must this screen ask for the tick itself? Decided once, when the kept answer has been read, so
 * the row does not leave the screen under the finger that ticks it.
 */
export function useAdultMissing(): boolean {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    void adultStore.ready.then(() => live && setMissing(!adultStore.get()));
    return () => {
      live = false;
    };
  }, []);
  return missing;
}
