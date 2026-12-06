// Theme context. The app follows the system light or dark setting; a subtree can force a
// scheme (camera screens stay dark in both themes; the dev gallery shows both).
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { themes, type ColorScheme, type Theme } from './theme';

const ThemeContext = createContext<Theme>(themes.light);

/**
 * The system scheme. On web the first render (static HTML and hydration) is always
 * light, then the real scheme applies, so hydration never mismatches. +html.tsx paints
 * the dark ground with CSS before that, so a dark system does not flash cream.
 */
const noSubscription = () => () => {};

function useSystemScheme(): ColorScheme {
  const system = useColorScheme();
  // false while rendering on the server and while hydrating, true after.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  if (Platform.OS === 'web' && !hydrated) return 'light';
  return system === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ scheme, children }: { scheme?: ColorScheme; children: ReactNode }) {
  const system = useSystemScheme();
  const parent = useContext(ThemeContext);
  const isNested = useContext(NestedContext);
  // A nested provider without `scheme` inherits its parent instead of the system.
  const resolved: ColorScheme = scheme ?? (isNested ? parent.scheme : system);
  return (
    <NestedContext.Provider value>
      <ThemeContext.Provider value={themes[resolved]}>{children}</ThemeContext.Provider>
    </NestedContext.Provider>
  );
}

const NestedContext = createContext(false);

/** The current theme: colours, type, spacing, radii, glass, motion, layout. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
