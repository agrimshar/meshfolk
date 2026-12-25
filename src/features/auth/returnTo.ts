// The route a link opened, kept until the gate can land the person on it.
//
// While the session loads the gate renders nothing, so nothing redirects. Once it is known:
// - Signed in and onboarded: the person lands on the route the link opened.
// - Signed out: Sign in first; after signing in, the person lands on the route the link
//   opened if it is a signed-in route (/chat/<id>, /person/<id>, /inbox/past-requests,
//   /profile, a tab), instead of Network.
// - A /c/<token> code link always lands on its own screen, which keeps the code itself
//   (src/features/meet/pendingConnect.ts).
//
// Why a store and not only the router: on iOS, Expo Router reads the launch link with
// expo-linking's getLinkingURL(), which is null in Expo Go, so the app starts at `/`. The
// launch link is read here with React Native's Linking.getInitialURL() (filled in Expo Go and
// in builds), before the gate renders, and `/` (app/index.tsx) lands on it. Where the router
// did take the link (web, builds) the person is already there and the value is dropped.
//
// Kept in memory, for this run of the app. Used once: dropped when the person lands there,
// when sign in leads to onboarding (a new account goes on to Meet), and on sign out
// (clearLocalStores). The rules, tested: returnRules.ts.
import * as ExpoLinking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { returnPathFromLink, type ParsedLink } from '@/lib/routes';
import { createStore, useStore } from '@/lib/store';

import { landingAfterSignIn, launchPath, returnIsOver } from './returnRules';
import type { SessionStatus } from './session';

/** The route to land on: a signed-in route or a code link. null: the usual start. */
export const returnToStore = createStore<string | null>(null);

/** Keeps what `rule` makes of a link; a link it has nothing for changes nothing. */
function keep(url: string | null | undefined, rule: (link: ParsedLink) => string | null): void {
  if (!url) return;
  let path: string | null = null;
  try {
    path = rule(ExpoLinking.parse(url));
  } catch {
    // Not a link that can be read.
  }
  if (path) returnToStore.set(path);
}

const LAUNCH_WAIT_MS = 1500;

let launchDone = false;

/** Read once per run of the app, from the moment this file loads (before the gate renders). */
const launchRead: Promise<void> = (
  Platform.OS === 'web' && typeof window === 'undefined'
    ? Promise.resolve(null)
    : Promise.race([
        Linking.getInitialURL().catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), LAUNCH_WAIT_MS)),
      ])
).then((url) => {
  keep(url, launchPath);
  launchDone = true;
});

/** False until the launch link has been read; the gate shows nothing until then. */
export function useLaunchLinkRead(): boolean {
  const [read, setRead] = useState(launchDone);
  useEffect(() => {
    if (read) return undefined;
    let live = true;
    void launchRead.then(() => {
      if (live) setRead(true);
    });
    return () => {
      live = false;
    };
  }, [read]);
  return read;
}

/**
 * The gate's landing route after sign in, or null (Network). Call it in the root layout with
 * the session status and the current pathname.
 */
export function useReturnAfterSignIn(status: SessionStatus, pathname: string): string | null {
  const returnTo = useStore(returnToStore);

  // A link opened while the app runs signed out (iOS, Android; on web a link loads the page).
  useEffect(() => {
    if (status !== 'signedOut' || Platform.OS === 'web') return undefined;
    // The router itself goes to the page of a code.
    const subscription = Linking.addEventListener('url', ({ url }) => keep(url, returnPathFromLink));
    return () => subscription.remove();
  }, [status]);

  // Used once.
  useEffect(() => {
    if (returnTo && returnIsOver(status, pathname, returnTo)) returnToStore.reset();
  }, [status, pathname, returnTo]);

  return landingAfterSignIn(status, returnTo);
}
