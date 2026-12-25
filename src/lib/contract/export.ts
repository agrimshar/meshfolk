// "Download my data": what export_my_data() answers. Only what is mine, and no ids.
import { notificationSettings } from './notifications.ts';
import { connectionKind, tags } from './people.ts';
import { bool, type Infer, int, isoDateTime, list, nullable, object, oneOf, text } from './schema.ts';

export const myData = object({
  exported_at: isoDateTime,
  profile: object({
    email: nullable(text),
    first_name: text,
    sentence: nullable(text),
    tags,
    // The two apart, as they are stored: the file is read by a person, not by a screen.
    avatar: int(0, 7),
    wears: int(0, 9),
    joined_at: isoDateTime,
    updated_at: isoDateTime,
    adult_confirmed_at: nullable(isoDateTime),
  }),
  connections: list(
    object({
      first_name: text,
      kind: connectionKind,
      connected_at: isoDateTime,
      introduced_by: nullable(text),
      /** My private line about them. */
      note: nullable(object({ text, written_at: isoDateTime })),
      /** Oldest first. how: null when it was not recorded yet. */
      meetings: list(object({ met_at: isoDateTime, how: oneOf('scan', 'bump', 'link', null) })),
    }),
  ),
  /** My asks of the last 7 days through a code I opened as a link, as myLinkAsk() reads the latest. first_name: after their yes. */
  link_asks: list(object({ asked_at: isoDateTime, status: oneOf('asked', 'connected', 'closed'), first_name: nullable(text) })),
  /** The introductions I asked for, with the status as I see it in the app. */
  asks: list(
    object({
      asked: text,
      message: text,
      tags,
      asked_at: isoDateTime,
      status: oneOf('waiting', 'accepted', 'closed'),
      /** The person I asked helped me themselves. */
      helped: bool,
      introduced_to: nullable(text),
    }),
  ),
  /** The notes I wrote when I vouched for someone. */
  vouches: list(object({ for: text, to: text, note: text, vouched_at: isoDateTime })),
  /** Two people I introduced, with what I wrote to each. Without anyone who deleted their account. */
  introductions: list(
    object({
      people: list(object({ first_name: text, note: text })),
      made_at: isoDateTime,
      status: oneOf('waiting', 'opened', 'closed'),
    }),
  ),
  /** Introductions someone offered me. introduced_to: once it opened. */
  introduced: list(
    object({
      by: text,
      offered_at: isoDateTime,
      answer: oneOf('yes', 'no', null),
      answered_at: nullable(isoDateTime),
      introduced_to: nullable(text),
    }),
  ),
  /** The asks I keep, and whom I was told about for each. */
  kept_asks: list(
    object({
      message: text,
      tags,
      kept_at: isoDateTime,
      closes_at: isoDateTime,
      found: list(object({ first_name: text, told_at: isoDateTime })),
    }),
  ),
  /** Cards on Network that I closed. kind: as in getNextStep(). */
  closed_steps: list(object({ kind: text, closed_at: isoDateTime })),
  /** What I wrote; never what others wrote to me. chat_with: first names. */
  messages: list(object({ chat_with: list(text), body: text, sent_at: isoDateTime })),
  blocked: list(object({ first_name: text, blocked_at: isoDateTime })),
  settings: object({
    ai_enabled: nullable(bool),
    tour_done_at: nullable(isoDateTime),
    /** Where my reminders keep to the day: an IANA name, 'UTC' until the app says so. */
    time_zone: text,
    notifications: notificationSettings,
    /** One list of first names for each muted chat. */
    muted_chats: list(list(text)),
  }),
});
export type MyData = Infer<typeof myData>;
