// The one next step on Network, and the asks I keep.
//   ask_found   a contact of mine may be able to help with an ask I keep, or know someone who can:
//               the asks I keep
// The next step reads across everything else (a scan of my code, the inbox, chats, notes), so it is
// looked up again after any notification, after a catch-up that found a list changed, and after a
// time away. What I do myself on this phone refreshes it from its own hook.
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

/** Several at once look it up once. */
const DELAY_MS = 300;
/** At a start Network has just asked for it, whatever changed while the app was closed. */
const START_MS = 3000;

export const nextStep: LiveDomain = ({ client, later }) => {
  const start = Date.now();
  let waits = false;

  function refreshSoon() {
    if (waits) return;
    waits = true;
    later(DELAY_MS, () => {
      waits = false;
      void client.invalidateQueries({ queryKey: queryKeys.nextStep });
    });
  }

  return {
    notifications: {
      ask_found: () => void client.invalidateQueries({ queryKey: queryKeys.keptAsks }),
    },
    afterNotification: refreshSoon,
    onCatchUp: ({ changed, wasAway }) => {
      if (wasAway || (changed.size > 0 && Date.now() - start > START_MS)) refreshSoon();
    },
  };
};
