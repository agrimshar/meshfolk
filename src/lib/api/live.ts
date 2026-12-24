// My live channel: the one private topic on which the server tells this device what is new.
// private.send_live() sends there, one named event at a time (supabase/migrations, "Private live
// updates"); listeners share the channel, which opens with the first and closes with the last.
//
// A new live event: a trigger that calls private.send_live(user, '<event>', payload), its schema
// in src/lib/contract, and `on<Event>` in the domain's module here, built on live.on().
import type { RealtimeChannel } from '@supabase/supabase-js';

import type { LiveStatus, Unsubscribe } from '../contract/realtime.ts';
import type { Schema } from '../contract/schema.ts';
import { type ApiContext, ApiError, check, type MeshfolkClient } from './context.ts';

/**
 * The topic of a signed-in device: "user:<me>:<session>", both read from its access token. Only
 * that session may join it, and signing out anywhere ends it at once.
 */
export function liveTopic(accessToken: string): string {
  const claims = (accessToken.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
  const { sub, session_id } = JSON.parse(atob(claims)) as { sub?: string; session_id?: string };
  if (!sub || !session_id) throw new ApiError('unauthenticated');
  return `user:${sub}:${session_id}`;
}

/**
 * The only way the app opens a channel. Private: the policies on realtime.messages decide who
 * joins. A public channel is open to anyone with the app's public key.
 */
export function privateChannel(client: MeshfolkClient, topic: string): RealtimeChannel {
  return client.channel(topic, { config: { private: true } });
}

/** Subscribes, and resolves once joined. Call client.realtime.setAuth() before. */
export function waitForSubscribed(channel: RealtimeChannel): Promise<void> {
  return new Promise((resolve, reject) => {
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') resolve();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        reject(new ApiError(status === 'CHANNEL_ERROR' ? 'not_allowed' : 'network', { cause: err }));
      }
    });
  });
}

export interface Live {
  /** Calls back with each payload of one event, checked. Resolves once listening. */
  on: <T>(event: string, schema: Schema<T>, handler: (value: T) => void) => Promise<Unsubscribe>;
  status: () => LiveStatus;
}

interface Listener {
  event: string;
  deliver: (payload: unknown) => void;
}

interface Joined {
  topic: string;
  channel: RealtimeChannel;
  listeners: Set<Listener>;
  ready: Promise<void>;
}

export function createLive({ client, session }: ApiContext): Live {
  let current: Joined | undefined;
  // A topic has one channel at a time, so a new one waits until the old one has left.
  const leaving = new Map<string, Promise<void>>();

  async function close(joined: Joined): Promise<void> {
    if (current === joined) current = undefined;
    if (leaving.has(joined.topic)) return leaving.get(joined.topic);
    // Closed by the server: gone already.
    if (joined.channel.state === 'closed') return undefined;
    const left = client
      .removeChannel(joined.channel)
      .then(() => undefined)
      .finally(() => leaving.delete(joined.topic));
    leaving.set(joined.topic, left);
    return left;
  }

  function join(topic: string): Joined {
    const listeners = new Set<Listener>();
    const channel = privateChannel(client, topic).on('broadcast', { event: '*' }, ({ event, payload }) => {
      for (const listener of [...listeners]) if (listener.event === event) listener.deliver(payload);
    });
    const joined: Joined = {
      topic,
      channel,
      listeners,
      ready: waitForSubscribed(channel).catch(async (error: unknown) => {
        await close(joined);
        throw error;
      }),
    };
    return joined;
  }

  async function add(listener: Listener): Promise<Joined> {
    const { access_token } = await session();
    const topic = liveTopic(access_token);
    await client.realtime.setAuth(access_token);
    while (leaving.has(topic)) await leaving.get(topic);
    // From here to the return nothing waits, so two listeners never open two channels.
    if (current?.topic !== topic || current.channel.state === 'closed') current = join(topic);
    current.listeners.add(listener);
    return current;
  }

  return {
    async on(event, schema, handler) {
      const listener: Listener = {
        event,
        deliver: (payload) => handler(check(`realtime.${event}`, schema, payload).value),
      };
      const joined = await add(listener);
      await joined.ready;
      return async () => {
        joined.listeners.delete(listener);
        if (joined.listeners.size === 0) await close(joined);
      };
    },

    status() {
      const state = current?.channel.state;
      if (state === 'joined') return 'live';
      return state === undefined || state === 'closed' ? 'closed' : 'waiting';
    },
  };
}
