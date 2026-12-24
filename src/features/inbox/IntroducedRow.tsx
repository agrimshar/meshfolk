import { Button } from '@/components';

import type { IntroducedRowVM } from './model';
import { inboxCopy } from './model';
import { RequestRow } from './RequestRow';

/**
 * An introduction I made for an ask, in "You introduced": who with whom, the ask, and who can still
 * say yes ("Waiting for Priya"). Nothing to open: it only waits, until a yes or its last day. While
 * there is time, "Add someone else" brings back the list to pick from.
 */
export function IntroducedRow({ row, first, onAdd }: { row: IntroducedRowVM; first: boolean; onAdd: () => void }) {
  return (
    <RequestRow
      face={row.faces}
      title={row.title}
      ask={row.ask}
      line={row.line}
      accessibilityLabel={row.accessibilityLabel}
      first={first}
    >
      {row.canAdd ? (
        <Button
          label={inboxCopy.addAnother}
          accessibilityLabel={`${inboxCopy.addAnother} for ${row.requester.firstName}`}
          variant="tonal"
          size="sm"
          onPress={onAdd}
        />
      ) : null}
    </RequestRow>
  );
}
