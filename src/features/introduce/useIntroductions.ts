// "Introductions you made": my own private list of those that opened, and the way to make another.
import { useState } from 'react';

import { useNetworkQuery } from '@/features/network/queries';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';

import { madeCopy, madeRows, type MadeVM } from './madeModel';
import { canIntroduce } from './pairModel';
import { useIntroductionsQuery } from './queries';

export type IntroductionsModel = {
  status: 'loading' | 'error' | 'empty' | 'ready';
  error: string | null;
  retry: () => void;
  back: () => void;
  rows: MadeVM[];
  empty: { title: string; body: string; action: { label: string; onPress: () => void } };
  /** Null with fewer than two people met. */
  introduce: (() => void) | null;
};

export function useIntroductions(): IntroductionsModel {
  const q = useIntroductionsQuery(true);
  const network = useNetworkQuery();
  const [now] = useState(() => new Date());
  const rows = madeRows(q.data?.introductions ?? [], now);
  const can = canIntroduce(network.data ?? []);
  const introduce = () => nav.push(routes.introduce({ from: 'list' }));

  let status: IntroductionsModel['status'] = 'ready';
  // Whom I can introduce decides what an empty list says.
  if (!q.data || (rows.length === 0 && !network.data && !network.isError)) status = q.isError ? 'error' : 'loading';
  else if (rows.length === 0) status = 'empty';

  return {
    status,
    error: status === 'error' ? errorText(q.error, 'load') : null,
    retry: () => void q.refetch(),
    back: () => nav.back(routes.people),
    rows,
    empty: can
      ? { ...madeCopy.empty, action: { label: madeCopy.introduce, onPress: introduce } }
      : { title: madeCopy.tooFew.title, body: madeCopy.tooFew.body, action: { label: madeCopy.tooFew.action, onPress: () => nav.dismissTo(routes.meet) } },
    introduce: can ? introduce : null,
  };
}
