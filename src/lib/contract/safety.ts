// Blocking and reporting.
import { person } from './people.ts';
import { type Infer, isoDateTime, list, object, type Uuid } from './schema.ts';

export const blockedPerson = object({ ...person.fields, blocked_at: isoDateTime });
export type BlockedPerson = Infer<typeof blockedPerson>;

export const blockedPeople = list(blockedPerson);

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'impersonation'
  | 'child_safety'
  | 'sexual_content'
  | 'threats'
  | 'other';

export interface ReportInput {
  user_id: Uuid;
  reason: ReportReason;
  /** Optional, at most 500 characters. */
  note?: string;
}

export interface ReportMessageInput {
  /** Message.id: one I can see now, written by someone else (an introducer's note counts). */
  message_id: number;
  reason: ReportReason;
  /** Optional, at most 500 characters. */
  note?: string;
}

export interface ReportLinkAskInput {
  /** LinkAsk.id (getLinkAsks). */
  id: Uuid;
  reason: ReportReason;
  /** Optional, at most 500 characters. */
  note?: string;
  /** Block them as well, in the same call. */
  block?: boolean;
}
