import { Stack, usePathname, useSegments, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useLaunchLinkRead, useReturnAfterSignIn } from '@/features/auth/returnTo';
import { useSession } from '@/features/auth/session';
import { MeetPopups } from '@/features/meet/MeetPopups';
import { useCodePage } from '@/features/meet/pendingConnect';
import { useAppLockRead } from '@/features/settings/lock/hooks';
import { SuspendedScreen } from '@/features/settings/SuspendedScreen';
import { useBindNavigation } from '@/lib/nav';
import { noteRoute } from '@/lib/report';
import { AppProviders } from '@/shell/AppProviders';
import { GateError } from '@/shell/GateError';
import { LoadingSign } from '@/shell/LoadingSign';
import { PageTitle } from '@/shell/PageTitle';
import { PlainPage } from '@/shell/PlainPage';
import { startCrashLog } from '@/shell/startCrashLog';
import { useAppFonts, useTheme, useThemePreferenceReady } from '@/theme';

// Hold the splash until fonts are loaded, the session is known and the Appearance choice is read (no unstyled or wrong-scheme first paint).
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 240, fade: true });
startCrashLog();

// Shown instead of the whole app when it fails to render outside a tab or a pushed screen (they have their own).
export { RootError as ErrorBoundary } from '@/shell/ErrorScreen';

export default function RootLayout() {
  const fontsReady = useAppFonts();
  useBindNavigation();
  return (
    <AppProviders>
      <Gate fontsReady={fontsReady} />
      <MeetPopups />
      <PageTitle />
      <PlainPage />
    </AppProviders>
  );
}

/**
 * The gate (src/features/auth/session.tsx). Each group is reachable only in its state;
 * when the state changes, Expo Router leaves the group for its `redirectTo`:
 * signed out -> Sign in; signed in without a profile row -> onboarding; onboarding
 * finished -> Meet, or the page of the code they joined from; otherwise -> Network, or the signed-in route a link opened while signed
 * out (src/features/auth/returnTo.ts). While the session loads no route renders, so nothing
 * redirects: a link into a signed-in route stays on it once the person is known to be in.
 */
function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { status, retry } = useSession();
  // While it renders, not in an effect: a screen that fails to render never gets to its effects.
  const segments = useSegments();
  noteRoute(segments);
  const theme = useTheme();
  const returnTo = useReturnAfterSignIn(status, usePathname());
  // Joined to connect: the page of the code they scanned comes before anything else.
  const codePage = useCodePage();
  const launchLinkRead = useLaunchLinkRead();
  const themeReady = useThemePreferenceReady();
  const lockRead = useAppLockRead();
  const ready = fontsReady && status !== 'loading' && launchLinkRead && themeReady && lockRead;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return <LoadingSign />;
  if (status === 'error') return <GateError onRetry={retry} />;
  // The rules and the legal pages stay open to a suspended person, as they are to everyone.
  if (status === 'suspended' && !['help', 'terms', 'privacy'].includes(segments[0] ?? '')) return <SuspendedScreen />;

  const signedOut = status === 'signedOut';
  const onboarding = status === 'needsOnboarding';
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.surface } }}>
      <Stack.Protected guard={signedOut} redirectTo={onboarding ? '/name' : ((returnTo ?? codePage ?? '/network') as Href)}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Open to a person who is in as well: what comes after the name can come after the connection. Its own layout sends them on. */}
      <Stack.Protected guard={!signedOut} redirectTo="/sign-in">
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'} redirectTo={signedOut ? '/sign-in' : '/name'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="intro/[id]" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="ask" />
        <Stack.Screen name="asks" />
        <Stack.Screen name="pick/[id]" />
        <Stack.Screen name="introduce" />
        <Stack.Screen name="introductions" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="profile/blocked" />
        <Stack.Screen name="settings/index" />
        <Stack.Screen name="settings/ai" />
      </Stack.Protected>
      {/* Outside the gate: the start redirect, scanned-code links, the dev gallery. */}
      <Stack.Screen name="index" />
      <Stack.Screen name="c/[token]" />
      <Stack.Screen name="dev/gallery" />
      {/* Terms and Privacy Policy: open signed out, during onboarding and signed in. */}
      <Stack.Screen name="terms" />
      <Stack.Screen name="privacy" />
      {/* Help, open to everyone too: flat here, not a stack of their own, so Back finds the page below. */}
      <Stack.Screen name="help/index" />
      <Stack.Screen name="help/rules" />
      <Stack.Screen name="help/child-safety" />
      <Stack.Screen name="help/delete-account" />
    </Stack>
  );
}
