import { Button } from '@/components';

import type { AskedRowVM } from './model';
import { inboxCopy } from './model';
import { RequestRow } from './RequestRow';

/**
 * One of my own asks in "You asked". The row opens it: after a yes the chat, before it the ask with
 * "Stop waiting". Once it is closed, however it ended, the two next steps stand right under it.
 */
export function AskedRow({
  row,
  first,
  onOpen,
  onAskElse,
  onKeepLooking,
}: {
  row: AskedRowVM;
  first: boolean;
  onOpen: () => void;
  onAskElse: () => void;
  onKeepLooking: (() => void) | null;
}) {
  return (
    <RequestRow {...row} first={first} onOpen={onOpen}>
      {row.status === 'closed' ? (
        <>
          <Button label={inboxCopy.askElse} variant="tonal" size="sm" onPress={onAskElse} />
          {onKeepLooking ? <Button label={inboxCopy.keepLooking} variant="text" size="sm" onPress={onKeepLooking} /> : null}
        </>
      ) : null}
    </RequestRow>
  );
}
