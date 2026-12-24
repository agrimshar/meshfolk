import { tags } from '../contract/people.ts';
import {
  type AskStatus,
  askStatus,
  type CreateIntroRequestInput,
  helpAnswer,
  type HelpAnswer,
  type HelpDirectlyInput,
  inbox,
  type InboxRequest,
  introAnswer,
  type IntroAnswer,
  type SubmitVouchInput,
  type VouchCandidate,
  vouchCandidates,
} from '../contract/requests.ts';
import { nothing, uuid, type Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/**
 * Introduction requests: asking, the three answers, and the lists of them.
 *
 * An answer to a request that did reach me but is over by now (its time ran out, or someone ended
 * it) throws too_late. Every other refusal is not_allowed: answered already, never mine, or I
 * blocked the person.
 */
export function requestsApi({ client }: ApiContext) {
  return {
    /**
     * Onboarded. Ask a met contact for help or an introduction. Returns the request id; the same
     * words and tags again return the open request. Limits (fixes F24): ask_open (other words
     * while one is open), ask_cooldown, ask_open_limit, ask_daily_limit. Draw them first with
     * getAskStatus(). The first two are about my own asks to this person and come before
     * not_allowed (I cannot ask them); the last two come after it.
     */
    async createIntroRequest(input: CreateIntroRequestInput): Promise<Uuid> {
      return unwrap(
        'create_intro_request',
        uuid,
        client.rpc('create_intro_request', {
          p_mutual: input.mutual_id,
          p_message: input.message,
          p_tags: input.tags ?? [],
        }),
      );
    },

    /** Onboarded. My limits on asking, and the mutuals I may not ask now (fixes F24). */
    async getAskStatus(): Promise<AskStatus> {
      return unwrap('get_ask_status', askStatus, client.rpc('get_ask_status'));
    },

    /**
     * Onboarded. Up to 20 tags that at least 2 of the people a met contact can introduce me to
     * hold, most common first. [] when they are fewer than 5. Not a contact I can ask:
     * not_allowed. For app builds up to 1.1.0: screens no longer ask this.
     */
    async getAskTopics(mutualId: Uuid): Promise<string[]> {
      return unwrap('get_ask_topics', tags, client.rpc('get_ask_topics', { p_mutual: mutualId }));
    },

    /**
     * The requester, while the request reads waiting to them (fixes F25). Whoever still had to
     * answer it is told it closed; a mutual who vouched is not. After a yes, or once closed:
     * not_allowed.
     */
    async cancelIntroRequest(requestId: Uuid): Promise<void> {
      await unwrap('cancel_intro_request', nothing, client.rpc('cancel_intro_request', { p_request: requestId }));
    },

    /**
     * The request's mutual, until answer_by, before a vouch or while can_add. Everyone they have
     * met but the requester and those already picked, best matches first.
     */
    async getVouchCandidates(requestId: Uuid): Promise<VouchCandidate[]> {
      return unwrap('get_vouch_candidates', vouchCandidates, client.rpc('get_vouch_candidates', { p_request: requestId }));
    },

    /**
     * The request's mutual, until answer_by: introduce the requester to 1 to 3 contacts, each with
     * a note, or add more while can_add (3 people in all). All or nothing. It never says that
     * someone will not be reached. Someone who has left my network meanwhile: not_allowed.
     */
    async submitVouch(input: SubmitVouchInput): Promise<void> {
      await unwrap(
        'submit_vouch',
        nothing,
        client.rpc('submit_vouch', {
          p_request: input.request_id,
          p_targets: input.targets.map((t) => ({ target: t.target_id, note: t.note })),
        }),
      );
    },

    /**
     * The request's mutual, until answer_by and before any vouch: "I can help". The direct chat
     * with the requester opens with their ask at the top, then my note. Returns that chat.
     */
    async helpDirectly(input: HelpDirectlyInput): Promise<HelpAnswer> {
      return unwrap(
        'help_directly',
        helpAnswer,
        client.rpc('help_directly', { p_request: input.request_id, p_note: input.note }),
      );
    },

    /** The request's mutual, until answer_by and before any vouch. Pass: the requester is never told. */
    async passOnRequest(requestId: Uuid): Promise<void> {
      await unwrap('pass_on_request', nothing, client.rpc('pass_on_request', { p_request: requestId }));
    },

    /** A target, until answer_by. Accept returns the group chat id; ignore returns null, and nobody is told. */
    async respondToIntro(requestId: Uuid, accept: boolean): Promise<IntroAnswer> {
      return unwrap(
        'respond_to_intro',
        introAnswer,
        client.rpc('respond_to_intro', { p_request: requestId, p_accept: accept }),
      );
    },

    /**
     * Onboarded. My open requests in every role, and finished ones for 7 days, masked for my
     * role. For the requester one without a yes finishes on day 7, or when they stop waiting.
     * Sorted by the server (fixes F27): needs my answer, waiting, accepted, closed; newest
     * activity first inside each group. Keep this order.
     */
    async getInbox(): Promise<InboxRequest[]> {
      return unwrap('get_inbox', inbox, client.rpc('get_inbox'));
    },

    /** Onboarded. Requests that finished more than 7 days ago, masked the same way, newest asked first (at most 200). */
    async getPastRequests(): Promise<InboxRequest[]> {
      return unwrap('get_past_requests', inbox, client.rpc('get_past_requests'));
    },
  };
}
