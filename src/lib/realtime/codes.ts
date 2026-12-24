// My code was opened as a link by someone's phone camera.
//   code_held   the page used my code up: Meet fetches the next one at once and says why
//   link_ask    that person joined and asks to connect: "Nora scanned your code", over any
//               screen (src/features/meet/MeetPopups.tsx)
// Neither row names anyone. A replayed link_ask loads the list too; a replayed code_held counts
// while the code it is about could still be on screen.
import { appEvents } from '../events';
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

/** A code lives for a minute. */
const CODE_LIFE_MS = 60_000;

export const codes: LiveDomain = ({ client }) => {
  const loadAsks = () => void client.invalidateQueries({ queryKey: queryKeys.linkAsks });
  return {
    notifications: {
      code_held: (n, live) => {
        const recent = Date.now() - new Date(n.created_at).getTime() < CODE_LIFE_MS;
        if (live || recent) void client.resetQueries({ queryKey: queryKeys.qrToken, exact: true });
        if (live) appEvents.codeHeld.emit();
      },
      link_ask: loadAsks,
    },
    // An ask that ended elsewhere (answered on my other phone, 24 hours over) sends nothing. Coming
    // back may have started the same read already.
    onCatchUp: ({ wasAway }) => {
      if (wasAway) void client.invalidateQueries({ queryKey: queryKeys.linkAsks }, { cancelRefetch: false });
    },
  };
};
