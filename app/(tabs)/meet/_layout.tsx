import { Stack } from 'expo-router';

import { useTheme } from '@/theme';

export default function Layout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.surface } }}>
      {/* The camera is dark in both themes, so its status bar is light. On iOS only a screen
          option can say so: an app built with the iOS 27 SDK ignores the app-level call
          (setStatusBarStyle in src/features/meet/hooks.ts, which Android still uses). */}
      <Stack.Screen name="index" />
      <Stack.Screen name="scan" options={{ statusBarStyle: 'light' }} />
    </Stack>
  );
}
