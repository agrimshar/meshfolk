import {
  blockedPeople,
  type BlockedPerson,
  type ReportInput,
  type ReportLinkAskInput,
  type ReportMessageInput,
} from '../contract/safety.ts';
import { nothing, type Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/** Blocking and reporting. */
export function safetyApi({ client }: ApiContext) {
  return {
    /**
     * Onboarded. Block someone, silently. They are never told. Anyone I know of (my network, a
     * chat, an ask, an introduction), as many as I need; 10 strangers per 24 hours, then
     * rate_limited. Safe to repeat.
     */
    async blockUser(userId: Uuid): Promise<void> {
      await unwrap('block_user', nothing, client.rpc('block_user', { p_user: userId }));
    },

    /** Onboarded. Remove my block. Connections are not restored, and nothing sent during the block comes back. */
    async unblockUser(userId: Uuid): Promise<void> {
      await unwrap('unblock_user', nothing, client.rpc('unblock_user', { p_user: userId }));
    },

    /** Onboarded. People I blocked, for Settings. */
    async getBlocked(): Promise<BlockedPerson[]> {
      return unwrap('get_blocked', blockedPeople, client.rpc('get_blocked'));
    },

    /** Onboarded. Report someone to the meshfolk team (20 per hour). "Also block" is a separate blockUser(). */
    async reportUser(input: ReportInput): Promise<void> {
      await unwrap(
        'report_user',
        nothing,
        client.rpc('report_user', {
          p_user: input.user_id,
          p_reason: input.reason,
          p_note: input.note,
        }),
      );
    },

    /**
     * Onboarded. Report one message; the team gets a copy of it. Counts with reportUser() (20 per
     * hour). Offer it before a block: a block hides the messages, and one I cannot see is
     * not_allowed.
     */
    async reportMessage(input: ReportMessageInput): Promise<void> {
      await unwrap(
        'report_message',
        nothing,
        client.rpc('report_message', {
          p_message: input.message_id,
          p_reason: input.reason,
          p_note: input.note,
        }),
      );
    },

    /**
     * Onboarded. Report the person who asked to connect through my code (LinkAsk.id, which names
     * nobody: the server finds them), and block them too with `block`. Also after I answered.
     * Counts with the other reports (20 per hour). Not an ask of mine, or its person is gone:
     * not_allowed.
     */
    async reportLinkAsk(input: ReportLinkAskInput): Promise<void> {
      await unwrap(
        'report_link_ask',
        nothing,
        client.rpc('report_link_ask', {
          p_id: input.id,
          p_reason: input.reason,
          p_note: input.note,
          p_block: input.block,
        }),
      );
    },
  };
}
