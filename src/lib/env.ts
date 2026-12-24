// The one place that reads environment variables. Expo inlines EXPO_PUBLIC_* at build
// time, and only when each is written out in full (process.env.EXPO_PUBLIC_X), so keep
// them spelled out below. Values come from .env.local (written by the backend setup;
// never committed).
function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing ${name}. Put it in .env.local at the repo root (see CLAUDE.md, "Run"), ` +
        `then restart Metro with \`npx expo start --clear\`.`,
    );
  }
  return value;
}

const devSessions = ['signedOut', 'needsOnboarding', 'ready'] as const;
export type DevSession = (typeof devSessions)[number];

/** Development builds only; ignored (undefined) in production and for unknown values. */
function devSession(value: string | undefined): DevSession | undefined {
  if (!__DEV__ || !value) return undefined;
  return (devSessions as readonly string[]).includes(value) ? (value as DevSession) : undefined;
}

export const env = {
  /** Supabase API URL. Local stack: the URL `supabase status` prints. */
  supabaseUrl: required('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL),
  /** Supabase anon (publishable) key. Safe to ship; RLS and the server functions guard data. */
  supabaseAnonKey: required('EXPO_PUBLIC_SUPABASE_ANON_KEY', process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  /** Base of the https link inside the QR code: `${webUrl}/c/<token>`. No trailing slash. */
  webUrl: required('EXPO_PUBLIC_WEB_URL', process.env.EXPO_PUBLIC_WEB_URL).replace(/\/+$/, ''),
  /** Optional: the app's pages in the two stores. Without one, /c/<token> offers no "Get the app" on that phone. */
  appStoreIos: process.env.EXPO_PUBLIC_APP_STORE_IOS || null,
  appStoreAndroid: process.env.EXPO_PUBLIC_APP_STORE_ANDROID || null,
  /**
   * Optional, development only: force the gate to signedOut, needsOnboarding or ready so
   * screens can be built without signing in. Data calls still need a real session.
   * `EXPO_PUBLIC_DEV_SESSION=ready npx expo start`
   */
  devSession: devSession(process.env.EXPO_PUBLIC_DEV_SESSION),
} as const;
