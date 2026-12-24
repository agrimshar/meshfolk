// Someone who joined by scanning a code meets first. Once that is settled and nothing else is on
// screen, they are asked what people can come to them for. Also picks up again for a person who
// left in the middle, the next time a tab is in front of them.
import { usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useAnyPopupOpen } from '@/components/openPopups';
import { arrivalStore, pendingConnectStore } from '@/features/meet/pendingConnect';
import { nav, routes } from '@/lib/nav';
import { useStore } from '@/lib/store';

import { aboutStore } from './about';
import { aboutMayOpen } from './model';

/** The popup's way out, and a moment to see where one is. */
const PAUSE_MS = 700;

export function useAboutAfterConnecting(): void {
  const due = useStore(aboutStore) !== null;
  const pathname = usePathname();
  const popup = useAnyPopupOpen();
  // On Meet with "Now let them scan your code.", or with their "Connect" still to press.
  const arrived = useStore(arrivalStore);
  const kept = useStore(pendingConnectStore);

  useEffect(() => {
    if (!due || popup || arrived) return undefined;
    const timer = setTimeout(() => {
      if (aboutMayOpen(pathname, kept, Date.now())) nav.push(routes.sentence);
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [due, popup, arrived, kept, pathname]);
}

/** True while the steps after the name are still ahead: the tour and other cards let them go first. */
export function useAboutDue(): boolean {
  return useStore(aboutStore) !== null;
}
