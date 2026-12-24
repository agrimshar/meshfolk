// Someone connected with me.
//   connected, upgraded   network and search (a new met contact, or an introduced one now met);
//     (both people)       that contact's page; vouch candidates (a new met contact can be one);
//                         appEvents.connected -> the Connected popup (upgraded: with "You've met
//                         in person...") and a new code on Meet, unless it is the echo of my own
//                         scan (src/features/meet/connected.ts)
//   already_connected     appEvents.connected (outcome 'already') -> a new code on Meet and, when
//     (the code's owner)  live, the toast "Already connected with Sam." Nothing else changed.
//   met_again             the same event with metAgain, and our story has a new line
//   link_yes              right after `connected`, for a yes to my link that took a while. Missed
//     (the asker)         until now: appEvents.linkYes -> the popup, however long ago it was
//                         (src/features/meet/pendingConnect.ts). Live: `connected` did it all.
import type { AppNotification } from '../api.types';
import { appEvents, CONNECTED_REPLAY_MS, type ConnectedEvent } from '../events';
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

export const connections: LiveDomain = ({ client }) => {
  function announce(n: AppNotification, live: boolean, outcome: ConnectedEvent['outcome'], metAgain?: true) {
    const recent = Date.now() - new Date(n.created_at).getTime() < CONNECTED_REPLAY_MS;
    if (n.actor_id && (live || recent)) {
      appEvents.connected.emit({ contactId: n.actor_id, source: 'notification', outcome, metAgain, live });
    }
  }

  function refresh(n: AppNotification) {
    void client.invalidateQueries({ queryKey: queryKeys.network });
    void client.invalidateQueries({ queryKey: queryKeys.searchAll });
    void client.invalidateQueries({ queryKey: queryKeys.vouchCandidatesAll });
    if (n.actor_id) void client.invalidateQueries({ queryKey: queryKeys.profile(n.actor_id), exact: true });
    refreshStory(n);
  }

  function refreshStory(n: AppNotification) {
    if (n.actor_id) void client.invalidateQueries({ queryKey: queryKeys.story(n.actor_id) });
  }

  return {
    notifications: {
      connected: (n, live) => {
        refresh(n);
        announce(n, live, 'connected');
      },
      upgraded: (n, live) => {
        refresh(n);
        announce(n, live, 'upgraded');
      },
      already_connected: (n, live) => announce(n, live, 'already'),
      met_again: (n, live) => {
        refreshStory(n);
        announce(n, live, 'already', true);
      },
      link_yes: (_, live) => {
        if (!live) appEvents.linkYes.emit();
      },
    },
  };
};
