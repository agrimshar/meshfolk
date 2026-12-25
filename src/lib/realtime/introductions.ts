// Introductions.
//   intro_request    inbox (Sam: "Agrim asks for an introduction"). Its vouch candidates load
//     (the mutual)   fresh when its card shows.
//   intro_vouched    inbox (Priya: "Sam vouches for Agrim")
//     (the target)
//   intro_closed     inbox (the card that waited for me leaves "Needs an answer"; a cancel, a
//     (whoever still block and a removal look the same)
//     had to answer)
//   intro_offer      inbox introductions ("Sam would like to introduce you")
//     (each of the two
//     people)
//   answer_reminder  inbox, or without a request_id inbox introductions (less than a day left)
//     (whoever still
//     has to answer)
//   intro_accepted   inbox, past requests, chats (the new group chat), my ask status (an accepted
//     (the           request is no longer open), network and search (the new introduced contact
//     requester)     moves from "Through your connections" to "Already connected"), stories, open
//                    thank-yous. The target refreshes the same lists after her own Accept
//                    (src/features/inbox/offline.ts).
//   intro_opened     inbox, past requests, chats (the new group chat), introductions I made.
//     (the mutual)   Without a request_id, so after introducing two people: inbox introductions,
//                    introductions I made, chats, and what a new contact changes, as intro_accepted.
//                    Whoever says yes last refreshes the same after their own answer.
//   intro_helped     inbox, past requests, chats (our direct chat has a new line), my ask status.
//     (the requester)
// No event: Pass, Ignore and a request that runs out. A cancel, a block or a removal comes only as
// intro_closed, to the people it leaves with nothing to answer. The inbox's version shows them all,
// and covers the inbox introductions too.
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

export const introductions: LiveDomain = ({ client }) => {
  const refreshInbox = () => void client.invalidateQueries({ queryKey: queryKeys.inbox });
  // Someone said yes: the request is done and a chat has something new.
  const refreshAnswered = () => {
    refreshInbox();
    void client.invalidateQueries({ queryKey: queryKeys.pastRequests });
    void client.invalidateQueries({ queryKey: queryKeys.chats });
  };

  const refreshOffers = () => void client.invalidateQueries({ queryKey: queryKeys.inboxIntroductions });
  const refreshMade = () => void client.invalidateQueries({ queryKey: queryKeys.introductions });
  // A new contact, and a thank-you I can say now. (intro_opened does not say which of the three I am.)
  const refreshContacts = () => {
    void client.invalidateQueries({ queryKey: queryKeys.openThanks });
    void client.invalidateQueries({ queryKey: queryKeys.network });
    void client.invalidateQueries({ queryKey: queryKeys.searchAll });
    void client.invalidateQueries({ queryKey: queryKeys.storyAll });
  };

  return {
    notifications: {
      intro_request: refreshInbox,
      intro_vouched: refreshInbox,
      intro_closed: refreshInbox,
      intro_offer: refreshOffers,
      answer_reminder: (n) => (n.request_id ? refreshInbox() : refreshOffers()),
      intro_accepted: () => {
        refreshAnswered();
        void client.invalidateQueries({ queryKey: queryKeys.askStatus });
        refreshContacts();
      },
      intro_opened: (n) => {
        if (n.request_id) {
          refreshAnswered();
        } else {
          refreshOffers();
          void client.invalidateQueries({ queryKey: queryKeys.chats });
          refreshContacts();
        }
        refreshMade();
      },
      intro_helped: () => {
        refreshAnswered();
        void client.invalidateQueries({ queryKey: queryKeys.askStatus });
      },
    },
    onCatchUp: ({ changed, wasAway }) => {
      if (wasAway || changed.has('inbox')) refreshOffers();
      if (!wasAway) return;
      refreshMade();
      void client.invalidateQueries({ queryKey: queryKeys.openThanks });
    },
  };
};
