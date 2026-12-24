import { Stack, type Href } from 'expo-router';

import { useSession } from '@/features/auth/session';
import { useClaimWaiting } from '@/features/auth/waitingClaim';
import { useCodePage } from '@/features/meet/pendingConnect';
import { aboutStore } from '@/features/onboarding/about';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/**
 * The name is asked once: with it the profile exists, and this layout sends the person on. A
 * scanned code goes first (its page, or Meet when it is over); without one the sentence and the
 * tags follow at once. Those two stay open to a person who is in, for after the connection.
 */
export default function Layout() {
  const theme = useTheme();
  const { status } = useSession();
  const codePage = useCodePage();
  const claim = useClaimWaiting();
  const about = useStore(aboutStore);
  const next = codePage ?? (claim || about === null ? '/meet' : '/sentence');
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.surface } }}>
      <Stack.Protected guard={status === 'needsOnboarding'} redirectTo={next as Href}>
        <Stack.Screen name="name" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'} redirectTo="/name">
        <Stack.Screen name="sentence" />
        <Stack.Screen name="tags" />
      </Stack.Protected>
    </Stack>
  );
}
