// My notifications (ids and a kind only), and what my phones are told while the app is closed.
import { bool, type Infer, int, isoDateTime, list, nullable, object, oneOf, uuid } from './schema.ts';

export const notificationKind = oneOf(
  'connected',
  'upgraded',
  'already_connected',
  'intro_request',
  'intro_vouched',
  'intro_accepted',
  'intro_closed',
  'code_held',
  'link_ask',
  'link_yes',
  'met_again',
  'intro_opened',
  'intro_helped',
  'answer_reminder',
  'intro_offer',
  'ask_found',
);
/**
 * - connected:         a scan connected me with actor_id (or reconnected us). Show Connected;
 *                      on Meet, fetch a new code.
 * - upgraded:          a scan turned my introduced contact actor_id into met. Show Connected
 *                      with the met line.
 * - already_connected: actor_id, already connected, scanned my code. Show the toast; on Meet,
 *                      fetch a new code.
 * - intro_request:     someone asked me (as mutual) for an introduction: request_id.
 * - intro_vouched:     someone vouched for an introduction to me (as target): request_id.
 * - intro_accepted:    someone said yes to my request (as requester): request_id, conversation_id.
 *                      (Until version 2 the mutual got this kind too.)
 * - intro_closed:      a request that waited for my answer (as mutual or target) was ended by
 *                      someone else (a cancel, a block or a removal; never says which): request_id.
 *                      Refresh the Inbox. Never sent to the requester, nor to a mutual who vouched.
 * - code_held:         a link used up the code on my screen: fetch a new one. No id: never says who.
 * - link_ask:          someone who opened my code as a link asks to connect. No id either:
 *                      getLinkAsks() says who.
 * - link_yes:          actor_id, whose code I opened as a link, said yes more than a minute after I
 *                      asked. Comes right after `connected` or `upgraded`, which say the same: this
 *                      one is pushed, for a phone that was put away.
 * - met_again:         actor_id, already connected, met me again: they scanned my code, or our
 *                      phones bumped. Like already_connected, and our story has a new line. Never pushed.
 * - intro_opened:      someone I introduced (as mutual) said yes: request_id, conversation_id. Without
 *                      a request_id: an introduction of two people opened, and I am the introducer
 *                      or the one who said yes first: conversation_id.
 * - intro_helped:      the mutual of my request can help themselves: request_id, conversation_id
 *                      (our direct chat).
 * - answer_reminder:   less than a day is left to answer a request that waits for me (as mutual
 *                      or target): request_id. At most once per request. Without a request_id: the
 *                      same for an introduction in getInboxIntroductions().
 * - intro_offer:       someone I met wants to introduce me to somebody. No id: getInboxIntroductions()
 *                      has it.
 * - ask_found:         actor_id, a contact of mine, may be able to help with an ask I keep, or know
 *                      someone who can: getKeptAsks() and getNextStep() say which. Once per
 *                      contact and ask, one a day at most, one to three days after it was so.
 */
export type NotificationKind = Infer<typeof notificationKind>;

export const appNotification = object({
  /** My newer notification has the larger id. Says nothing else: not a count, not a time. */
  id: int(1),
  user_id: uuid,
  kind: notificationKind,
  request_id: nullable(uuid),
  conversation_id: nullable(uuid),
  actor_id: nullable(uuid),
  created_at: isoDateTime,
});
export type AppNotification = Infer<typeof appNotification>;

export const appNotifications = list(appNotification);

export type PushPlatform = 'ios' | 'android';

export const notificationSettings = object({
  /** An ask, an introduction to answer, one that opened, help with my ask, someone who scanned my code or said yes to me. */
  introductions: bool,
  messages: bool,
  /** My time to answer a request is nearly over; a kept ask found someone. */
  reminders: bool,
  /** "Take a break": nothing is pushed before this time. null: no break. Shown to nobody else. */
  paused_until: nullable(isoDateTime),
});
/** What my phones may be told while the app is closed. Everything is on until I change it. */
export type NotificationSettings = Infer<typeof notificationSettings>;

export interface ListNotificationsOptions {
  /** Only notifications with a larger id (catching up after reconnect). Oldest first. */
  after_id?: number;
  /** 1 to 100, default 50. */
  limit?: number;
}
