// Meeting in person: my code, a scan, a bump, a code opened as a link.
import { person, tags } from './people.ts';
import { bool, firstOf, type Infer, int, isoDateTime, list, nullable, object, oneOf, text, uuid } from './schema.ts';

export const qrToken = object({
  /**
   * Put it in the https link inside the QR code. Valid once: for the scanner until expires_at (60
   * seconds), or until 5 seconds after I make a newer one; for a phone that opens it as a link,
   * 3 minutes from now, whatever I show then. At most 90 new codes an hour.
   */
  token: text,
  expires_at: isoDateTime,
});
export type QrToken = Infer<typeof qrToken>;

export const connectedContact = object({
  ...person.fields,
  bio: nullable(text),
  tags,
  /** "Met in person, Nov 12". */
  connected_at: isoDateTime,
});
/** The person I just connected with by scanning: the Connected popup. */
export type ConnectedContact = Infer<typeof connectedContact>;

export const redeemOutcome = oneOf('connected', 'upgraded', 'reconnected', 'already');
/**
 * What a scan did (fixes F22), from the rows that existed before it:
 * - connected:   we had no connection. Both get a `connected` notification.
 * - upgraded:    we were introduced; now we have met. Both get an `upgraded` notification.
 * - reconnected: one of us had removed the other one way (F20); the connection is whole again,
 *                with its first date. Show it like `connected`. Both get `connected`.
 * - already:     we were already connected. The code's owner gets `met_again` when this is a new
 *                meeting, else `already_connected`. The code is used up all the same.
 */
export type RedeemOutcome = Infer<typeof redeemOutcome>;

/** What an `already` says besides the person. With any other outcome: false and null. */
const metAgain = object({
  /**
   * This was a new meeting ("Good to see you again"). At most one in 12 hours for two people: when
   * they scan each other, only the first scan says true. After a bump both phones do.
   */
  met_again: bool,
  /** When we met before this one: the same date for a second scan on the same day. Null when today was the first. */
  last_met_at: nullable(isoDateTime),
});

/** redeem_qr_token as sent: the contact's fields and the rest side by side (build 1 reads the contact alone). */
export const redeemedCode = object({ ...connectedContact.fields, outcome: redeemOutcome, ...metAgain.fields });

export const redeemResult = object({ outcome: redeemOutcome, contact: connectedContact, ...metAgain.fields });
/** redeemQrToken() and a bump: the outcome, and who it was (connected_at: the date the popup shows). */
export type RedeemResult = Infer<typeof redeemResult>;

export const bumpProposal = object({
  outcome: oneOf('confirm'),
  pair_id: uuid,
  /** What both phones show, so two people can see that they mean each other. */
  sign: object({ scene: int(0, 19), number: int(10, 99) }),
});
/** Another phone was bumped at the same moment. No name before both people said yes (30 seconds). */
export type BumpProposal = Infer<typeof bumpProposal>;

export const bumpResult = firstOf(
  redeemResult,
  bumpProposal,
  object({ outcome: oneOf('waiting'), unclear: oneOf(true) }),
  object({ outcome: oneOf('waiting') }),
);
/**
 * What bump_connect, bump_confirm and bump_status answer: a proposal to say yes to, the connection once
 * both did (shaped like a scan: what it did and who it was), or `waiting` for anything else.
 *   `unclear` comes with a `waiting` when more than two phones were bumped at the same moment, so mine
 * may have been matched with the wrong one. When nothing comes of the bump, say to scan the code
 * instead of trying again. It says nothing about anybody.
 */
export type BumpResult = Infer<typeof bumpResult>;

// A code opened as a link (/c/<token>). The link uses the code up and leaves a claim on this
// device; with it a person asks to connect, and the code's owner says yes or no within 24 hours.

export const linkClaim = object({
  /** Keep it on the device, through sign-up, until askToConnect(). It says nothing about whose code it was. */
  claim: text,
  /** 30 minutes after the link was opened. */
  expires_at: isoDateTime,
});
export type LinkClaim = Infer<typeof linkClaim>;

export const askToConnectResult = firstOf(
  object({ status: oneOf('asked') }),
  object({ status: oneOf('already'), contact: connectedContact }),
);
/**
 * - asked:   the owner was asked, or a block swallowed it: the two look the same.
 * - already: we had met before. Nobody was asked.
 */
export type AskToConnectResult = Infer<typeof askToConnectResult>;

export const linkAsk = object({
  /** The ask's id, for answerLinkAsk(). Not the person's. */
  id: uuid,
  first_name: text,
  avatar: person.fields.avatar,
  asked_at: isoDateTime,
});
/** "Nora scanned your code": someone who waits for my yes. */
export type LinkAsk = Infer<typeof linkAsk>;

/** Newest first, at most 20. */
export const linkAsks = list(linkAsk);

export const linkAskAnswer = firstOf(
  object({ outcome: redeemOutcome, contact: connectedContact }),
  object({ outcome: oneOf('closed') }),
);
/** After my yes: what it did and who it was. Never a "met again": they opened the link before. After my no: `closed`. */
export type LinkAskAnswer = Infer<typeof linkAskAnswer>;

export const myLinkAsk = firstOf(
  object({ status: oneOf('asked'), asked_at: isoDateTime, closes_at: isoDateTime }),
  object({ status: oneOf('connected'), asked_at: isoDateTime, contact: connectedContact }),
  object({ status: oneOf('closed'), asked_at: isoDateTime }),
);
/**
 * The latest ask I sent through a link. `closed` comes only at closes_at, so a no, a block and
 * silence read the same.
 */
export type MyLinkAsk = Infer<typeof myLinkAsk>;

/** myLinkAsk(): null when I sent none in the last 7 days. */
export const myLinkAskOrNone = nullable(myLinkAsk);
