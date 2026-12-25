// The offline queue's registry: mutation keys and default functions, and how a person's own
// step takes an unsent item out of the queue. Kept apart from src/lib/offline.ts so that
// feature files can import it without an import cycle (offline.ts imports every feature's
// offline.ts).
import type { MutationOptions, QueryClient } from '@tanstack/react-query';

import { ApiError } from './api/context';
import { isMine, mayStillSend, retryIfRetryable } from './query';

/** Mutation keys of every queued action. Add one here before registering it. */
export const offlineKeys = {
  respondToIntro: ['offline', 'respond_to_intro'],
  submitVouch: ['offline', 'submit_vouch'],
  passOnRequest: ['offline', 'pass_on_request'],
  helpDirectly: ['offline', 'help_directly'],
  sendMessage: ['offline', 'send_message'],
  setNote: ['offline', 'set_note'],
  answerIntroduction: ['offline', 'answer_introduction'],
} as const;

export type OfflineKey = (typeof offlineKeys)[keyof typeof offlineKeys];

/** What a queued action may set besides its function. Callbacks must not capture screen state. */
export type OfflineMutationOptions<TData, TVariables> = Pick<
  MutationOptions<TData, unknown, TVariables>,
  'onSuccess' | 'onError' | 'onSettled'
> & {
  /** Retries for a network or server failure (never for not_allowed etc.). Default 3. */
  retries?: number;
  /**
   * How long it may wait offline and still be sent by itself (default WAIT_DAYS, 7). Older: it
   * fails with the code too_old. Infinity for something that is never too late, like a note.
   */
  waitDays?: number;
};

type Entry = {
  fn: (variables: never) => Promise<unknown>;
  options: OfflineMutationOptions<never, never>;
};

const registry = new Map<OfflineKey, Entry>();

/**
 * Register the function that performs a queued action. Call at module scope in
 * src/features/<feature>/offline.ts; that file is imported by src/lib/offline.ts.
 */
export function registerOfflineMutation<TData, TVariables>(
  key: OfflineKey,
  fn: (variables: TVariables) => Promise<TData>,
  options: OfflineMutationOptions<TData, TVariables> = {},
) {
  registry.set(key, {
    fn: fn as (variables: never) => Promise<unknown>,
    options: options as unknown as OfflineMutationOptions<never, never>,
  });
}

type Callbacks = Pick<MutationOptions<unknown, unknown, unknown>, 'onSuccess' | 'onError' | 'onSettled'>;

/**
 * Attach every registered function to the client. Called once, before the cache is restored.
 *
 * An action is sent only while the person who queued it is signed in, looked up right before each
 * try, and its answer touches only their lists: nobody's words go into another account.
 */
export function applyOfflineMutations(client: QueryClient) {
  for (const [key, { fn, options }] of registry) {
    const { retries = 3, waitDays, ...rest } = options;
    const { onSuccess, onError, onSettled } = rest as Callbacks;
    client.setMutationDefaults(key, {
      mutationFn: async (variables: unknown) => {
        const mine = await mayStillSend(variables).catch((cause: unknown) => {
          throw new ApiError('network', { cause });
        });
        if (!mine) throw new ApiError('not_allowed');
        return (fn as (v: unknown) => Promise<unknown>)(variables);
      },
      // Offline: pause, keep on the device, resume on reconnect (the queue).
      networkMode: 'online',
      // A failed one stays until it is sent, refused for good or discarded by the person. The
      // queue store takes out what went through (src/lib/queueStore.ts).
      gcTime: Infinity,
      meta: { waitDays },
      retry: retryIfRetryable(retries),
      onSuccess: (data, v, ...more) => (isMine(v) ? onSuccess?.(data, v, ...more) : undefined),
      onError: (error, v, ...more) => (isMine(v) ? onError?.(error, v, ...more) : undefined),
      onSettled: (data, error, v, ...more) => (isMine(v) ? onSettled?.(data, error, v, ...more) : undefined),
    });
  }
}

/**
 * The person gives up one unsent item, or the place it belongs to: `matches` gets the variables
 * of each queued mutation with this key. Out of memory now, and off the device with the next save.
 *
 *   discardQueued(client, offlineKeys.sendMessage, (v) => v.client_id === clientId)
 *   discardQueued(client, offlineKeys.sendMessage, (v) => v.conversation_id === chatId)
 */
export function discardQueued(client: QueryClient, key: OfflineKey, matches: (variables: Record<string, unknown>) => boolean) {
  const cache = client.getMutationCache();
  for (const m of cache.findAll({ mutationKey: key })) {
    if (matches((m.state.variables ?? {}) as Record<string, unknown>)) cache.remove(m);
  }
}

/** Is something of mine not sent yet, waiting or failed? Signing out deletes it (forget.ts). */
export function hasUnsent(client: QueryClient): boolean {
  const unsent = client.getMutationCache().findAll({ mutationKey: ['offline'] });
  return unsent.some(({ state }) => state.status === 'pending' || state.status === 'error');
}
