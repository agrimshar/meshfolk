// Where a link that opened the app takes a person, and when that is over. Pure: returnRules.test.ts.
// The store, the link and the hooks around it: returnTo.ts.
import { isCodePath, linkPath, returnPathFromLink, type ParsedLink } from '@/lib/routes';

import type { SessionStatus } from './session';

/** What the link that started the app leaves to land on: a code's page or a signed-in route; else null. */
export function launchPath(link: ParsedLink): string | null {
  const path = linkPath(link);
  return isCodePath(path) ? path : returnPathFromLink(link);
}

/** Signed in and onboarded: the route to land on instead of Network. A code's page is reached on its own. */
export function landingAfterSignIn(status: SessionStatus, returnTo: string | null): string | null {
  return status === 'ready' && returnTo && !isCodePath(returnTo) ? returnTo : null;
}

/**
 * The kept route is over: the person stands on it (a code's page whatever the session, any other only
 * once they are in), or signing in made a new account, which goes on to Meet.
 */
export function returnIsOver(status: SessionStatus, pathname: string, returnTo: string): boolean {
  const code = isCodePath(returnTo);
  if (pathname === returnTo.split('?')[0]) return code || status === 'ready';
  return !code && status === 'needsOnboarding';
}
