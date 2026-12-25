// Live updates while signed in: one private channel (src/lib/api/live.ts) that brings my new
// notifications and the messages of my chats. Started by src/features/auth/AppSync.tsx when the
// gate is `ready`, stopped on sign out.
//
//   registry.ts   which domain handles what; each domain's file says what an event refreshes
//                 (an invalidated list refetches now if on screen, else when next shown)
//   feed.ts       notifications: handled once each, and the last one seen
//   versions.ts   which lists changed on the server
//   state.ts      whether updates arrive now (useRealtimeState)
//
// Never depend on an event alone: Realtime can be down for a while, and a phone drops its socket
// in the background. catchUp() asks one small question, getVersions(): is there a notification
// after the last one seen, and which of my lists changed? It reads only those. In a quiet minute
// that is the whole traffic. It runs at the start, when the channel joins or rejoins, when the app
// returns to the foreground, when the device comes back online, when a screen asks
// (checkForChanges), and on a timer: every 60 s, or every 15 s while the channel is down or the
// last question had no answer. A question without an answer is given up after GIVE_UP_MS, so one lost
// request never stops the ones after it. Nobody looking (the app in the background, the browser tab
// hidden) or no network: the timer rests, for coming back asks at once.
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { ApiError } from '../api';
import type { Unsubscribe } from '../api.types';
import { api } from '../backend';
import { isRetryable } from '../errors';
import { createFeed } from './feed';
import { liveDomains } from './registry';
import { caughtUpStore, log, realtimeStore, setStatus } from './state';
import type { LiveTools } from './types';
import { createVersionedLists } from './versions';

export { caughtUpStore, type LiveState, type RealtimeState, useRealtimeState } from './state';

const BACKOFF_MS = [2000, 5000, 10000, 20000, 30000];
const CHECK_MS = 5000;
const CATCH_UP_LIVE_MS = 60_000;
const CATCH_UP_DOWN_MS = 15_000;
/** Screens that change quickly ask once. */
const SCREENS_MS = 2000;
/** Longer than one request may take (src/lib/timeLimit.ts), with a new token before it. */
const GIVE_UP_MS = 45_000;

type Reason = 'start' | 'joined' | 'rejoined' | 'foreground' | 'online' | 'screen' | 'timer';

/** The ones that follow a time without live updates. */
const AFTER_AWAY: readonly Reason[] = ['rejoined', 'foreground', 'online'];

let checkNow: (() => void) | null = null;

/**
 * For a screen that comes into view: asks now what changed, instead of within a minute. A block,
 * for one, reaches the blocked person as no event. Nothing while signed out.
 */
export function checkForChanges(): void {
  checkNow?.();
}

/** Starts listening and the catch-up loop. Returns stop(). */
export function startRealtime(userId: string, client: QueryClient): () => void {
  let stopped = false;
  let catchingUp = false;
  let askedAt = 0;
  let nextReason: Reason | null = null;
  /** The last question had no answer. */
  let failed = false;
  /** Live updates were gone, and no catch-up has got through since. */
  let wasAway = false;
  let stops: Unsubscribe[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const later = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!stopped) run();
    }, ms);
    timers.add(timer);
  };

  const tools: LiveTools = { userId, client, log, later };
  const handlers = liveDomains.map((domain) => domain(tools));
  const feed = createFeed(tools, handlers);
  const lists = createVersionedLists(client, userId);
  const listeners = [feed.listen, ...handlers.flatMap((handler) => handler.listen ?? [])];

  /** What changed, with nothing else read; null when the server answers but does not say. */
  async function askVersions() {
    try {
      const versions = await soon(api.getVersions());
      lists.answered(versions);
      return versions;
    } catch (error) {
      if (isRetryable(error)) throw error;
      return null;
    }
  }

  /** The answer, or a failure as when there is no connection. */
  function soon<T>(answer: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ApiError('network')), GIVE_UP_MS);
    });
    return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer));
  }

  /** One at a time. Asked for during a run, it runs once more: that run may have read too early. */
  async function catchUp(reason: Reason) {
    wasAway ||= AFTER_AWAY.includes(reason);
    if (catchingUp) {
      if (reason !== 'timer') nextReason = reason;
      return;
    }
    catchingUp = true;
    askedAt = Date.now();
    const away = wasAway;
    wasAway = false;
    try {
      const versions = await askVersions();
      if (stopped) return;
      // Signed out elsewhere or suspended: my profile, read again, tells the app.
      const unsure = versions ? null : lists.refreshAll();
      await soon(feed.catchUp(versions?.notifications));
      if (stopped) return;
      const changed = unsure ?? lists.refresh({ starting: reason === 'start' || reason === 'joined' });
      for (const handler of handlers) handler.onCatchUp?.({ changed, versions, wasAway: away });
      failed = false;
      caughtUpStore.set(true);
      log(`catch-up (${reason})${changed.size > 0 ? `: ${[...changed].join(', ')}` : ''}`);
    } catch {
      failed = true;
      wasAway ||= away;
      log(`catch-up failed (${reason})`);
    } finally {
      catchingUp = false;
    }
    const next = nextReason;
    nextReason = null;
    if (next && !stopped) void catchUp(next);
  }

  async function listen(attempt = 0) {
    setStatus('connecting');
    const results = await Promise.allSettled(listeners.map((start) => start()));
    const started = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const complete = started.length === results.length;
    if (stopped || !complete) started.forEach((stop) => void stop());
    if (stopped) return;
    if (complete) {
      stops = started;
      setStatus('live');
      log('live');
      void catchUp('joined');
    } else {
      setStatus('down');
      log('could not join, retrying');
      later(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)], () => void listen(attempt + 1));
    }
  }

  /** A lost channel mostly rejoins by itself. One that the server closed has to be opened again. */
  function checkChannel() {
    if (stops.length === 0) return; // listen() is still at it
    const channel = api.realtime.status();
    const shown = realtimeStore.get().status;
    if (channel === 'live') {
      if (shown !== 'live') {
        setStatus('live');
        void catchUp('rejoined');
      }
      return;
    }
    if (shown === 'live') {
      setStatus('down');
      log('dropped');
    }
    if (channel === 'closed') {
      stops.forEach((stop) => void stop());
      stops = [];
      void listen();
    }
  }

  void catchUp('start');
  void listen();
  checkNow = () => {
    if (Date.now() - askedAt > SCREENS_MS) void catchUp('screen');
  };

  const health = setInterval(() => {
    checkChannel();
    if (AppState.currentState === 'background' || !onlineManager.isOnline()) return;
    const every = realtimeStore.get().status === 'live' && !failed ? CATCH_UP_LIVE_MS : CATCH_UP_DOWN_MS;
    if (Date.now() - askedAt >= every) void catchUp('timer');
  }, CHECK_MS);

  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    checkChannel();
    void catchUp('foreground');
  });
  const online = onlineManager.subscribe((isOnline) => {
    if (isOnline) void catchUp('online');
  });

  return () => {
    stopped = true;
    checkNow = null;
    lists.stop();
    clearInterval(health);
    timers.forEach(clearTimeout);
    appState.remove();
    online();
    stops.forEach((stop) => void stop());
    realtimeStore.set({ status: 'off', log: [] });
    caughtUpStore.set(false);
  };
}
