// The offline queue's registry: mutation keys and default functions. Kept apart from
// src/lib/offline.ts so that feature files can import it without an import cycle
// (offline.ts imports every feature's offline.ts).
import type { MutationOptions, QueryClient } from '@tanstack/react-query';

import { retryIfRetryable } from './query';

/** Mutation keys of every queued action. Add one here before registering it. */
export const offlineKeys = {
  respondToIntro: ['offline', 'respond_to_intro'],
  submitVouch: ['offline', 'submit_vouch'],
  passOnRequest: ['offline', 'pass_on_request'],
  sendMessage: ['offline', 'send_message'],
} as const;

export type OfflineKey = (typeof offlineKeys)[keyof typeof offlineKeys];

/** What a queued action may set besides its function. Callbacks must not capture screen state. */
export type OfflineMutationOptions<TData, TVariables> = Pick<
  MutationOptions<TData, unknown, TVariables>,
  'onSuccess' | 'onError' | 'onSettled'
> & {
  /** Retries for a network or server failure (never for not_allowed etc.). Default 3. */
  retries?: number;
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

/** Attach every registered function to the client. Called once, before the cache is restored. */
export function applyOfflineMutations(client: QueryClient) {
  for (const [key, { fn, options }] of registry) {
    const { retries = 3, ...callbacks } = options;
    client.setMutationDefaults(key, {
      mutationFn: fn as (v: unknown) => Promise<unknown>,
      // Offline: pause, persist, resume on reconnect (the queue).
      networkMode: 'online',
      retry: retryIfRetryable(retries),
      ...(callbacks as Pick<MutationOptions<unknown, unknown, unknown>, 'onSuccess' | 'onError' | 'onSettled'>),
    });
  }
}
