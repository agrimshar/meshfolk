// Who is typing in one chat, my own typing signal, and "read" as it happens: all on the chat's
// private channel (src/lib/api/live.ts).
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ConversationChannel, Message } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';

/** Hide someone's dots this long after their last typing signal (Bubble README). */
const SHOWN_MS = 5000;
/** Send "typing" at most this often (Bubble README: one event per 2 s). */
const EVERY_MS = 2000;
/** "Stopped typing" after this long without a keystroke. */
const IDLE_MS = 3000;
/** Realtime not up yet (e.g. after a stack restart): join again this often, up to a minute. */
const JOIN_AGAIN_MS = 10000;
const JOIN_TRIES = 6;
/** The members' read times are fetched at most this often, however many "read" come in. */
const READ_EVERY_MS = 3000;

/** `stored`: the server's messages, newest first. A message from somebody hides their dots at once. */
export function useTyping(conversationId: string, isMember: boolean, stored: readonly Message[]) {
  const client = useQueryClient();
  const channel = useRef<ConversationChannel | null>(null);
  // Who is typing, and the newest message there was when they started.
  const [state, setState] = useState<{ ids: string[]; since: number }>({ ids: [], since: 0 });
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const newestId = useRef(0);
  // When my last "typing" went out. 0: I am not typing.
  const lastSent = useRef(0);

  useEffect(() => {
    newestId.current = stored[0]?.id ?? 0;
  }, [stored]);

  // Join only while I am a member: a chat I left opens read only, with no channel (the server
  // refuses the join and sends nothing to a member who left).
  useEffect(() => {
    if (!isMember) return undefined;
    let closed = false;
    let again: ReturnType<typeof setTimeout> | null = null;
    let reading: ReturnType<typeof setTimeout> | null = null;
    let lastRead = 0;
    const onRead = () => {
      reading ??= setTimeout(() => {
        reading = null;
        lastRead = Date.now();
        void client.invalidateQueries({ queryKey: queryKeys.conversation(conversationId) });
      }, Math.max(0, lastRead + READ_EVERY_MS - Date.now()));
    };
    const join = (attempt: number) => {
      if (closed) return;
      api.realtime
        .joinConversation(conversationId, {
          onTyping: (ids) => {
            setState({ ids, since: newestId.current });
            if (hide.current) clearTimeout(hide.current);
            if (ids.length > 0) hide.current = setTimeout(() => setState({ ids: [], since: 0 }), SHOWN_MS);
          },
          onRead,
        })
        .then((c) => {
          if (closed) void c.leave().catch(() => undefined);
          else channel.current = c;
        })
        .catch(() => {
          if (!closed && attempt < JOIN_TRIES) again = setTimeout(() => join(attempt + 1), JOIN_AGAIN_MS);
        });
    };
    join(0);
    return () => {
      closed = true;
      if (again) clearTimeout(again);
      if (reading) clearTimeout(reading);
      if (hide.current) clearTimeout(hide.current);
      const c = channel.current;
      channel.current = null;
      if (!c) return;
      // "Stopped typing" only if I was, then leave. It can fail (offline, or not_allowed once I
      // left the chat): nothing to do then.
      const wasTyping = lastSent.current !== 0;
      lastSent.current = 0;
      void (wasTyping ? c.setTyping(false) : Promise.resolve())
        .catch(() => undefined)
        .then(() => c.leave())
        .catch(() => undefined);
    };
  }, [conversationId, isMember, client]);

  // A signal of mine that is missed expires by itself on the other side.
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useCallback(() => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
    if (lastSent.current === 0) return;
    lastSent.current = 0;
    void channel.current?.setTyping(false).catch(() => undefined);
  }, []);
  const start = useCallback(() => {
    const now = Date.now();
    if (now - lastSent.current >= EVERY_MS) {
      lastSent.current = now;
      void channel.current?.setTyping(true).catch(() => undefined);
    }
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(stop, IDLE_MS);
  }, [stop]);
  useEffect(() => () => stop(), [stop]);

  return {
    /** Who is typing now. */
    ids: state.ids.filter((id) => !stored.some((m) => m.id > state.since && m.sender_id === id)),
    /** I pressed a key. */
    start,
    /** I sent it, or I am leaving. */
    stop,
  };
}
