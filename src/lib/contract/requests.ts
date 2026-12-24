// Introduction requests: asking, the three answers, and the limits on asking.
//
// One clock (supabase/migrations/20261224000800_asking.sql). An ask lives 7 days: the person asked
// answers until day 4, each person they pick until day 7. Until then nobody learns of a pass, an
// ignore, a block, a removal or a cancel by anyone else.
import { person, tags } from './people.ts';
import { bool, type Infer, int, isoDateTime, list, nullable, object, oneOf, text, uuid, type Uuid } from './schema.ts';

export const requestRole = oneOf('requester', 'mutual', 'target');
export type RequestRole = Infer<typeof requestRole>;

export const requestStatus = oneOf('needs_answer', 'waiting', 'accepted', 'closed');
/**
 * The status as I may see it.
 * - needs_answer: it waits for me, until answer_by (mutual: introduce someone, help, or pass;
 *                 target: yes or no).
 * - waiting:      it waits for someone else, until closes_at. The requester reads it until a yes
 *                 or their own cancel, whatever happened; the mutual, after a vouch, until a yes.
 * - accepted:     someone said yes: conversation_id opens the chat. With `helped`, the mutual
 *                 helps themselves, and it is the direct chat of the two.
 * - closed:       it is over. No reason and no time of decision, for anyone.
 */
export type RequestStatus = Infer<typeof requestStatus>;

export const requestOutcome = nullable(oneOf('vouched', 'passed', 'ignored'));
/** My own action on it, if any: "You vouched for Leo", "You passed", "You ignored". */
export type RequestOutcome = Infer<typeof requestOutcome>;

export const inboxTarget = object({
  person,
  status: oneOf('waiting', 'accepted', 'closed'),
  /** My note to this person. */
  note: text,
  conversation_id: nullable(uuid),
});
/**
 * One person the mutual vouched to (fixes F26), as the mutual sees them, in the order picked.
 * - waiting:  no yes yet, and the request is inside its 7 days, whatever happened.
 * - accepted: their group chat exists; conversation_id opens it (null once I left it).
 * - closed:   the 7 days ended without a yes.
 */
export type InboxTarget = Infer<typeof inboxTarget>;

export const inboxRequest = object({
  id: uuid,
  role: requestRole,
  status: requestStatus,
  outcome: requestOutcome,
  requester: person,
  mutual: person,
  /**
   * The person introduced. Requester: null until someone accepted, then the latest who
   * accepted; null when `helped`. Mutual: the first person I vouched to (all of them are in
   * targets). Target: me. Also null, in any status, once that person deleted their account.
   */
  target: nullable(person),
  /** The ask. */
  message: text,
  /** The ask's tags (may be empty). The topic line uses the first one: "Fundraising. Today". */
  tags,
  /** The mutual's note. Requester: null until accepted. */
  vouch_note: nullable(text),
  /** When it was asked. Null for the target. */
  asked_at: nullable(isoDateTime),
  /** When the mutual vouched ("Sam vouches for Agrim, 2 min ago"). Null for the requester. */
  vouched_at: nullable(isoDateTime),
  /**
   * The chat, when accepted and I am still in it: the group chat (requester: the newest one), or
   * the direct chat of the two when `helped`.
   */
  conversation_id: nullable(uuid),
  /**
   * Mutual only: everyone I vouched to, each with their own status. [] before I vouch, and also
   * while `waiting` or `accepted` when each of them deleted their account or was blocked by me.
   * Requester and target: null. They never see who else was picked.
   */
  targets: nullable(list(inboxTarget)),
  /** Until when I can answer ("Answer by Thursday"). Mutual: day 4. Target: day 7. Requester: null. */
  answer_by: nullable(isoDateTime),
  /** Day 7: when it closes without a yes ("Closes Sunday"). The same for all, never moved. */
  closes_at: isoDateTime,
  /** The mutual said "I can help" themselves. Always false for the target. */
  helped: bool,
  /** Mutual only, else false: I vouched, and can still add someone (until answer_by, 3 people in all). */
  can_add: bool,
});
export type InboxRequest = Infer<typeof inboxRequest>;

export const inbox = list(inboxRequest);

export const vouchCandidate = object({
  ...person.fields,
  tags,
  /** Which of their tags fit the ask, by its tags or its words. Empty without a match. */
  matched_tags: tags,
  /** Their tags fit the ask. These come first. */
  match: bool,
  /** My private line about them (setNote). For my eyes: never put it in the vouch note or an AI draft. */
  note: nullable(text),
});
/**
 * Someone the mutual can introduce: everyone they have met, but for the requester and the people
 * already picked. The app must never say why someone may not work out: it does not know either.
 */
export type VouchCandidate = Infer<typeof vouchCandidate>;

export const vouchCandidates = list(vouchCandidate);

/** respondToIntro(): the group chat after an accept, null after an ignore. */
export const introAnswer = object({ conversation_id: nullable(uuid) });
export type IntroAnswer = Infer<typeof introAnswer>;

/** helpDirectly(): the direct chat with the requester. */
export const helpAnswer = object({ conversation_id: uuid });
export type HelpAnswer = Infer<typeof helpAnswer>;

export interface HelpDirectlyInput {
  request_id: Uuid;
  /** My first line in the chat, at most 500 characters. Leave it out to open the chat without one. */
  note?: string;
}

export interface CreateIntroRequestInput {
  mutual_id: Uuid;
  /** The ask, 1 to 500 characters. */
  message: string;
  /** The chips from the search; [] for an ask from a profile. */
  tags?: string[];
}

/** One person to vouch to, with the note for them. */
export interface VouchTarget {
  target_id: Uuid;
  /** The one line note, 1 to 500 characters. It becomes the first message of their group chat. */
  note: string;
}

export interface SubmitVouchInput {
  request_id: Uuid;
  /** 1 to 3 different people (fixes F26). All or nothing. */
  targets: VouchTarget[];
}

export const askMutualStatus = object({
  mutual_id: uuid,
  /** My open request to them ("Asked"; Cancel opens it). null if none. */
  open_request_id: nullable(uuid),
  /**
   * "Ask again at 9:40 PM": 12 hours after my last request to them that got no yes, while that is ahead.
   * After an introduction or "I can help" there is no wait.
   */
  cooldown_until: nullable(isoDateTime),
});
export type AskMutualStatus = Infer<typeof askMutualStatus>;

export const askStatus = object({
  /** Open requests I made: those that read as waiting to me. */
  open_count: int(0),
  /** 5 */
  open_limit: int(1),
  /** Requests I made in the last 24 hours. */
  daily_count: int(0),
  /** 10 */
  daily_limit: int(1),
  /** When daily_count drops below daily_limit, if it is at the limit now; else null. */
  daily_free_at: nullable(isoDateTime),
  /** One entry for each mutual I may not ask now. Anyone not listed can be asked. */
  mutuals: list(askMutualStatus),
});
/** My limits on asking (fixes F24): getAskStatus(). Draw them before they are hit. */
export type AskStatus = Infer<typeof askStatus>;
