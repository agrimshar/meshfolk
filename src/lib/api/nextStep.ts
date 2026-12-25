import {
  type KeepAskInput,
  type KeptAsk,
  keptAsks,
  type NextStep,
  type NextStepKind,
  nextStepOrNone,
} from '../contract/nextStep.ts';
import { nothing, uuid, type Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/** Asks that are kept, and the one next step. */
export function nextStepApi({ client }: ApiContext) {
  return {
    /**
     * Onboarded. "Keep looking": keeps the words for 60 days, also before I have met anyone, and
     * tells me (kind ask_found) when a contact newly fits. Returns the id; the same words and tags
     * again return the same id (safe to repeat).
     *   invalid_input (1 to 500 characters, tags as anywhere), ask_open_limit (I keep 5),
     * text_not_allowed.
     */
    async keepAsk({ message, tags = [] }: KeepAskInput): Promise<Uuid> {
      return unwrap('keep_ask', uuid, client.rpc('keep_ask', { p_message: message, p_tags: tags }));
    },

    /** Onboarded. The asks I keep, for me alone. */
    async getKeptAsks(): Promise<KeptAsk[]> {
      return unwrap('get_kept_asks', keptAsks, client.rpc('get_kept_asks'));
    },

    /** Onboarded. Stops keeping it. Silent when it is gone already (safe to repeat). */
    async dropAsk(id: Uuid): Promise<void> {
      await unwrap('drop_ask', nothing, client.rpc('drop_ask', { p_id: id }));
    },

    /** Onboarded. The one thing worth doing now, or null. Checked afresh at every call. */
    async getNextStep(): Promise<NextStep | null> {
      return unwrap('get_next_step', nextStepOrNone, client.rpc('get_next_step'));
    },

    /**
     * Onboarded. Closes this reason for good, on every phone; the same person can come back with
     * another one. `ref` is the step's. Silent for one that is not mine (safe to repeat). Closing
     * ask_found closes all I was told about that person so far; what comes later is a new card.
     * Closing ask_closed closes the asks before it too; close it after keepAsk(). Closing thanks is
     * dismissThanks(), and the other way round.
     */
    async dismissStep(kind: NextStepKind, ref: string): Promise<void> {
      await unwrap('dismiss_step', nothing, client.rpc('dismiss_step', { p_kind: kind, p_ref: ref }));
    },
  };
}
