// Navigation that hooks and actions perform themselves, so a screen never decides where to go.
//
// Actions in src/features/*/hooks.ts call nav.push / nav.replace / nav.back. In the app these
// are expo-router's imperative `router`. The development harness (src/dev/harness) swaps in a
// recorder with setNavigationOverride, so actions can run there without leaving the page.
import { router, useNavigationContainerRef, type Href } from 'expo-router';
import { useEffect } from 'react';

import { backTarget, hasScreenBelow, routes, type BackState } from './routes';

export { routes };

export type Navigator = {
  push: (href: string) => void;
  replace: (href: string) => void;
  /** Back if there is history, else replace with `fallback` (the logical parent; default Network). */
  back: (fallback?: string) => void;
  /**
   * Close every screen above the one `href` names and show it there (a tab with its query, such
   * as Inbox on Chats); if it is not in the history, replace the current screen with it. For a
   * chat that ends (Block, Delete chat, Remove from network: fixes F14, F20).
   */
  dismissTo: (href: string) => void;
};

let override: Navigator | null = null;

/** Development harness only: record navigation instead of performing it. null restores the router. */
export function setNavigationOverride(next: Navigator | null) {
  override = next;
}

export const nav: Navigator = {
  push(href) {
    if (override) return override.push(href);
    router.push(href as Href);
  },
  replace(href) {
    if (override) return override.replace(href);
    router.replace(href as Href);
  },
  /**
   * Back if the focused screen has a screen below it in its own stack, else replace with the
   * logical parent (default Network). Tab history does not count (hasScreenBelow in
   * routes.ts): a Scan opened by link closes to Meet, not to the first tab.
   */
  back(fallback) {
    if (override) return override.back(fallback);
    const state = readRootState?.();
    const target = backTarget(state ? hasScreenBelow(state) : router.canGoBack(), fallback);
    if (target === null) router.back();
    else router.replace(target as Href);
  },
  dismissTo(href) {
    if (override) return override.dismissTo(href);
    router.dismissTo(href as Href);
  },
};

let readRootState: (() => BackState | undefined) | null = null;

/**
 * The root layout (app/_layout.tsx) calls this once, so nav.back can read the navigation
 * state. Before it runs (or before the navigator is mounted), Back falls back to
 * router.canGoBack().
 */
export function useBindNavigation() {
  const navigationRef = useNavigationContainerRef();
  useEffect(() => {
    readRootState = () => (navigationRef.isReady() ? (navigationRef.getRootState() as BackState) : undefined);
    return () => {
      readRootState = null;
    };
  }, [navigationRef]);
}
