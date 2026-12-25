import {
  inboxIntroductions,
  type InboxIntroduction,
  type IntroduceTwoInput,
  introductionAnswer,
  type IntroductionAnswer,
  introductions,
  type Introductions,
  type OpenThanks,
  openThanksList,
  thanksSent,
  type ThanksSent,
} from '../contract/introduce.ts';
import { nothing, uuid, type Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/** Introduce two people, the introductions I made, and the thank-you. */
export function introduceApi({ client }: ApiContext) {
  return {
    /**
     * Onboarded. Introduce two people I have met, with 1 to 500 characters for each. Returns the
     * id; the same two with the same words again within its 7 days return that id, also when it
     * opened meanwhile (safe to repeat).
     *   ask_open (these two wait already, with other words), ask_open_limit (5 of mine wait),
     * ask_daily_limit (10 in 24 hours), names_the_other (a line holds the other person's name, also
     * when both have it), text_not_allowed. Someone I have not met: not_allowed. Nothing else is
     * ever said, so a success never means that both were asked.
     */
    async introduceTwo({ a, b }: IntroduceTwoInput): Promise<Uuid> {
      return unwrap(
        'introduce_two',
        uuid,
        client.rpc('introduce_two', { p_a: a.person_id, p_b: b.person_id, p_note_a: a.note, p_note_b: b.note }),
      );
    },

    /**
     * Onboarded. Yes or no to an introduction in getInboxIntroductions(). opened: the group chat
     * is there. The same answer again returns how it stands; another answer is not_allowed. After
     * its 7 days: too_late.
     */
    async answerIntroduction(id: Uuid, yes: boolean): Promise<IntroductionAnswer> {
      return unwrap('answer_introduction', introductionAnswer, client.rpc('answer_introduction', { p_id: id, p_yes: yes }));
    },

    /** Onboarded. For the Inbox, beside getInbox(): those that wait, and finished ones for 7 days. */
    async getInboxIntroductions(): Promise<InboxIntroduction[]> {
      return unwrap('get_inbox_introductions', inboxIntroductions, client.rpc('get_inbox_introductions'));
    },

    /** Onboarded. The introductions I made, and the threads in my network picture. */
    async getIntroductions(): Promise<Introductions> {
      return unwrap('get_introductions', introductions, client.rpc('get_introductions'));
    },

    /**
     * Onboarded. Thank whoever introduced me in this group chat, once: an ordinary message, 1 to
     * 2000 characters, in our own chat. The same words again send nothing. not_allowed: thanked
     * already, not introduced there, or the introducer is not in my network.
     */
    async thankIntroducer(conversationId: Uuid, body: string): Promise<ThanksSent> {
      return unwrap(
        'thank_introducer',
        thanksSent,
        client.rpc('thank_introducer', { p_conversation: conversationId, p_body: body }),
      );
    },

    /** Onboarded. "Not now": ask_now stays false for this introduction. Tells nobody. Safe to repeat. */
    async dismissThanks(conversationId: Uuid): Promise<void> {
      await unwrap('dismiss_thanks', nothing, client.rpc('dismiss_thanks', { p_conversation: conversationId }));
    },

    /** Onboarded. The introductions I can still say thank you for, and whether to ask me now. */
    async getOpenThanks(): Promise<OpenThanks[]> {
      return unwrap('get_open_thanks', openThanksList, client.rpc('get_open_thanks'));
    },
  };
}
