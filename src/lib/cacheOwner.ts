// Whose data the persisted query cache and the offline queue hold. Pure, so the rules run in
// unit tests; src/lib/query.ts applies them.
//
// The cache is saved with its owner (the signed-in person's id). It is restored, and its
// queued actions resumed, only when that owner is the person whose session is stored on the
// device now. If another person signs in while the app runs, the earlier person's cache and
// queue are dropped before anything else happens.

/** The user id inside a stored Supabase session (the JSON auth-js keeps), or null. */
export function storedSessionUser(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as { user?: { id?: unknown }; access_token?: unknown } | null;
    if (typeof session?.user?.id === 'string' && session.user.id) return session.user.id;
    if (typeof session?.access_token === 'string') return userOfToken(session.access_token);
  } catch {
    // Not a session.
  }
  return null;
}

/** What an access token says, unchecked (only the server can check it); null for anything else. */
export function claimsOf(token: string): { sub?: unknown; iat?: unknown; exp?: unknown } | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    return JSON.parse(atob(base64)) as { sub?: unknown } | null;
  } catch {
    return null;
  }
}

/** Whose token it is: null for the app's public key. */
export function userOfToken(token: string): string | null {
  const sub = claimsOf(token)?.sub;
  return typeof sub === 'string' && sub ? sub : null;
}

/** Restore a saved cache (and resume its queue) only for the person signed in on this device now. */
export function mayRestore(savedOwner: string | null | undefined, sessionUser: string | null): boolean {
  return Boolean(sessionUser) && savedOwner === sessionUser;
}

/**
 * A different person is now signed in: the cache and queue of the earlier one must go.
 * No session (null) is not a change here: an explicit sign out clears everything anyway, and
 * a session that only failed to refresh offline must not lose that person's queue.
 */
export function ownerChanged(current: string | null, next: string | null): boolean {
  return Boolean(current) && Boolean(next) && current !== next;
}
