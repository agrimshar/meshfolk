import { Stack, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useLaunchLinkRead, useReturnAfterSignIn } from '@/features/auth/returnTo';
import { useSession } from '@/features/auth/session';
import { useBindNavigation } from '@/lib/nav';
import { AppProviders } from '@/shell/AppProviders';
import { GateError } from '@/shell/GateError';
import { useAppFonts, useTheme, useThemePreferenceReady } from '@/theme';

// Hold the splash until fonts are loaded, the session is known and the Appearance choice is read (no unstyled or wrong-scheme first paint).
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 240, fade: true });

export default function RootLayout() {
  const fontsReady = useAppFonts();
  useBindNavigation();
  return (
    <AppProviders>
      <Gate fontsReady={fontsReady} />
    </AppProviders>
  );
}

/**
 * The gate (src/features/auth/session.tsx). Each group is reachable only in its state;
 * when the state changes, Expo Router leaves the group for its `redirectTo`:
 * signed out -> Sign in; signed in without a profile row -> onboarding; onboarding
 * finished -> Meet; otherwise -> Network, or the signed-in route a link opened while signed
 * out (src/features/auth/returnTo.ts). While the session loads nothing renders, so nothing
 * redirects: a link into a signed-in route stays on it once the person is known to be in.
 */
function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { status, retry } = useSession();
  const theme = useTheme();
  const returnTo = useReturnAfterSignIn(status, usePathname());
  const launchLinkRead = useLaunchLinkRead();
  const themeReady = useThemePreferenceReady();
  const ready = fontsReady && status !== 'loading' && launchLinkRead && themeReady;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  if (status === 'error') return <GateError onRetry={retry} />;

  const signedOut = status === 'signedOut';
  const onboarding = status === 'needsOnboarding';
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.surface } }}>
      <Stack.Protected guard={signedOut} redirectTo={onboarding ? '/name' : ((returnTo ?? '/network') as Href)}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={onboarding} redirectTo={signedOut ? '/sign-in' : '/meet'}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'} redirectTo={signedOut ? '/sign-in' : '/name'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="intro/[id]" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="profile/blocked" />
      </Stack.Protected>
      {/* Outside the gate: the start redirect, scanned-code links, the dev gallery. */}
      <Stack.Screen name="index" />
      <Stack.Screen name="c/[token]" />
      <Stack.Screen name="dev/gallery" />
      {/* Terms and Privacy Policy: open signed out, during onboarding and signed in. */}
      <Stack.Screen name="terms" />
      <Stack.Screen name="privacy" />
    </Stack>
  );
}
