// The Supabase client. One instance for the whole app.
//
// Session storage:
// - iOS and Android: AsyncStorage.
// - Web: localStorage. During static rendering (Node, no window) storage is a no-op, so
//   the exported HTML is always rendered signed out and the client picks up the session
//   after hydration.
// The app never holds the service role key; only the anon key from env.ts.
// PKCE on iOS and Android: nativeCrypto.ts gives the client WebCrypto first (S256, not plain).
import './nativeCrypto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { storedSessionUser } from './cacheOwner';
import type { Database } from './database.types';
import { env } from './env';

const isServer = Platform.OS === 'web' && typeof window === 'undefined';

const webStorage: SupportedStorage = {
  getItem: (key) => (isServer ? null : window.localStorage.getItem(key)),
  setItem: (key, value) => {
    if (!isServer) window.localStorage.setItem(key, value);
  },
  removeItem: (key) => {
    if (!isServer) window.localStorage.removeItem(key);
  },
};

export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    storage: Platform.OS === 'web' ? webStorage : AsyncStorage,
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
 * token refresh. src/lib/query.ts uses it to decide whose cache may be restored.
 */
export async function readStoredSessionUser(): Promise<string | null> {
  if (isServer) return null;
  // auth-js keeps the session under its storageKey (default `sb-<project ref>-auth-token`).
  const key = (supabase.auth as unknown as { storageKey: string }).storageKey;
  const raw = Platform.OS === 'web' ? webStorage.getItem(key) : AsyncStorage.getItem(key);
  return storedSessionUser(await raw);
}

// Native: refresh the token only while the app is in the foreground (Supabase guidance
// for React Native). Web refreshes on its own via visibility events.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
