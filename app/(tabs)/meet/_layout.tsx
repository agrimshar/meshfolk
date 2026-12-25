import { Stack } from 'expo-router';

import { screenSetsStatusBar } from '@/lib/platform';
import { useTheme } from '@/theme';

export { TabError as ErrorBoundary } from '@/shell/ErrorScreen';

export default function Layout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.surface } }}>
      {/* The camera is dark in both themes, so its status bar is light. In an iOS build only a
          screen option can say so: the screens decide the status bar there, and the app-level
          call (setStatusBarStyle in src/features/meet/hooks.ts, which Android also uses) does not
          reach them. Expo Go on iOS refuses the option with a red box (screenSetsStatusBar is
          false there) and follows the app-level call. */}
      <Stack.Screen name="index" />
      <Stack.Screen name="scan" options={screenSetsStatusBar ? { statusBarStyle: 'light' } : undefined} />
    </Stack>
  );
}
