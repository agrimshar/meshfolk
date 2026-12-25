// Notifications on this phone. Everything here does nothing where pushes cannot arrive (the web,
// Expo Go on Android, an Android build without its Firebase file): `pushEngine` is null there.
//
// useNotificationAccess()   For Settings: { access: 'none' | 'loading' | 'ask' | 'granted' |
//                           'blocked', request(), openSettings() }. 'none': hide it all.
// usePushHost()             For PushHost, once at the root:
//   - The phone is registered after every sign-in and at every start, once it may be told: the
//     server forgets its address with the session. After a sign-out the phone also stops by itself,
//     so an account that signed out offline tells it nothing more.
//   - A tap opens the screen it is about once the gate lets the person in; signed out it is dropped.
//   - A banner while the app is open stays away for the chat or the Inbox in front, and opening a
//     chat clears its notifications from the phone's list. Behind App lock nothing is in front.
//   - Our own question: `card`, once per phone, after the first connection or the first ask.
// useTimeZone()             Tells the server which time zone I am in (also on the web), so that a
//                           reminder comes by day. At every start and when it changed.
import { focusManager, useMutation } from '@tanstack/react-query';
import { usePathname, useRootNavigationState } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { useAnyPopupOpen } from '@/components/openPopups';
import { useSession } from '@/features/auth/session';
import { useAboutDue } from '@/features/onboarding/useAboutAfterConnecting';
import { useAppOpen } from '@/features/settings/lock/state';
import { useTourStage } from '@/features/tour/hooks';
import { api } from '@/lib/backend';
import { isUnexpected } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { nav, routes } from '@/lib/nav';
import { useIsOnline } from '@/lib/online';
import { report } from '@/lib/report';
import { createStore, useStore } from '@/lib/store';

import { pushEngine } from './engine';
import { isAbout, isCalmPlace, sessionIdOf, showsWhileOpen, tapTarget } from './model';
import type { PushPermission } from './types';

/** What the system allows now; null until it was read. */
const permissionStore = createStore<PushPermission | null>(null);
/** Our card was answered on this phone. Forgotten at sign-out: the next person is asked too. */
const cardAnswered = createStore(false, { persistKey: 'push-asked' });

/** Long enough for the popup before it to have left, and for the eye to land on the screen. */
const CARD_AFTER_MS = 700;

async function readPermission() {
  if (pushEngine) permissionStore.set(await pushEngine.permission());
}

async function askSystem() {
  if (pushEngine) permissionStore.set(await pushEngine.request());
}

/** Is the app in front? Turns true again each time the person comes back to it. */
function useInFront(): boolean {
  return useSyncExternalStore(
    (onChange) => focusManager.subscribe(onChange),
    () => focusManager.isFocused(),
    () => true,
  );
}

export type NotificationAccess = {
  access: 'none' | 'loading' | PushPermission;
  /** The system question. When it was answered with no before, `access` turns 'blocked'. */
  request: () => void;
  openSettings: () => void;
};

export function useNotificationAccess(): NotificationAccess {
  const permission = useStore(permissionStore);
  const ask = useMutation({ mutationFn: askSystem });
  return {
    access: pushEngine ? (permission ?? 'loading') : 'none',
    request: () => {
      cardAnswered.set(true);
      if (!ask.isPending) ask.mutate();
    },
    openSettings: () => pushEngine?.openSettings(),
  };
}

// ── The address of this phone ──────────────────────────────────────────────────────────────

/** The sign-in this phone is registered for. */
let registeredFor: string | null = null;
let last: Promise<void> = Promise.resolve();

/** One at a time: a sign-out must not overtake the registration it takes back, nor the other way round. */
function inTurn(run: () => Promise<void>): void {
  last = last.then(run).catch((error: unknown) => {
    if (isUnexpected(error)) report(error, 'action');
  });
}

function register(sessionId: string, again = false) {
  const engine = pushEngine;
  if (!engine) return;
  inTurn(async () => {
    if (registeredFor === sessionId && !again) return;
    await api.registerPushToken(await engine.token(), engine.platform);
    registeredFor = sessionId;
  });
}

function forget() {
  const engine = pushEngine;
  if (!engine) return;
  inTurn(async () => {
    registeredFor = null;
    await engine.forget();
  });
}

export type PushHostModel = { card: { visible: boolean; accept: () => void; decline: () => void } };

export function usePushHost(): PushHostModel {
  const { status, session } = useSession();
  const ready = status === 'ready';
  const signedOut = status === 'signedOut';
  const sessionId = sessionIdOf(session?.access_token);
  const permission = useStore(permissionStore);
  const inFront = useInFront();
  const online = useIsOnline();
  const pathname = usePathname();

  // The permission can change in the phone's settings while the app is away.
  useEffect(() => {
    if (inFront) void readPermission();
  }, [inFront, status]);

  // A failed try is made again when the phone is online or in front again.
  useEffect(() => {
    if (ready && sessionId && permission === 'granted' && online && inFront) register(sessionId);
  }, [ready, sessionId, permission, online, inFront]);
  useEffect(() => {
    if (!ready || !sessionId) return undefined;
    return pushEngine?.onNewToken(() => register(sessionId, true));
  }, [ready, sessionId]);
  useEffect(() => {
    if (signedOut) forget();
  }, [signedOut]);

  usePushTaps(status, pathname);

  // Behind App lock no screen is in front: its banners come, and nothing leaves the phone's list.
  const appOpen = useAppOpen();
  const front = useRef('');
  useEffect(() => {
    front.current = appOpen ? pathname : '';
    if (inFront && appOpen) void pushEngine?.clear((data) => isAbout(data, pathname)).catch(() => undefined);
  }, [pathname, inFront, appOpen]);
  useEffect(() => {
    pushEngine?.showWhileOpen((data) => showsWhileOpen(data, front.current));
  }, []);

  return { card: useCard(ready && permission === 'ask', pathname) };
}

/** A tap opens its screen on top of where the person is, once they are in. */
function usePushTaps(status: ReturnType<typeof useSession>['status'], pathname: string) {
  const [target, setTarget] = useState<string | null>(null);
  const mounted = Boolean(useRootNavigationState()?.key);
  useEffect(() => pushEngine?.onTap((data) => setTarget(tapTarget(data))), []);

  // `/` still has to hand over to the first screen.
  const landed = status === 'ready' && mounted && pathname !== '/';
  const dropped = status !== 'ready' && status !== 'loading' && status !== 'error';
  useEffect(() => {
    if (!target || !(landed || dropped)) return;
    // Once: it leaves the state as it is used.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTarget(null);
    if (dropped || target === pathname) return;
    if (target === routes.inboxRequests) nav.dismissTo(target);
    else nav.push(target);
  }, [target, landed, dropped, pathname]);
}

/** Our question: after a connection or an ask, on a tab, with nothing else in front. */
function useCard(allowed: boolean, pathname: string): PushHostModel['card'] {
  const answered = useStore(cardAnswered);
  const popupOpen = useAnyPopupOpen();
  const touring = useTourStage().hidden;
  const aboutDue = useAboutDue();
  const [wanted, setWanted] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const want = () => setWanted(true);
    const off = [appEvents.connected.on((e) => (e.outcome === 'already' ? undefined : want())), appEvents.asked.on(want)];
    return () => off.forEach((stop) => stop());
  }, []);

  const show = wanted && allowed && !answered && !popupOpen && !touring && !aboutDue && isCalmPlace(pathname);
  useEffect(() => {
    if (!show || open) return undefined;
    const timer = setTimeout(() => setOpen(true), CARD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [show, open]);

  const answer = useCallback(() => {
    cardAnswered.set(true);
    setOpen(false);
    setWanted(false);
  }, []);
  return {
    visible: open && allowed,
    accept: () => {
      answer();
      void askSystem();
    },
    decline: answer,
  };
}

// ── The time zone ──────────────────────────────────────────────────────────────────────────

/** What the server was told last, in this run of the app: which sign-in, which zone. */
let toldZone = '';

export function useTimeZone(): void {
  const { status, session } = useSession();
  const sessionId = sessionIdOf(session?.access_token);
  const ready = status === 'ready';
  const inFront = useInFront();
  const online = useIsOnline();
  useEffect(() => {
    if (!ready || !online || !inFront) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const told = `${sessionId} ${zone}`;
    if (!zone || told === toldZone) return;
    toldZone = told;
    api.setTimeZone(zone).catch((error: unknown) => {
      // Said again when the phone is back online or in front.
      if (toldZone === told) toldZone = '';
      if (isUnexpected(error)) report(error, 'action');
    });
  }, [ready, sessionId, online, inFront]);
}
