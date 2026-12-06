// Realtime while signed in: one subscription to my notifications and one to messages.
// Started by src/features/auth/session.tsx when the gate is `ready`, stopped on sign out.
//
// What each event refreshes (an invalidated list refetches now if on screen, else when next
// shown; All people and the bloom are the network list):
//   notification connected,      network and search (a new met contact, or an introduced
//     upgraded (both people)     one now met); that contact's page (introduced -> met);
//                                vouch candidates (a new met contact can be one);
//                                appEvents.connected -> the Connected popup (upgraded: with
//                                "You've met in person...") and a new code on Meet, unless it
//                                is the echo of my own scan (src/features/meet/connected.ts)
//   notification already_        appEvents.connected (outcome 'already') -> a new code on
//     connected (the owner)      Meet and, when live, the toast "Already connected with Sam."
//                                Nothing else changed, so no list is refreshed.
//   notification intro_request   inbox (Sam: "Agrim asks for an introduction"). Its vouch
//     (the mutual)               candidates load fresh when its card shows.
//   notification intro_vouched   inbox (Priya: "Sam vouches for Agrim")
//     (the target)
//   notification intro_closed    inbox (the card that waited for me leaves "Needs an answer";
//     (the mutual, waiting       a cancel, a block and a removal look the same)
//     targets)
//   notification intro_accepted  inbox, past requests, chats (the new group chat), network
//     (requester and mutual)     and search (the requester's new introduced contact moves
//                                from "Through your connections" to "Already connected"),
//                                vouch candidates (the mutual: the two are connected now, so
//                                another request from the requester must not offer the
//                                target). The target refreshes the same lists after her own
//                                Accept (src/features/inbox/offline.ts). My ask status (an
//                                accepted request is no longer open).
//   message (any chat I am in)   that chat's cached messages (inserted in place), the Chats
//                                list (last message, unread), and the chat's members after a
//                                system line ("Priya left")
// No event: Pass, Ignore, an expiry, a deleted account (the publication carries inserts only).
// A cancel, a block or a removal comes only as intro_closed, to the people it leaves waiting.
// Unknown kinds are ignored, so an older build keeps working with newer kinds.
// Inbox, Chats and the network list are fetched again each time their screen
// gains focus and after a restart, and catchUp() below refetches Inbox, Chats, my own
// profile row (which signs this device out if my account was deleted elsewhere), and the
// chat details and network list on screen (which drop a person whose account was deleted).
//
// Never depend on an event alone (Realtime can be down for ~25 s after a stack restart, and a
// phone drops its socket in the background). catchUp() reads every notification after the
// last one seen and refetches the open lists. It runs when a subscription comes up, when the
// app returns to the foreground, when the device comes back online, and on a timer (every
// 15 s while a channel is not joined, every 60 s otherwise). The last notification id is
// kept per user on the device, so a cold start catches up too.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import type { AppNotification, Message, Unsubscribe } from './api.types';
import { api, supabase } from './backend';
import { upsertMessages } from './cache';
import { appEvents, CONNECTED_REPLAY_MS } from './events';
import { queryKeys } from './queryKeys';
import { createStore, useStore } from './store';

export type ChannelStatus = 'off' | 'connecting' | 'live' | 'down';

export type RealtimeState = {
  notifications: ChannelStatus;
  messages: ChannelStatus;
  /** The last 40 events, newest first (development harness and debugging only). */
  log: string[];
};

const realtimeStore = createStore<RealtimeState>({ notifications: 'off', messages: 'off', log: [] });

/** Development harness: channel states and recent events. */
export function useRealtimeState(): RealtimeState {
  return useStore(realtimeStore);
}

function log(text: string) {
  const line = `${new Date().toISOString().slice(11, 23)} ${text}`;
  realtimeStore.set((s) => ({ ...s, log: [line, ...s.log].slice(0, 40) }));
}

function setStatus(channel: 'notifications' | 'messages', status: ChannelStatus) {
  realtimeStore.set((s) => (s[channel] === status ? s : { ...s, [channel]: status }));
}

const BACKOFF_MS = [2000, 5000, 10000, 20000, 30000];

/** Start both subscriptions and the catch-up loop. Returns stop(). */
export function startRealtime(userId: string, client: QueryClient): () => void {
  let stopped = false;
  let lastId: number | null = null;
  const lastIdKey = `meshfolk-local:last-notification:${userId}`;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const unsubscribers: Unsubscribe[] = [];
  let chatsTimer: ReturnType<typeof setTimeout> | null = null;
  let catchingUp: Promise<void> | null = null;

  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t);
      if (!stopped) fn();
    }, ms);
    timers.add(t);
  };

  const rememberId = (id: number) => {
    if (lastId === null || id > lastId) {
      lastId = id;
      void AsyncStorage.setItem(lastIdKey, String(id)).catch(() => undefined);
    }
  };

  const refreshChatsSoon = () => {
    if (chatsTimer) return;
    chatsTimer = setTimeout(() => {
      chatsTimer = null;
      if (!stopped) void client.invalidateQueries({ queryKey: queryKeys.chats });
    }, 300);
  };

  // Live events are deduplicated by id; only catch-up moves the stored cursor, so a live
  // event that arrives before an older missed one never makes catch-up skip the older one.
  const seen = new Set<number>();

  function applyNotification(n: AppNotification, live: boolean) {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    log(`notification ${n.kind}${live ? '' : ' (catch-up)'}`);
    switch (n.kind) {
      case 'connected':
      case 'upgraded':
      case 'already_connected': {
        if (n.kind !== 'already_connected') {
          void client.invalidateQueries({ queryKey: queryKeys.network });
          void client.invalidateQueries({ queryKey: queryKeys.searchAll });
          void client.invalidateQueries({ queryKey: queryKeys.vouchCandidatesAll });
          if (n.actor_id) void client.invalidateQueries({ queryKey: queryKeys.profile(n.actor_id), exact: true });
        }
        const recent = Date.now() - new Date(n.created_at).getTime() < CONNECTED_REPLAY_MS;
        if (n.actor_id && (live || recent)) {
          appEvents.connected.emit({
            contactId: n.actor_id,
            source: 'notification',
            outcome: n.kind === 'upgraded' ? 'upgraded' : n.kind === 'already_connected' ? 'already' : 'connected',
            live,
          });
        }
        break;
      }
      case 'intro_request':
      case 'intro_vouched':
      case 'intro_closed':
        void client.invalidateQueries({ queryKey: queryKeys.inbox });
        break;
      case 'intro_accepted':
        void client.invalidateQueries({ queryKey: queryKeys.inbox });
        void client.invalidateQueries({ queryKey: queryKeys.askStatus });
        void client.invalidateQueries({ queryKey: queryKeys.pastRequests });
        void client.invalidateQueries({ queryKey: queryKeys.chats });
        void client.invalidateQueries({ queryKey: queryKeys.network });
        void client.invalidateQueries({ queryKey: queryKeys.searchAll });
        void client.invalidateQueries({ queryKey: queryKeys.vouchCandidatesAll });
        break;
    }
  }

  function applyMessage(m: Message) {
    log(`message ${m.kind} in ${m.conversation_id.slice(0, 8)}`);
    upsertMessages(client, m.conversation_id, [m]);
    refreshChatsSoon();
    if (m.kind === 'system') {
      void client.invalidateQueries({ queryKey: queryKeys.conversation(m.conversation_id) });
    }
  }

  async function runCatchUp(reason: string) {
    try {
      if (lastId === null) {
        const stored = await AsyncStorage.getItem(lastIdKey).catch(() => null);
        if (stored) lastId = Number(stored);
      }
      if (lastId === null) {
        // First run on this device: nothing to replay, only learn where we are.
        const latest = await api.listNotifications({ limit: 1 });
        const newest = latest[latest.length - 1];
        lastId = newest ? newest.id : 0;
        void AsyncStorage.setItem(lastIdKey, String(lastId)).catch(() => undefined);
      } else {
        for (let page = 0; page < 5; page += 1) {
          const batch = await api.listNotifications({ after_id: lastId, limit: 100 });
          for (const n of batch) {
            applyNotification(n, false);
            rememberId(n.id);
          }
          if (batch.length < 100) break;
        }
      }
      // Messages have no cursor of their own: refetch what is on screen.
      void client.invalidateQueries({ queryKey: queryKeys.chats });
      // My own row too: if my account was deleted on another device, this read answers
      // unauthenticated and the app signs out here (src/lib/query.ts), within a minute.
      void client.invalidateQueries({ queryKey: queryKeys.myProfile(userId), exact: true });
      void client.invalidateQueries({ queryKey: queryKeys.inbox });
      void client.invalidateQueries({ queryKey: queryKeys.messagesAll, refetchType: 'active' });
      // A deleted account sends no event: refresh the chat details and the network on screen,
      // so they drop that person within a minute.
      void client.invalidateQueries({ queryKey: queryKeys.conversationAll, refetchType: 'active' });
      void client.invalidateQueries({ queryKey: queryKeys.network, exact: true, refetchType: 'active' });
      log(`catch-up (${reason})`);
    } catch {
      log(`catch-up failed (${reason})`);
    }
  }

  function catchUp(reason: string) {
    if (stopped) return Promise.resolve();
    if (!catchingUp) {
      catchingUp = runCatchUp(reason).finally(() => {
        catchingUp = null;
      });
    }
    return catchingUp;
  }

  function subscribe(
    channel: 'notifications' | 'messages',
    open: () => Promise<Unsubscribe>,
    attempt = 0,
  ) {
    if (stopped) return;
    setStatus(channel, 'connecting');
    open()
      .then((unsubscribe) => {
        if (stopped) {
          void unsubscribe();
          return;
        }
        unsubscribers.push(unsubscribe);
        setStatus(channel, 'live');
        log(`${channel} live`);
        void catchUp(`${channel} subscribed`);
      })
      .catch(() => {
        setStatus(channel, 'down');
        log(`${channel} failed, retrying`);
        later(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)], () => subscribe(channel, open, attempt + 1));
      });
  }

  subscribe('notifications', () => api.realtime.onNotification((n) => applyNotification(n, true)));
  subscribe('messages', () => api.realtime.onMessage(applyMessage));

  // Health: realtime-js rejoins a dropped channel by itself; until it has, poll.
  let sinceCatchUp = 0;
  const health = setInterval(() => {
    if (stopped) return;
    const channels = supabase.getChannels();
    const joined = (prefix: string) =>
      channels.some((c) => c.topic.startsWith(`realtime:${prefix}:`) && c.state === 'joined');
    for (const name of ['notifications', 'messages'] as const) {
      const current = realtimeStore.get()[name];
      if (current === 'connecting') continue;
      const ok = joined(name);
      if (ok && current !== 'live') {
        setStatus(name, 'live');
        void catchUp(`${name} rejoined`);
      } else if (!ok && current === 'live') {
        setStatus(name, 'down');
        log(`${name} dropped`);
      }
    }
    sinceCatchUp += 5;
    const state = realtimeStore.get();
    const healthy = state.notifications === 'live' && state.messages === 'live';
    if (sinceCatchUp >= (healthy ? 60 : 15)) {
      sinceCatchUp = 0;
      void catchUp('timer');
    }
  }, 5000);

  const appState = AppState.addEventListener('change', (s) => {
    if (s === 'active') void catchUp('foreground');
  });
  const online = onlineManager.subscribe((isOnline) => {
    if (isOnline) void catchUp('online');
  });

  return () => {
    stopped = true;
    clearInterval(health);
    timers.forEach(clearTimeout);
    if (chatsTimer) clearTimeout(chatsTimer);
    appState.remove();
    online();
    unsubscribers.forEach((u) => void u());
    realtimeStore.set({ notifications: 'off', messages: 'off', log: [] });
  };
}
