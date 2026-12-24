// The Supabase client. One instance for the whole app.
//
// Session storage:
// - iOS and Android: AsyncStorage, sealed with a key that only the Keychain or the Keystore
//   holds (authStorage.ts, sealedStorage.ts).
// - Web: localStorage. During static rendering (Node, no window) storage is a no-op, so
//   the exported HTML is always rendered signed out and the client picks up the session
//   after hydration.
// The app never holds the service role key; only the anon key from env.ts.
// PKCE on iOS and Android: nativeCrypto.ts gives the client WebCrypto first (S256, not plain).
import './nativeCrypto';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { storedSessionUser } from './cacheOwner';
import type { Database } from './database.types';
import { env } from './env';
import { authStorage } from './authStorage';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    storage: authStorage,
    persistSession: !isServer,
    autoRefreshToken: !isServer,
    // Web OAuth (Google) returns to the site with the code in the URL; native finishes
    // OAuth itself through expo-web-browser, so it must not read the URL.
    detectSessionInUrl: Platform.OS === 'web' && !isServer,
    flowType: 'pkce',
  },
});

/**
 * Who is signed in on this device, read straight from the stored session: no network, no
 * token refresh. src/lib/query.ts uses it to decide whose cache may be restored. Throws when the
 * phone cannot open the session right now: then nobody knows, and nothing may be deleted.
 */
export async function readStoredSessionUser(): Promise<string | null> {
  if (isServer) return null;
  // auth-js keeps the session under its storageKey (default `sb-<project ref>-auth-token`).
  const key = (supabase.auth as unknown as { storageKey: string }).storageKey;
  return storedSessionUser(await authStorage.getItem(key));
}

// Native: refresh the token only while the app is in the foreground (Supabase guidance
// for React Native). Web refreshes on its own via visibility events.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
