// What changed since I last looked: one cheap question instead of five lists.
import { int, type Infer, nullable, object, text } from './schema.ts';

/**
 * Compare each value with the one from last time and fetch again only what differs. The text
 * values are opaque digests of what the call beside them answers me now. Ask first, then fetch:
 * what changes in between shows next time.
 *
 * Everything else has no version: a contact's page (their sentence, can_introduce), stories, past
 * requests, one open chat, asks through a link, the ask limits, the blocked list.
 */
export const versions = object({
  /** getNetwork(), but for last_active_at, which moves with every message. */
  network: text,
  /** getChats(). Another member's read time is not in it. */
  chats: text,
  /** getInbox() and getInboxIntroductions(). */
  inbox: text,
  /** getMyProfile(). */
  profile: text,
  /** The id of my newest notification; 0 for none. */
  notifications: int(0),
});
export type Versions = Infer<typeof versions>;

/** A list's version, and when the copy it belongs to was written on this device (ms). Null: not known. */
const kept = nullable(object({ version: text, at: int(0) }));
/** Not an answer of the server: what the device keeps beside its lists (src/lib/realtime/versions.ts). */
export const listVersions = object({ network: kept, chats: kept, inbox: kept, profile: kept });
export type ListVersions = Infer<typeof listVersions>;
