// First-time tips: one per tab, shown once per account, on any device.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useTip(id)   id 'network' (35) | 'meet' (36) | 'inbox' (37). { visible, title, body,
//              step ("1 of 3"), gotIt(), skipAll(), dismiss() }. Render
//              <Tip title body step onGotIt={gotIt} onSkipAll={skipAll} style={position}/>
//              only while `visible`. A tap anywhere else on the screen calls dismiss()
//              (Tip contract: a tip never blocks). The screen decides nothing else: when a
//              tip applies (someone in the bloom, a card to answer on screen) is decided here.
// ────────────────────────────────────────────────────────────────────────────────────────
//
// How "once" works: the server keeps the closed tips (get_tips / dismiss_tips). A tap closes
// the tip on this device at once (a persisted local list), then tells the server. If that
// fails (offline), the local list keeps it closed and the next app start sends it again.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useSession } from '@/features/auth/session';
import { inboxCardOnScreenStore } from '@/features/inbox/queries';
import { useNetworkQuery } from '@/features/network/queries';
import type { TipId } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { queryKeys } from '@/lib/queryKeys';
import { createStore, useStore } from '@/lib/store';

import { TIP_ORDER, closedTips, tipApplies, tipCopy, tipStep } from './model';

type LocalTips = { userId: string | null; closed: TipId[]; unsent: TipId[] };

const localTips = createStore<LocalTips>({ userId: null, closed: [], unsent: [] }, { persistKey: 'tips' });

function localFor(userId: string | undefined): LocalTips {
  const value = localTips.get();
  return value.userId === userId ? value : { userId: userId ?? null, closed: [], unsent: [] };
}

let sending = false;

function send(userId: string, client: ReturnType<typeof useQueryClient>) {
  const unsent = localFor(userId).unsent;
  if (sending || unsent.length === 0) return;
  sending = true;
  api
    .dismissTips(unsent)
    .then((closed) => {
      client.setQueryData(queryKeys.tips(userId), closed);
      localTips.set((v) => (v.userId === userId ? { ...v, unsent: v.unsent.filter((t) => !closed.includes(t)) } : v));
    })
    .catch(() => undefined)
    .finally(() => {
      sending = false;
    });
}

export type TipModel = {
  visible: boolean;
  title: string;
  body: string;
  step: string;
  gotIt: () => void;
  skipAll: () => void;
  dismiss: () => void;
};

export function useTip(id: TipId): TipModel {
  const { userId, status } = useSession();
  const client = useQueryClient();
  const local = useStore(localTips);
  const server = useQuery({
    queryKey: queryKeys.tips(userId),
    queryFn: () => api.getTips(),
    enabled: status === 'ready',
    staleTime: Infinity,
  });
  const network = useNetworkQuery();
  const inboxCardOnScreen = useStore(inboxCardOnScreenStore);

  // Send closes made offline (or before a restart).
  const mine = local.userId === userId ? local : null;
  const unsentCount = mine?.unsent.length ?? 0;
  useEffect(() => {
    if (userId && status === 'ready' && unsentCount > 0) send(userId, client);
  }, [userId, status, unsentCount, client]);

  const close = (ids: readonly TipId[]) => {
    if (!userId) return;
    const current = localFor(userId);
    localTips.set({
      userId,
      closed: [...new Set([...current.closed, ...ids])],
      unsent: [...new Set([...current.unsent, ...ids])],
    });
    send(userId, client);
  };

  const closed = closedTips(server.data, mine?.closed ?? []);
  // Wait for the server's answer (or the cached one): never flash a tip that was closed on
  // another device.
  const visible =
    status === 'ready' &&
    server.data !== undefined &&
    !closed.has(id) &&
    tipApplies(id, { network: network.data, inboxCardOnScreen });

  return {
    visible,
    ...tipCopy[id],
    step: tipStep(id),
    gotIt: () => close([id]),
    skipAll: () => close(TIP_ORDER),
    dismiss: () => close([id]),
  };
}
