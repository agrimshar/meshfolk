// Theme context. The app shows the Appearance choice (Your profile: System, Light, Dark;
// preference.ts). "System" follows the phone, and its changes, through useColorScheme().
// A subtree can force a scheme (camera screens stay dark in both themes; the dev gallery
// shows both).
//
// Read the scheme only through useTheme().scheme. Never call useColorScheme() or
// Appearance outside src/theme: they do not know the Appearance choice.
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { useThemePreference } from './preference';
import { resolveScheme } from './schemePreference';
import { useTypeScale } from './fontScale';
import { themeFor, themes, type ColorScheme, type Theme } from './theme';
import { applyWebTheme, ensureWebShell, followWebKeyboard } from './web';

const ThemeContext = createContext<Theme>(themes.light);
const NestedContext = createContext(false);

const noSubscription = () => () => {};

/** False while rendering on the server and while hydrating, true after. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

/**
 * The scheme the app shows. On web the first render (static HTML and hydration) is always
 * light, then the real scheme applies, so hydration never mismatches. Nothing in the static
 * HTML is themed (the gate renders nothing until the session is known, and PhoneColumn
 * paints no ground on web), and the boot script in app/+html.tsx paints the page ground
 * from the same choice before any bundle runs, so nothing flashes.
 */
function useAppScheme(hydrated: boolean): ColorScheme {
  const preference = useThemePreference();
  const system = useColorScheme();
  if (Platform.OS === 'web' && !hydrated) return 'light';
  return resolveScheme(preference, system);
}

export function ThemeProvider({ scheme, children }: { scheme?: ColorScheme; children: ReactNode }) {
  const hydrated = useHydrated();
  const app = useAppScheme(hydrated);
  const parent = useContext(ThemeContext);
  const isNested = useContext(NestedContext);
  // A nested provider without `scheme` inherits its parent instead of the app's scheme.
  const resolved: ColorScheme = scheme ?? (isNested ? parent.scheme : app);
  const typeScale = useTypeScale();

  // Web, root provider only, once hydrated (before that it would paint light): the page
  // ground, <html data-theme>, color-scheme and <meta name="theme-color"> follow the scheme.
  // The page also follows an on-screen keyboard from here on (followWebKeyboard, once).
  useEffect(() => {
    if (Platform.OS !== 'web' || isNested || !hydrated) return;
    ensureWebShell();
    followWebKeyboard();
    applyWebTheme(resolved);
  }, [isNested, hydrated, resolved]);

  return (
    <NestedContext.Provider value>
      <ThemeContext.Provider value={themeFor(resolved, typeScale)}>{children}</ThemeContext.Provider>
    </NestedContext.Provider>
  );
}

/** The current theme: colours, type, spacing, radii, glass, motion, layout. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
