// Server data of introducing two people, and what other screens read of it: the Inbox dot, whether
// the Inbox has something of it, and the step that asks for a thank-you.
import { useQuery } from '@tanstack/react-query';

import { useSession } from '@/features/auth/session';
import { usePendingAnswers } from '@/features/inbox/queries';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

import { offerNeedsAnswer, offerSections } from './offerModel';

/** get_inbox_introductions(): what I am offered and what I started, for the Inbox and its moments. */
export function useOffersQuery() {
  const { status } = useSession();
  return useQuery({ queryKey: queryKeys.inboxIntroductions, queryFn: () => api.getInboxIntroductions(), enabled: status === 'ready' });
}

/** get_introductions(): the introductions I made, with the thanks. `fresh`: read again each time its screen opens. */
export function useIntroductionsQuery(fresh = false) {
  const { status } = useSession();
  return useQuery({
    queryKey: queryKeys.introductions,
    queryFn: () => api.getIntroductions(),
    enabled: status === 'ready',
    refetchOnMount: fresh ? 'always' : true,
  });
}

/** get_open_thanks(): the introductions I can still say thank you for. */
export function useOpenThanksQuery(enabled = true) {
  const { status } = useSession();
  return useQuery({ queryKey: queryKeys.openThanks, queryFn: () => api.getOpenThanks(), enabled: enabled && status === 'ready' });
}

/**
 * For the Inbox: `needsAnswer` lights the dot and opens Inbox on Requests, `any` keeps Requests from
 * reading "Nothing here yet". `settled`: the list is here, or will not come.
 */
export function useOfferSummary(): { needsAnswer: boolean; any: boolean; settled: boolean } {
  const { data, isError } = useOffersQuery();
  const pending = usePendingAnswers();
  const list = data ?? [];
  return {
    needsAnswer: offerNeedsAnswer(list, pending),
    any: !offerSections(list, { pending, now: new Date() }).empty,
    settled: data !== undefined || isError,
  };
}
