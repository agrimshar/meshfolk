import { useMemo, useState } from 'react';

import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';

import { sectionRequests } from './model';
import { pastCopy, pastSections, type PastRowVM, type PastSection } from './pastModel';
import { useInboxQuery, usePastQuery } from './queries';
import { useClock } from './useClock';

export type PastRequestsModel = {
  copy: typeof pastCopy;
  back: () => void;
  status: 'loading' | 'error' | 'empty' | 'ready';
  error: string | null;
  retry: () => void;
  sections: PastSection[];
  /** After a yes its chat, one of my own asks its popup; every other row is not a button. */
  opener: (row: PastRowVM) => (() => void) | undefined;
  popup: string | null;
  closePopup: () => void;
};

/** Past requests: what is over, by month. What I answered shows here at once, from the Inbox list. */
export function usePastRequests(): PastRequestsModel {
  const past = usePastQuery();
  const inbox = useInboxQuery();
  const now = useClock();
  const [popup, setPopup] = useState<string | null>(null);
  const sections = useMemo(
    () => pastSections(past.data ?? [], sectionRequests(inbox.data ?? [], { now }).handled, now),
    [past.data, inbox.data, now],
  );
  const loaded = past.data ? (sections.length > 0 ? 'ready' : 'empty') : null;
  const status = loaded ?? (past.isError ? 'error' : 'loading');
  return {
    copy: pastCopy,
    back: () => nav.back(routes.inboxRequests),
    status,
    error: status === 'error' ? errorText(past.error, 'load') : null,
    retry: () => {
      void past.refetch();
      void inbox.refetch();
    },
    sections,
    opener: (row) => {
      const { href } = row;
      if (href) return () => nav.push(href);
      return row.mine ? () => setPopup(row.id) : undefined;
    },
    popup,
    closePopup: () => setPopup(null),
  };
}
