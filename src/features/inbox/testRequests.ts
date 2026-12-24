// Requests as get_inbox() returns them, for the tests of this folder.
import type { InboxRequest } from '@/lib/api.types';

/** Saturday 5 December 2026 (tests run in UTC). */
export const NOW = new Date('2026-12-05T15:00:00Z');

export const agrim = { id: 'a', first_name: 'Agrim', avatar: 0 };
export const sam = { id: 's', first_name: 'Sam', avatar: 1 };
export const priya = { id: 'p', first_name: 'Priya', avatar: 2 };
export const maya = { id: 'm', first_name: 'Maya', avatar: 3 };
export const dev = { id: 'd', first_name: 'Dev', avatar: 5 };

/** Agrim asked Sam two minutes ago, unless `over` says otherwise. */
export const req = (over: Partial<InboxRequest> & Pick<InboxRequest, 'id' | 'role' | 'status'>): InboxRequest => ({
  outcome: null,
  requester: agrim,
  mutual: sam,
  target: null,
  message: 'Hi Sam, I am looking for someone who has raised a seed round.',
  tags: ['fundraising'],
  vouch_note: null,
  asked_at: '2026-12-05T14:58:00Z',
  vouched_at: null,
  conversation_id: null,
  targets: null,
  answer_by: null,
  closes_at: '2026-12-12T14:58:00Z',
  helped: false,
  can_add: false,
  ...over,
});
