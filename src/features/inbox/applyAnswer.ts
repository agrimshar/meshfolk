// What an answer of mine does to the list the moment the server has taken it, so the card does not
// come back for the time a fresh list takes. Pure.
import type { Uuid } from '@/lib/api.types';

import { shownStatus, type PersonVM, type Req } from './model';
import { MAX_PICKS } from './pickModel';

export type GivenAnswer =
  | { kind: 'introduce'; people: readonly PersonVM[]; notes: ReadonlyMap<Uuid, string>; at: string }
  | { kind: 'help' | 'yes'; conversationId: Uuid | null }
  | { kind: 'no' };

export function applyAnswer(list: readonly Req[], requestId: Uuid, answer: GivenAnswer): Req[] {
  return list.map((r) => {
    if (r.id !== requestId || r.role === 'requester') return r;
    switch (answer.kind) {
      case 'introduce': {
        const there = r.targets ?? [];
        const added = answer.people
          .filter((p) => !there.some((t) => t.person.id === p.id))
          .map((p) => ({
            person: { id: p.id, first_name: p.firstName, avatar: p.face },
            status: 'waiting' as const,
            note: answer.notes.get(p.id) ?? '',
            conversation_id: null,
          }));
        const targets = [...there, ...added];
        const open = shownStatus(r.status) === 'waiting';
        return {
          ...r,
          status: open ? 'waiting' : r.status,
          outcome: 'vouched',
          targets,
          target: r.target ?? targets[0]?.person ?? null,
          vouched_at: r.vouched_at ?? answer.at,
          can_add: open && targets.length < MAX_PICKS,
        };
      }
      case 'help':
        return { ...r, status: 'accepted', helped: true, targets: [], conversation_id: answer.conversationId };
      case 'yes':
        return { ...r, status: 'accepted', conversation_id: answer.conversationId };
      case 'no':
        return { ...r, status: 'closed', outcome: r.role === 'target' ? 'ignored' : 'passed' };
    }
  });
}
