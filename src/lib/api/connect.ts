import {
  type AskToConnectResult,
  askToConnectResult,
  type BumpResult,
  bumpResult,
  type LinkAsk,
  linkAskAnswer,
  type LinkAskAnswer,
  linkAsks,
  linkClaim,
  type LinkClaim,
  type MyLinkAsk,
  myLinkAskOrNone,
  qrToken,
  type QrToken,
  redeemedCode,
  type RedeemResult,
} from '../contract/connect.ts';
import type { Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/** Meeting in person: my code, a scan, a bump, a code opened as a link. */
export function connectApi({ client }: ApiContext) {
  return {
    /**
     * Onboarded. A new code for my Meet screen, valid once: 60 seconds for the scanner, where my
     * older codes stop 5 seconds from now, and 3 minutes as a link. At most 90 codes an hour that
     * nobody used, 600 in all (then rate_limited).
     */
    async createQrToken(): Promise<QrToken> {
      return unwrap('create_qr_token', qrToken, client.rpc('create_qr_token'));
    },

    /**
     * Onboarded. Redeems a scanned code: what the scan did (RedeemOutcome) and who it was.
     * Someone I know already: whether we met again, and when we last did. Old, used, own or
     * blocked: not_allowed, and a blocked one is used up by it, so that nothing tells them apart.
     * The server sends the contact's fields and the rest side by side (TestFlight build 1 reads the
     * contact alone); this splits them.
     */
    async redeemQrToken(token: string): Promise<RedeemResult> {
      const { outcome, met_again, last_met_at, ...contact } = await unwrap(
        'redeem_qr_token',
        redeemedCode,
        client.rpc('redeem_qr_token', { p_token: token }),
      );
      return { outcome, contact, met_again, last_met_at };
    },

    /**
     * Onboarded. My phone felt a bump: the server pairs it with another person's bump that
     * arrives within 1.5 seconds and proposes the pair to both (`confirm`: show its sign and ask,
     * then bumpConfirm); else `waiting` (ask bumpStatus). A blocked pair never matches. At most
     * 20 calls in 10 minutes, and 5 proposals in 30 minutes that I left without an answer (then
     * rate_limited). A no never counts, and neither does what the other one did.
     */
    async bumpConnect(): Promise<BumpResult> {
      return unwrap('bump_connect', bumpResult, client.rpc('bump_connect'));
    },

    /**
     * Onboarded. My answer to a proposal, within its 30 seconds. The first yes gets the proposal
     * again: keep asking bumpStatus. The second yes connects both people. After a no, or once it
     * is over: `waiting`, with no reason.
     */
    async bumpConfirm(pairId: Uuid, yes: boolean): Promise<BumpResult> {
      return unwrap('bump_confirm', bumpResult, client.rpc('bump_confirm', { p_pair: pairId, p_yes: yes }));
    },

    /** Onboarded. What became of my last bump (the last 60 seconds). */
    async bumpStatus(): Promise<BumpResult> {
      return unwrap('bump_status', bumpResult, client.rpc('bump_status'));
    },

    /**
     * Anyone, signed in or not. Opens a code as a link: uses it up and answers a claim. Call it
     * once, when the page is really on screen: a second call for the same code is not_allowed, as
     * are my own code and one made more than 3 minutes ago. A block is not told: the claim comes all
     * the same, and the owner never hears of the ask.
     */
    async claimQrToken(token: string): Promise<LinkClaim> {
      return unwrap('claim_qr_token', linkClaim, client.rpc('claim_qr_token', { p_token: token }));
    },

    /**
     * Onboarded. Asks the code's owner to connect. Connects nobody: the owner has 24 hours to say
     * yes. Safe to repeat with the same claim. A claim that is over, or was used by someone else:
     * not_allowed. At most 30 asks in 24 hours (then rate_limited).
     */
    async askToConnect(claim: string): Promise<AskToConnectResult> {
      return unwrap('ask_to_connect', askToConnectResult, client.rpc('ask_to_connect', { p_claim: claim }));
    },

    /** Onboarded. Who opened my code as a link and waits for my answer. Reload on a `link_ask` notification. */
    async getLinkAsks(): Promise<LinkAsk[]> {
      return unwrap('get_link_asks', linkAsks, client.rpc('get_link_asks'));
    },

    /**
     * Onboarded. My yes (we are connected, and both get the usual notification) or my no (they are
     * not told; to them it reads Waiting until the 24 hours end). Over, or answered: not_allowed.
     */
    async answerLinkAsk(askId: Uuid, accept: boolean): Promise<LinkAskAnswer> {
      return unwrap('answer_link_ask', linkAskAnswer, client.rpc('answer_link_ask', { p_id: askId, p_accept: accept }));
    },

    /** Onboarded. What became of my latest ask through a link; null without one in the last 7 days. */
    async myLinkAsk(): Promise<MyLinkAsk | null> {
      return unwrap('my_link_ask', myLinkAskOrNone, client.rpc('my_link_ask'));
    },
  };
}
