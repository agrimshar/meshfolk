// The Supabase client, one instance for the whole app, and the keeper of its session.
//
// Session storage:
// - iOS and Android: AsyncStorage, sealed with a key that only the Keychain or the Keystore
//   holds (authStorage.ts, sealedStorage.ts).
// - Web: localStorage. During static rendering (Node, no window) storage is a no-op, so
//   the exported HTML is always rendered signed out and the client picks up the session
//   after hydration.
// When the token is renewed, and when somebody counts as signed out: sessionRules.ts, sessionKeeper.ts.
// Every request has a time limit (timeLimit.ts), and one without an answer makes the app ask whether the
// line carries anything at all (lineWatch.ts).
// The app never holds the service role key; only the anon key from env.ts.
// PKCE on iOS and Android: nativeCrypto.ts gives the client WebCrypto first (S256, not plain).
import './nativeCrypto';

import { createClient } from '@supabase/supabase-js';
import { focusManager } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { authStorage } from './authStorage';
import type { Database } from './database.types';
import { env } from './env';
import { createLineWatch } from './lineWatch';
import { createSessionKeeper } from './sessionKeeper';
import { withTimeLimit } from './timeLimit';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

/** Is there a line to our server? The question carries no session, and a browser lets nobody read its answer (no-cors). */
export const lineWatch = createLineWatch({
  ask: (signal) => fetch(`${env.supabaseUrl}/auth/v1/health`, { signal, mode: 'no-cors', cache: 'no-store', credentials: 'omit' }),
  resting: () => !focusManager.isFocused(),
});

/** The network for everything that goes to Supabase. */
export const limitedFetch = lineWatch.over(withTimeLimit((input, init) => fetch(input, init)));

/** Where auth-js keeps the session by itself, so a build before this one and this one find the same. */
const sessionKey = `sb-${new URL(env.supabaseUrl).hostname.split('.')[0]}-auth-token`;

export const sessionKeeper = createSessionKeeper({
  url: env.supabaseUrl.replace(/\/+$/, ''),
  anonKey: env.supabaseAnonKey,
  sessionKey,
  storage: authStorage,
  network: limitedFetch,
  // The session has left the storage: tell everybody (src/features/auth/session.tsx).
  onEnded: () => void supabase.auth.signOut({ scope: 'local' }),
  onToken: (token) => void supabase.realtime.setAuth(token),
});

export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
  global: { fetch: sessionKeeper.fetch },
  auth: {
    storageKey: sessionKey,
    storage: sessionKeeper.storage,
    persistSession: !isServer,
    // The keeper does it.
    autoRefreshToken: false,
    // Web OAuth (Google) returns to the site with the code in the URL; native finishes
    // OAuth itself through expo-web-browser, so it must not read the URL.
    detectSessionInUrl: Platform.OS === 'web' && !isServer,
    flowType: 'pkce',
  },
});
