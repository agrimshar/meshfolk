// The session and the gate. One provider at the root (src/shell/AppProviders.tsx) knows
// who is signed in and whether they finished onboarding. app/_layout.tsx turns `status`
// into the guarded route groups:
//
//   loading          splash stays up (native) / blank surface (web)
//   signedOut        (auth): Sign in, email
//   needsOnboarding  (onboarding): name, sentence, tags. Done -> Meet.
//   ready            (tabs) and the person, intro, chat and profile screens. Start: Network.
//   error            signed in, but the profile could not load and nothing is cached
//   suspended        staff suspended the account: one screen, with Sign out and Delete account
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { clearSharedFiles } from '@/features/settings/shareFile';
import { forgetTourDoneHere } from '@/features/tour/tourDone';
import type { MyProfile } from '@/lib/api.types';
import { supabase } from '@/lib/backend';
import { env } from '@/lib/env';
import { errorCode } from '@/lib/errors';
import { claimCache, clearQueryCache, setUnauthenticatedHandler } from '@/lib/query';
import { forgetLastNotification } from '@/lib/realtime/feed';
import { report } from '@/lib/report';
import { clearLocalStores } from '@/lib/store';

import { AppSync } from './AppSync';
import { useMyProfile } from './profileQuery';
import { signOut } from './signIn';

// A call that comes back unauthenticated (the session could not be refreshed) signs out.
setUnauthenticatedHandler(() => void signOut());

export type SessionStatus = 'loading' | 'signedOut' | 'needsOnboarding' | 'ready' | 'error' | 'suspended';

export type SessionValue = {
  status: SessionStatus;
  session: Session | null;
  /** The signed-in user's id (auth.users.id = profiles.id). */
  userId: string | undefined;
  /** My profiles row once it exists. */
  profile: MyProfile | null;
  /** Load the profile again (the gate's error state). */
  retry: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let active = true;
    // A download that the app did not live to clean up.
    clearSharedFiles();
    supabase.auth
      .getSession()
      .then(({ data }) => {
        // A cache that belongs to someone else is dropped before this session renders.
        claimCache(data.session?.user.id ?? null);
        if (active) setSession(data.session);
      })
      // The phone cannot open the saved session (sealedStorage.ts): Sign in shows, and the session
      // stays where it is for the next start.
      .catch((error: unknown) => report(error, 'storage'))
      .finally(() => {
        if (active) setRestored(true);
      });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // Another person signed in (here or in another tab): drop the earlier person's cache
      // and queued actions before anything renders or sends (src/lib/query.ts).
      claimCache(next?.user.id ?? null);
      setSession(next);
      // Signing out forgets everything cached on this device, including queued actions and
      // local drafts (onboarding, a kept /c/<token>) and whose tour is finished here.
      if (event === 'SIGNED_OUT') {
        void clearQueryCache();
        clearLocalStores();
        forgetTourDoneHere();
        clearSharedFiles();
        void forgetLastNotification().catch(() => undefined);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;
  const profile = useMyProfile(userId);

  const value = useMemo<SessionValue>(() => {
    let status: SessionStatus;
    if (!restored) status = 'loading';
    else if (!session) status = 'signedOut';
    // Before what is cached: the server's last answer counts.
    else if (errorCode(profile.error) === 'account_suspended') status = 'suspended';
    else if (profile.data !== undefined) status = profile.data ? 'ready' : 'needsOnboarding';
    else if (profile.isError) status = 'error';
    else status = 'loading';
    // Development only: EXPO_PUBLIC_DEV_SESSION forces the gate (src/lib/env.ts).
    if (env.devSession && status !== 'loading') status = env.devSession;
    return {
      status,
      session,
      userId,
      profile: profile.data ?? null,
      retry: () => void profile.refetch(),
    };
  }, [restored, session, userId, profile]);

  return (
    <SessionContext.Provider value={value}>
      <AppSync userId={session ? userId : undefined} ready={value.status === 'ready' && Boolean(profile.data)} />
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider (src/shell/AppProviders.tsx).');
  return value;
}
