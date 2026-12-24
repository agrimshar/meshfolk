// /c/<token>: a code opened as a link, by a phone camera on the web or as meshfolk://c/<token>.
// What the page shows is linkView (linkModel.ts); what it keeps is pendingConnect.ts.
import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { useSession } from '@/features/auth/session';
import { api } from '@/lib/backend';
import { env } from '@/lib/env';
import { errorText } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { useStore } from '@/lib/store';

import { unlockChime } from './chime';
import { showAccepted } from './connected';
import { appStoreLink, joinIsOver, linkCopy, linkView, shouldClaim, waitingUntil } from './linkModel';
import { parseConnectToken } from './model';
import { arriveOnMeet, askOwner, claimCode, forgetCode, pendingConnectStore, noteLinkPage } from './pendingConnect';
import { isFramed, usePageVisible } from './usePageVisible';

/** While the code lives and no answer came, ask again this often. */
const CLAIM_RETRY_MS = 3_000;
/** Waiting: the notification comes at once and looks at once; this catches a missed one. */
const POLL_MS = 4_000;

type Press = { label: string; onPress: () => void };

export type ConnectLinkModel =
  /** The plain ground. */
  | { view: 'nothing' }
  /** Signed out: over the ways in (SignInChoices), which open on making an account. */
  | { view: 'join'; title: string; body: string; error: string | null }
  /** `pending`: the claim or the ask is on its way (Connect waits with a spinner, Not now does not). */
  | { view: 'connect'; title: string; body: string; pending: boolean; error: string | null; connect: Press; notNow: Press }
  | { view: 'waiting'; title: string; body: string; note: string; getApp: Press | null; showMyCode: Press }
  /** Nothing to wait for: 24 hours went by, or the code no longer works (then also `scan`). */
  | { view: 'done'; title: string; body: string; showMyCode: Press; scan: Press | null };

/** Ticks, so a claim that ran out or a new day shows without a press. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Has what this device kept been read back from storage? */
function useKeptRead(): boolean {
  const [read, setRead] = useState(false);
  useEffect(() => {
    let live = true;
    void pendingConnectStore.ready.then(() => live && setRead(true));
    return () => {
      live = false;
    };
  }, []);
  return read;
}

/** Use the code up while a person looks at the page. Returns true while it cannot be reached. */
function useClaim(token: string | null, framed: boolean, keptRead: boolean): boolean {
  const { status } = useSession();
  const kept = useStore(pendingConnectStore);
  const visible = usePageVisible();
  const [tries, setTries] = useState(0);
  const claim = shouldClaim({ token, framed, visible, keptRead, session: status, kept });
  const joining = status !== 'ready';

  useEffect(() => {
    if (!claim || !token) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    void claimCode(token, joining).then((answered) => {
      if (live && !answered) timer = setTimeout(() => setTries((n) => n + 1), CLAIM_RETRY_MS);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [claim, token, joining, tries]);

  return claim && tries > 0;
}

/**
 * What became of my ask: closes at 24 hours, and a yes opens the Connected popup on the way to
 * Meet. Read for each code anew: the answer to an earlier ask must not count for this one.
 */
function useMyAsk(token: string | null, waiting: boolean) {
  const query = useQuery({
    queryKey: queryKeys.myLinkAsk(token ?? ''),
    queryFn: () => api.myLinkAsk(),
    enabled: waiting,
    staleTime: 0,
    refetchInterval: waiting ? POLL_MS : false,
  });
  const { refetch } = query;
  // The celebration is up already: do not leave "Waiting for their yes" under it until the next look.
  useEffect(() => (waiting ? appEvents.connected.on(() => void refetch()) : undefined), [waiting, refetch]);
  const ask = waiting ? (query.data ?? null) : null;
  useEffect(() => {
    if (ask?.status !== 'connected') return;
    forgetCode();
    showAccepted(ask.contact);
    nav.replace(routes.meet);
  }, [ask]);
  return ask;
}

export function useConnectLink(param: string | undefined): ConnectLinkModel {
  const { status, profile } = useSession();
  const focused = useIsFocused();
  const [framed] = useState(isFramed);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = param ? parseConnectToken(param) : null;
  const kept = useStore(pendingConnectStore);
  const keptRead = useKeptRead();
  const now = useNow(15_000);
  // Before the claim, which asks what page is open.
  useEffect(() => {
    noteLinkPage(focused ? token : null);
    return () => noteLinkPage(null);
  }, [focused, token]);
  const unreachable = useClaim(token, framed, keptRead);
  const { view, held } = linkView({ token, framed, keptRead, session: status, kept, now });
  const ask = useMyAsk(token, view === 'waiting');

  // Half way through joining: the name step. (From the email screen the gate goes there itself.)
  useEffect(() => {
    if (view === 'finish' && focused) nav.replace(routes.name);
  }, [view, focused]);

  // Joined because of this code, and it is over by now: their own code is the way on.
  const arrive = view === 'over' && focused && kept?.token === token && kept?.joining === true;
  useEffect(() => {
    if (arrive) arriveOnMeet();
  }, [arrive]);

  /** To another place, and done with this code, unless its owner can still say yes. */
  const leaveTo = (label: string, href: string, asked = false): Press => ({
    label,
    onPress: () => {
      if (!asked) forgetCode();
      nav.replace(href);
    },
  });

  if (view === 'join') {
    const copy = linkCopy.join;
    return {
      view,
      title: copy.title,
      body: joinIsOver(token, kept, now) ? copy.over : copy.body,
      error: unreachable ? linkCopy.offline : null,
    };
  }

  if (view === 'connect') {
    const copy = linkCopy.connect;
    const connect = () => {
      if (asking || !held) return;
      unlockChime();
      setAsking(true);
      setError(null);
      askOwner()
        .then((answer) => {
          if (answer === 'met') nav.replace(routes.meet);
        })
        .catch((e: unknown) => setError(errorText(e, 'scan')))
        .finally(() => setAsking(false));
    };
    return {
      view,
      title: kept?.joining ? copy.joinedTitle(profile?.first_name ?? '') : copy.title,
      body: kept?.joining ? copy.joinedBody : copy.body,
      pending: asking || !held,
      error: unreachable ? linkCopy.offline : error,
      connect: { label: copy.confirm, onPress: connect },
      notNow: leaveTo(copy.cancel, routes.network),
    };
  }

  if (view === 'waiting' && ask?.status !== 'closed') {
    const copy = linkCopy.waiting;
    const userAgent = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const store = appStoreLink({ web: Platform.OS === 'web', userAgent, ios: env.appStoreIos, android: env.appStoreAndroid });
    return {
      view,
      title: copy.title,
      body: copy.body,
      note: waitingUntil(ask?.status === 'asked' ? ask.closes_at : null, kept?.askedAt ?? now, now),
      getApp: store ? { label: copy.getApp, onPress: () => void Linking.openURL(store) } : null,
      showMyCode: leaveTo(copy.showMyCode, routes.meet, true),
    };
  }

  if (view === 'waiting') {
    const copy = linkCopy.closed;
    return { view: 'done', title: copy.title, body: copy.body, showMyCode: leaveTo(copy.showMyCode, routes.meet), scan: null };
  }

  if (view === 'over' && !arrive) {
    const copy = linkCopy.over;
    return {
      view: 'done',
      title: copy.title,
      body: copy.body,
      showMyCode: leaveTo(copy.showMyCode, routes.meet),
      scan: leaveTo(copy.scan, routes.scan),
    };
  }

  return { view: 'nothing' };
}
