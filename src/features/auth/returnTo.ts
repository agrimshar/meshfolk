// The route a link opened, kept until the gate can land the person on it.
//
// While the session loads the gate renders nothing, so nothing redirects. Once it is known:
// - Signed in and onboarded: the person lands on the route the link opened.
// - Signed out: Sign in first; after signing in, the person lands on the route the link
//   opened if it is a signed-in route (/chat/<id>, /person/<id>, /inbox/past-requests,
//   /profile, a tab), instead of Network.
// - A /c/<token> code link always lands on its own screen, which keeps its round 6 rule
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
// (clearLocalStores). Which links count: linkPath, isSignedInPath, isCodePath in
// src/lib/routes.ts.
import * as ExpoLinking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { isCodePath, isSignedInPath, linkPath } from '@/lib/routes';
import { createStore, useStore } from '@/lib/store';

import type { SessionStatus } from './session';

/** The route to land on: a signed-in route or a code link. null: the usual start. */
export const returnToStore = createStore<string | null>(null);

function pathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return linkPath(ExpoLinking.parse(url));
  } catch {
    return null;
  }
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
  const path = pathOf(url);
  if (path && (isSignedInPath(path) || isCodePath(path))) returnToStore.set(path);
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
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const path = pathOf(url);
      if (path && isSignedInPath(path)) returnToStore.set(path);
    });
    return () => subscription.remove();
  }, [status]);

  // Used once.
  useEffect(() => {
    if (!returnTo) return;
    const code = isCodePath(returnTo);
    const landed = pathname === returnTo.split('?')[0] && (code || status === 'ready');
    if (landed || (!code && status === 'needsOnboarding')) returnToStore.reset();
  }, [status, pathname, returnTo]);

  return status === 'ready' && returnTo && !isCodePath(returnTo) ? returnTo : null;
}
