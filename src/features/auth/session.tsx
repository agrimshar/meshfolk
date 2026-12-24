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
//
// The app opens at once from the stored session, with or without a network. Signed out is only
// who pressed Sign out, deleted the account, or whose session the auth server has ended
// (src/lib/sessionRules.ts); then everything of theirs leaves the device (forget.ts).
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { clearSharedFiles } from '@/features/settings/shareFile';
import type { MyProfile } from '@/lib/api.types';
import { supabase } from '@/lib/backend';
import { env } from '@/lib/env';
import { errorCode } from '@/lib/errors';
import { report } from '@/lib/report';

import { AppSync } from './AppSync';
import { belongsTo, readOwner } from './forget';
import { useMyProfile } from './profileQuery';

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
    /** An event came first, and it knows better than what the start read. */
    let told = false;
    Promise.all([supabase.auth.getSession(), readOwner()])
      .then(async ([{ data }]) => {
        if (told) return;
        const forgotten = belongsTo(data.session?.user.id ?? null);
        if (active) setSession(data.session);
        await forgotten;
      })
      // The phone cannot open the saved session (sealedStorage.ts): Sign in shows, and the session
      // stays where it is for the next start.
      .catch((error: unknown) => report(error, 'storage'))
      .finally(() => {
        if (active) setRestored(true);
      });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // INITIAL_SESSION without a session says nothing: the start above asks the phone itself.
      if (!next && event !== 'SIGNED_OUT') return;
      told = true;
      void belongsTo(next?.user.id ?? null);
      setSession(next);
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
    // Paused: no connection, and nothing saved to show.
    else if (profile.isError || profile.fetchStatus === 'paused') status = 'error';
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
