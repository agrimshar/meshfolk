import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { useTheme } from '@/theme';

/**
 * Keeps everything behind the screens on `surface` in both themes: the native root view
 * (seen during transitions and keyboard animations) and the navigator's card colour.
 * Web paints the page ground with CSS in app/+html.tsx.
 */
export function SystemBackground({ children }: { children: ReactNode }) {
  const theme = useTheme();
  useEffect(() => {
    if (Platform.OS !== 'web') void SystemUI.setBackgroundColorAsync(theme.colors.surface);
  }, [theme.colors.surface]);

  const navigationTheme = useMemo(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: theme.colors.surface,
        card: theme.colors.surface,
        text: theme.colors.onSurface,
        border: theme.colors.outline,
        primary: theme.colors.primary,
        notification: theme.colors.accent,
      },
    };
  }, [theme]);

  return <NavigationThemeProvider value={navigationTheme}>{children}</NavigationThemeProvider>;
}
