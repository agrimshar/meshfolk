// The Appearance choice (Your profile: System, Light, Dark), kept on this device under
// THEME_PREFERENCE_KEY as the bare word. Handoff F1.
//
// - Web: localStorage, read synchronously when this module loads, so the first client
//   render already knows it; themeBootScript (web.ts) reads the same key before any
//   JavaScript bundle. A change in another tab arrives through the `storage` event.
// - iOS and Android: AsyncStorage, read once at start. useThemePreferenceReady() is false
//   until then, and the gate (app/_layout.tsx) keeps the splash up, so no screen shows the
//   wrong scheme.
// - iOS also sets the window's own style (Appearance.setColorScheme), so the status bar of
//   a store build, the keyboard and system sheets match the app. Android does not: there
//   the call recreates the activity.
//
// Not a createStore store (src/lib/store.ts): sign out keeps it. It is a display setting,
// not account data; the Privacy Policy ("On your phone") says so.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

import { parseThemePreference, THEME_PREFERENCE_KEY, type ThemePreference } from './schemePreference';

const isWeb = Platform.OS === 'web';
const canStoreOnWeb = isWeb && typeof window !== 'undefined';

let preference: ThemePreference = 'system';
let ready = isWeb;
let touched = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function readWeb(): ThemePreference {
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_PREFERENCE_KEY));
  } catch {
    // Storage blocked (private mode, a policy): follow the system.
    return 'system';
  }
}

function applyToWindow(next: ThemePreference) {
  if (Platform.OS === 'ios') Appearance.setColorScheme(next === 'system' ? 'unspecified' : next);
}

if (canStoreOnWeb) {
  preference = readWeb();
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== THEME_PREFERENCE_KEY) return;
    preference = readWeb();
    emit();
  });
} else if (!isWeb) {
  void AsyncStorage.getItem(THEME_PREFERENCE_KEY)
    .then((raw) => {
      // A choice made before the read finished wins over the stored one.
      if (!touched) preference = parseThemePreference(raw);
    })
    .catch(() => undefined)
    .finally(() => {
      applyToWindow(preference);
      ready = true;
      emit();
    });
}

/** Store and apply a choice at once. No confirm. */
export function setThemePreference(next: ThemePreference): void {
  touched = true;
  if (next === preference) return;
  preference = next;
  if (canStoreOnWeb) {
    try {
      window.localStorage.setItem(THEME_PREFERENCE_KEY, next);
    } catch {
      // Not stored: this visit still shows it.
    }
  } else if (!isWeb) {
    void AsyncStorage.setItem(THEME_PREFERENCE_KEY, next).catch(() => undefined);
    // Before emit: under 'system', useColorScheme() must already read the phone's scheme.
    applyToWindow(next);
  }
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The choice. 'system' while rendering on the server. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, () => preference, () => 'system');
}

/** False on iOS and Android until the stored choice has been read. Always true on web. */
export function useThemePreferenceReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready, () => true);
}
