// Keeps the offline queue (src/lib/offline.ts) on the device while the app runs, in its own
// place with its own format (src/lib/savedQueue.ts). src/lib/query.ts makes the one store.
//
// - Every change to a queued mutation is saved at once, not throttled: an action is on the
//   device before the person can close the app.
// - What is kept: waiting and on its way (sent again after a restart; a message's client_id
//   makes it land once), and failed, until it is sent, refused for good or discarded.
// - Whose it is: the owner is read at the moment of writing, together with the queue, and
//   nothing is written for nobody. In memory each action keeps its owner (ownerOf): TanStack goes
//   on trying one that a sign-out took out of the queue, and by then somebody else may be here.
// - The saved queue is read once in a run, so an error screen that starts the providers again
//   queues nothing twice. Until it is read, nothing is written over it.
import { notifyManager, type Mutation, type QueryClient } from '@tanstack/react-query';

import { errorCode, isRetryable } from './errors';
import { report } from './report';
import { byTime, isTooOld, itemId, mergeQueue, readQueue, reviveItem, subjectOf, writeQueue, type QueueItem } from './savedQueue';
import { createSlot, type TextStorage } from './slot';

export const QUEUE_STORAGE_KEY = 'meshfolk-offline-queue';

const MESSAGE = 'send_message';

type AnyMutation = Mutation<any, any, any, any>;

export type QueueStore = {
  /** Once, at start: load the saved queue of the person signed in, plus `more` (an older build's). */
  restore: (person: string | null, more?: readonly QueueItem[]) => Promise<void>;
  /** Mark what waited too long as failed, before it would be sent. */
  holdBackOld: () => void;
  /** Sign out, or another person: forget it here and on the device. */
  forget: () => Promise<void>;
  /** Who queued the action with these variables (the object itself, not a copy). */
  ownerOf: (variables: unknown) => string | null;
};

/** The second part of a queued mutation's key ('send_message'), or null for any other mutation. */
function actionOf(m: AnyMutation): string | null {
  const key = m.options.mutationKey;
  return key?.[0] === 'offline' && typeof key[1] === 'string' ? key[1] : null;
}

const waitDaysOf = (meta: unknown) => (meta as { waitDays?: number } | undefined)?.waitDays;

export function createQueueStore(options: {
  client: QueryClient;
  storage: TextStorage | null;
  /** The signed-in person whose queue is in memory now. */
  owner: () => string | null;
  /** Storage is full: give up the cached copy, which can be loaded again. */
  makeRoom: () => Promise<void>;
}): QueueStore {
  const { client, storage, owner, makeRoom } = options;
  const cache = client.getMutationCache();
  const slot = createSlot(storage, QUEUE_STORAGE_KEY);
  /** Ids this run has held in memory. Saved items outside it belong to another tab or build. */
  const known = new Set<string>();
  /** A try failed on the way, so the server may have done it all the same. */
  const mayHaveArrived = new WeakSet<AnyMutation>();
  const owners = new WeakMap<object, string>();
  let restored = false;
  let saving = false;

  function toItem(m: AnyMutation): QueueItem | null {
    const action = actionOf(m);
    const { status, variables, submittedAt, error, isPaused } = m.state;
    if (!action || (status !== 'pending' && status !== 'error')) return null;
    const code = status === 'error' ? errorCode(error) : undefined;
    // Refused for good: src/features/chat/offline.ts drops it a moment later.
    if (action === MESSAGE && code === 'not_allowed') return null;
    return {
      id: itemId(action, variables, submittedAt),
      action,
      variables: variables as Record<string, unknown>,
      at: submittedAt,
      state: code ? 'failed' : 'waiting',
      ...(code ? { code } : null),
      ...(!code && (!isPaused || mayHaveArrived.has(m)) ? { tried: true as const } : null),
      ...(m.options.scope ? { scope: m.options.scope.id } : null),
    };
  }

  function compose(stored: string | null): string | null | undefined {
    const me = owner();
    if (!me || !restored) return undefined;
    const mine = cache.getAll().flatMap((m) => toItem(m) ?? []);
    for (const item of mine) known.add(item.id);
    return writeQueue(me, mergeQueue(readQueue(stored), mine, me, known));
  }

  function save() {
    if (saving) return;
    saving = true;
    const write = () =>
      slot.update((stored) => {
        saving = false;
        return compose(stored);
      });
    write()
      .catch(async () => {
        await makeRoom();
        await write();
      })
      .catch((error: unknown) => {
        saving = false;
        report(error, 'storage');
      });
  }

  function build(item: QueueItem) {
    const failed = item.state === 'failed';
    const error = failed ? { code: item.code ?? 'network' } : null;
    const m: AnyMutation = cache.build<unknown, unknown, unknown, unknown>(
      client,
      { mutationKey: ['offline', item.action], ...(item.scope ? { scope: { id: item.scope } } : null) },
      {
        context: undefined,
        data: undefined,
        error,
        failureCount: failed ? 1 : 0,
        failureReason: error,
        isPaused: !failed,
        status: failed ? 'error' : 'pending',
        variables: item.variables,
        submittedAt: item.at,
      },
    );
    if (item.tried) mayHaveArrived.add(m);
    known.add(item.id);
  }

  cache.subscribe((event) => {
    if (event.type !== 'added' && event.type !== 'removed' && event.type !== 'updated') return;
    const m = event.mutation as AnyMutation;
    const action = actionOf(m);
    if (!action) return;
    const { variables } = m.state;
    const me = owner();
    if (me && typeof variables === 'object' && variables && !owners.has(variables)) owners.set(variables, me);
    if (event.type === 'updated') {
      const change = event.action;
      // Every queued mutation stays until something here removes it (gcTime is Infinity).
      if (change.type === 'success') drop(m);
      // A new answer or a new try takes the place of the failed one.
      if (change.type === 'pending') replaceFailed(m);
      if (change.type === 'failed' && isRetryable(change.error)) mayHaveArrived.add(m);
      // Refused after a try that may have arrived: most likely it did. The lists load again
      // (onSettled) and show how it stands, so no "This request has closed." for an answer
      // that went through.
      if (change.type === 'error' && action !== MESSAGE && errorCode(change.error) === 'not_allowed' && mayHaveArrived.has(m)) {
        drop(m);
      }
    }
    save();
  });

  /** After the mutation has finished its own bookkeeping. */
  function drop(m: AnyMutation) {
    queueMicrotask(() => cache.remove(m));
  }

  function replaceFailed(next: AnyMutation) {
    const subject = subjectOf(next.state.variables);
    if (!subject) return;
    for (const m of cache.getAll()) {
      if (m === next || !actionOf(m) || m.state.status !== 'error' || subjectOf(m.state.variables) !== subject) continue;
      if (isRetryable(m.state.error)) mayHaveArrived.add(next);
      drop(m);
    }
  }

  return {
    async restore(person, more = []) {
      if (restored) return;
      let raw: string | null = null;
      try {
        raw = await slot.read();
      } catch (error) {
        report(error, 'storage');
      }
      if (restored) return;
      restored = true;
      const saved = readQueue(raw);
      if (saved?.damaged) report({ code: 'queue_damaged' }, 'storage');
      if (!person || (saved && saved.owner !== person)) await slot.remove();
      if (!person || owner() !== person) return;
      const now = Date.now();
      const mine = saved?.owner === person ? saved.items : [];
      notifyManager.batch(() => {
        for (const item of byTime([...more, ...mine])) {
          const defaults = client.getMutationDefaults(['offline', item.action]);
          // An action this build does not have stays on the device for the build that does.
          if (defaults.mutationFn) build(reviveItem(item, now, waitDaysOf(defaults.meta)));
        }
      });
      save();
    },

    holdBackOld() {
      const now = Date.now();
      for (const m of cache.getAll()) {
        if (!actionOf(m) || !m.state.isPaused || !isTooOld(m.state.submittedAt, now, waitDaysOf(m.options.meta))) continue;
        const item = toItem(m);
        cache.remove(m);
        if (item) build({ ...item, state: 'failed', code: 'too_old' });
      }
    },

    ownerOf: (variables) => (typeof variables === 'object' && variables ? (owners.get(variables) ?? null) : null),

    async forget() {
      known.clear();
      cache.clear();
      await slot.update((stored) => {
        // The next person may be signed in by the time this is written: then theirs is kept.
        const me = owner();
        if (me && restored) return compose(stored);
        return me && readQueue(stored)?.owner === me ? undefined : null;
      });
    },
  };
}
