// Expo's global types (process.env, require.context, react-native-web extras). Expo also
// writes expo-env.d.ts with the same reference when the dev server starts; this file
// makes `npm run typecheck` work on a fresh clone.
/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_SUPABASE_URL?: string;
    EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
    EXPO_PUBLIC_WEB_URL?: string;
    EXPO_PUBLIC_DEV_SESSION?: string;
  }
}
